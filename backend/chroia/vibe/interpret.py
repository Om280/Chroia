"""Words to a colour brief: scoping of modifiers, roles ("lights", "walls") and negation over the lexicon."""
import cmath
import hashlib
import math
import re
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel

from .. import engine
from ..schemas import BriefHue, Matched, VibeBrief
from . import lexicon as lex

Role = Literal["d", "m", "l", "a"]
OKLCH = tuple[float, float, float]
ROLE_TEXT = {"d": "leads the palette", "m": "supports", "l": "sets the light end", "a": "is held back as an accent"}
BASE_WEIGHT = {"d": .5, "m": .4, "l": .42, "a": .45}
GROUP_WEIGHT = {"emotion": .6, "weather": .8, "time": .85, "light": .72}


class Anchor(BaseModel):
    l: float
    c: float
    h: float
    weight: float
    role: Role
    label: str
    named: bool = False


class Exclusion(BaseModel):
    hue: tuple[float, float] | None  # arc from start up to end; None means a neutral band
    l: tuple[float, float] = (0, 1)
    c: tuple[float, float] = (0, 1)

    def hits(self, l: float, c: float, h: float) -> bool:
        if not (self.l[0] <= l <= self.l[1] and self.c[0] <= c <= self.c[1]):
            return False
        return self.hue is None or (h - self.hue[0]) % 360 <= (self.hue[1] - self.hue[0]) % 360


class Scene(BaseModel):
    """The public brief plus what the generator needs to honour the wording exactly."""
    anchors: list[Anchor]
    excluded: list[Exclusion]
    brief: VibeBrief
    key: str

    def allows(self, l: float, c: float, h: float) -> bool:
        return not any(x.hits(l, c, h) for x in self.excluded)


# Basic colour words cover a family; specific shades only their own neighbourhood.
_FAMILIES = {
    "red": Exclusion(hue=(2, 42), l=(0, .68), c=(.045, 1)), "orange": Exclusion(hue=(42, 74), l=(.5, 1), c=(.09, 1)),
    "yellow": Exclusion(hue=(76, 116), l=(.55, 1), c=(.06, 1)), "green": Exclusion(hue=(112, 188), c=(.018, 1)),
    "teal": Exclusion(hue=(170, 222), c=(.018, 1)), "blue": Exclusion(hue=(205, 290), c=(.012, 1)),
    "purple": Exclusion(hue=(284, 340), c=(.018, 1)), "pink": Exclusion(hue=(335, 32), l=(.6, 1), c=(.03, 1)),
    "brown": Exclusion(hue=(25, 90), l=(0, .62), c=(.03, .14)),
    "black": Exclusion(hue=None, l=(0, .27), c=(0, .06)), "white": Exclusion(hue=None, l=(.93, 1), c=(0, .06)),
    "grey": Exclusion(hue=None, l=(.27, .9), c=(0, .022)),
}


def _exclusion(name: str) -> Exclusion:
    if name in _FAMILIES:
        return _FAMILIES[name]
    l, c, h = lex.target(name)
    if c < .035:
        return Exclusion(hue=None, l=(l - .14, l + .14), c=(0, .045))
    return Exclusion(hue=((h - 24) % 360, (h + 24) % 360), l=(l - .24, l + .24), c=(.02, 1))


def turn(a: float, b: float) -> float:
    """Signed shortest way from hue a to hue b."""
    return (b - a + 180) % 360 - 180


def lean(l: float, c: float, h: float, warmth: float) -> OKLCH:
    goal = 65 if warmth > 0 else 250
    if c < .03:  # tint greys in proportion, so a hint of warmth does not turn wet slate brown
        tinted = cmath.rect(c, math.radians(h)) + cmath.rect(.022 * abs(warmth), math.radians(goal))
        return l, abs(tinted), math.degrees(cmath.phase(tinted)) % 360
    way = turn(h, goal)
    if abs(way) > 130:  # turning a far hue this way would make it a different colour, not a warmer one
        return l, c * (1 - .1 * abs(warmth)), h
    limit = 18 * abs(warmth)
    return l, c, (h + max(-limit, min(limit, way))) % 360


