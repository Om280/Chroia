"""Turns an image, a description or a set of Pins into a stored source with takes, and recomposes it later."""
import re
import secrets
import unicodedata
from pathlib import Path

from . import engine
from .config import Settings
from .errors import ApiError
from .pinterest.client import MAX_PINS, Pinterest
from .pinterest.sample import Sample
from .schemas import Color, ComposeIn, PinterestIn, Take, VibeIn
from .security import IMAGE_LIMIT
from .storage import Repository, now
from .vibe import generate, interpret, lexicon, llm

TITLES = {"true": "True to source", "spark": "The spark", "undertone": "Undertone", "chiaroscuro": "Light and shadow",
          "composed": "Composed"}


def public(source: dict) -> dict:
    """Stored source to the contract shape."""
    scene = source.get("scene")
    return {**{k: source.get(k) for k in ("id", "kind", "title", "created_at", "takes", "fidelity", "count", "analysis", "pinterest")},
            "thumb_url": f"/api/sources/{source['id']}/thumb" if source["thumb"] else None,
            "brief": scene["brief"] if scene else None}


# image and Pinterest takes

def image_takes(clusters: list[dict], count: int, fidelity: float, seed: int, locked: dict[int, str], many: bool,
                interpretations=engine.INTERPRETATIONS) -> list[Take]:
    takes = []
    for name in interpretations:
        swatches = engine.call(engine.native.compose, clusters, count, name, fidelity, seed, list(locked.items()))
        names = lexicon.name_colours([s["hex"] for s in swatches])
        colors = [Color(hex=s["hex"], name=n, weight=s["weight"], locked=i in locked)
                  for i, (s, n) in enumerate(zip(swatches, names))]
        takes.append(Take(id=f"{name}-{seed}", title=TITLES[name], interpretation=name,
                          rationale=_rationale(name, colors, clusters, many), colors=colors))
    return takes


def _rationale(name: str, colors: list[Color], clusters: list[dict], many: bool) -> str:
    """One sentence of measurements about where these colours came from."""
    where = "images" if many else "image"
    origin = [min(clusters, key=lambda c: engine.native.delta_e(c["hex"], color.hex)) for color in colors]
    unique = list({c["hex"]: c for c in origin}.values())
    lch = [engine.oklch(c.hex) for c in colors]
    label = [c.name.lower() for c in colors]
    ls = [round(x[0] * 100) for x in lch]
    top = max(range(len(colors)), key=lambda i: colors[i].weight)
    vivid = max(range(len(colors)), key=lambda i: lch[i][1])
    covered = sum(c["weight"] for c in unique)
    match name:
        case "true":
            return (f"These {len(colors)} colours stand for {covered:.0%} of the {where}, led by {label[top]} "
                    f"at {origin[top]['weight']:.0%} of the area.")
        case "spark":
            if lch[vivid][1] < .04:
                return (f"The {where} hold{'' if many else 's'} almost no colour, so {label[vivid]} at {lch[vivid][1]:.2f} chroma "
                        f"is the strongest note available.")
            return (f"Built around {label[vivid]}, which covers {origin[vivid]['weight']:.1%} of the {where} "
                    f"and has the strongest chroma here at {lch[vivid][1]:.2f}.")
        case "undertone":
            mean = sum(x[1] for x in lch) / len(lch)
            return (f"The quiet colours behind the subject: mean chroma is {mean:.2f}, "
                    f"against {max(c['c'] for c in clusters):.2f} at the {where}' loudest.".replace("image'", "image's"))
        case "chiaroscuro":
            dark, light = ls.index(min(ls)), ls.index(max(ls))
            return (f"Runs from {label[dark]} at lightness {ls[dark]} to {label[light]} at {ls[light]}, "
                    f"a contrast ratio of {engine.native.contrast_ratio(colors[dark].hex, colors[light].hex):.1f}:1.")
        case _:
            fit = engine.native.analyze_palette([c.hex for c in colors])["harmony"]
            if fit["scheme"] == "neutral":
                return f"Near-neutral throughout, so order comes from lightness steps between {min(ls)} and {max(ls)}."
            return (f"Arranged towards {'an' if fit['scheme'] == 'analogous' else 'a'} {fit['scheme']} scheme: hues sit {fit['deviation']:.0f}° from ideal on average, "
                    f"with lightness from {min(ls)} to {max(ls)}.")


