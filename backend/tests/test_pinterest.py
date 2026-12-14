import asyncio
import base64
import logging
import time
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
import respx
from conftest import Browser, picture
from pydantic import SecretStr

from chroia.config import AppKeys, Settings
from chroia.main import create_app
from chroia.pinterest.client import allowed_image, best_image
from chroia.pinterest.oauth import Tokens
from chroia.security import make_fernet

API = "https://api.pinterest.com/v5"
IMG = "https://i.pinimg.com"
SECRETS = ("acc-1", "ref-1", "acc-2", "ref-2", "app-secret", "the-code")


def tokens(n=1, **extra):
    return {"access_token": f"acc-{n}", "refresh_token": f"ref-{n}", "expires_in": 2592000, "refresh_token_expires_in": 5184000,
            "scope": "boards:read,pins:read,user_accounts:read", **extra}


def pin(id, size="600x", path=None, **extra):
    return {"id": str(id), "title": f"Title {id}", "media": {"media_type": "image", "images": {
        size: {"url": f"{IMG}/{path or id}.jpg", "width": 600, "height": 900}}}, "board_id": "77", **extra}


def code(r, status, name):
    assert r.status_code == status, r.text
    assert r.json()["error"]["code"] == name
    return r.json()["error"]


@pytest.fixture
def live(settings):
    return settings.model_copy(update={"pinterest_mode": "auto", "pinterest_client_id": "app-id", "pinterest_client_secret": SecretStr("app-secret")})


@pytest.fixture
def api():
    with respx.mock(assert_all_called=False) as mock:
        mock.get(f"{API}/user_account").respond(json={"username": "ada"})
        yield mock


@pytest.fixture
def browser(live, api):
    with Browser(create_app(live)) as c:
        yield c.open()


def begin(c):
    r = c.get("/api/pinterest/connect", follow_redirects=False)
    assert r.status_code == 302
    return {k: v[0] for k, v in parse_qs(urlsplit(r.headers["location"]).query).items()}


def finish(c, **params):
    r = c.get("/api/pinterest/callback", params=params, follow_redirects=False)
    assert r.status_code == 302
    return r.headers["location"].split("pinterest=")[1]


@pytest.fixture
def connected(browser, api):
    api.post(f"{API}/oauth/token").respond(json=tokens())
    assert finish(browser, state=begin(browser)["state"], code="the-code") == "connected"
    return browser


def sid(c):
    from chroia.security import digest
    return digest(c.cookies["chroia_session"])


def oauth(c):
    return c.app.state.pinterest.oauth


# OAuth

def test_connect_and_callback(browser, api):
    route = api.post(f"{API}/oauth/token").respond(json=tokens())
    q = begin(browser)
    assert q["client_id"] == "app-id" and q["scope"] == "boards:read,pins:read,user_accounts:read"
    assert q["redirect_uri"] == "http://localhost:8787/api/pinterest/callback" and q["response_type"] == "code"
    assert browser.get("/api/pinterest/status").json()["connected"] is False
    assert finish(browser, state=q["state"], code="the-code") == "connected"
    sent = route.calls[0].request
    assert sent.headers["authorization"].startswith("Basic ") and b"grant_type=authorization_code" in sent.content
    assert b"continuous_refresh=true" in sent.content
    s = browser.get("/api/pinterest/status").json()
    assert s == {"mode": "live", "connected": True, "username": "ada", "scopes": ["boards:read", "pins:read", "user_accounts:read"], "reason": None,
                 "setup": None, "redirect_uri": None}


@pytest.mark.parametrize("port", [5173, 8787])
def test_people_return_to_the_port_they_came_from(browser, api, port):
    api.post(f"{API}/oauth/token").respond(json=tokens())
    r = browser.get("/api/pinterest/connect", headers={"host": f"testserver:{port}"}, follow_redirects=False)
    state = parse_qs(urlsplit(r.headers["location"]).query)["state"][0]
    r = browser.get("/api/pinterest/callback", params={"state": state, "error": "access_denied"}, follow_redirects=False)
    assert r.headers["location"] == f"http://testserver:{port}/inspiration?pinterest=pinterest_denied"
    r = browser.get("/api/pinterest/callback", params={"state": "made-up.6666", "code": "x"}, follow_redirects=False)
    assert "6666" not in r.headers["location"], "a state we did not issue decides nothing"