def modify(color: OKLCH, name: str, strength: float = 1) -> OKLCH:
    chroma, light, warmth, floor, _ = lex.MODIFIERS[name]
    l, c, h = color
    light *= strength
    if light > 0:
        l += max(0, .95 - l) * light
    else:
        l *= 1 + light * (.3 if l < .35 else 1)  # "deep navy" is still navy, not black
    c2 = c * (1 + (chroma - 1) * strength)
    if floor and c > .025:
        c2 = max(c2, floor * strength)
    return lean(l, c2, h, warmth * strength) if warmth else (l, c2, h)


@dataclass
class _Token:
    kind: str  # colour concept modifier accent ground generic neg sep word
    name: str
    text: str


@dataclass(eq=False)
class _Noun:
    kind: str
    name: str
    text: str
    mods: list[str] = field(default_factory=list)
    role: str | None = None
    at: int = 0
    plural: bool = False


def _kind(name: str | None) -> str:
    for kind, words in (("modifier", lex.MODIFIERS), ("colour", lex.COLOURS), ("concept", lex.CONCEPTS),
                        ("accent", lex.ACCENT), ("ground", lex.GROUND), ("generic", lex.GENERIC)):
        if name in words:
            return kind
    return "word"


def _tokens(text: str) -> list[_Token]:
    text = re.sub(r"['’]s\b|['’]", "", text.lower()).replace("-", " ").replace("gray", "grey")
    raw = re.findall(r"[^\W_]+|[,.;:!?\n/]", text)
    out, i = [], 0
    while i < len(raw):
        if not raw[i][0].isalnum():
            out.append(_Token("sep", "," if raw[i] in ",/" else ".", raw[i]))
            i += 1
            continue
        for size in (4, 3, 2, 1):  # longest phrase wins: "old european city" before "city"
            phrase = raw[i:i + size]
            if len(phrase) < size or not all(p[0].isalnum() for p in phrase):
                continue
            joined = " ".join(phrase)
            if size == 1 and joined in lex.NEGATORS:
                out.append(_Token("neg", joined, joined))
                break
            name = None if size == 1 and joined in lex.STOP else lex.lookup(joined)
            if name is None and size > 1:
                continue
            out.append(_Token(_kind(name), name or joined, joined))
            break
        i += size
    for t, following in zip(out, [*out[1:], None]):
        if t.name == "light":  # "light blue" modifies, "golden light" is a thing that shines
            before = following and following.kind in ("colour", "concept", "modifier", "generic")
            t.kind = "modifier" if before and t.text == "light" else "accent"
    return out


