"""From a scene to five takes that differ in structure: lightness curve, chroma plan and casting, not only in seed."""
import random
from dataclasses import dataclass
from functools import lru_cache

from .. import engine
from ..schemas import Color, Take
from . import lexicon as lex
from .interpret import Anchor, Scene, turn

DISTINCT = 9.0  # CIEDE2000 below which two swatches stop reading as separate colours
delta_e = engine.native.delta_e


@dataclass(frozen=True)
class Structure:
    title: str
    curve: tuple[float, ...]   # lightness from darkest to lightest swatch
    pull: float                # how strongly swatches move to the curve
    chroma: float              # multiplier
    cap: float                 # chroma ceiling for everything but the hero
    hero: tuple[float, float]  # chroma range of the hero
    accents: int               # strong colours allowed per six swatches
    home: float | None = None  # hero lightness; None uses the lightness where the hue is most itself


STRUCTURES = {
    "faithful": Structure("As described", (.2, .36, .52, .68, .82, .94), .22, 1, .125, (0, .4), 2),
    "nocturne": Structure("Nocturne", (.16, .22, .3, .42, .66, .9), .85, .85, .075, (.09, .2), 1, .74),
    "soft": Structure("Soft focus", (.5, .64, .75, .83, .9, .95), .85, .6, .065, (.05, .1), 1, .8),
    "contrast": Structure("High contrast", (.15, .24, .34, .74, .9, .96), .88, 1, .07, (.12, .4), 1),
    "quiet": Structure("Quiet", (.27, .46, .62, .76, .87, .95), .7, .4, .028, (.06, .085), 1, .62),
    "bold": Structure("Bold", (.23, .42, .56, .68, .8, .94), .45, 1.35, .17, (.16, .4), 3),
}


def structures_for(scene: Scene) -> list[str]:
    """Leave out the structure that would only repeat the scene."""
    light = sum(a.l * a.weight for a in scene.anchors) / sum(a.weight for a in scene.anchors)
    omit = "nocturne" if light < .48 else "soft" if light > .74 or scene.brief.contrast == "soft" else "contrast"
    return [s for s in STRUCTURES if s != omit]


@lru_cache(maxsize=512)
def _peak(hue: int) -> tuple[float, float]:
    """Lightness at which sRGB holds the most chroma for a hue, and that chroma, asked of the engine."""
    chroma, lightness = max((engine.oklch(engine.to_hex(l / 100, .4, hue))[1], l / 100) for l in range(36, 94, 4))
    return lightness, chroma


def _hex(a: Anchor) -> str:
    return engine.to_hex(a.l, a.c, a.h)


def _pool(scene: Scene) -> list[Anchor]:
    """Scene anchors plus quiet relatives of the leading hue, so even "navy" alone can fill a palette."""
    lead = max(scene.anchors, key=lambda a: (a.weight * (1.3 if a.role == "d" else 1), a.c))
    hue = lead.h if lead.c > .012 else 75
    opposite = (hue + 180) % 360
    if 92 < opposite < 140:  # acid yellow-greens make poor unasked-for accents
        opposite = 72
    peak_l, peak_c = _peak(int(opposite))
    extra = [(.945, .014, hue, "l"), (.21, .03, hue, "d"), (.62, .035, hue, "m"), (.8, .03, hue + 18, "m"),
             (.44, .05, hue - 14, "m"), (.72, .06, hue + 32, "m"), (.33, .04, hue + 24, "d"), (.54, .02, hue, "m")]
    if not any(a.role == "a" or (a.c > .09 and abs(turn(a.h, hue)) > 45) for a in scene.anchors):
        cool = 180 < opposite < 320
        limit = max(.075, 1.3 * max(a.c for a in scene.anchors)) * (.5 if cool else 1)  # no louder than the scene
        extra += [(min(.74, peak_l), min(.115, peak_c, limit), opposite, "a"), (.88, .03, opposite, "l")]
    return scene.anchors + [Anchor(l=l, c=c, h=h % 360, weight=.1, role=r, label="")
                            for l, c, h, r in extra if scene.allows(l, c, h % 360)]


