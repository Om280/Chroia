import io
import struct
import zlib

import anthropic
import chroia_engine as native
import pytest
from conftest import Browser, picture
from PIL import Image

from chroia.config import Settings
from chroia.main import create_app
from chroia.sources import _title
from chroia.vibe import llm


def error(r, status, code):
    assert r.status_code == status, r.text
    assert r.json()["error"]["code"] == code and r.json()["error"]["message"]
    return r.json()["error"]


def upload(client, data, name="photo.jpg", **form):
    return client.post("/api/sources/image", files={"file": (name, io.BytesIO(data))}, data=form)


def colors(*hexes, locked=()):
    return [{"hex": h, "weight": 1, "locked": i in locked} for i, h in enumerate(hexes)]


# session and hardening

def test_session_and_preferences(client, app):
    assert client.info["llm_available"] is False and client.info["preferences"] == {}
    assert client.put("/api/preferences", json={"theme": "dark", "n": 3, "on": True}).json() == {"theme": "dark", "n": 3, "on": True}
    assert client.get("/api/session").json()["preferences"]["theme"] == "dark"
    assert client.get("/api/session").json()["csrf_token"] == client.info["csrf_token"]
    error(client.put("/api/preferences", json={"x": "a" * 9000}), 413, "preferences_too_large")
    error(client.put("/api/preferences", json={"x": {"nested": 1}}), 422, "invalid_request")
    cookie = client.cookies["chroia_session"]
    assert app.state.repo._one("SELECT 1 FROM sessions WHERE id = ?", cookie) is None, "only the hash is stored"


def test_csrf(client):
    for token in (None, "wrong", "é"):
        headers = {"X-CSRF-Token": token.encode() if token else ""}
        error(client.post("/api/sources/vibe", json={"text": "navy"}, headers=headers), 403, "csrf_failed")


def test_no_session_reads_nothing(app, client):
    client.post("/api/sources/vibe", json={"text": "navy harbour"})
    fresh = Browser(app)
    assert fresh.get("/api/sources").json() == {"items": [], "next": None}
    assert fresh.get("/api/palettes").json() == [] and not fresh.cookies
    error(fresh.post("/api/collections", json={"name": "x"}), 403, "csrf_failed")


def test_headers_host_and_unknown_routes(client):
    r = client.get("/api/session")
    assert r.headers["x-content-type-options"] == "nosniff" and "default-src 'self'" in r.headers["content-security-policy"]
    assert r.headers["cache-control"] == "no-store" and "access-control-allow-origin" not in r.headers
    assert "httponly" in r.headers["set-cookie"].lower() and "samesite=lax" in r.headers["set-cookie"].lower()
    error(client.get("/api/session", headers={"host": "evil.example"}), 400, "invalid_host")
    error(client.get("/api/nope"), 404, "not_found")
    error(client.get("/"), 404, "not_found")
    error(client.post("/api/color/report", content=b"x" * 400_000, headers={"content-type": "application/json"}), 413, "request_too_large")


def test_spa_fallback(settings):
    settings.frontend_dist.mkdir()
    (settings.frontend_dist / "index.html").write_text("<title>CHROIA</title>")
    (settings.frontend_dist.parent / "private.txt").write_text("private")
    with Browser(create_app(settings)) as c:
        assert "CHROIA" in c.get("/library/anything").text and "CHROIA" in c.get("/").text
        error(c.get("/api/anything"), 404, "not_found")
        assert "private" not in c.get("/..%2fprivate.txt").text


def test_production_cookie_is_secure(settings):
    with Browser(create_app(settings.model_copy(update={"env": "production"}))) as c:
        r = c.get("/api/session")
        assert "secure" in r.headers["set-cookie"].lower() and "strict-transport-security" in r.headers
        error(c.get("/api/openapi.json"), 404, "not_found")


# images

def test_image_source(client):
    r = upload(client, picture("#1d2b4f", "#d9a441", "#f3e8cf"), "C:\\pics\\rainy_evening<b>.JPG", count=4)
    assert r.status_code == 200, r.text
    s = r.json()
    assert s["title"] == "Rainy evening b" and s["count"] == 4 and s["kind"] == "image"
    assert [t["interpretation"] for t in s["takes"]] == ["true", "spark", "undertone", "chiaroscuro", "composed"]
    assert all(len(t["colors"]) == 4 for t in s["takes"]) and s["brief"] is None and s["pinterest"] is None
    assert "scene" not in s and "thumb" not in s
    thumb = client.get(s["thumb_url"])
    assert thumb.headers["content-type"] == "image/jpeg" and thumb.content[:2] == b"\xff\xd8"
    assert client.delete(f"/api/sources/{s['id']}").status_code == 204
    error(client.get(s["thumb_url"]), 404, "not_found")
    error(client.get(f"/api/sources/{s['id']}"), 404, "not_found")