def _parse(tokens: list[_Token]) -> tuple[list[_Noun], list[tuple[str, str]], list[_Noun]]:
    """Returns nouns (with their modifiers and role), modifiers that apply everywhere, and excluded nouns."""
    nouns: list[_Noun] = []
    everywhere: list[tuple[str, str]] = []
    excluded: list[_Noun] = []
    pending: list[_Token] = []
    negated = linked = False  # linked: directly joined to the previous colour by "and" or a comma
    forward: str | None = None  # role waiting for its colour: "hints of ..."

    def upcoming(i: int, *kinds: str) -> bool:
        following = next((t for t in tokens[i + 1:] if t.kind != "word"), None)
        return following is not None and following.kind in kinds

    def flush() -> None:
        everywhere.extend((t.name, t.text) for t in pending)
        pending.clear()

    for i, t in enumerate(tokens):
        previous = tokens[i - 1] if i else None
        if t.kind == "sep":
            in_list = t.name == "," and upcoming(i, "colour") and any(x.text in ("or", "nor") for x in tokens[i + 1:i + 7])
            negated = negated and in_list
            if not (t.name == "," and upcoming(i, "modifier")):
                flush()
            linked = t.name == "," and bool(previous) and previous.kind == "colour"
            forward = None
        elif t.kind == "word":
            if t.text == "and":
                negated = negated and upcoming(i, "colour", "concept")
                linked = bool(previous) and previous.kind == "colour"
            elif t.text in ("but", "with", "just", "only", "then"):
                negated = linked = False
                forward = None
                if t.text == "but":
                    flush()
            elif t.text in ("against", "on", "over") and upcoming(i, "colour", "modifier"):
                forward = "d"
        elif t.kind == "neg":
            flush()
            negated, forward = True, None
        elif t.kind == "modifier":
            linked = False
            if negated:
                if t.name in lex.OPPOSITE:
                    everywhere.append((lex.OPPOSITE[t.name], f"not {t.text}"))
                negated = False
            else:
                pending.append(t)
        elif t.kind in ("colour", "concept"):
            if negated:
                excluded.append(_Noun(t.kind, t.name, t.text))
                continue
            noun = _Noun(t.kind, t.name, " ".join([*(m.text for m in pending), t.text]), [m.name for m in pending], forward, i,
                         t.text.endswith("s") and not t.name.endswith("s"))
            if not pending and linked and nouns and t.kind == "colour":
                noun.mods = [m for m in nouns[-1].mods if m in lex.SHARED]
            pending.clear()
            linked = False
            nouns.append(noun)
        elif t.kind == "generic":
            if not (previous and previous.kind in ("colour", "concept")):
                flush()
        else:  # a role word: "golden lights", "sage walls", "hints of gold"
            role = "a" if t.kind == "accent" else "d"
            last = nouns[-1] if nouns else None
            if last and not pending and all(x.kind not in ("sep", "word") for x in tokens[last.at + 1:i]):
                if last.kind == "concept" and len(nouns) > 1 and nouns[-2].kind == "colour" and nouns[-2].at == last.at - 1:
                    last = nouns[-2]  # "golden city lights"
                last.role = role if last.kind == "colour" or role == "d" else "undertone"
                k = nouns.index(last)
                if k >= 2 and nouns[k - 1].kind == "colour" and nouns[k - 1].role is None and tokens[last.at - 1].text == "and":
                    nouns[k - 1].role = role  # "..., gold and teal accents"
                last.text += " " + t.text
            elif pending and t.name in ("light", "lamp", "glow", "window", "lighting", "glimmer", "flicker") \
                    and (warmth := sum(lex.MODIFIERS[m.name][2] for m in pending)):
                nouns.append(_Noun("colour", "amber" if warmth > 0 else "ice blue",
                                   " ".join([*(m.text for m in pending), t.text]), [], "a", i))
                pending.clear()
            else:
                flush()
                forward = role
    flush()
    return nouns, everywhere, excluded


def _assign_roles(nouns: list[_Noun], colours: dict[_Noun, OKLCH]) -> None:
    free = [n for n in colours if n.role is None]
    lead = any(n.role == "d" for n in colours)
    for n in free:
        l, c, _ = colours[n]
        if not lead and (l < .86 or len(free) == 1):
            n.role, lead = "d", True
        elif l > .86 and c < .06:
            n.role = "l"
        elif l < .36:
            n.role = "d"
        else:
            n.role = "a" if c > .13 else "m"


def _join(words: list[str]) -> str:
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