def _cast(pool: list[Anchor], count: int, s: Structure, fixed: list[str], rng: random.Random | None,
          used: dict[int, int]) -> list[Anchor]:
    """Choose who appears: every named colour first, then ground, light and accent, then supports."""
    asked = any(a.named and a.role == "a" for a in pool)  # a typed accent should not compete with borrowed ones
    weights = [a.weight * (1 if a.named else .78 ** used.get(i, 0) * (rng.uniform(.45, 1.7) if rng else 1)
                           * (.35 if asked and a.role == "a" else 1)) for i, a in enumerate(pool)]
    hexes = [_hex(a) for a in pool]
    gaps = [min((delta_e(h, t) for t in fixed), default=99.0) for h in hexes]  # distance to the nearest colour taken
    chosen: list[int] = []
    room = count - len(fixed)
    budget = max(1, round(s.accents * count / 6))

    def repeats(a: Anchor) -> bool:
        """A second muted colour of the same cast and similar depth adds little: one brown is enough."""
        return .01 < a.c < .08 and any(.01 < b.c < .08 and not b.named and abs(turn(a.h, b.h)) < 30 and abs(a.l - b.l) < .4
                                       for b in (pool[i] for i in chosen))

    def add(candidates) -> bool:
        strong = sum(pool[i].c > .105 for i in chosen) >= budget
        best, best_score = None, 0.0
        for i in candidates:
            if i in chosen or gaps[i] < DISTINCT:
                continue
            score = (weights[i] * min(1, gaps[i] / 24) * (.3 if strong and pool[i].c > .08 else 1)
                     * (.5 if repeats(pool[i]) else 1))
            if score > best_score:
                best, best_score = i, score
        if best is None:
            return False
        chosen.append(best)
        gaps[:] = [min(g, delta_e(h, hexes[best])) for g, h in zip(gaps, hexes)]
        return True

    everyone = range(len(pool))
    for i in everyone:
        if pool[i].named and len(chosen) < room:
            add([i])
    loud = sum(a.role == "a" and a.c > (.2 if asked else .14) and a.weight > .3 for a in pool) > 1
    accent_goal = 2 if loud and s.accents > 1 else 1
    for need, goal in ((lambda a: a.role == "d", 1), (lambda a: a.l > .82, 1), (lambda a: a.role == "a", accent_goal),
                       (lambda a: a.l < .4, 1)):
        while len(chosen) < room and sum(need(pool[i]) for i in chosen) < goal:
            if not add([i for i in everyone if need(pool[i])]):
                break
    while len(chosen) < room and (add([i for i in everyone if pool[i].role != "a"]) or add(everyone)):
        pass
    for i in chosen:
        used[i] = used.get(i, 0) + 1
    out = [pool[i] for i in chosen]
    for step in range(1, room - len(out) + 1):  # large counts on tiny scenes: quiet tints of the lead
        out.append(pool[0].model_copy(update={"l": (.97 - .618 * step) % .8 + .16, "c": pool[0].c * .4, "named": False,
                                              "role": "m", "weight": .05}))
    return out


def _curve(s: Structure, t: float) -> float:
    x = t * (len(s.curve) - 1)
    i = min(int(x), len(s.curve) - 2)
    return s.curve[i] + (s.curve[i + 1] - s.curve[i]) * (x - i)


def _tone(l: float, c: float, h: float) -> tuple[float, float, float]:
    """Yellows turn to mud when darkened at constant hue; painters move them towards orange, so do the same."""
    if 72 < h < 112 and l < .6 and c > .03:
        h = max(62, h - (.6 - l) * 70)
        c = min(c, .09 if l < .45 else .12)
    if l > .9:
        c = min(c, .035)
    return l, c, h


