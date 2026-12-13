import random
import subprocess
import sys
from itertools import combinations
from pathlib import Path

import chroia_engine as native
import pytest

from chroia.schemas import VibeBrief
from chroia.vibe import lexicon
from chroia.vibe.generate import generate
from chroia.vibe.interpret import _tokens, interpret, with_brief
from chroia.vibe.presets import ACCENTS, FEELINGS, SCENES, presets, surprise

LAVENDER = "A dreamy lavender sunset with muted pinks and soft purples"
RAIN = "A rainy evening in an old European city with deep navy, warm golden lights and nostalgic undertones"
SEVENTIES = "Retro 1970s palette with faded colours"
SCANDI = "Minimalist Scandinavian interior with warm neutrals"
CYBER = "Futuristic cyberpunk with electric blue and vivid magenta"
CANDLE = "An elegant dark theme inspired by midnight and candlelight"
GARDEN = "Botanical garden with earthy greens"
ALL = [LAVENDER, RAIN, SEVENTIES, SCANDI, CYBER, CANDLE, GARDEN]


def first(text, count=6):
    return [(*native.color_info(c.hex)["oklch"], c.weight) for c in generate(interpret(text), count)[0].colors]


def has(colors, h, l=(0, 1), c=(0, .4)):
    """Colours inside a hue arc and ranges, as (l, c, h, weight)."""
    return [x for x in colors if (x[2] - h[0]) % 360 <= (h[1] - h[0]) % 360 and l[0] <= x[0] <= l[1] and c[0] <= x[1] <= c[1]]


def anchor(scene, label):
    return next(a for a in scene.anchors if a.label == label and a.named)


def test_lexicon_is_broad_and_consistent():
    assert len(lexicon.COLOURS) >= 200
    for concept in lexicon.CONCEPTS.values():
        assert concept.anchors and all(lexicon.target(name) and role in "dmla" for name, role in concept.anchors)
    for alias, name in lexicon._ALIASES.items():
        assert name in lexicon.COLOURS or name in lexicon.CONCEPTS or name in lexicon.MODIFIERS, alias
    for word in "cyberpunk scandinavian cottagecore bauhaus brutalist vaporwave y2k 1920s 1990s".split() + [
            "art deco", "wabi sabi", "dark academia", "wabi-sabi".replace("-", " ")]:
        assert lexicon.lookup(word) in lexicon.CONCEPTS


@pytest.mark.parametrize("text", ALL + [p["text"] for p in presets()])
@pytest.mark.parametrize("count", [3, 6])
def test_every_take_has_structure(text, count):
    takes = generate(interpret(text), count)
    assert len(takes) == 5 and len({t.title for t in takes}) == 5
    assert len({tuple(c.hex for c in t.colors) for t in takes}) == 5
    for take in takes:
        lch = [native.color_info(c.hex)["oklch"] for c in take.colors]
        assert len(lch) == count and abs(sum(c.weight for c in take.colors) - 1) < .01
        if count == 6:
            assert max(x[0] for x in lch) - min(x[0] for x in lch) >= (.3 if take.interpretation == "soft" else .38), (take.title, lch)
            assert sum(x[1] > .13 for x in lch) <= 4
        assert min(native.delta_e(a.hex, b.hex) for a, b in combinations(take.colors, 2)) > 5, take
        assert "—" not in take.rationale and any(ch.isdigit() for ch in take.rationale)


def test_lavender_sunset():
    colors = first(LAVENDER)
    assert has(colors, (285, 315), l=(.65, .85), c=(.04, .12))
    assert has(colors, (340, 20), l=(.65, .9), c=(.02, .08)), "muted pink"
    assert has(colors, (290, 325), l=(.4, .72), c=(.06, .16)), "soft purple"


def test_rainy_city_has_dominant_navy_and_golden_accent():
    colors = first(RAIN)
    navy = has(colors, (250, 285), l=(.15, .34), c=(.04, .14))
    gold = has(colors, (60, 95), l=(.65, .85), c=(.1, .2))
    assert navy and gold
    assert navy[0][3] == max(x[3] for x in colors) and gold[0][3] < navy[0][3]


def test_seventies_is_warm_and_faded():
    colors = first(SEVENTIES)
    assert sum(20 < x[2] < 115 for x in colors) >= 4
    assert max(x[1] for x in colors) < .14
    assert interpret(SEVENTIES).brief.temperature > .2


def test_scandinavian_is_quiet_and_light():
    colors = first(SCANDI)
    assert max(x[1] for x in colors) < .08
    assert colors[0][0] > .8 and 30 < colors[0][2] < 110


def test_cyberpunk_is_loud_on_dark():
    colors = first(CYBER)
    assert has(colors, (250, 275), c=(.2, .4)) and has(colors, (335, 5), c=(.2, .4))
    assert min(x[0] for x in colors) < .25


