"""The FFI boundary: shapes match _native.pyi, bad input raises ValueError, the GIL is released."""
import ast
import io
import threading
import time
from pathlib import Path

import chroia_engine as e
import pytest
from PIL import Image

STUB = ast.parse((Path(e.__file__).parent / "_native.pyi").read_text("utf-8"))
SHAPES = {
    node.name: {f.target.id: ast.unparse(f.annotation) for f in node.body if isinstance(f, ast.AnnAssign)}
    for node in STUB.body
    if isinstance(node, ast.ClassDef)
}
TAKES = ["true", "spark", "undertone", "chiaroscuro", "composed"]


def check(value, kind: str):
    """Validates a value against a type expression from the stub."""
    if kind in SHAPES:
        assert type(value) is dict and value.keys() == SHAPES[kind].keys()
        for key, sub in SHAPES[kind].items():
            check(value[key], sub)
    elif kind.startswith("list["):
        assert type(value) is list
        for v in value:
            check(v, kind[5:-1])
    elif kind.startswith("tuple["):
        parts = kind[6:-1].split(", ")
        assert type(value) is tuple and len(value) == len(parts)
        for v, p in zip(value, parts):
            check(v, p)
    elif kind.startswith("dict[str, "):
        assert type(value) is dict
        for v in value.values():
            check(v, kind[10:-1])
    elif " | None" in kind:
        assert value is None or check(value, kind.removesuffix(" | None")) is None
    else:
        assert type(value) is {"str": str, "int": int, "float": float, "bool": bool}[kind]


