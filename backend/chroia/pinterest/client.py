"""Read-only Pinterest client. Content lives in memory for the length of a request only."""
import asyncio
import re
import time
from urllib.parse import quote, urljoin, urlsplit

import httpx

from ..errors import ApiError, not_found
from .oauth import API, OAuth, expired, unavailable

MAX_PINS = 120
IMAGE_BYTES = 12 * 1024 * 1024
SIZES = ("600x", "400x300", "1200x")
POLITE_WAIT = 3.0


def allowed_image(url: str | None) -> bool:
    try:
        u = urlsplit(url or "")
        host = u.hostname or ""
        return (u.scheme == "https" and host.endswith(".pinimg.com") and u.port in (None, 443)
                and not u.username and not u.password)
    except ValueError:
        return False


def best_image(media: dict) -> dict | None:
    """Preferred rendition of a Pin. Carousels contribute their first usable image."""
    images = media.get("images") or {}
    for size in (*SIZES, *images):
        image = images.get(size)
        if isinstance(image, dict) and allowed_image(image.get("url")):
            return image
    for item in media.get("items") or []:
        if isinstance(item, dict) and (found := best_image(item)):
            return found
    cover = media.get("cover_image_url")
    return {"url": cover} if allowed_image(cover) else None


def _hex(value) -> str | None:
    return value.lower() if isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value) else None


def to_pin(raw: dict) -> dict:
    media = raw.get("media") or {}
    image = best_image(media) or {}
    return {"id": str(raw["id"]), "title": raw.get("title") or "", "description": raw.get("description") or "",
            "alt_text": raw.get("alt_text") or "", "image_url": image.get("url"),
            "image_width": image.get("width"), "image_height": image.get("height"),
            "dominant_color": _hex(raw.get("dominant_color")), "media_type": media.get("media_type") or "unknown",
            "board_id": raw.get("board_id"), "url": f"https://www.pinterest.com/pin/{quote(str(raw['id']))}/",
            "analysable": bool(image)}


def to_board(raw: dict) -> dict:
    media = raw.get("media") or {}
    cover = media.get("image_cover_url")
    owner = (raw.get("owner") or {}).get("username")
    name = raw.get("name") or "Untitled board"
    # shortcut: the API returns no board URL, so the slug is derived; link to the profile if slugs prove unreliable
    slug = quote(re.sub(r"[^\w]+", "-", name.lower()).strip("-"))
    return {"id": str(raw["id"]), "name": name, "description": raw.get("description") or "",
            "pin_count": raw.get("pin_count"), "privacy": raw.get("privacy") or "PUBLIC",
            "cover_url": cover if allowed_image(cover) else None,
            "thumbnail_urls": [u for u in media.get("pin_thumbnail_urls") or [] if allowed_image(u)],
            "url": f"https://www.pinterest.com/{quote(owner)}/{slug}/" if owner else "https://www.pinterest.com/"}


