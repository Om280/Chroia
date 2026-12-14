"""App keys and tokens: one-time state, encrypted storage, refresh with rotation, revocation. Nothing here logs a secret."""
import asyncio
import json
import logging
import secrets
import time
from dataclasses import asdict, dataclass, field
from urllib.parse import urlencode
from weakref import WeakValueDictionary

import httpx
from cryptography.fernet import Fernet, InvalidToken
from pydantic import SecretStr

from ..config import AppKeys, Settings
from ..errors import ApiError
from ..security import digest
from ..storage import Repository

log = logging.getLogger("chroia")
API = "https://api.pinterest.com/v5"
AUTHORIZE = "https://www.pinterest.com/oauth/"
STATE_TTL = 600


def expired() -> ApiError:
    return ApiError(401, "pinterest_expired", "Your Pinterest connection has expired. Connect again to continue.")


def unavailable() -> ApiError:
    return ApiError(502, "pinterest_unavailable", "Pinterest is not responding right now. Try again in a moment.")


def basic(keys: AppKeys) -> httpx.BasicAuth:
    return httpx.BasicAuth(keys.client_id, keys.client_secret.get_secret_value())


@dataclass(repr=False)
class Tokens:
    access: str
    refresh: str | None
    expires_at: float
    scopes: list[str] = field(default_factory=list)