def _style(slug: str, cast: list[Anchor], rng: random.Random | None) -> tuple[list[Anchor], Anchor]:
    """Apply a structure. Returns the restyled colours and the hero among them."""
    s = STRUCTURES[slug]
    faithful = slug == "faithful"
    accents = [a for a in cast if a.role == "a"] or [a for a in cast if a.c > .04 and not (a.named and a.role == "d")]
    hero = max(accents or cast, key=lambda a: (a.named and a.c > .05, a.c))
    seconds = sorted((a for a in cast if a is not hero), key=lambda a: (-a.named, -a.c))
    loud = seconds[: max(1, round(s.accents * len(cast) / 6)) - 1]
    ranked = sorted(cast, key=lambda a: a.l)
    out = []
    for a in cast:
        goal = _curve(s, ranked.index(a) / max(1, len(ranked) - 1))
        l, c, h = a.l, a.c * s.chroma, a.h
        if not (faithful and a.named):
            l += (goal - l) * s.pull * (.8 if a.named else 1)
            if a is hero and not faithful and a.c > .03:
                # A quiet scene stays quiet even in its bold take, and an accent nobody asked for stays modest.
                floor = min(s.hero[0], max(.07, a.c * 1.7)) if a.label else a.c
                c = min(max(a.c * max(1, s.chroma), floor), s.hero[1])
                l = a.l * .35 + (s.home or _peak(int(a.h))[0]) * .65
            elif slug == "bold" and a in loud and a.c > .04:
                c = min(max(c, .12), .2)
            elif a is not hero:
                c = min(c, s.cap)
            l, c, h = _tone(l, c, h)
        if rng:
            k = .25 if a.named else 1
            l, h = l + rng.uniform(-.035, .035) * k, h + rng.uniform(-9, 9) * k
        out.append(a.model_copy(update={"l": min(.975, max(.12, l)), "c": c, "h": h % 360}))
    return out, out[cast.index(hero)]


def _separate(colors: list[Anchor], fixed: list[str], faithful: bool) -> None:
    """Nudge lightness until every pair reads as two colours. A crowded palette can end in a tug of war: keep its best moment."""
    best = (-1.0, [a.l for a in colors])
    for _ in range(20):
        hexes = [*map(_hex, colors), *fixed]
        gap, i, j = min(((delta_e(hexes[i], hexes[j]), i, j) for i in range(len(colors))
                         for j in range(i + 1, len(hexes))), default=(99, 0, 0))
        if gap >= DISTINCT:
            return
        best = max(best, (gap, [a.l for a in colors]))
        a, other = colors[i], engine.oklch(hexes[j])[0]
        if j < len(colors) and (faithful and a.named or colors[j].weight < a.weight):
            a, other = colors[j], a.l
        up = a.l >= other if .2 < a.l < .93 else a.l <= .5
        a.l = min(.97, max(.13, a.l + (.045 if up else -.045)))
    for a, l in zip(colors, best[1]):
        a.l = l


def _settle(scene: Scene, colors: list[Anchor], fixed: list[str], slug: str, fidelity: float) -> None:
    """Harmonise by fidelity, keep swatches apart, and enforce "no blue" on the final colours."""
    if fidelity < 1 and len(colors) > 1:
        ideal = engine.native.analyze_palette([_hex(a) for a in colors])["harmony"]["anchors"]
        for a in colors:
            if ideal and a.c > .02:
                a.h = (a.h + min((turn(a.h, x) for x in ideal), key=abs) * (1 - fidelity) * .85) % 360
    _separate(colors, fixed, slug == "faithful")
    for a in colors:
        for _ in range(16):
            if scene.allows(*engine.oklch(_hex(a))):
                break
            a.c, a.h, a.l = .007, 80, a.l if a.c > .007 else a.l + (.03 if a.l < .5 else -.03)


def _order(colors: list[Anchor], hero: Anchor, slug: str, dark: bool) -> list[Anchor]:
    """Area order: the lead first. Bold and faithful takes place the hero third, the others keep it as a last note."""
    lead = next((a for a in colors if a.named and a.role == "d"), None)
    if slug == "bold" and lead is None and hero.c > .12 and not hero.named and not dark:
        lead = hero
    if slug == "nocturne" and (lead is None or lead.l > .45):
        lead = max((a for a in colors if a.l < .45 and a is not hero), key=lambda a: (a.named, a.weight), default=lead)
    if lead is None:
        others = [a for a in colors if a is not hero] or colors
        lead = max([a for a in others if a.role == "d"] or others, key=lambda a: a.weight)
    rest = sorted((a for a in colors if a is not lead and a is not hero), key=lambda a: (-a.named, -a.weight))
    tail = [] if hero is lead else [hero]
    return [lead, *rest[:2], *tail, *rest[2:]] if slug in ("bold", "faithful") else [lead, *rest, *tail]