def test_candlelight_is_dark_with_a_glow():
    colors = first(CANDLE)
    assert sum(x[0] < .35 for x in colors) >= 3
    assert has(colors, (55, 95), l=(.55, .9), c=(.09, .2))


def test_garden_is_mostly_green():
    colors = first(GARDEN)
    assert sum(x[3] for x in has(colors, (105, 175), c=(.015, .2))) > .55


@pytest.mark.parametrize("text,names", [
    ("navy, gold and cream", ["navy", "gold", "cream"]), ("teal kitchen with terracotta tiles", ["teal", "terracotta"]),
    ("olive, rust, blush and charcoal", ["olive", "rust", "blush", "charcoal"])])
def test_named_colours_appear_in_the_first_take(text, names):
    palette = generate(interpret(text), 5)[0].colors
    for name in names:
        assert min(native.delta_e(c.hex, lexicon.COLOURS[name]) for c in palette) < 4, name


def test_modifiers_bind_to_their_noun():
    scene = interpret("muted pinks and vivid teal")
    assert anchor(scene, "pink").c < lexicon.target("pink")[1] * .7
    assert anchor(scene, "teal").c > lexicon.target("teal")[1] * 1.2
    scene = interpret("deep navy and cream")
    assert anchor(scene, "cream").l > .9, "deep must not spread to cream"
    shared = interpret("muted pink and purple")
    assert anchor(shared, "purple").c < lexicon.target("purple")[1] * .7, "muted does spread"


def test_roles():
    scene = interpret("hints of gold on a black background")
    assert anchor(scene, "gold").role == "a" and anchor(scene, "black").role == "d"
    scene = interpret("sage walls with terracotta accents")
    assert anchor(scene, "sage").role == "d" and anchor(scene, "terracotta").role == "a"


@pytest.mark.parametrize("text,arc,chroma", [
    ("ocean without blue", (205, 290), .02), ("rainy city, no blue", (205, 290), .02),
    ("summer meadow without yellow or green", (112, 188), .025), ("autumn forest, avoid green", (112, 188), .025)])
def test_negation_removes_the_family_from_every_take(text, arc, chroma):
    scene = interpret(text)
    assert any(m.term.startswith("no ") for m in scene.brief.matched)
    for seed in (0, 1, 9):
        for take in generate(scene, 6, seed, .3):
            lch = [(*native.color_info(c.hex)["oklch"], 0) for c in take.colors]
            assert not has(lch, arc, c=(chroma, .4)), (take.title, take.colors)


def test_negation_stops_at_the_clause():
    scene = interpret("no red, but deep green and cream")
    assert {a.label for a in scene.anchors if a.named} == {"green", "cream"}


def test_negated_modifier_reverses_it():
    assert interpret("a garden, not too bright").brief.saturation[1] < interpret("a bright garden").brief.saturation[1]


def test_plurals_typos_and_phrases():
    terms = {m.term for m in interpret("lavendar fields, burgandy wines and turqoise").brief.matched}
    assert len(terms) >= 3
    assert interpret("sky blue").anchors[0].label == "sky blue"


def test_unknown_text_is_stable_and_honest():
    a, b = interpret("xqzzt blorp"), interpret("vrrk snaffle")
    assert a.brief.confidence < .15 and a.brief.matched == []
    assert generate(a, 5) == generate(interpret("xqzzt blorp"), 5) != generate(b, 5)


def test_deterministic_across_processes():
    code = (f"from chroia.vibe.interpret import interpret; from chroia.vibe.generate import generate;"
            f"print([c.hex for s in (0, 5) for t in generate(interpret({RAIN!r}), 6, s) for c in t.colors])")
    root = Path(__file__).parents[1]
    runs = {subprocess.run([sys.executable, "-c", code], cwd=root, capture_output=True, text=True, check=True,
                           env={**__import__("os").environ, "PYTHONHASHSEED": str(n)}).stdout for n in (1, 2)}
    assert len(runs) == 1


def test_locks_seeds_and_every_count():
    scene = interpret(RAIN)
    for count in range(2, 13):
        for take in generate(scene, count, 3, .5, {1: "#12ab34"}):
            assert len(take.colors) == count and take.colors[1].hex == "#12ab34"
            assert [c.locked for c in take.colors].count(True) == 1
    assert generate(scene, 6, 1) != generate(scene, 6, 2)
    assert [c.hex for c in generate(scene, 2, 0, 1, {0: "#111111", 1: "#eeeeee"})[0].colors] == ["#111111", "#eeeeee"]


def test_model_brief_keeps_typed_colours_and_exclusions():
    brief = VibeBrief(hues=[{"center": 30, "width": 20, "weight": .6, "label": "ember"}, {"center": 250, "width": 20, "weight": .4, "label": "sea"}],
                      saturation=(.02, .16), brightness=(.2, .95), temperature=.2, moods=["warm"], harmony="complementary",
                      contrast="strong", matched=[], engine="llm", confidence=.9)
    scene = with_brief(interpret("navy harbour, no red"), brief)
    assert scene.brief.engine == "llm"
    palette = generate(scene, 6)[0].colors
    assert min(native.delta_e(c.hex, lexicon.COLOURS["navy"]) for c in palette) < 4
    assert not has([(*native.color_info(c.hex)["oklch"], 0) for c in palette], (2, 42), l=(0, .68), c=(.05, .4))