def test_titles_are_sanitised():
    assert _title("../../etc/rainy\x07_\u202eevening<b>.jpg") == "Rainy evening b"
    assert _title("") == _title(None) == _title(".jpg") == "Untitled image" and len(_title("a" * 500 + ".png")) == 80


@pytest.mark.parametrize("fmt", ["PNG", "WEBP", "GIF", "BMP", "TIFF"])
def test_other_formats(client, fmt):
    assert upload(client, picture("#1d2b4f", "#d9a441", fmt=fmt)).status_code == 200


def test_bad_uploads(client):
    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    bomb = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 20000, 20000, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"")) + chunk(b"IEND", b""))
    for data, status, code, word in [
        (b"\0\0\0\x18ftypheic" + b"\0" * 40, 415, "unsupported_image", "HEIC"),
        (b"<?xml version='1.0'?><svg></svg>", 415, "unsupported_image", "SVG"),
        (b"%PDF-1.7 hello", 415, "unsupported_image", "not an image"), (b"", 415, "unsupported_image", "empty"),
        (picture("#1d2b4f")[:300], 422, "unreadable_image", "damaged"), (bomb, 422, "unreadable_image", "80 megapixels"),
        (b"\xff\xd8\xff" + b"\0" * (25 * 1024 * 1024), 413, "file_too_large", "25 MB"),
        (b"\xff\xd8\xff" + b"\0" * (27 * 1024 * 1024), 413, "file_too_large", "25 MB")]:
        assert word in error(upload(client, data), status, code)["message"]
    clear = io.BytesIO()
    Image.new("RGBA", (40, 40), (0, 0, 0, 0)).save(clear, "PNG")
    assert "transparent" in error(upload(client, clear.getvalue()), 422, "unreadable_image")["message"]
    error(client.post("/api/sources/image", data={"count": 3}), 422, "invalid_request")
    error(upload(client, picture("#123456"), count=40), 422, "invalid_request")
    assert client.get("/api/sources").json()["items"] == []


# vibe, compose, history

def test_vibe_source_and_compose(client):
    s = client.post("/api/sources/vibe", json={"text": "deep navy with golden lights", "count": 5}).json()
    assert s["brief"]["engine"] == "lexicon" and s["brief"]["matched"][0]["term"] == "deep navy"
    assert s["title"] == "Deep navy with golden lights" and s["analysis"] is None and len(s["takes"]) == 5
    url = f"/api/sources/{s['id']}/compose"
    locked = [{"index": 2, "hex": "#FF00AA"}]
    takes = client.post(url, json={"count": 6, "fidelity": .4, "seed": 3, "locked": locked}).json()["takes"]
    assert all(t["colors"][2]["hex"] == "#ff00aa" and t["colors"][2]["locked"] and len(t["colors"]) == 6 for t in takes)
    assert client.get(f"/api/sources/{s['id']}").json()["takes"] == s["takes"], "locked compositions are not stored"
    new = client.post(url, json={"count": 7, "fidelity": 1, "seed": 4}).json()["takes"]
    stored = client.get(f"/api/sources/{s['id']}").json()
    assert stored["takes"] == new and stored["count"] == 7
    one = client.post(url, json={"count": 7, "fidelity": 1, "seed": 9, "interpretation": "quiet"}).json()["takes"]
    assert [t["interpretation"] for t in one] == ["quiet"]
    assert len(client.get(f"/api/sources/{s['id']}").json()["takes"]) == 5
    error(client.post(url, json={"count": 3, "fidelity": 1, "seed": 0, "locked": [{"index": 3, "hex": "#000000"}]}), 422, "invalid_lock")
    error(client.post(url, json={"count": 3, "fidelity": 1, "seed": 0, "interpretation": "spark"}), 422, "invalid_interpretation")
    error(client.post("/api/sources/vibe", json={"text": "  a "}), 422, "invalid_request")
    error(client.post("/api/sources/vibe", json={"text": "a" * 601}), 422, "invalid_request")


def test_vibe_preview_is_not_stored(client):
    body = {"text": "deep navy with golden lights", "count": 5}
    preview = client.post("/api/sources/vibe", json={**body, "preview": True}).json()
    assert preview["id"] == "preview" and client.get("/api/sources").json() == {"items": [], "next": None}
    error(client.get("/api/sources/preview"), 404, "not_found")
    stored = client.post("/api/sources/vibe", json=body).json()
    assert {**preview, "id": 0, "created_at": 0} == {**stored, "id": 0, "created_at": 0}