def generate(scene: Scene, count: int, seed: int = 0, fidelity: float = 1, locked: dict[int, str] | None = None) -> list[Take]:
    locked = locked or {}
    fixed = list(locked.values())
    pool = _pool(scene)
    used: dict[int, int] = {}
    shares = [.72 ** i for i in range(count)]
    takes = []
    structures = structures_for(scene)  # nocturne is left out when the scene is already dark
    for slug in structures:
        rng = random.Random(f"{scene.key}:{slug}:{seed}") if seed else None
        colors, hero = [], None
        if count > len(fixed):
            colors, hero = _style(slug, _cast(pool, count, STRUCTURES[slug], fixed, rng, used), rng)
            _settle(scene, colors, fixed, slug, fidelity)
            colors = _order(colors, hero, slug, "nocturne" not in structures)
        free = iter(colors)
        slots = [None if i in locked else next(free) for i in range(count)]
        hexes = [_hex(a) if a else locked[i] for i, a in enumerate(slots)]
        palette = [Color(hex=h, name=n, weight=round(w / sum(shares), 4), locked=i in locked)
                   for i, (h, n, w) in enumerate(zip(hexes, _names(slots, hexes), shares))]
        at = next((i for i, a in enumerate(slots) if a and a is hero), None)
        takes.append(Take(id=f"{slug}-{seed}", title=STRUCTURES[slug].title, interpretation=slug,
                          rationale=_rationale(slug, palette, at), colors=palette))
    return takes


def _names(slots: list[Anchor | None], hexes: list[str]) -> list[str]:
    """Nearest colour names, preferring the word the person typed when the swatch still is that colour."""
    names = lex.name_colours(hexes)
    for i, (a, hex) in enumerate(zip(slots, hexes)):
        if a and a.named and a.label.capitalize() not in names and delta_e(hex, lex.COLOURS[a.label]) < 12:
            names[i] = a.label.capitalize()
    return names


def _rationale(slug: str, palette: list[Color], hero: int | None) -> str:
    """One sentence of measurements: what leads, what stands out and by how much."""
    lch = [engine.oklch(c.hex) for c in palette]
    name = [c.name.lower() for c in palette]
    ls = [round(x[0] * 100) for x in lch]
    hero = max(range(len(lch)), key=lambda i: lch[i][1]) if hero is None else hero
    lead = 0 if hero != 0 else 1
    dark, light = min(ls), max(ls)
    hue_gap = round(abs(turn(lch[lead][2], lch[hero][2])))
    apart = f"{hue_gap}° away in hue" if min(lch[lead][1], lch[hero][1]) > .02 else f"at {lch[hero][1]:.2f} chroma"
    darkest, lightest = name[ls.index(dark)], name[ls.index(light)]
    match slug:
        case "faithful":
            return (f"{name[lead].capitalize()} takes {palette[lead].weight:.0%} of the area and {name[hero]}, {apart}, "
                    f"answers it, across lightness {dark} to {light}.")
        case "nocturne":
            return (f"{sum(x < 45 for x in ls)} of {len(ls)} colours sit below lightness 45, so {name[hero]} at {ls[hero]} "
                    f"reads as the light source.")
        case "soft":
            return (f"Nothing falls below lightness {dark} or passes {max(x[1] for x in lch):.2f} chroma, "
                    f"so {name[hero]} can lead gently.")
        case "contrast":
            return (f"{darkest.capitalize()} and {lightest} stand {light - dark} points of lightness apart, "
                    f"with {name[hero]} at {lch[hero][1]:.2f} chroma carrying the colour.")
        case "quiet":
            rest = max((x[1] for i, x in enumerate(lch) if i != hero), default=0)
            return (f"Everything except {name[hero]} stays at or under {rest:.2f} chroma, so the palette reads "
                    f"through lightness steps from {dark} to {light}.")
        case _:
            hero = max(range(len(lch)), key=lambda i: lch[i][1])
            return (f"{sum(x[1] > .1 for x in lch)} of {len(lch)} colours pass 0.10 chroma, led by {name[hero]} at "
                    f"{lch[hero][1]:.2f}, with {lightest} at lightness {light} giving them room.")