def test_presets():
    items = presets()
    assert len(items) == 53 == len({p["id"] for p in items})
    assert list(dict.fromkeys(p["group"] for p in items)) == [
        "Feeling", "Atmosphere", "Place", "Flavour", "Contrast", "Era", "Interior", "Nature", "Digital"]
    assert all(len(p["preview"]) == 6 and interpret(p["text"]).brief.confidence > .6 for p in items)


def test_every_word_reaches_its_own_entry():
    """A word in two tables, or one that a suffix rule captures, would silently mean something else."""
    for word in [*lexicon.CONCEPTS, *lexicon.MODIFIERS, *lexicon.COLOURS]:
        assert [t.name for t in _tokens(word)] == [word]
    for alias, name in lexicon._ALIASES.items():
        assert [t.name for t in _tokens(alias)] == [name], alias


def test_added_colours_are_distinct():
    names = list(lexicon.COLOURS)
    added = names.index("basalt") + 1  # older names include deliberate synonyms such as sage and sage green
    for i in range(added, len(names)):
        for other in names[:i]:
            assert native.delta_e(lexicon.COLOURS[names[i]], lexicon.COLOURS[other]) > 2, (names[i], other)


def test_feelings_differ():
    def mean(word, k):
        return sum(x[k] * x[3] for x in first(word))

    looks = {c.name: generate(interpret(c.name), 6)[0].colors for c in lexicon.CONCEPTS.values() if c.group == "emotion"}
    assert len(looks) >= 70
    assert mean("euphoric", 1) > 4 * mean("grief", 1) and mean("euphoric", 0) > mean("grief", 0) + .15
    assert mean("chaotic", 1) > 2 * mean("austere", 1)
    assert mean("blissful", 0) > mean("fearful", 0) + .25
    assert interpret("grateful").brief.temperature > .2 > -.2 > interpret("aloof").brief.temperature

    def apart(a, b):
        return sum(x.weight * min(native.delta_e(x.hex, y.hex) for y in b) for x in a)

    for a, b in combinations(looks, 2):
        assert apart(looks[a], looks[b]) + apart(looks[b], looks[a]) > 10, (a, b)


def test_every_surprise_phrase_is_understood():
    phrases = [p for _, scenes, lights in SCENES for p in (*scenes, *lights)]
    phrases += [f for row in FEELINGS.values() for f in row] + [w for pair in ACCENTS.items() for words in pair for w in words]
    for phrase in phrases:
        assert not [t.text for t in _tokens(phrase) if t.kind == "word" and t.text not in lexicon.STOP], phrase
    for row in FEELINGS.values():
        assert len({lexicon.lookup(f) for f in row}) == len(row)


def test_surprises_compose():
    rng = random.Random(4)
    texts = [surprise(rng) for _ in range(60)]
    assert len(set(texts)) == 60
    for text in texts:
        scene = interpret(text)
        assert text[0].isupper() and scene.brief.confidence > .6 and any(a.named and a.role == "a" for a in scene.anchors), text
        takes = generate(scene, 6)
        assert len({tuple(c.hex for c in t.colors) for t in takes}) == 5
        assert all(native.delta_e(a.hex, b.hex) > 4 for t in takes for a, b in combinations(t.colors, 2)), text


def test_surprise_route(client):
    body = client.get("/api/vibe/surprise").json()
    assert body.keys() == {"text"} and 3 <= len(body["text"]) <= 600


def test_every_colour_gets_its_nearest_name():
    from chroia import engine
    from chroia.vibe import lexicon
    for hex in ("#000000", "#ffffff", "#0000ff", "#ff00ff", "#00ff00", "#ffff00", "#25026f", "#b0ffa5", "#808080"):
        best = min(engine.native.delta_e(hex, c) for c in lexicon.COLOURS.values())
        name = lexicon.name_colours([hex])[0].lower()
        assert engine.native.delta_e(hex, lexicon.COLOURS[name]) == best
    assert len(set(lexicon.name_colours(["#000000"] * 12))) == 12


def test_shared_colour_names_match_the_lexicon():
    """The frontend reads this file, so one colour has one name everywhere."""
    import json
    from pathlib import Path

    from chroia.vibe.lexicon import COLOURS, name_colours

    shared = json.loads((Path(__file__).parents[2] / "shared" / "color-names.json").read_text("utf8"))
    assert shared["names"] == {name.capitalize(): hex for name, hex in COLOURS.items()}, "run scripts/build_names.py"
    assert all(name_colours(case["hexes"]) == case["names"] for case in shared["cases"])