def test_state_is_one_time_bound_and_short_lived(browser, api):
    route = api.post(f"{API}/oauth/token").respond(json=tokens())
    assert finish(browser, state="made-up", code="x") == "pinterest_expired"
    state = begin(browser)["state"]
    other = Browser(browser.app).open()
    assert finish(other, state=state, code="x") == "pinterest_expired", "another session cannot use it"
    assert finish(browser, state=state, code="the-code") == "connected"
    assert finish(browser, state=state, code="the-code") == "pinterest_expired", "replay"
    state = begin(browser)["state"]
    browser.app.state.repo._run("UPDATE oauth_states SET expires_at = ?", time.time() - 1)
    assert finish(browser, state=state, code="x") == "pinterest_expired"
    assert route.call_count == 1


def test_denied_consent(browser, api):
    state = begin(browser)["state"]
    assert finish(browser, state=state, error="access_denied") == "pinterest_denied"
    assert finish(browser, state=state, code="x") == "pinterest_expired", "denial also consumes the state"


def test_exchange_failure(browser, api):
    api.post(f"{API}/oauth/token").respond(503)
    assert finish(browser, state=begin(browser)["state"], code="x") == "pinterest_unavailable"
    assert browser.get("/api/pinterest/status").json()["connected"] is False


def test_tokens_are_encrypted_and_never_leak(connected, api, live, caplog):
    caplog.set_level(logging.DEBUG, logger="chroia")
    api.get(f"{API}/boards").respond(500, json={"message": "acc-1"})
    answers = [connected.get(p).text for p in ("/api/session", "/api/pinterest/status", "/api/pinterest/boards")]
    sealed = connected.app.state.repo.sealed_tokens(sid(connected))
    disk = b"".join(f.read_bytes() for f in live.data_dir.glob("chroia.db*"))
    for secret in SECRETS:
        assert not any(secret in a for a in answers) and secret not in caplog.text
        assert secret.encode() not in sealed and secret.encode() not in disk
    assert "acc-1" not in repr(oauth(connected).load(sid(connected)))
    assert "app-secret" not in repr(live)


# refresh and errors

def test_refresh_on_expiry_rotates_once_for_parallel_requests(connected, api):
    auth = oauth(connected)
    stale = auth.load(sid(connected))
    stale.expires_at = time.time() - 5
    auth._save(sid(connected), stale)
    route = api.post(f"{API}/oauth/token").respond(json=tokens(2))
    route.reset()

    async def race():
        auth._locks.clear()
        async with httpx.AsyncClient() as http:
            auth.http = http
            return await asyncio.gather(*(auth.access_token(sid(connected)) for _ in range(5)))

    assert asyncio.run(race()) == ["acc-2"] * 5 and route.call_count == 1
    assert b"grant_type=refresh_token&refresh_token=ref-1" in route.calls[0].request.content
    saved = auth.load(sid(connected))
    assert (saved.access, saved.refresh) == ("acc-2", "ref-2") and saved.scopes


def test_401_refreshes_and_retries_once(connected, api):
    api.post(f"{API}/oauth/token").respond(json=tokens(2, refresh_token=None))
    boards = api.get(f"{API}/boards").mock(side_effect=[httpx.Response(401), httpx.Response(200, json={"items": [], "bookmark": None})])
    assert connected.get("/api/pinterest/boards").json() == {"items": [], "bookmark": None}
    assert [c.request.headers["authorization"] for c in boards.calls] == ["Bearer acc-1", "Bearer acc-2"]
    assert oauth(connected).load(sid(connected)).refresh == "ref-1", "kept when Pinterest does not rotate it"
    api.get(f"{API}/boards").mock(return_value=httpx.Response(401))
    code(connected.get("/api/pinterest/boards"), 401, "pinterest_expired")
    assert connected.get("/api/pinterest/status").json()["connected"] is False
    code(connected.get("/api/pinterest/boards"), 401, "pinterest_not_connected")