def interpret(text: str) -> Scene:
    key = hashlib.blake2b(" ".join(text.lower().split()).encode(), digest_size=8).hexdigest()
    nouns, everywhere, banned = _parse(_tokens(text))
    excluded = [_exclusion(n.name) for n in banned if n.kind == "colour"]

    def allows(*color: float) -> bool:
        return not any(e.hits(*color) for e in excluded)

    colours: dict[_Noun, OKLCH] = {}
    for n in nouns:
        if n.kind == "colour":
            color = lex.target(n.name)
            for m in n.mods:
                color = modify(color, m)
            for m, _ in everywhere:
                color = modify(color, m, .45)
            colours[n] = color
    _assign_roles(nouns, colours)

    anchors: list[Anchor] = []
    matched: list[Matched] = []
    for n, (l, c, h) in colours.items():
        anchors.append(Anchor(l=l, c=c, h=h, weight=1, role=n.role, label=n.name, named=True))
        if n.plural and c > .02:  # "earthy greens" is a range, not one green
            step = -.17 if l > .6 else .2
            anchors.append(Anchor(l=l + step, c=c * .85, h=(h + 10) % 360, weight=.6, role="m", label=f"second {n.name}"))
        matched.append(Matched(term=n.text, effect="; ".join(
            [f"{n.name.capitalize()} {ROLE_TEXT[n.role]}", *(lex.MODIFIERS[m][4] for m in n.mods)])))

    concepts = [(n, lex.CONCEPTS[n.name]) for n in nouns if n.kind == "concept"]
    for order, (n, concept) in enumerate(concepts):
        # Each idea colours the others: rain takes some chroma out of the city.
        others = [c for m, c in concepts if m is not n]
        size = max(1, len(others))
        chroma = 1 + .5 * sum(c.chroma for c in others) / size
        light = .35 * sum(c.light for c in others) / size
        temp = .3 * sum(c.temp for c in others) / size
        share = GROUP_WEIGHT.get(concept.group, 1) * .93 ** order * (.6 if n.role == "undertone" else 1)
        brought = []
        for name, role in concept.anchors:
            color = lex.target(name)
            for m in (*n.mods, *(m for m, _ in everywhere)):
                glows = role == "a" and lex.MODIFIERS[m][1] < 0  # a dark theme keeps its candles lit
                color = modify(color, m, .15 if glows else 1)
            l, c, h = min(.97, max(.12, color[0] + light)), color[1] * chroma, color[2]
            if temp:
                l, c, h = lean(l, c, h, temp)
            if not allows(l, c, h):  # "ocean without blue" turns teal; "rain, no blue" keeps the greys and loses the cast
                turned = next((x for d in range(4, 41, 4) for x in (h + d, h - d) if allows(l, c, x % 360)), None)
                if c > .05 and turned is not None:
                    h = turned % 360
                elif c <= .05 and allows(l, .006, 80):
                    c, h = .006, 80
                else:
                    continue
                name = lex.name_colours([engine.to_hex(l, c, h)])[0].lower()
            brought.append(name)
            if twin := next((a for a in anchors if a.label == name and a.role == role and not a.named), None):
                twin.weight += .6 * BASE_WEIGHT[role] * share  # two ideas agreeing
                continue
            anchors.append(Anchor(l=l, c=c, h=h, weight=BASE_WEIGHT[role] * share, role=role, label=name))
        effect = "Brings " + _join(brought[:3]) if brought else "Sets the mood; its colours were excluded"
        matched.append(Matched(term=n.text, effect="; ".join([effect, *(lex.MODIFIERS[m][4] for m in n.mods)])))
    matched += [Matched(term=t, effect=lex.MODIFIERS[m][4].capitalize() + " everywhere") for m, t in everywhere]
    matched += [Matched(term=f"no {n.text}", effect=f"Keeps {n.name} out") for n in banned]

    if not anchors:
        anchors = _hashed_anchors(key, everywhere, allows)
    content = [w for w in re.findall(r"[^\W\d_]{3,}", text.lower()) if w not in lex.STOP]
    known = sum(len(m.term.split()) for m in matched)
    confidence = .08 if not matched else min(.97, .3 + .45 * min(1, known / max(1, len(content)))
                                             + .07 * min(3, len(nouns)) + .03 * min(2, len(everywhere)))
    votes = [{"soft": -1, "medium": 0, "strong": 1}[c.contrast] for _, c in concepts]
    score = sum(votes) / max(1, len(votes))
    used = {m for m, _ in everywhere} | {m for n in nouns for m in n.mods}
    score += .5 * bool(used & {"vivid", "bold", "electric", "neon", "dark", "bright"})
    score -= .5 * bool(used & {"soft", "muted", "pale", "pastel", "faded", "subtle"})
    if said := re.search(r"\b(high|strong|stark|sharp|low|soft|gentle)[ -]contrast", text.lower()):
        score = 1 if said[1] in ("high", "strong", "stark", "sharp") else -1
    brief = VibeBrief(
        **summarise(anchors), moods=list(dict.fromkeys(m for _, c in concepts for m in c.moods if m))[:5],
        matched=matched, engine="lexicon", confidence=round(confidence, 2),
        harmony=next((c.harmony for _, c in concepts if c.harmony and not colours), None) or _harmony(anchors),
        contrast="strong" if score >= .4 else "soft" if score <= -.4 else "medium")
    return Scene(anchors=anchors, excluded=excluded, brief=brief, key=key)