class Pinterest:
    def __init__(self, oauth: OAuth, http: httpx.AsyncClient):
        self.oauth, self.http = oauth, http
        self._usernames: dict[str, str | None] = {}

    async def _get(self, sid: str, path: str, **params) -> dict:
        params = {k: v for k, v in params.items() if v is not None}
        token, waited = await self.oauth.access_token(sid), False
        refreshed = False
        while True:
            try:
                r = await self.http.get(API + path, params=params, headers={"Authorization": f"Bearer {token}"})
            except httpx.HTTPError:
                raise unavailable() from None
            if r.status_code == 401:
                if refreshed:
                    self.oauth.forget(sid)
                    raise expired()
                token, refreshed = await self.oauth.access_token(sid, rejected=token), True
            elif r.status_code == 429:
                wait = _retry_after(r)
                if waited or wait is None or wait > POLITE_WAIT:
                    raise ApiError(429, "pinterest_rate_limited",
                                   "Pinterest is limiting requests right now. Wait a little and try again.",
                                   {"retry_after": wait})
                waited = True
                await asyncio.sleep(wait)
            elif r.status_code == 403 and "PINNER_DATA_ACCESS_DENIED" in r.text:
                raise ApiError(403, "pinterest_restricted",
                               "Pinterest has not approved this app to read personal accounts yet. "
                               "A business account works, or ask the operator to request access.")
            elif r.status_code == 404:
                raise not_found("board or Pin")
            elif r.status_code >= 400:
                raise unavailable()
            else:
                try:
                    return r.json()
                except ValueError:
                    raise unavailable() from None

    async def username(self, sid: str) -> str | None:
        if sid not in self._usernames:
            self._usernames[sid] = (await self._get(sid, "/user_account")).get("username")
        return self._usernames[sid]

    async def status(self, sid: str) -> dict:
        tokens = self.oauth.load(sid)
        name = None
        if tokens:
            try:
                name = await self.username(sid)
            except ApiError:
                tokens = self.oauth.load(sid)  # gone if Pinterest rejected them
        return {"mode": "live", "connected": tokens is not None, "username": name if tokens else None,
                "scopes": tokens.scopes if tokens else [], "reason": None}

    async def connect(self, sid: str, code: str) -> None:
        self._usernames.pop(sid, None)
        await self.oauth.exchange(sid, code)

    async def disconnect(self, sid: str) -> None:
        self._usernames.pop(sid, None)
        await self.oauth.disconnect(sid)

    async def boards(self, sid: str, bookmark: str | None, q: str | None) -> dict:
        page = await (self._get(sid, "/search/boards", query=q, bookmark=bookmark, page_size=50) if q
                      else self._get(sid, "/boards", bookmark=bookmark, page_size=50))
        return _page(page, to_board)

    async def board_pins(self, sid: str, board_id: str, bookmark: str | None, page_size: int = 50) -> dict:
        return _page(await self._get(sid, f"/boards/{board_id}/pins", bookmark=bookmark, page_size=page_size), to_pin)

    async def search_pins(self, sid: str, q: str, bookmark: str | None) -> dict:
        return _page(await self._get(sid, "/search/pins", query=q, bookmark=bookmark), to_pin)

    async def whole_board(self, sid: str, board_id: str) -> tuple[list[dict], int | None, bool]:
        """Up to MAX_PINS pins, how many the board holds (None when unknown), and whether some were left out."""
        pins, bookmark = [], None
        while True:
            page = await self.board_pins(sid, board_id, bookmark, 100)
            pins += page["items"]
            if page["bookmark"] in (None, bookmark):
                more = False
                break
            bookmark = page["bookmark"]
            if len(pins) >= MAX_PINS:
                more = True
                break
        truncated = more or len(pins) > MAX_PINS
        available = len(pins)
        if more:
            try:
                available = (await self._get(sid, f"/boards/{board_id}")).get("pin_count")
            except ApiError:
                available = None
        return pins[:MAX_PINS], available, truncated

    async def pins(self, sid: str, ids: list[str]) -> list[dict | None]:
        gate = asyncio.Semaphore(8)

        async def one(id: str) -> dict | None:
            async with gate:
                try:
                    return to_pin(await self._get(sid, f"/pins/{id}"))
                except ApiError as e:
                    if e.code == "not_found":
                        return None
                    raise

        return await asyncio.gather(*map(one, ids))

    async def images(self, pins: list[dict]) -> list[bytes | None]:
        gate = asyncio.Semaphore(8)

        async def one(pin: dict) -> bytes | None:
            async with gate:
                return await self.fetch_image(pin["image_url"]) if pin["image_url"] else None

        return await asyncio.gather(*map(one, pins))

    async def fetch_image(self, url: str) -> bytes | None:
        try:
            async with asyncio.timeout(15):
                for _ in range(3):
                    if not allowed_image(url):
                        return None
                    async with self.http.stream("GET", url, follow_redirects=False) as r:
                        if r.is_redirect:
                            url = urljoin(url, r.headers.get("location", ""))
                            continue
                        if r.status_code != 200:
                            return None
                        body = bytearray()
                        async for chunk in r.aiter_bytes():
                            body += chunk
                            if len(body) > IMAGE_BYTES:
                                return None
                        return bytes(body) or None
        except (httpx.HTTPError, httpx.InvalidURL, TimeoutError):
            pass
        return None


def _page(body: dict, convert) -> dict:
    return {"items": [convert(i) for i in body.get("items") or [] if i.get("id")], "bookmark": body.get("bookmark") or None}


def _retry_after(r: httpx.Response) -> float | None:
    try:
        value = float(r.headers["x-ratelimit-reset"])
    except (KeyError, ValueError):
        return None
    if value > 1e9:  # some deployments send an epoch instead of seconds remaining
        value -= time.time()
    return max(0.0, round(value, 1))