def test_failed_refresh(connected, api):
    api.get(f"{API}/boards").respond(401)
    api.post(f"{API}/oauth/token").respond(503)
    code(connected.get("/api/pinterest/boards"), 502, "pinterest_unavailable")
    assert oauth(connected).load(sid(connected)), "an outage does not disconnect anyone"
    api.post(f"{API}/oauth/token").respond(400)
    code(connected.get("/api/pinterest/boards"), 401, "pinterest_expired")
    assert oauth(connected).load(sid(connected)) is None


def test_losing_a_refresh_race_to_another_server_keeps_the_connection(connected, api):
    auth, me = oauth(connected), sid(connected)

    def beaten(_):
        auth._save(me, Tokens("acc-9", "ref-9", time.time() + 3600))  # the other server was faster, which voids ref-1
        return httpx.Response(400)

    api.get(f"{API}/boards").mock(side_effect=[httpx.Response(401), httpx.Response(200, json={"items": [], "bookmark": None})])
    api.post(f"{API}/oauth/token").mock(side_effect=beaten)
    assert connected.get("/api/pinterest/boards").status_code == 200
    assert auth.load(me).access == "acc-9"


def test_rate_limit(connected, api):
    route = api.get(f"{API}/boards").mock(side_effect=[
        httpx.Response(429, headers={"x-ratelimit-reset": "0"}), httpx.Response(200, json={"items": []})])
    assert connected.get("/api/pinterest/boards").status_code == 200 and route.call_count == 2
    route.mock(side_effect=None, return_value=httpx.Response(429, headers={"x-ratelimit-reset": "1800"}))
    e = code(connected.get("/api/pinterest/boards"), 429, "pinterest_rate_limited")
    assert e["detail"] == {"retry_after": 1800.0} and route.call_count == 3, "no retry when the wait is long"
    route.mock(return_value=httpx.Response(429))
    assert code(connected.get("/api/pinterest/boards"), 429, "pinterest_rate_limited")["detail"] == {"retry_after": None}


def test_restricted_and_outage(connected, api):
    api.get(f"{API}/boards").respond(403, json={"code": 29, "message": "PINNER_DATA_ACCESS_DENIED"})
    code(connected.get("/api/pinterest/boards"), 403, "pinterest_restricted")
    api.get(f"{API}/boards").mock(side_effect=httpx.ConnectTimeout)
    code(connected.get("/api/pinterest/boards"), 502, "pinterest_unavailable")


def test_disconnect_wipes_even_when_revoke_fails(connected, api):
    revoke = api.post(f"{API}/oauth/token/revoke").mock(side_effect=[httpx.Response(403), httpx.ConnectError("x")])
    r = connected.post("/api/pinterest/disconnect")
    assert r.status_code == 200 and r.json()["connected"] is False and r.json()["username"] is None
    assert sorted(c.request.content for c in revoke.calls) == [b"token=acc-1", b"token=ref-1"]
    assert connected.app.state.repo.sealed_tokens(sid(connected)) is None


def test_not_connected_and_not_configured(browser, live):
    code(browser.get("/api/pinterest/boards"), 401, "pinterest_not_connected")
    for change in ({"pinterest_mode": "off"}, {"env": "production", "secret_key": None},
                   {"env": "production", "pinterest_client_id": None}):
        with Browser(create_app(live.model_copy(update=change)), base_url="https://testserver") as c:
            c.open()
            s = c.get("/api/pinterest/status").json()
            assert s["mode"] == "unavailable" and s["reason"] and not s["connected"]
            code(c.get("/api/pinterest/boards"), 503, "pinterest_not_configured")
            r = c.get("/api/pinterest/connect", follow_redirects=False)
            assert r.headers["location"] == "http://localhost:5173/inspiration?pinterest=pinterest_not_configured"


# content