def picture(size=(320, 240), fmt="PNG", **save) -> bytes:
    w, h = size
    im = Image.linear_gradient("L").resize(size)
    im = Image.merge("RGB", (im, im.transpose(Image.Transpose.ROTATE_180), Image.new("L", size, 90)))
    im.paste((230, 40, 30), (w // 2, h // 2, w // 2 + w // 10, h // 2 + h // 10))
    out = io.BytesIO()
    im.save(out, fmt, **save)
    return out.getvalue()


@pytest.fixture(scope="module")
def analysis():
    return e.analyze_images([picture(), b"not an image", picture((90, 200), "JPEG")])


def test_every_stub_function_exists():
    names = [n.name for n in STUB.body if isinstance(n, ast.FunctionDef)]
    assert len(names) == 12 and all(callable(getattr(e, n)) for n in names)


def test_analysis(analysis):
    check(analysis, "Analysis")
    assert [i["ok"] for i in analysis["images"]] == [True, False, True]
    assert analysis["images"][2]["width"] == 90
    assert sum(c["weight"] for c in analysis["clusters"]) == pytest.approx(1)
    assert len(e.analyze_images([picture()], max_clusters=4, seed=3)["clusters"]) <= 4


def test_compose(analysis):
    for take in TAKES:
        p = e.compose(analysis["clusters"], 5, take, fidelity=0.5, seed=2, locked=[(2, "#FF00AA")])
        check(p, "list[Swatch]")
        assert len(p) == 5 and p[2]["hex"] == "#ff00aa" and p[2]["locked"]
        assert sum(s["weight"] for s in p) == pytest.approx(1)
    assert e.compose(analysis["clusters"], 5, "true") == e.compose(analysis["clusters"], 5, "true", 1.0, 0, [])


def test_colour_functions():
    check(e.color_info("#c2410c"), "ColorInfo")
    assert e.color_info("#C2410C")["rgb"] == (194, 65, 12)
    assert e.oklch_to_hex(1.0, 0.0, 0.0) == "#ffffff"
    assert e.contrast_ratio("#000000", "#ffffff") == pytest.approx(21)
    assert e.delta_e("#123456", "#123456") == 0
    assert "#c2410c" in e.harmony("#c2410c", "triadic")
    assert e.fix_contrast("#000000", "#808080", 20) is None
    assert e.contrast_ratio(e.fix_contrast("#8899ff", "#ffffff", 4.5), "#ffffff") >= 4.5
    assert e.simulate_vision(["#ff0000", "#777777"], "achromatopsia")[1] == "#777777"


def test_palette_functions():
    hexes = ["#22303c", "#c97b4a", "#f4efe6"]
    report = e.analyze_palette(hexes)
    check(report, "PaletteReport")
    assert set(report["balance_parts"]) == {"lightness_spread", "hue_unity", "chroma_control", "distinctness"}
    check(e.analyze_palette(["#777777"], [1.0]), "PaletteReport")
    result = e.compare_palettes(hexes, [1, 1, 1], hexes[:2], [1, 1])
    check(result, "Comparison")
    assert result["only_a"] == [2] and len(result["shared"]) == 2


def test_thumbnail():
    exif = Image.Exif()
    exif[0x0112] = 6
    thumb = e.thumbnail(picture((800, 400), "JPEG", exif=exif), max_side=100)
    assert type(thumb) is bytes
    im = Image.open(io.BytesIO(thumb))
    assert im.format == "JPEG" and im.size == (50, 100) and not im.getexif()


@pytest.mark.parametrize(
    "call",
    [
        lambda: e.analyze_images([]),
        lambda: e.analyze_images([b"", b"junk"]),
        lambda: e.analyze_images([picture()[:200]]),
        lambda: e.analyze_images([picture()], max_clusters=-1),
        lambda: e.thumbnail(b"junk"),
        lambda: e.thumbnail(picture(), max_side=-5),
        lambda: e.compose([], 5, "true"),
        lambda: e.compose([{"hex": "#ffffff"}], 5, "true"),
        lambda: e.compose([{"hex": "#ffffff", "weight": 1.0, "salience": 0.1}], 5, "nope"),
        lambda: e.compose([{"hex": "#ffffff", "weight": 1.0, "salience": 0.1}], -1, "true"),
        lambda: e.compose([{"hex": "#ffffff", "weight": 1.0, "salience": 0.1}], 5, "true", locked=[(-1, "#000000")]),
        lambda: e.color_info("red"),
        lambda: e.oklch_to_hex(float("nan"), 0.1, 0),
        lambda: e.delta_e("#fff", "#ffffff"),
        lambda: e.contrast_ratio("", "#ffffff"),
        lambda: e.harmony("#ffffff", "square"),
        lambda: e.harmony("#ffffff", "split", count=99),
        lambda: e.fix_contrast("#ffffff", "#ffffff", float("inf")),
        lambda: e.simulate_vision(["#ffffff"], "protanopia", 2.0),
        lambda: e.simulate_vision(["#ffffff"], "x"),
        lambda: e.analyze_palette([]),
        lambda: e.analyze_palette(["#ffffff"], [-1.0]),
        lambda: e.compare_palettes(["#ffffff"], [1.0, 2.0], ["#ffffff"], [1.0]),
    ],
)
def test_invalid_input_is_a_value_error_with_a_message(call):
    with pytest.raises(ValueError, match=r"\w+ \w+"):
        call()


def test_gil_is_released():
    """Python code keeps running while the engine works in another thread."""
    data = picture((4000, 3000), "JPEG")
    done = threading.Event()
    results = []

    def work():
        results.append(e.analyze_images([data]))
        done.set()

    thread = threading.Thread(target=work)
    start, ticks = time.perf_counter(), 0
    thread.start()
    while not done.is_set():
        time.sleep(0.002)
        ticks += 1
    thread.join()
    # With the GIL held the loop above could wake only once or twice.
    assert ticks >= 5, f"{ticks} ticks in {time.perf_counter() - start:.3f}s"
    assert results == [e.analyze_images([data])]


def test_concurrent_calls_agree():
    data, results = picture((1200, 900), "JPEG"), []
    threads = [threading.Thread(target=lambda: results.append(e.analyze_images([data]))) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert len(results) == 8 and all(r == results[0] for r in results)
