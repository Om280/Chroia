import base64
import hashlib
import hmac
import ipaddress
import json
import logging
import secrets
from typing import Annotated
from urllib.parse import urlsplit

from cryptography.fernet import Fernet
from fastapi import Depends, Request, Response

from .config import Settings
from .errors import ApiError
from .storage import Repository

log = logging.getLogger("chroia")
COOKIE = "chroia_session"
SAFE = {"GET", "HEAD", "OPTIONS"}
MB = 1024 * 1024
IMAGE_LIMIT = 25 * MB


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def csrf_token(cookie: str) -> str:
    """Derived from the HttpOnly cookie, so only same-origin pages that can read GET /session know it."""
    return hmac.new(cookie.encode(), b"chroia-csrf", hashlib.sha256).hexdigest()


def get_repo(request: Request) -> Repository:
    return request.app.state.repo


Repo = Annotated[Repository, Depends(get_repo)]


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


Config = Annotated[Settings, Depends(get_settings)]


def current_session(request: Request, repo: Repo) -> str:
    """Session id (hash of the cookie). A reader without a session gets an id that owns nothing."""
    cookie = request.cookies.get(COOKIE, "")
    sid = digest(cookie) if cookie else ""
    known = bool(sid) and repo.session_exists(sid)
    if request.method not in SAFE:
        sent = request.headers.get("x-csrf-token", "")
        if not known or not hmac.compare_digest(sent.encode(), csrf_token(cookie).encode()):
            raise ApiError(403, "csrf_failed", "Your session has expired. Reload the page and try again.")
    return sid if known else ""


Session = Annotated[str, Depends(current_session)]


def ensure_session(request: Request, response: Response, repo: Repository, settings: Settings) -> tuple[str, str]:
    """Returns (session id, csrf token), creating the session on first contact."""
    cookie = request.cookies.get(COOKIE, "")
    if not cookie or not repo.session_exists(digest(cookie)):
        cookie = secrets.token_urlsafe(32)
        repo.create_session(digest(cookie))
    else:
        repo.touch_session(digest(cookie))
    response.set_cookie(COOKIE, cookie, max_age=365 * 86400, httponly=True, samesite="lax",
                        secure=settings.production, path="/")
    return digest(cookie), csrf_token(cookie)


def from_this_computer(request: Request) -> bool:
    """Loopback peers only. Forwarding headers never grant access: their presence means a proxy speaks for someone else."""
    if not request.client or "x-forwarded-for" in request.headers or "forwarded" in request.headers:
        return False
    try:
        ip = ipaddress.ip_address(request.client.host)
    except ValueError:
        return False
    return (getattr(ip, "ipv4_mapped", None) or ip).is_loopback


def make_fernet(settings: Settings) -> Fernet:
    if settings.secret_key:
        key = hashlib.sha256(settings.secret_key.get_secret_value().encode()).digest()
        return Fernet(base64.urlsafe_b64encode(key))
    path = settings.data_dir / "dev-secret.key"
    if not path.exists():
        path.write_bytes(Fernet.generate_key())
        path.chmod(0o600)
        log.warning("CHROIA_SECRET_KEY is not set: generated a development key in %s", path)
    return Fernet(path.read_bytes())


class Guard:
    """Host allowlist (DNS rebinding), request size limits and security headers, as plain ASGI."""

    def __init__(self, app, settings: Settings):
        self.app, self.settings = app, settings
        self.headers = {
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
            "referrer-policy": "strict-origin-when-cross-origin",
            "permissions-policy": "camera=(), microphone=(), geolocation=()",
            "cross-origin-opener-policy": "same-origin",
            "content-security-policy": "default-src 'self'; img-src 'self' data: blob: https://*.pinimg.com; "
                                       "style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; "
                                       "base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
        }
        if settings.production:
            self.headers["strict-transport-security"] = "max-age=31536000"

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope["path"]

        async def guarded_send(message):
            if message["type"] == "http.response.start":
                present = {k.lower() for k, _ in message["headers"]}
                extra = dict(self.headers)
                if path.startswith("/api"):
                    extra["cache-control"] = "no-store"
                message["headers"] = [*message["headers"], *(
                    (k.encode(), v.encode()) for k, v in extra.items() if k.encode() not in present)]
            await send(message)

        headers = {k.lower(): v.decode("latin-1") for k, v in scope["headers"]}
        host = headers.get(b"host", "").lower()
        host = host[: host.find("]") + 1] if host.startswith("[") else host.split(":")[0]
        if "*" not in self.settings.hosts and host not in self.settings.hosts:
            return await _refuse(guarded_send, ApiError(400, "invalid_host", "This address is not allowed to reach CHROIA."))

        upload = path == "/api/sources/image"
        limit = IMAGE_LIMIT + MB // 4 if upload else MB // 4
        error = ApiError(413, "file_too_large", "That image is larger than 25 MB. Export a smaller copy and try again.") \
            if upload else ApiError(413, "request_too_large", "That request is too large.")
        seen = 0

        async def limited_receive():
            nonlocal seen
            message = await receive()
            seen += len(message.get("body", b""))
            if seen > limit:
                # Discard a bounded amount so the browser gets the answer instead of a connection reset.
                while message.get("more_body") and seen < 4 * limit:
                    message = await receive()
                    seen += len(message.get("body", b""))
                raise error
            return message

        await self.app(scope, limited_receive, guarded_send)


async def _refuse(send, error: ApiError) -> None:
    await send({"type": "http.response.start", "status": error.status_code,
                "headers": [(b"content-type", b"application/json")]})
    await send({"type": "http.response.body", "body": json.dumps(error.body()).encode()})


class DropQueryStrings(logging.Filter):
    """OAuth codes and typed text travel in query strings; keep them out of the access log."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple) and len(record.args) >= 3:
            args = list(record.args)
            args[2] = urlsplit(str(args[2])).path
            record.args = tuple(args)
        return True