def test_image_compose_uses_stored_clusters(client):
    s = upload(client, picture("#1d2b4f", "#d9a441", "#f3e8cf", "#8a4636")).json()
    takes = client.post(f"/api/sources/{s['id']}/compose", json={
        "count": 5, "fidelity": 1, "seed": 0, "interpretation": "true", "locked": [{"index": 0, "hex": "#0a0b0c"}]}).json()["takes"]
    assert len(takes) == 1 and takes[0]["colors"][0]["hex"] == "#0a0b0c"
    out = client.post("/api/color/regenerate", json={"colors": colors("#0a0b0c", "#111111", "#222222", locked=[0]), "seed": 2, "source_id": s["id"]})
    assert out.json()["colors"][0] == {"hex": "#0a0b0c", "name": None, "weight": 1.0, "locked": True} and len(out.json()["colors"]) == 3


def test_history_pages(client):
    ids = [client.post("/api/sources/vibe", json={"text": f"navy number {i}", "count": 3}).json()["id"] for i in range(5)]
    seen, cursor = [], None
    while True:
        page = client.get("/api/sources", params={"limit": 2, **({"before": cursor} if cursor else {})}).json()
        seen += [x["id"] for x in page["items"]]
        cursor = page["next"]
        if cursor is None:
            break
    assert seen == ids[::-1]
    error(client.get("/api/sources?before=x"), 422, "invalid_request")


def test_session_isolation(client, stranger):
    s = upload(client, picture("#1d2b4f", "#d9a441")).json()
    c = client.post("/api/collections", json={"name": "Mine"}).json()
    p = client.post("/api/palettes", json={"name": "P", "colors": colors("#112233"), "source_id": s["id"]}).json()
    for method, path, body in [
        ("GET", f"/sources/{s['id']}", None), ("GET", f"/sources/{s['id']}/thumb", None), ("DELETE", f"/sources/{s['id']}", None),
        ("POST", f"/sources/{s['id']}/compose", {"count": 3, "fidelity": 1, "seed": 0}),
        ("PATCH", f"/palettes/{p['id']}", {"name": "x"}), ("DELETE", f"/palettes/{p['id']}", None),
        ("PATCH", f"/collections/{c['id']}", {"name": "x"}), ("DELETE", f"/collections/{c['id']}", None),
        ("POST", "/palettes", {"name": "x", "colors": colors("#112233"), "collection_id": c["id"]}),
        ("POST", "/palettes", {"name": "x", "colors": colors("#112233"), "source_id": s["id"]}),
        ("POST", "/color/regenerate", {"colors": colors("#112233"), "seed": 1, "source_id": s["id"]}),
        ("POST", "/color/compare", {"a": {"source_id": s["id"]}, "b": {"colors": colors("#112233")}})]:
        error(stranger.request(method, "/api" + path, json=body), 404, "not_found")
    assert stranger.get("/api/palettes").json() == [] and stranger.get("/api/collections").json() == []
    assert client.get("/api/palettes").json()[0]["name"] == "P"


# library

def test_palettes_and_collections(client):
    s = upload(client, picture("#1d2b4f", "#d9a441"), "quay.jpg").json()
    c = client.post("/api/collections", json={"name": " Harbour "}).json()
    assert c["name"] == "Harbour" and c["palette_count"] == 0
    full = [{"hex": "#1D2B4F", "name": "Navy", "weight": .7, "locked": True}, {"hex": "#d9a441", "name": None, "weight": .3, "locked": False}]
    p = client.post("/api/palettes", json={"name": "Quay", "colors": full, "source_id": s["id"], "collection_id": c["id"], "note": "50%_off"}).json()
    assert p["colors"] == [{**full[0], "hex": "#1d2b4f"}, full[1]]
    assert (p["source_kind"], p["source_title"], p["source_thumb_url"]) == ("image", "Quay", f"/api/sources/{s['id']}/thumb")
    client.post("/api/palettes", json={"name": "Other", "colors": colors("#ffffff")})
    assert [x["name"] for x in client.get("/api/palettes").json()] == ["Other", "Quay"]
    assert [x["name"] for x in client.get("/api/palettes", params={"collection_id": c["id"]}).json()] == ["Quay"]
    assert [x["name"] for x in client.get("/api/palettes", params={"q": "%_"}).json()] == ["Quay"]
    assert client.get("/api/collections").json()[0]["palette_count"] == 1
    assert client.patch(f"/api/collections/{c['id']}", json={"name": "Port"}).json()["name"] == "Port"
    q = client.patch(f"/api/palettes/{p['id']}", json={"name": "Quay 2", "note": ""}).json()
    assert q["name"] == "Quay 2" and q["colors"] == p["colors"] and q["collection_id"] == c["id"] and q["updated_at"] >= p["updated_at"]
    assert client.delete(f"/api/collections/{c['id']}").status_code == 204
    assert client.delete(f"/api/sources/{s['id']}").status_code == 204
    left = next(x for x in client.get("/api/palettes").json() if x["id"] == p["id"])
    assert left["collection_id"] is None and left["source_id"] is None and left["source_thumb_url"] is None and left["source_title"] == "Quay"
    assert client.patch(f"/api/palettes/{p['id']}", json={"collection_id": None}).status_code == 200
    error(client.patch(f"/api/palettes/{p['id']}", json={"colors": []}), 422, "invalid_request")
    assert client.delete(f"/api/palettes/{p['id']}").status_code == 204
    error(client.delete(f"/api/palettes/{p['id']}"), 404, "not_found")