def _sniff(data: bytes) -> str | None:
    """Reason this upload cannot be read, or None when the bytes look like a supported image."""
    if (data[:3] == b"\xff\xd8\xff" or data[:8] == b"\x89PNG\r\n\x1a\n" or data[:6] in (b"GIF87a", b"GIF89a")
            or (data[:4] == b"RIFF" and data[8:12] == b"WEBP") or data[:4] in (b"II*\0", b"MM\0*") or data[:2] == b"BM"):
        return None
    if data[4:8] == b"ftyp":
        if data[8:12] in (b"avif", b"avis"):
            return "AVIF images are not supported yet. Export it as JPEG, PNG or WebP."
        if data[8:12] in (b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"mif1", b"msf1"):
            return "This is a HEIC photo. Export it as JPEG, or set your iPhone camera to Most Compatible, then try again."
        return "That file is a video. Choose a still image instead."
    if b"<svg" in data[:4096].lower():
        return "SVG files hold instructions rather than pixels. Export it as PNG and try again."
    if not data:
        return "That file is empty."
    return "That file is not an image CHROIA can read. Use JPEG, PNG, WebP, GIF, BMP or TIFF."


def _title(filename: str | None) -> str:
    stem = re.split(r"[\\/]", filename or "")[-1].rsplit(".", 1)[0]
    clean = "".join(c if unicodedata.category(c)[0] != "C" else " " for c in stem)
    clean = " ".join(re.sub(r"[_<>\"]+", " ", clean).split())[:80].strip()
    return clean[:1].upper() + clean[1:] if clean else "Untitled image"


async def from_image(repo: Repository, settings: Settings, sid: str, data: bytes, filename: str | None,
                     count: int, fidelity: float) -> dict:
    if len(data) > IMAGE_LIMIT:
        raise ApiError(413, "file_too_large", "That image is larger than 25 MB. Export a smaller copy and try again.")
    if reason := _sniff(data):
        raise ApiError(415, "unsupported_image", reason)
    try:
        analysis = await engine.run(engine.native.analyze_images, [data])
        thumb = await engine.run(engine.native.thumbnail, data)
    except ValueError as e:
        raise ApiError(422, "unreadable_image", _friendly(str(e))) from None
    takes = await engine.run(image_takes, analysis["clusters"], count, fidelity, 0, {}, False)
    name = secrets.token_hex(16) + ".jpg"
    folder = thumbs(settings)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_bytes(thumb)
    return repo.add_source(sid, "image", _title(filename), {
        "takes": [t.model_dump() for t in takes], "fidelity": fidelity, "count": count, "analysis": analysis}, name)


def _friendly(reason: str) -> str:
    if "transparent" in reason:
        return "That image is completely transparent, so it has no colours to read. Try another one."
    if re.search(r"megapixel|too large|dimension|limit|pixels", reason, re.I):
        return "That image has too many pixels. The limit is 80 megapixels, so resize it and try again."
    return "That image looks damaged or incomplete. Open it in an editor, save a new copy and try again."


def thumbs(settings: Settings) -> Path:
    return settings.data_dir / "thumbs"


# vibe

async def from_vibe(repo: Repository, settings: Settings, sid: str, body: VibeIn) -> dict:
    scene = await engine.run(interpret.interpret, body.text)
    if body.use_llm and (brief := await llm.read_brief(body.text, settings)):
        scene = interpret.with_brief(scene, brief)
    takes = await engine.run(generate.generate, scene, body.count)
    words = " ".join("".join(c if unicodedata.category(c)[0] != "C" else " " for c in body.text).split())
    title = words if len(words) <= 72 else words[:72].rsplit(" ", 1)[0].rstrip(",.;:") + "…"
    title = title[:1].upper() + title[1:]
    data = {"takes": [t.model_dump() for t in takes], "fidelity": 1.0, "count": body.count, "scene": scene.model_dump()}
    if body.preview:
        return {"id": "preview", "kind": "vibe", "title": title, "created_at": now(), "thumb": None, **data}
    return repo.add_source(sid, "vibe", title, data)