def test_boards_and_pins(connected, api):
    board = {"id": "77", "name": "Quiet Harbours", "pin_count": 3, "privacy": "PUBLIC", "owner": {"username": "ada"},
             "media": {"image_cover_url": f"{IMG}/c.jpg", "pin_thumbnail_urls": [f"{IMG}/a.jpg", "http://evil.example/x.jpg"]}}
    boards = api.get(f"{API}/boards").respond(json={"items": [board], "bookmark": "next1"})
    page = connected.get("/api/pinterest/boards", params={"bookmark": "b0"}).json()
    assert page["bookmark"] == "next1" and boards.calls[0].request.url.params["bookmark"] == "b0"
    b = page["items"][0]
    assert b["url"] == "https://www.pinterest.com/ada/quiet-harbours/" and b["thumbnail_urls"] == [f"{IMG}/a.jpg"] and b["description"] == ""
    api.get(f"{API}/search/boards").respond(json={"items": []})
    assert connected.get("/api/pinterest/boards?q=sea").json()["items"] == []
    video = {"id": "2", "media": {"media_type": "video", "cover_image_url": f"{IMG}/v.jpg"}}
    carousel = {"id": "3", "media": {"media_type": "multiple_images", "items": [{"images": {}}, {"images": {"400x300": {"url": f"{IMG}/k.jpg"}}}]}}
    broken = {"id": "4", "media": {"media_type": "image", "images": {"600x": {"url": "https://evil.example/x.jpg"}}}}
    api.get(f"{API}/boards/77/pins").respond(json={"items": [pin(1), video, carousel, broken], "bookmark": None})
    pins = connected.get("/api/pinterest/boards/77/pins").json()["items"]
    assert [p["analysable"] for p in pins] == [True, True, True, False]
    assert [p["image_url"] for p in pins] == [f"{IMG}/1.jpg", f"{IMG}/v.jpg", f"{IMG}/k.jpg", None]
    assert pins[0]["url"] == "https://www.pinterest.com/pin/1/"
    api.get(f"{API}/search/pins").respond(json={"items": [pin(1)]})
    assert len(connected.get("/api/pinterest/pins/search?q=x").json()["items"]) == 1
    code(connected.get("/api/pinterest/boards/..%2Fuser/pins"), 404, "not_found")
    code(connected.get("/api/pinterest/boards/a.b/pins"), 422, "invalid_request")


def test_image_size_preference():
    def media(*sizes):
        return {"images": {s: {"url": f"{IMG}/{s}.jpg"} for s in sizes}}
    assert best_image(media("1200x", "400x300", "600x"))["url"] == f"{IMG}/600x.jpg"
    assert best_image(media("1200x", "400x300"))["url"] == f"{IMG}/400x300.jpg"
    assert best_image(media("1200x", "150x150"))["url"] == f"{IMG}/1200x.jpg"
    assert best_image(media("150x150"))["url"] == f"{IMG}/150x150.jpg" and best_image({}) is None


@pytest.mark.parametrize("url", ["http://i.pinimg.com/a.jpg", "https://pinimg.com.evil.com/a", "https://evilpinimg.com/a", "https://127.0.0.1/a",
                                 "https://i.pinimg.com@evil.com/a", "https://u:p@i.pinimg.com/a", "https://i.pinimg.com:8443/a",
                                 "file:///etc/passwd", "https://[::1/a", "", None])
def test_ssrf_hosts_rejected(url):
    assert not allowed_image(url)


