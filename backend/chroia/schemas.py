"""Mirror of docs/CONTRACTS.md."""
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, SecretStr, StringConstraints

Hex = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$"), AfterValidator(str.lower)]
Id = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
Count = Annotated[int, Field(ge=2, le=12)]
Unit = Annotated[float, Field(ge=0, le=1)]
Seed = Annotated[int, Field(ge=0, le=2**32 - 1)]
Harmony = Literal["analogous", "complementary", "split", "triadic", "tetradic", "monochromatic", "free"]
Scheme = Literal["complementary", "analogous", "triadic", "tetradic", "split", "monochromatic"]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Color(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    hex: Hex
    name: Annotated[str, StringConstraints(max_length=80)] | None = None
    weight: Annotated[float, Field(ge=0, le=1000)] = 1.0
    locked: bool = False


Colors = Annotated[list[Color], Field(min_length=1, max_length=12)]


class Take(BaseModel):
    id: str
    title: str
    interpretation: str
    rationale: str
    colors: list[Color]


class Takes(BaseModel):
    takes: list[Take]


class BriefHue(BaseModel):
    center: float
    width: float
    weight: float
    label: str


class Matched(BaseModel):
    term: str
    effect: str


class VibeBrief(BaseModel):
    hues: list[BriefHue]
    saturation: tuple[float, float]
    brightness: tuple[float, float]
    temperature: float
    moods: list[str]
    harmony: Harmony
    contrast: Literal["soft", "medium", "strong"]
    matched: list[Matched]
    engine: Literal["lexicon", "llm"]
    confidence: float


class Cluster(BaseModel):
    hex: str
    l: float
    c: float
    h: float
    weight: float
    salience: float
    image_share: float
    x: float
    y: float
    image_index: int


class Family(BaseModel):
    name: str
    weight: float


class ImageInfo(BaseModel):
    ok: bool
    error: str | None
    width: int
    height: int
    fit: float


class Analysis(BaseModel):
    clusters: list[Cluster]
    families: list[Family]
    lightness: float
    chroma: float
    contrast: float
    temperature: float
    cohesion: float
    images: list[ImageInfo]


class PinterestUse(BaseModel):
    board_id: str | None
    pin_ids: list[str]
    sample: bool
    used: int
    failed: int
    available: int | None
    truncated: bool


class Source(BaseModel):
    id: str
    kind: Literal["image", "vibe", "pinterest"]
    title: str
    created_at: str
    thumb_url: str | None
    takes: list[Take]
    fidelity: float
    count: int
    analysis: Analysis | None
    brief: VibeBrief | None
    pinterest: PinterestUse | None


class SourcePage(BaseModel):
    items: list[Source]
    next: str | None


class VibeIn(Body):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=600)]
    count: Count = 6
    use_llm: bool = False
    preview: bool = False


class PinterestIn(Body):
    pin_ids: Annotated[list[Id], Field(min_length=1, max_length=120)] | None = None
    board_id: Id | None = None
    count: Count = 6
    fidelity: Unit = 1.0


class PinterestSetupIn(Body):
    """Printable ASCII without spaces, and no colon in the id, which HTTP Basic could not carry."""
    client_id: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[!-9;-~]{1,64}$")]
    client_secret: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[!-~]{8,256}$"), AfterValidator(SecretStr)]


class Locked(Body):
    index: Annotated[int, Field(ge=0, le=11)]
    hex: Hex


class ComposeIn(Body):
    count: Count = 6
    fidelity: Unit = 1.0
    seed: Seed = 0
    interpretation: Annotated[str, StringConstraints(max_length=40)] | None = None
    locked: Annotated[list[Locked], Field(max_length=12)] = []


class Preset(BaseModel):
    id: str
    label: str
    text: str
    group: str
    preview: list[str]


class ColorsIn(Body):
    colors: Colors


class RegenerateIn(ColorsIn):
    seed: Seed
    source_id: Id | None = None


class ColorsOut(BaseModel):
    colors: list[Color]


class HarmonyIn(Body):
    base: Hex
    scheme: Scheme
    count: Count = 5
    seed: Seed = 0


class HarmonyOut(BaseModel):
    colors: list[str]


class Side(Body):
    colors: Colors | None = None
    source_id: Id | None = None


class CompareIn(Body):
    a: Side
    b: Side


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Note = Annotated[str, StringConstraints(max_length=2000)]


class PaletteIn(Body):
    name: Name
    colors: Colors
    source_id: Id | None = None
    collection_id: Id | None = None
    note: Note = ""


class PalettePatch(Body):
    # Only collection_id may be null; the sentinel defaults are never read because routes use exclude_unset.
    name: Name = "-"
    colors: Colors = []
    note: Note = ""
    collection_id: Id | None = None


class SavedPalette(BaseModel):
    id: str
    name: str
    colors: list[Color]
    source_id: str | None
    source_kind: str | None
    source_title: str | None
    source_thumb_url: str | None
    collection_id: str | None
    note: str
    created_at: str
    updated_at: str


class CollectionIn(Body):
    name: Name


class Collection(BaseModel):
    id: str
    name: str
    palette_count: int
    created_at: str


class PinterestStatus(BaseModel):
    mode: Literal["live", "sample", "unavailable"]
    connected: bool
    username: str | None
    scopes: list[str]
    reason: str | None
    setup: Literal["needed", "saved"] | None
    redirect_uri: str | None


class Board(BaseModel):
    id: str
    name: str
    description: str
    pin_count: int | None
    privacy: str
    cover_url: str | None
    thumbnail_urls: list[str]
    url: str


class Pin(BaseModel):
    id: str
    title: str
    description: str
    alt_text: str
    image_url: str | None
    image_width: int | None
    image_height: int | None
    dominant_color: str | None
    media_type: str
    board_id: str | None
    url: str
    analysable: bool


class BoardPage(BaseModel):
    items: list[Board]
    bookmark: str | None


class PinPage(BaseModel):
    items: list[Pin]
    bookmark: str | None


class SessionOut(BaseModel):
    csrf_token: str
    llm_available: bool
    pinterest: PinterestStatus
    preferences: dict