def _hashed_anchors(key: str, everywhere, allows) -> list[Anchor]:
    """No colour or idea recognised: a calm palette chosen by the text itself, stable but making no claim."""
    n = int(key, 16)
    hue, side = n % 360, 1 if n >> 12 & 1 else -1
    plan = [(.3, .05, hue, "d"), (.52, .075, hue + side * 22, "m"), (.72, .06, hue + side * 45, "m"),
            (.93, .02, hue + side * 60, "l"), (.7, .12, hue + 165, "a"), (.83, .04, hue - side * 20, "m")]
    out = []
    for l, c, h, role in plan:
        color = (l, c, h % 360)
        for m, _ in everywhere:
            color = modify(color, m)
        if not allows(*color):
            color = (color[0], .008, 80)
        if allows(*color):
            out.append(Anchor(l=color[0], c=color[1], h=color[2], weight=BASE_WEIGHT[role], role=role, label="unprompted"))
    return out or [Anchor(l=.5, c=.004, h=80, weight=1, role="d", label="unprompted")]


def summarise(anchors: list[Anchor]) -> dict:
    """The measurable half of a VibeBrief."""
    hues: list[BriefHue] = []
    for a in sorted((a for a in anchors if a.c > .03), key=lambda a: -a.weight):
        near = next((x for x in hues if abs(turn(x.center, a.h)) < 14), None)
        if near:
            near.weight += a.weight * .6
        elif len(hues) < 6:
            hues.append(BriefHue(center=round(a.h, 1), width=20 if a.named else 36, weight=a.weight, label=a.label))
    total = sum(x.weight for x in hues) or 1
    for x in hues:
        x.weight = round(x.weight / total, 3)
    warmth = sum(engine.native.color_info(engine.to_hex(a.l, a.c, a.h))["temperature"] * a.weight for a in anchors)
    cs, ls = [a.c for a in anchors], [a.l for a in anchors]
    return {"hues": sorted(hues, key=lambda x: -x.weight), "saturation": (round(min(cs), 3), round(min(max(cs), .4), 3)),
            "brightness": (round(min(ls), 3), round(max(ls), 3)),
            "temperature": round(warmth / sum(a.weight for a in anchors), 3)}


def _harmony(anchors: list[Anchor]) -> str:
    top = sorted((a for a in anchors if a.c > .04), key=lambda a: -a.weight)[:6]
    if len(top) < 2:
        return "monochromatic"
    fit = engine.native.analyze_palette([engine.to_hex(a.l, a.c, a.h) for a in top])["harmony"]
    return fit["scheme"] if fit["score"] >= .3 and fit["scheme"] != "neutral" else "free"


def with_brief(scene: Scene, brief: VibeBrief) -> Scene:
    """Let a model's brief set the atmosphere while typed colours and exclusions stay exactly as written."""
    anchors = [a for a in scene.anchors if a.named]
    (c0, c1), (l0, l1) = brief.saturation, brief.brightness
    ranked = sorted(brief.hues, key=lambda h: -h.weight)
    for i, hue in enumerate(ranked):
        role = "d" if i == 0 else "a" if i == len(ranked) - 1 else "m"
        l = l0 + (l1 - l0) * {"d": .15, "a": .6, "m": .35 + .1 * i}[role]
        c = c0 + (c1 - c0) * {"d": .5, "a": 1, "m": .4}[role]
        if scene.allows(l, c, hue.center % 360):
            anchors.append(Anchor(l=l, c=c, h=hue.center % 360, weight=.3 + hue.weight * .4, role=role, label=hue.label))
    lead = ranked[0].center % 360
    for l, role in ((max(l1, .9), "l"), (min(l0, .28), "d")):
        if scene.allows(l, .015, lead):
            anchors.append(Anchor(l=l, c=.015, h=lead, weight=.35, role=role, label="light" if role == "l" else "ground"))
    return scene.model_copy(update={"anchors": anchors or scene.anchors, "brief": brief})