def test_selected_pins_source(connected, api, live):
    api.get(f"{API}/pins/1").respond(json=pin(1))
    api.get(f"{API}/pins/2").respond(json=pin(2))
    api.get(f"{API}/pins/3").respond(json=pin(3))
    api.get(f"{API}/pins/4").respond(404)
    api.get(f"{API}/pins/5").respond(json=pin(5))
    api.get(f"{IMG}/1.jpg").respond(content=picture("#1d2b4f", "#d9a441"))
    api.get(f"{IMG}/2.jpg").respond(302, headers={"location": "https://169.254.169.254/latest"})
    api.get(f"{IMG}/3.jpg").respond(302, headers={"location": "/moved.jpg"})
    api.get(f"{IMG}/moved.jpg").respond(content=picture("#9caf94", "#f3e8cf"))
    api.get(f"{IMG}/5.jpg").respond(content=b"not an image")
    internal = api.get("https://169.254.169.254/latest").respond(content=b"secret")
    r = connected.post("/api/sources/pinterest", json={"pin_ids": ["1", "2", "3", "4", "5", "1"], "count": 4})
    assert r.status_code == 200, r.text
    s = r.json()
    assert not internal.called
    assert s["pinterest"] == {"board_id": None, "pin_ids": ["1", "3", "5"], "sample": False, "used": 2, "failed": 3, "available": 5, "truncated": False}
    assert [i["ok"] for i in s["analysis"]["images"]] == [True, True, False]
    assert s["thumb_url"] is None and s["title"] == "Pinterest selection, 2 Pins"
    calls = len(api.calls)
    again = connected.post(f"/api/sources/{s['id']}/compose", json={"count": 5, "fidelity": .5, "seed": 2})
    assert len(again.json()["takes"]) == 5 and len(api.calls) == calls, "recomposing needs no network"
    disk = b"".join(f.read_bytes() for f in live.data_dir.glob("chroia.db*"))
    assert b"Title 1" not in disk and b"pinimg" not in disk, "API content is not persisted"


def test_whole_board_pages_and_truncates(connected, api):
    image = picture("#1d2b4f", "#d9a441", size=(40, 30))
    api.get(url__startswith=IMG).respond(content=image)

    def page(request):
        start = int(request.url.params.get("bookmark", 0))
        return httpx.Response(200, json={"items": [pin(i) for i in range(start, start + 50)], "bookmark": str(start + 50) if start < 150 else None})

    api.get(f"{API}/boards/77/pins").mock(side_effect=page)
    api.get(f"{API}/boards/77").respond(json={"id": "77", "pin_count": 200})
    p = connected.post("/api/sources/pinterest", json={"board_id": "77"}).json()["pinterest"]
    assert (p["used"], p["failed"], p["available"], p["truncated"], len(p["pin_ids"])) == (120, 0, 200, True, 120)
    api.get(f"{API}/boards/88/pins").mock(side_effect=lambda r: httpx.Response(200, json={"items": [pin(1), pin(2)], "bookmark": None}))
    p = connected.post("/api/sources/pinterest", json={"board_id": "88"}).json()["pinterest"]
    assert (p["used"], p["available"], p["truncated"]) == (2, 2, False)


def test_no_readable_images(connected, api):
    api.get(f"{API}/pins/1").respond(json=pin(1))
    api.get(f"{IMG}/1.jpg").respond(404)
    code(connected.post("/api/sources/pinterest", json={"pin_ids": ["1"]}), 422, "pinterest_images_unavailable")
    api.get(f"{IMG}/1.jpg").respond(content=b"\xff\xd8\xff" + b"0" * (13 * 1024 * 1024))
    code(connected.post("/api/sources/pinterest", json={"pin_ids": ["1"]}), 422, "pinterest_images_unavailable")
    assert connected.get("/api/sources").json()["items"] == []
    code(connected.post("/api/sources/pinterest", json={}), 422, "invalid_request")


# sample mode

def test_sample_mode(client):
    s = client.get("/api/pinterest/status").json()
    assert s["mode"] == "sample" and s["connected"] is False and s["username"] is None and "sample" in s["reason"]
    boards = client.get("/api/pinterest/boards").json()["items"]
    assert [b["name"] for b in boards] == ["Harbour", "Empty"] and boards[0]["pin_count"] == 3
    assert [b["name"] for b in client.get("/api/pinterest/boards?q=boat").json()["items"]] == ["Harbour"]
    pins = client.get("/api/pinterest/boards/b1/pins").json()["items"]
    assert pins[0]["url"] == "https://example.org/0" and "Test credit" in pins[0]["description"]
    assert client.get(pins[0]["image_url"]).headers["content-type"] == "image/jpeg"
    for bad in ("secret.txt", "manifest.json", "..%2Fdata%2Fchroia.db", "nope.jpg"):
        assert client.get(f"/api/pinterest/sample/{bad}").status_code == 404
    assert len(client.get("/api/pinterest/pins/search?q=study 1").json()["items"]) == 1
    src = client.post("/api/sources/pinterest", json={"board_id": "b1"}).json()
    assert src["title"] == "Harbour" and src["pinterest"]["sample"] is True and src["pinterest"]["used"] == 3 and len(src["takes"]) == 5
    assert client.post("/api/sources/pinterest", json={"pin_ids": ["p0", "zz"]}).json()["pinterest"]["failed"] == 1
    code(client.post("/api/sources/pinterest", json={"board_id": "b2"}), 422, "pinterest_images_unavailable")
    assert client.post("/api/pinterest/disconnect").json()["mode"] == "sample"