# colour tools

def test_report_explains_with_real_numbers(client):
    r = client.post("/api/color/report", json={"colors": colors("#1d2b4f", "#d9a441", "#f3e8cf", "#586470")}).json()
    text = " ".join(w["title"] + w["body"] for w in r["why"])
    contrast = max(p["contrast"] for p in r["pairs"])
    assert f"{contrast:.1f}:1" in text and f"{r['lightness_range'] * 100:.0f}" in text and "—" not in text
    assert len(r["pairs"]) == 6 and r["colors"][0]["hex"] == "#1d2b4f"
    assert client.post("/api/color/report", json={"colors": colors("#1d2b4f")}).json()["suggestions"] == []


def test_report_gives_advice_that_fits_the_palette(client):
    def why(*hexes, weights):
        body = [{**c, "weight": w} for c, w in zip(colors(*hexes), weights)]
        return " ".join(w["title"] + " " + w["body"] for w in client.post("/api/color/report", json={"colors": body}).json()["why"])
    assert "33% of the area" in (text := why("#a1d3ad", "#daebf4", "#cdcfc9", "#677789", "#1a222a", "#9c678c", weights=(.33, .23, .17, .12, .09, .06)))
    assert "puce 6%, so puce works as the accent" in text and "enough for body text" in text
    assert "carries the pair and deep teal supports it" in why("#36856a", "#e1313f", "#08454c", weights=(.6, .3, .1))
    assert "similar areas, 50% and 50%" in why("#a1d3ad", "#9c678c", weights=(0, 0))
    faint = why("#8a8f94", "#9aa0a6", weights=(.5, .5))
    assert "too low for text" in faint and "pair" in faint and "For text, pair" not in faint
    assert why("#1d2b4f", weights=(1,))


def test_suggestions_are_true_and_respect_locks(client):
    weak = ("#8a8f94", "#9aa0a6", "#8c9196", "#b0a090", "#7f9a70")
    r = client.post("/api/color/report", json={"colors": colors(*weak, locked=[1])}).json()
    assert 1 <= len(r["suggestions"]) <= 5
    for s in r["suggestions"]:
        assert s["index"] != 1 and s["from"] == weak[s["index"]] and s["to"] != s["from"] and s["after"] > s["before"]
        others = [h for i, h in enumerate(weak) if i != s["index"]]
        if s["kind"] == "contrast":
            assert s["after"] >= 4.5 and any(abs(native.contrast_ratio(s["to"], h) - s["after"]) < .01 for h in others)
        if s["kind"] == "distinct":
            assert min(native.delta_e(s["to"], h) for h in others) >= 10
    locked = client.post("/api/color/report", json={"colors": colors(*weak, locked=range(5))}).json()
    assert locked["suggestions"] == []


def test_variations_keep_identity(client):
    base = ("#1d2b4f", "#d9a441", "#f3e8cf", "#8a4636")
    takes = client.post("/api/color/variations", json={"colors": colors(*base, locked=[1])}).json()["takes"]
    assert [t["title"] for t in takes] == ["Lighter", "Deeper", "Softer", "Brighter", "Warmer", "Cooler"]
    for t in takes:
        hexes = [c["hex"] for c in t["colors"]]
        assert hexes[1] == base[1] and tuple(hexes) != base and "1 locked colour" in t["rationale"]
        order = lambda hs: sorted(range(4), key=lambda i: native.color_info(hs[i])["oklch"][0])  # noqa: E731
        assert order(hexes) == order(base) or t["title"] in ("Lighter", "Deeper")
    warm, cool = ([native.color_info(c["hex"])["temperature"] for c in t["colors"]] for t in takes[4:])
    assert sum(warm) > sum(cool)


