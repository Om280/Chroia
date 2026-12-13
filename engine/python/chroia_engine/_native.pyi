"""Typed contract for the Rust engine. The engine knows nothing about HTTP, Pinterest or the UI.

All hex strings are lowercase "#rrggbb". L, C are OKLCH (0..1, 0..~0.4), h in degrees [0, 360).
Invalid input raises ValueError with a human-readable message; the engine never panics across FFI.
Every function releases the GIL while computing and is deterministic for a given seed.
"""
from typing import Literal, TypedDict

Interpretation = Literal["true", "spark", "undertone", "chiaroscuro", "composed"]
Scheme = Literal["complementary", "analogous", "triadic", "tetradic", "split", "monochromatic"]
Vision = Literal["protanopia", "deuteranopia", "tritanopia", "achromatopsia"]

class Cluster(TypedDict):
    hex: str
    l: float
    c: float
    h: float
    weight: float        # area share across the pooled sample, all clusters sum to 1
    salience: float      # 0..1, visual significance (chroma, contrast to surround, rarity)
    image_share: float   # fraction of readable images in which this colour is present (>= 1% of area)
    x: float             # representative pixel position 0..1 in image_index
    y: float
    image_index: int

class ImageInfo(TypedDict):
    ok: bool
    error: str | None
    width: int           # after EXIF orientation
    height: int
    fit: float           # 0..1 how typical of the collection's pooled colour this image is

class Family(TypedDict):
    name: str            # red, orange, yellow, green, teal, blue, purple, pink, brown, neutral
    weight: float

class Analysis(TypedDict):
    clusters: list[Cluster]      # sorted by weight desc
    images: list[ImageInfo]      # same order as input
    families: list[Family]       # sorted by weight desc
    lightness: float             # area-weighted mean
    chroma: float
    contrast: float              # spread between 5th and 95th lightness percentile
    temperature: float           # -1 cool .. +1 warm, chroma weighted
    cohesion: float              # 0..1, how much the images share one colour distribution (1 for single image)

class Swatch(TypedDict):
    hex: str
    weight: float                # prominence, palette sums to 1
    locked: bool

class ColorInfo(TypedDict):
    hex: str
    rgb: tuple[int, int, int]
    hsl: tuple[float, float, float]      # deg, %, %
    oklch: tuple[float, float, float]
    temperature: float

class HarmonyFit(TypedDict):
    scheme: str                  # best-matching scheme, or "neutral" when almost everything is achromatic
    score: float                 # 0..1
    deviation: float             # mean angular deviation in degrees
    anchors: list[float]         # ideal hue angles of the fitted template

class Pair(TypedDict):
    a: int
    b: int
    contrast: float              # WCAG 2.x ratio
    delta_e: float               # CIEDE2000

class PaletteReport(TypedDict):
    colors: list[ColorInfo]
    pairs: list[Pair]            # every i<j
    harmony: HarmonyFit
    temperature: float
    lightness_range: float
    mean_chroma: float
    balance: float               # 0..1
    balance_parts: dict[str, float]   # lightness_spread, hue_unity, chroma_control, distinctness (0..1 each)

class Shared(TypedDict):
    a: int
    b: int
    delta_e: float

class Comparison(TypedDict):
    similarity: float            # 0..1 from optimal transport over OKLab with weights
    distance: float
    shared: list[Shared]         # mutual nearest pairs with delta_e < 10
    only_a: list[int]
    only_b: list[int]

def analyze_images(images: list[bytes], max_clusters: int = 20, seed: int = 0) -> Analysis:
    """Decode (jpeg/png/webp/gif/bmp/tiff), orient, downsample, pool equal-sized samples per image and
    cluster ONCE in OKLab (k-means++, rayon). Unreadable images get ok=False; all unreadable -> ValueError."""

def thumbnail(image: bytes, max_side: int = 720) -> bytes:
    """Oriented JPEG thumbnail, metadata stripped."""

def compose(clusters: list[Cluster], count: int, interpretation: Interpretation, fidelity: float = 1.0,
            seed: int = 0, locked: list[tuple[int, str]] = ...) -> list[Swatch]:
    """Pick `count` (2..12) swatches. seed 0 = the canonical answer; other seeds explore alternatives that still
    come from the pool. fidelity 1 = actual cluster colours, 0 = strongly harmonised towards the nearest hue template.
    locked = (index, hex) kept verbatim at that index; others are chosen to complement and stay distinct from them."""

def color_info(hex: str) -> ColorInfo: ...
def oklch_to_hex(l: float, c: float, h: float) -> str:
    """sRGB gamut mapping by chroma reduction at constant L and h."""
def delta_e(a: str, b: str) -> float: ...
def contrast_ratio(a: str, b: str) -> float: ...
def harmony(base: str, scheme: Scheme, count: int = 5, seed: int = 0) -> list[str]:
    """Contains `base` verbatim."""
def fix_contrast(fg: str, bg: str, target: float) -> str | None:
    """Nearest colour to fg (smallest OKLab move, hue kept) reaching the target ratio on bg; None if impossible."""
def simulate_vision(hexes: list[str], vision: Vision, severity: float = 1.0) -> list[str]:
    """Machado et al. 2009 in linear RGB; achromatopsia via luminance."""
def analyze_palette(hexes: list[str], weights: list[float] | None = None) -> PaletteReport: ...
def compare_palettes(a: list[str], a_weights: list[float], b: list[str], b_weights: list[float]) -> Comparison: ...