def test_sample_folder_absent(settings, tmp_path):
    with Browser(create_app(settings.model_copy(update={"sample_dir": tmp_path / "none"}))) as c:
        assert c.open().get("/api/pinterest/boards").json() == {"items": [], "bookmark": None}


def test_development_key_is_generated_once(settings):
    s = settings.model_copy(update={"secret_key": None})
    keys = set()
    for _ in range(2):
        with Browser(create_app(s)):
            keys.add((s.data_dir / "dev-secret.key").read_bytes())
    assert len(keys) == 1


# setup in the app

LOCAL = ("127.0.0.1", 50000)
KEYS = {"client_id": "1234567", "client_secret": "pasted-secret"}
CALLBACK = "http://localhost:8787/api/pinterest/callback"


@pytest.fixture
def blank(settings):
    """Development without any Pinterest keys."""
    return settings.model_copy(update={"pinterest_mode": "auto"})


@pytest.fixture
def local(blank, api):
    with Browser(create_app(blank), client=LOCAL) as c:
        yield c.open()


@pytest.fixture
def token(api):
    return api.post(f"{API}/oauth/token").respond(json=tokens())


def state_of(c):
    s = c.get("/api/pinterest/status").json()
    assert c.get("/api/session").json()["pinterest"] == s
    return s["mode"], s["setup"], s["redirect_uri"]


def link(c):
    assert finish(c, state=begin(c)["state"], code="the-code") == "connected"


def basic(request):
    return base64.b64decode(request.headers["authorization"].removeprefix("Basic ")).decode()


def test_setup_then_connect_without_restart(local, api, token, blank, caplog):
    caplog.set_level(logging.DEBUG)
    assert state_of(local) == ("sample", "needed", CALLBACK)
    r = local.post("/api/pinterest/setup", json={"client_id": " 1234567\n", "client_secret": "\tpasted-secret "})
    assert r.status_code == 200, r.text
    assert r.json() == {"mode": "live", "connected": False, "username": None, "scopes": [], "reason": None,
                        "setup": "saved", "redirect_uri": CALLBACK}
    check = token.calls[0].request
    assert basic(check) == "1234567:pasted-secret" and check.content == b"grant_type=client_credentials&scope=user_accounts%3Aread"
    assert local.app.state.repo.sealed_tokens(sid(local)) is None, "the token from the check is discarded"
    assert begin(local)["client_id"] == "1234567"
    link(local)
    assert basic(token.calls[-1].request) == "1234567:pasted-secret"
    api.get(f"{API}/boards").respond(json={"items": [{"id": "77", "name": "Harbours"}]})
    boards = local.get("/api/pinterest/boards")
    assert boards.json()["items"][0]["name"] == "Harbours"
    answers = [r.text, boards.text, *(local.get(p).text for p in ("/api/session", "/api/pinterest/status", "/api/openapi.json"))]
    disk = b"".join(f.read_bytes() for f in blank.data_dir.rglob("*") if f.is_file())
    for secret in ("pasted-secret", "acc-1", base64.b64encode(b"1234567:pasted-secret").decode()):
        assert not any(secret in a for a in answers) and secret not in caplog.text and secret.encode() not in disk
        assert secret not in repr(blank) and secret not in repr(blank.pinterest_keys)