# Pinterest

async def from_pinterest(repo: Repository, sid: str, pinterest: Pinterest | Sample, body: PinterestIn) -> dict:
    """Uses the chosen Pins, or the whole board when only a board is given."""
    if not body.pin_ids and not body.board_id:
        raise ApiError(422, "invalid_request", "Choose a board or at least one Pin.")
    sample = isinstance(pinterest, Sample)
    truncated, title = False, None
    if body.pin_ids:
        ids = list(dict.fromkeys(body.pin_ids))
        pins = pinterest.pins(ids) if sample else await pinterest.pins(sid, ids)
        available = len(ids)
    elif sample:
        title, pins = pinterest.board(body.board_id)
        available, truncated, pins = len(pins), len(pins) > MAX_PINS, pins[:MAX_PINS]
    else:
        pins, available, truncated = await pinterest.whole_board(sid, body.board_id)
    asked = len(pins)
    pins = [p for p in pins if p and p["analysable"]]
    images = [pinterest.image(p) for p in pins] if sample else await pinterest.images(pins)
    ready = [(p["id"], i) for p, i in zip(pins, images) if i]
    try:
        if not ready:
            raise ValueError
        analysis = await engine.run(engine.native.analyze_images, [i for _, i in ready])
    except ValueError:
        raise ApiError(422, "pinterest_images_unavailable",
                       "None of these Pins has an image that could be read. Choose other Pins and try again.") from None
    used = sum(i["ok"] for i in analysis["images"])
    takes = await engine.run(image_takes, analysis["clusters"], body.count, body.fidelity, 0, {}, used > 1)
    # Live titles come from the API and may not be stored, so the source gets a neutral one.
    title = title or f"{'Pinterest board' if not body.pin_ids else 'Pinterest selection'}, {used} {'Pin' if used == 1 else 'Pins'}"
    return repo.add_source(sid, "pinterest", title, {
        "takes": [t.model_dump() for t in takes], "fidelity": body.fidelity, "count": body.count, "analysis": analysis,
        "pinterest": {"board_id": body.board_id, "pin_ids": [i for i, _ in ready], "sample": sample, "used": used,
                      "failed": asked - used, "available": available, "truncated": truncated}})


# recomposing

def compose(repo: Repository, sid: str, source: dict, body: ComposeIn) -> list[Take]:
    locked = {x.index: x.hex for x in body.locked}
    if len(locked) != len(body.locked) or any(i >= body.count for i in locked):
        raise ApiError(422, "invalid_lock", "A locked colour is outside the palette. Unlock it or add more colours.")
    takes = takes_for(source, body.count, body.fidelity, body.seed, locked, body.interpretation)
    if not locked:
        kept = takes
        if body.interpretation:
            kept = [next((t.model_dump() for t in takes if t.interpretation == old["interpretation"]), old) for old in source["takes"]]
        else:
            kept = [t.model_dump() for t in takes]
        repo.update_source(sid, source["id"], {"takes": kept, "fidelity": body.fidelity, "count": body.count})
    return takes


def takes_for(source: dict, count: int, fidelity: float, seed: int, locked: dict[int, str], interpretation: str | None) -> list[Take]:
    if scene := source.get("scene"):
        takes = generate.generate(interpret.Scene.model_validate(scene), count, seed, fidelity, locked)
        chosen = [t for t in takes if interpretation in (None, t.interpretation)]
    else:
        names = [n for n in engine.INTERPRETATIONS if interpretation in (None, n)]
        clusters = source["analysis"]["clusters"]
        many = len(source["analysis"]["images"]) > 1
        chosen = image_takes(clusters, count, fidelity, seed, locked, many, names) if names else []
    if not chosen:
        raise ApiError(422, "invalid_interpretation", "That interpretation does not belong to this source.")
    return chosen