class OAuth:
    def __init__(self, settings: Settings, repo: Repository, fernet: Fernet, http: httpx.AsyncClient):
        self.settings, self.repo, self.fernet, self.http = settings, repo, fernet, http
        self._locks: WeakValueDictionary[str, asyncio.Lock] = WeakValueDictionary()
        self._app_file = settings.data_dir / "pinterest-app.sealed"

    def _lock(self, sid: str) -> asyncio.Lock:
        return self._locks.setdefault(sid, asyncio.Lock())

    def load_app(self) -> None:
        """At startup: the keys entered in the app, if any can be read."""
        keys = None
        try:
            saved = json.loads(self.fernet.decrypt(self._app_file.read_bytes()))
            keys = AppKeys(saved["client_id"], SecretStr(saved["client_secret"]))
        except FileNotFoundError:
            pass
        except (OSError, InvalidToken, ValueError, KeyError, TypeError):
            log.warning("The saved Pinterest app keys cannot be read and are ignored. Enter them again in CHROIA.")
        self.settings.use_saved_keys(keys)

    async def set_app(self, keys: AppKeys) -> None:
        """Checks the keys with Pinterest, then stores and uses them. Nothing changes when the check fails."""
        try:
            r = await self.http.post(f"{API}/oauth/token", auth=basic(keys),
                                     data={"grant_type": "client_credentials", "scope": "user_accounts:read"})
        except httpx.HTTPError:
            raise unavailable() from None
        if r.status_code == 401:
            raise ApiError(422, "pinterest_bad_app", "Pinterest does not recognise this app id and secret key. "
                                                     "Copy both again from your app's page at Pinterest.")
        # Any other 4xx means the keys are right but this grant is not open to the app, for example on trial access.
        if r.status_code == 429 or r.status_code // 100 not in (2, 4):
            raise unavailable()

        # No await from here on, so other requests see either the old app or the new one.
        sealed = self.fernet.encrypt(json.dumps(
            {"client_id": keys.client_id, "client_secret": keys.client_secret.get_secret_value()}).encode())
        draft = self._app_file.with_suffix(".tmp")
        draft.touch(0o600)
        draft.write_bytes(sealed)
        draft.replace(self._app_file)
        old = self.settings.pinterest_keys
        if not old or old.client_id != keys.client_id:
            self.repo.forget_pinterest()
        self.settings.use_saved_keys(keys)

    async def forget_app(self, sid: str) -> None:
        """Drops the saved keys and everyone's tokens, then revokes this session's tokens, best effort."""
        tokens, keys = self.load(sid), self.settings.pinterest_keys
        self._app_file.unlink(missing_ok=True)
        self.repo.forget_pinterest()
        self.settings.use_saved_keys(None)
        await self._revoke(tokens, keys)

    def load(self, sid: str) -> Tokens | None:
        sealed = self.repo.sealed_tokens(sid)
        if sealed is None:
            return None
        try:
            return Tokens(**json.loads(self.fernet.decrypt(sealed)))
        except (InvalidToken, ValueError, TypeError):  # the key changed: these can never be read again
            self.repo.set_sealed_tokens(sid, None)
            return None

    def _save(self, sid: str, tokens: Tokens) -> None:
        self.repo.set_sealed_tokens(sid, self.fernet.encrypt(json.dumps(asdict(tokens)).encode()))

    def authorize_url(self, sid: str, port: int | None = None) -> str:
        state = f"{secrets.token_urlsafe(32)}.{port or ''}"
        self.repo.add_state(sid, digest(state), STATE_TTL)
        scopes = "boards:read,pins:read,user_accounts:read"
        if self.settings.pinterest_secret_boards:
            scopes += ",boards:read_secret,pins:read_secret"
        return AUTHORIZE + "?" + urlencode({
            "client_id": self.settings.pinterest_keys.client_id, "redirect_uri": self.settings.pinterest_redirect_uri,
            "response_type": "code", "scope": scopes, "state": state})

    async def _token_call(self, form: dict, previous: Tokens | None = None) -> Tokens:
        keys = self.settings.pinterest_keys
        if not keys:
            raise expired()
        try:
            r = await self.http.post(f"{API}/oauth/token", data=form, auth=basic(keys))
        except httpx.HTTPError:
            raise unavailable() from None
        current = self.settings.pinterest_keys
        if not current or current.client_id != keys.client_id:  # the app was replaced meanwhile: its tokens are void
            raise expired()
        if r.status_code in (400, 401, 403):
            raise expired()
        try:
            r.raise_for_status()
            body = r.json()
            return Tokens(access=body["access_token"],
                          refresh=body.get("refresh_token") or (previous and previous.refresh),
                          expires_at=time.time() + float(body.get("expires_in") or 0),
                          scopes=[s for s in body["scope"].replace(",", " ").split()] if body.get("scope")
                          else previous.scopes if previous else [])
        except (httpx.HTTPError, KeyError, ValueError, TypeError, AttributeError):
            raise unavailable() from None

    async def exchange(self, sid: str, code: str) -> None:
        # Apps created before 25 September 2025 get a renewable token only when they ask; newer ones ignore the field.
        form = {"grant_type": "authorization_code", "code": code, "continuous_refresh": "true",
                "redirect_uri": self.settings.pinterest_redirect_uri}
        async with self._lock(sid):
            self._save(sid, await self._token_call(form))

    async def access_token(self, sid: str, rejected: str | None = None) -> str:
        """A usable access token. Pass the token Pinterest just rejected to force a refresh."""
        def usable(t: Tokens) -> bool:
            return t.access != rejected and t.expires_at > time.time() + 60

        tokens = self.load(sid)
        if tokens and usable(tokens):
            return tokens.access
        async with self._lock(sid):
            tokens = self.load(sid)  # another request may have refreshed, or disconnected, while we waited
            if tokens is None:
                raise expired() if rejected else ApiError(
                    401, "pinterest_not_connected", "Connect your Pinterest account to see your boards.")
            if usable(tokens):
                return tokens.access
            try:
                if not tokens.refresh:
                    raise expired()
                fresh = await self._token_call({"grant_type": "refresh_token", "refresh_token": tokens.refresh}, tokens)
            except ApiError as e:
                if e.code == "pinterest_expired":
                    newer = self.load(sid)  # another server process may have refreshed first, which voids our copy
                    if newer and newer.access != tokens.access:
                        return newer.access
                    self.repo.set_sealed_tokens(sid, None)
                raise
            self._save(sid, fresh)
            return fresh.access

    def forget(self, sid: str) -> None:
        self.repo.set_sealed_tokens(sid, None)

    async def disconnect(self, sid: str) -> None:
        async with self._lock(sid):
            tokens = self.load(sid)
            self.forget(sid)
        await self._revoke(tokens, self.settings.pinterest_keys)

    async def _revoke(self, tokens: Tokens | None, keys: AppKeys | None) -> None:
        if not tokens or not keys:
            return

        async def revoke(token: str | None) -> None:
            if token:
                try:
                    await self.http.post(f"{API}/oauth/token/revoke", data={"token": token}, auth=basic(keys), timeout=5)
                except httpx.HTTPError:
                    pass  # best effort: the local copy is already gone

        await asyncio.gather(revoke(tokens.access), revoke(tokens.refresh))