def test_saved_keys_survive_a_restart_and_the_environment_wins(local, token, blank, api):
    local.post("/api/pinterest/setup", json=KEYS)
    link(local)
    fresh = Settings(_env_file=None, **blank.model_dump())
    with Browser(create_app(fresh), client=LOCAL, cookies=local.cookies) as c:
        c.open()
        assert state_of(c) == ("live", "saved", CALLBACK) and c.info["pinterest"]["username"] == "ada"
    own = {"pinterest_client_id": "app-id", "pinterest_client_secret": SecretStr("app-secret")}
    for change, mode in ((own, "live"), ({"env": "production"}, "unavailable"), ({"pinterest_mode": "sample"}, "sample"),
                         ({"pinterest_mode": "live"}, "unavailable"), ({"pinterest_mode": "off"}, "unavailable")):
        calls = token.call_count
        with Browser(create_app(fresh.model_copy(update=change)), base_url="https://testserver", client=LOCAL) as c:
            c.open()
            assert state_of(c) == (mode, None, None), change
            code(c.post("/api/pinterest/setup", json=KEYS), 403, "pinterest_setup_closed")
            code(c.delete("/api/pinterest/setup"), 403, "pinterest_setup_closed")
            if change is own:
                assert begin(c)["client_id"] == "app-id"
        assert token.call_count == calls, "refused before Pinterest is asked"


def test_keys_pinterest_refuses(local, api, blank):
    api.post(f"{API}/oauth/token").respond(401, json={"code": 2, "message": "Authentication failed."})
    e = code(local.post("/api/pinterest/setup", json=KEYS), 422, "pinterest_bad_app")
    assert "pasted-secret" not in str(e)
    for failure in (httpx.Response(429), httpx.Response(503), httpx.Response(302), httpx.ConnectError("x"), httpx.ReadTimeout("x")):
        api.post(f"{API}/oauth/token").mock(side_effect=[failure])
        code(local.post("/api/pinterest/setup", json=KEYS), 502, "pinterest_unavailable")
    assert state_of(local)[:2] == ("sample", "needed") and not list(blank.data_dir.glob("pinterest-app*"))


@pytest.mark.parametrize("status", [400, 403])
def test_keys_without_that_grant_are_accepted(local, api, status):
    api.post(f"{API}/oauth/token").respond(status, json={"code": 1, "message": "grant not available"})
    assert local.post("/api/pinterest/setup", json=KEYS).json()["setup"] == "saved"


@pytest.mark.parametrize("peer, headers, allowed", [
    ("127.0.0.1", {}, True), ("127.8.9.1", {}, True), ("::1", {}, True), ("::ffff:127.0.0.1", {}, True),
    ("192.168.1.5", {}, False), ("::ffff:192.168.1.5", {}, False), ("testclient", {}, False), ("", {}, False),
    ("192.168.1.5", {"X-Forwarded-For": "127.0.0.1"}, False), ("127.0.0.1", {"X-Forwarded-For": "127.0.0.1"}, False),
    ("::1", {"Forwarded": "for=203.0.113.9"}, False)])
def test_setup_is_only_for_this_computer(blank, api, token, peer, headers, allowed):
    with Browser(create_app(blank), client=(peer, 50000)) as c:
        c.open()
        r = c.post("/api/pinterest/setup", json=KEYS, headers=headers)
        if allowed:
            assert r.status_code == 200 and c.delete("/api/pinterest/setup", headers=headers).status_code == 200
        else:
            code(r, 403, "pinterest_setup_closed")
            c.app.state.settings.use_saved_keys(AppKeys("1", SecretStr("saved-secret")))
            code(c.delete("/api/pinterest/setup", headers=headers), 403, "pinterest_setup_closed")
            assert not token.called


def test_setup_needs_csrf(local, token):
    for method in ("POST", "DELETE"):
        code(local.request(method, "/api/pinterest/setup", json=KEYS, headers={"X-CSRF-Token": ""}), 403, "csrf_failed")
    assert not token.called


@pytest.mark.parametrize("change", [
    {"client_id": ""}, {"client_id": "12:34"}, {"client_id": "12 34"}, {"client_id": "12\x0034"}, {"client_id": "9" * 65}, {"client_id": 1234567},
    {"client_secret": "short"}, {"client_secret": "hidden-value\r\nX: y"}, {"client_secret": "hidden-value" * 30},
    {"client_secret": ["hidden-value"]}, {"client_secret": "hidden-valu\u00e9"}, {"client_secret": None}])
