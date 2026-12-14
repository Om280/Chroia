"""Builds the sample boards and home page pictures from The Met's CC0 open-access collection.

    .venv/Scripts/python scripts/build_samples.py [--cache DIR]

Writes backend/sample_inspiration (manifest + images), frontend/public/works and, with palettes measured by the Rust
engine, frontend/src/home/works.json. Only needed to change the selection: the results are part of the repository.
"""
import argparse, io, json, time
from pathlib import Path
from urllib.parse import quote

import chroia_engine as engine
import httpx
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
API = "https://collectionapi.metmuseum.org/public/collection/v1/objects"
TILES = [437379, 333990, 436947, 437881, 9317, 436819, 450428, 437654, 36937]  # the home page board panel
WORKS = [(436535, (0.5, 0.45)), (438822, (0.5, 0.5)), (10945, (0.5, 0.6)), (437853, (0.5, 0.62)),
         (45434, (0.4, 0.45)), (435809, (0.5, 0.6)), (437881, (0.5, 0.3)), (11417, (0.5, 0.45))]
TITLES = {45434: "The Great Wave"}  # the museum's own title runs to a paragraph
BOARDS = [
    ("harbour-light", "Harbour light", "Boats, bridges and weather over water.", [436947, 56906, 45294, 11122, 39799, 437853, 340871, 340869, 36937, 56683, 10945]),
    ("quiet-rooms", "Quiet rooms", "Interiors, lamplight and the things left on tables.", [437881, 437879, 459086, 437878, 437880, 10997, 343735, 437053]),
    ("cut-flowers", "Cut flowers", "Stems, vases and one very good hat.", [437379, 436528, 437381, 908466, 437382, 39664, 436819, 437378, 629928, 436292, 436294, 827660, 438822]),
    ("paris-evenings", "Paris, evenings", "Boulevards, posters and the circus.", [437310, 333990, 437835, 437654, 459241, 54197]),
    ("ornament", "Ornament", "Tiles, textiles and glass.", [337071, 9317, 451091, 450428, 451102, 453563, 448232, 448196, 466096, 453054, 15971, 9480]),
]
client = httpx.Client(headers={"User-Agent": "open-access-sample-fetcher"}, timeout=60)


def meta(i: int, cache: Path) -> dict:
    path = cache / f"{i}.json"
    if not path.exists():
        r = client.get(f"{API}/{i}"); r.raise_for_status()
        path.write_text(json.dumps(r.json()), "utf8"); time.sleep(0.1)
    data = json.loads(path.read_text("utf8"))
    assert data["isPublicDomain"], f"{i} is not public domain"
    return data


def image(url: str, path: Path) -> Image.Image:
    if not path.exists():
        r = client.get(quote(url, safe=":/")); r.raise_for_status(); path.write_bytes(r.content)
    return trim(Image.open(path).convert("RGB"))


def trim(im: Image.Image) -> Image.Image:
    """Cut the black photographic border some museum scans have: rows or columns that are almost entirely near-black."""
    g = im.convert("L"); w, h = g.size; px = g.load()
    dark = lambda pts: sum(px[p] < 26 for p in pts) > 0.97 * len(pts)
    col = lambda x: [(x, y) for y in range(0, h, max(1, h // 200))]
    row = lambda y: [(x, y) for x in range(0, w, max(1, w // 200))]
    l, r, t, b = 0, w, 0, h
    while l < w * 0.12 and dark(col(l)): l += 1
    while r > w * 0.88 and dark(col(r - 1)): r -= 1
    while t < h * 0.12 and dark(row(t)): t += 1
    while b > h * 0.88 and dark(row(b - 1)): b -= 1
    pad = 2 if (l, t, r, b) != (0, 0, w, h) else 0
    return im.crop((l + pad, t + pad, r - pad, b - pad))


def save(im: Image.Image, path: Path, side: int, quality: int) -> bytes:
    im = im.copy(); im.thumbnail((side, side), Image.LANCZOS)
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=quality, optimize=True, progressive=True)
    path.write_bytes(buf.getvalue())
    return buf.getvalue()


def main() -> None:
    ap = argparse.ArgumentParser(); ap.add_argument("--cache", type=Path, default=ROOT / ".toolchain" / "met")
    cache = ap.parse_args().cache; cache.mkdir(parents=True, exist_ok=True)
    out = ROOT / "backend" / "sample_inspiration"; out.mkdir(parents=True, exist_ok=True)
    boards = []
    for board_id, name, description, ids in BOARDS:
        pins = []
        for i in ids:
            m = meta(i, cache); im = image(m["primaryImageSmall"], cache / f"{i}.jpg")
            save(im, out / f"{i}.jpg", 900, 86)
            by = ", ".join(x for x in (m["artistDisplayName"] or m["culture"], m["objectDate"]) if x)
            pins.append({"id": f"met-{i}", "file": f"{i}.jpg", "title": m["title"], "description": by, "width": im.width, "height": im.height, "credit": "The Met, CC0", "source_url": m["objectURL"]})
        boards.append({"id": f"sample-{board_id}", "name": name, "description": description, "pins": pins})
    (out / "manifest.json").write_text(json.dumps({"boards": boards}, indent=1, ensure_ascii=False), "utf8")

    pub = ROOT / "frontend" / "public" / "works"; pub.mkdir(parents=True, exist_ok=True)
    works = []
    for i, focus in WORKS:
        m = meta(i, cache); im = image(m["primaryImage"], cache / f"{i}-full.jpg")
        mx, my = im.width // 50, im.height // 50  # drop the bare canvas edge
        im = im.crop((mx, my, im.width - mx, im.height - my))
        data = save(im, pub / f"{i}.jpg", 1920, 76); save(im, pub / f"{i}-s.jpg", 480, 80)
        analysis = engine.analyze_images([data])
        swatches = sorted(engine.compose(analysis["clusters"], 7, "true"), key=lambda s: engine.color_info(s["hex"])["oklch"][0])
        works.append({"id": str(i), "src": f"/works/{i}.jpg", "title": TITLES.get(i, m["title"]), "artist": m["artistDisplayName"], "date": m["objectDate"], "url": m["objectURL"], "focus": focus, "colors": [{"hex": s["hex"], "weight": round(s["weight"], 4)} for s in swatches]})
    for n, i in enumerate(TILES):
        save(image(meta(i, cache)["primaryImageSmall"], cache / f"{i}.jpg"), pub / f"tile-{n}.jpg", 420, 80)
    (ROOT / "frontend" / "src" / "home" / "works.json").write_text(json.dumps(works, indent=1, ensure_ascii=False), "utf8")
    print(sum(len(b["pins"]) for b in boards), "pins,", len(works), "works")


if __name__ == "__main__":
    main()