def test_regenerate_harmony_compare(client):
    body = {"colors": colors("#1d2b4f", "#d9a441", "#f3e8cf", "#8a4636", locked=[0, 2]), "seed": 5}
    out = client.post("/api/color/regenerate", json=body).json()["colors"]
    assert (out[0]["hex"], out[2]["hex"]) == ("#1d2b4f", "#f3e8cf") and out[1]["hex"] != "#d9a441"
    assert client.post("/api/color/regenerate", json=body).json()["colors"] == out
    assert client.post("/api/color/regenerate", json={**body, "seed": 6}).json()["colors"] != out
    for n in (1, 2, 12):
        assert len(client.post("/api/color/regenerate", json={"colors": colors(*["#445566"] * n), "seed": 1}).json()["colors"]) == n
    h = client.post("/api/color/harmony", json={"base": "#1D2B4F", "scheme": "split", "count": 5}).json()["colors"]
    assert "#1d2b4f" in h and len(h) == 5
    error(client.post("/api/color/harmony", json={"base": "navy", "scheme": "split", "count": 5}), 422, "invalid_request")
    s = client.post("/api/sources/vibe", json={"text": "navy and gold"}).json()
    c = client.post("/api/color/compare", json={"a": {"source_id": s["id"]}, "b": {"colors": colors("#c62f35", "#f6f4ef")}}).json()
    assert c["a"] == s["takes"][0]["colors"] and len(c["summary"]) >= 2 and f"{c['similarity']:.0%}" in c["summary"][0]
    same = client.post("/api/color/compare", json={"a": {"colors": colors("#c62f35")}, "b": {"colors": colors("#c62f35")}}).json()
    assert same["similarity"] > .99
    error(client.post("/api/color/compare", json={"a": {}, "b": {"colors": colors("#c62f35")}}), 422, "invalid_request")


def test_preset_route(client):
    assert len(client.get("/api/vibe/presets").json()) == 53


# the optional model

class FakeModel:
    """Stands in for the Anthropic client; records what would have been sent."""
    sent: dict = {}
    outcome: object = None

    def __init__(self, **kwargs):
        self.messages = self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        pass

    async def parse(self, **kwargs):
        FakeModel.sent = kwargs
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return type("R", (), {"stop_reason": "end_turn", "parsed_output": self.outcome})()


@pytest.fixture
def llm_client(settings, monkeypatch):
    monkeypatch.setattr(llm.anthropic, "AsyncAnthropic", FakeModel)
    with Browser(create_app(settings.model_copy(update={"anthropic_api_key": __import__("pydantic").SecretStr("sk-test")}))) as c:
        yield c.open()


def test_llm_brief_and_fallback(llm_client):
    assert llm_client.info["llm_available"] is True
    good = dict(hues=[dict(center=20, width=20, weight=1, label="ember")], chroma_min=.02, chroma_max=.15, lightness_min=.2, lightness_max=.95,
                temperature=.5, moods=["warm"], harmony="analogous", contrast="medium", matched=[dict(term="harbour", effect="cools")], confidence=.9)
    FakeModel.outcome = llm._Brief(**good)
    body = {"text": "navy harbour", "use_llm": True}
    s = llm_client.post("/api/sources/vibe", json=body).json()
    assert s["brief"]["engine"] == "llm" and s["takes"][0]["colors"]
    assert FakeModel.sent["model"] == "claude-haiku-5-5" and "navy harbour" in FakeModel.sent["messages"][0]["content"]
    assert llm_client.post("/api/sources/vibe", json={"text": "navy harbour"}).json()["brief"]["engine"] == "lexicon"
    bad = llm._Brief.model_construct(**{**good, "chroma_max": 7, "hues": [], "matched": [llm._Match(term="harbour", effect="cools")]})
    for outcome in (anthropic.AnthropicError("down"), TimeoutError(), None, bad):
        FakeModel.outcome = outcome
        assert llm_client.post("/api/sources/vibe", json=body).json()["brief"]["engine"] == "lexicon"


def test_llm_schema_is_accepted_by_the_sdk():
    from anthropic import transform_schema
    schema = transform_schema(llm._Brief)
    assert schema["additionalProperties"] is False and set(schema["required"]) == set(schema["properties"])


def test_env_file_names(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", " ")
    monkeypatch.setenv("CHROIA_PINTEREST_MODE", "off")
    s = Settings(_env_file=None)
    assert not s.llm_available and s.pinterest[0] == "unavailable"