def test_setup_refuses_odd_shapes_without_echoing_them(local, token, change, caplog):
    caplog.set_level(logging.DEBUG)
    r = local.post("/api/pinterest/setup", json={**KEYS, **change})
    e = code(r, 422, "invalid_request")
    assert "does not look like an app" in e["message"] and e["detail"][0]["field"] == next(iter(change))
    for text in ("pasted-secret", "hidden-valu", "12:34"):
        assert text not in r.text and text not in caplog.text
    assert not token.called


def test_replacing_keys_drops_connections_only_for_another_app(local, token):
    local.post("/api/pinterest/setup", json=KEYS)
    link(local)
    other = Browser(local.app, client=LOCAL).open()
    link(other)
    pending = begin(local)["state"]
    r = local.post("/api/pinterest/setup", json={**KEYS, "client_secret": "rotated-secret"})
    assert r.json()["connected"] is True, "same app, new secret"
    r = local.post("/api/pinterest/setup", json={**KEYS, "client_id": "7654321"})
    assert r.json()["connected"] is False and other.get("/api/pinterest/status").json()["connected"] is False
    assert finish(local, state=pending, code="the-code") == "pinterest_expired"
    assert begin(local)["client_id"] == "7654321"


def test_forgetting_the_keys(local, api, token, blank):
    code(local.delete("/api/pinterest/setup"), 403, "pinterest_setup_closed")
    local.post("/api/pinterest/setup", json=KEYS)
    link(local)
    other = Browser(local.app, client=LOCAL).open()
    link(other)
    begin(other)
    revoke = api.post(f"{API}/oauth/token/revoke").mock(side_effect=[httpx.Response(403), httpx.ConnectError("x")])
    r = local.delete("/api/pinterest/setup")
    assert r.status_code == 200 and (r.json()["mode"], r.json()["setup"], r.json()["connected"]) == ("sample", "needed", False)
    assert [basic(c.request) for c in revoke.calls] == ["1234567:pasted-secret"] * 2
    repo = local.app.state.repo
    assert not repo._all("SELECT * FROM pinterest_tokens") and not repo._all("SELECT * FROM oauth_states")
    assert not list(blank.data_dir.glob("pinterest-app*"))
    assert [b["name"] for b in local.get("/api/pinterest/boards").json()["items"]] == ["Harbour", "Empty"]


@pytest.mark.parametrize("content", [b"", b"garbage", b"[]", b"{}"])
def test_unreadable_saved_keys_are_ignored(blank, api, token, caplog, content):
    blank.data_dir.mkdir()
    sealed = make_fernet(blank).encrypt(content) if content in (b"[]", b"{}") else content
    (blank.data_dir / "pinterest-app.sealed").write_bytes(sealed)
    with Browser(create_app(blank), client=LOCAL) as c:
        assert state_of(c.open())[:2] == ("sample", "needed")
        assert "cannot be read" in caplog.text and "garbage" not in caplog.text
        assert c.post("/api/pinterest/setup", json=KEYS).json()["setup"] == "saved"


@pytest.mark.parametrize("replacement", [None, AppKeys("7654321", SecretStr("other-secret"))])
def test_late_answers_for_a_replaced_app_are_dropped(local, api, token, replacement):
    local.post("/api/pinterest/setup", json=KEYS)
    link(local)
    auth, settings = oauth(local), local.app.state.settings

    def swap(_):
        """The app changes while Pinterest is still answering."""
        local.app.state.repo.forget_pinterest()
        settings.use_saved_keys(replacement)
        return httpx.Response(200, json=tokens(2))

    state = begin(local)["state"]
    api.post(f"{API}/oauth/token").mock(side_effect=swap)
    assert finish(local, state=state, code="the-code") == "pinterest_expired"
    assert auth.load(sid(local)) is None

    settings.use_saved_keys(AppKeys(**KEYS | {"client_secret": SecretStr("pasted-secret")}))
    auth._save(sid(local), Tokens("acc-1", "ref-1", time.time() - 5))
    code(local.get("/api/pinterest/boards"), 401, "pinterest_expired")
    assert auth.load(sid(local)) is None
