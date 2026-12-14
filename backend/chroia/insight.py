"""Explains, improves and varies a palette. Every sentence and suggestion is computed from engine measurements."""
import random
from itertools import combinations

from . import engine
from .schemas import Color, Take
from .vibe.interpret import lean, turn
from .vibe.lexicon import name_colours

native = engine.native
CHROMATIC = .035  # below this OKLCH chroma a hue angle means nothing to the eye


def _names(colors: list[Color]) -> list[str]:
    """What the person called it when they named it, otherwise the nearest colour name."""
    return [c.name or n for c, n in zip(colors, name_colours([c.hex for c in colors]))]


def analyse(colors: list[Color]) -> dict:
    weights = [c.weight for c in colors]
    return engine.call(native.analyze_palette, [c.hex for c in colors], weights if sum(weights) > 0 else None)


def report(colors: list[Color]) -> dict:
    data = analyse(colors)
    return {**data, "why": _why(colors, data), "suggestions": _suggest(colors, data) if len(colors) > 1 else []}


# why it works, or does not: each entry gives a measurement, then what it means for using the palette

def _why(colors: list[Color], data: dict) -> list[dict]:
    names = [n.lower() for n in _names(colors)]
    lch = [x["oklch"] for x in data["colors"]]
    total = sum(c.weight for c in colors)
    out = [_why_hue(names, lch, [c.weight / total if total else 1 / len(colors) for c in colors])]
    if len(colors) > 1:
        out.append(_why_lightness(names, lch, data))
    out.append(_why_temperature(names, data))
    out.append(_why_chroma(names, lch))
    if len(colors) > 1:
        out.append(_why_separation(names, data))
    return out


def _why_hue(names, lch, weights) -> dict:
    hued = sorted((i for i, x in enumerate(lch) if x[1] >= CHROMATIC), key=lambda i: -lch[i][1])
    if not hued:
        return {"title": "Neutral by design", "body": f"The strongest chroma is {max(x[1] for x in lch):.2f}, so no hue dominates and "
                                                      "lightness carries the structure. Almost any accent colour will fit beside it."}
    if len(hued) == 1:
        i = hued[0]
        return {"title": "One colour speaks", "body": f"Only {names[i]} carries a clear hue, at {lch[i][2]:.0f}° and {lch[i][1]:.2f} chroma. "
                                                      "The others leave it room, so it draws the eye wherever you put it."}
    pairs = [(abs(turn(lch[a][2], lch[b][2])), a, b) for a, b in combinations(hued, 2)]
    gap, a, b = max(pairs)
    if gap <= 45:
        return {"title": "Closely related hues", "body": f"All {len(hued)} chromatic colours sit within {gap:.0f}° of hue, "
                                                         f"between {names[a]} and {names[b]}. They read as one family, so use "
                                                         "lightness to tell them apart."}
    big, small = sorted((a, b), key=lambda i: -weights[i])
    if weights[big] >= 1.5 * weights[small]:
        balance = f"{names[big].capitalize()} takes {weights[big]:.0%} of the area and {names[small]} {weights[small]:.0%}, so "
        balance += f"{names[small]} works as the accent." if small == a else f"{names[big]} carries the pair and {names[small]} supports it."  # a has the stronger chroma
    else:
        balance = f"They take similar areas, {weights[big]:.0%} and {weights[small]:.0%}, so shrink one if the pair feels too lively."
    if gap >= 150:
        return {"title": "Opposites that answer", "body": f"{names[a].capitalize()} and {names[b]} sit {gap:.0f}° apart, nearly opposite on the colour "
                                                          f"wheel, so each makes the other look stronger. {balance}"}
    return {"title": "Hue spread", "body": f"The widest hue gap is {gap:.0f}°, between {names[a]} and {names[b]}: clearly different, but not opposites. {balance}"}


def _why_lightness(names, lch, data) -> dict:
    order = sorted(range(len(lch)), key=lambda i: lch[i][0])
    low, high = order[0], order[-1]
    span = data["lightness_range"] * 100
    steps = [(lch[b][0] - lch[a][0], a, b) for a, b in zip(order, order[1:])]
    widest = max(steps)
    body = f"Lightness runs from {names[low]} at {lch[low][0] * 100:.0f} to {names[high]} at {lch[high][0] * 100:.0f}, a range of {span:.0f} out of 100."
    if span < 35:
        return {"title": "Narrow in lightness", "body": body + " In greyscale these would nearly merge, so a darker or lighter colour would help."}
    if len(order) > 2 and widest[0] * 100 > 35:
        body += f" The largest step, {widest[0] * 100:.0f}, separates {names[widest[1]]} from {names[widest[2]]}."
    elif len(order) > 2:
        body += " The colours between them give you steps for panels and borders."
    return {"title": "Clear light and dark", "body": body}


def _why_temperature(names, data) -> dict:
    temps = [x["temperature"] for x in data["colors"]]
    warm, cool = temps.index(max(temps)), temps.index(min(temps))
    overall = data["temperature"]
    if temps[warm] > .25 and temps[cool] < -.25:
        return {"title": "Warm against cool", "body": f"{names[warm].capitalize()} is the warmest at {temps[warm]:+.2f} and {names[cool]} the coolest at "
                                                      f"{temps[cool]:+.2f}, on a scale from -1 to +1. Warm colours tend to come forward and cool ones sit back, which gives depth."}
    if abs(overall) < .12:
        return {"title": "Even temperature", "body": f"Overall temperature is {overall:+.2f} on a scale from -1 cool to +1 warm, close to neutral. "
                                                      "It can sit beside warm or cool photographs without clashing."}
    side = "warm" if overall > 0 else "cool"
    return {"title": f"Leans {side}", "body": f"Weighted by area, temperature is {overall:+.2f} on a scale from -1 cool to +1 warm, "
                                                     f"with {names[warm if overall > 0 else cool]} furthest along. "
                                                f"The overall mood is {'close and inviting' if overall > 0 else 'calm and fresh'}."}


def _why_chroma(names, lch) -> dict:
    order = sorted(range(len(lch)), key=lambda i: -lch[i][1])
    top = order[0]
    loud = [i for i in order if lch[i][1] > .13]
    if len(loud) >= 3 and len(loud) > len(lch) / 2:
        return {"title": "Many strong voices", "body": f"{len(loud)} of {len(lch)} colours exceed 0.13 chroma, led by {names[top]} at {lch[top][1]:.2f}, "
                                                       "so they compete for attention. Let one lead and keep the others small."}
    if len(order) > 1 and lch[top][1] > .06 and lch[top][1] > 1.5 * lch[order[1]][1]:
        return {"title": "One clear hero", "body": f"{names[top].capitalize()} has {lch[top][1]:.2f} chroma, {lch[top][1] / max(lch[order[1]][1], .005):.1f} times "
                                                   f"the next strongest, {names[order[1]]}. Save it for what people should notice first."}
    mean = sum(x[1] for x in lch) / len(lch)
    body = f"Chroma, or colour strength, averages {mean:.2f} and peaks at {lch[top][1]:.2f} in {names[top]}."
    if lch[top][1] < CHROMATIC:
        return {"title": "Controlled chroma", "body": body + " Use size and contrast for emphasis."}
    if len(order) > 1 and lch[top][1] > .13:
        return {"title": "Shared emphasis", "body": body + f" {names[order[1]].capitalize()} is nearly as strong, so choose which of them leads."}
    return {"title": "Controlled chroma", "body": body + f" Nothing shouts, so even a little {names[top]} will stand out."}


def _why_separation(names, data) -> dict:
    near = min(data["pairs"], key=lambda p: p["delta_e"])
    read = max(data["pairs"], key=lambda p: p["contrast"])
    level = "enough for body text" if read["contrast"] >= 4.5 else "enough for large text only"
    best = f"{names[read['a']]} with {names[read['b']]}"
    text = (f"For text, pair {best}: {read['contrast']:.1f}:1 is the strongest contrast here and {level}." if read["contrast"] >= 3
            else f"Even the strongest contrast, {best} at {read['contrast']:.1f}:1, is too low for text, so add a darker or lighter colour.")
    title = "Easy to tell apart" if near["delta_e"] >= 10 else "Two colours nearly match"
    return {"title": title, "body": f"The closest pair, {names[near['a']]} and {names[near['b']]}, differs by {near['delta_e']:.1f} ΔE. {text}"}


# suggestions

def _suggest(colors: list[Color], data: dict) -> list[dict]:
    names = [n.lower() for n in _names(colors)]
    found = [*_fix_text(colors, names), *_fix_close(colors, names, data), *_fix_balance(colors, names, data), *_fix_harmony(colors, names, data)]
    out, touched = [], set()
    for s in found:  # in order of usefulness, and never two competing edits to one colour
        if s["index"] not in touched and s["from"] != s["to"]:
            touched.add(s["index"])
            out.append(s)
    return out[:5]


def _suggestion(kind, index, colors, to, reason, before, after, unit) -> dict:
    return {"kind": kind, "index": index, "from": colors[index].hex, "to": to, "reason": reason,
            "before": round(before, 3), "after": round(after, 3), "unit": unit}


def _distinct(colors: list[Color], index: int, hex: str, least: float = 6) -> bool:
    return all(native.delta_e(hex, c.hex) >= least for j, c in enumerate(colors) if j != index)


def _fix_text(colors, names) -> list[dict]:
    ls = [engine.oklch(c.hex)[0] for c in colors]
    low, high = ls.index(min(ls)), ls.index(max(ls))
    before = native.contrast_ratio(colors[low].hex, colors[high].hex)
    if low == high or before >= 4.5:
        return []
    options = []
    for i, j in ((low, high), (high, low)):
        if colors[i].locked:
            continue
        to = native.fix_contrast(colors[i].hex, colors[j].hex, 4.5)
        if to and _distinct(colors, i, to):
            options.append((native.delta_e(colors[i].hex, to), i, j, to))
    if not options:
        return []
    _, i, j, to = min(options)
    after = native.contrast_ratio(to, colors[j].hex)
    return [_suggestion("contrast", i, colors, to, f"No pair here can carry body text. This is the smallest change to {names[i]} "
                        f"that reads on {names[j]}.", before, after, "contrast")]


def _fix_close(colors, names, data) -> list[dict]:
    out = []
    for p in sorted(data["pairs"], key=lambda p: p["delta_e"]):
        if p["delta_e"] >= 9:
            break
        best = None
        for i, j in ((p["b"], p["a"]), (p["a"], p["b"])):
            if colors[i].locked:
                continue
            l, c, h = engine.oklch(colors[i].hex)
            for step in (x * s / 100 for x in range(2, 26) for s in (1, -1)):
                if .08 <= l + step <= .98:
                    to = engine.to_hex(l + step, c, h)
                    if _distinct(colors, i, to, 11):
                        if best is None or abs(step) < best[0]:
                            best = (abs(step), i, j, to, step)
                        break
        if best:
            _, i, j, to, step = best
            out.append(_suggestion("distinct", i, colors, to, f"{names[i].capitalize()} and {names[j]} are hard to tell apart. Moving one "
                                   f"{abs(step) * 100:.0f} points {'lighter' if step > 0 else 'darker'} separates them.",
                                   p["delta_e"], native.delta_e(to, colors[j].hex), "delta_e"))
    return out


def _try(colors, index, to) -> dict:
    return analyse([c.model_copy(update={"hex": to}) if i == index else c for i, c in enumerate(colors)])


def _fix_balance(colors, names, data) -> list[dict]:
    """Smallest single lightness or chroma move that lifts the balance score by a useful amount."""
    lch = [engine.oklch(c.hex) for c in colors]
    free = [i for i, c in enumerate(colors) if not c.locked]
    moves = []
    if data["lightness_range"] < .5:
        for i in {min(free, key=lambda i: lch[i][0], default=None), max(free, key=lambda i: lch[i][0], default=None)} - {None}:
            up = lch[i][0] >= sum(x[0] for x in lch) / len(lch)
            moves += [(i, lch[i][0] + (d if up else -d), lch[i][1]) for d in (.06, .1, .15, .2)]
    if data["balance_parts"].get("chroma_control", 1) < .75:
        loud = sorted(free, key=lambda i: -lch[i][1])[1:3]
        moves += [(i, lch[i][0], lch[i][1] * k) for i in loud for k in (.8, .65, .5)]
    best = None
    for i, l, c in moves:
        if not .1 <= l <= .97:
            continue
        to = engine.to_hex(l, c, lch[i][2])
        gain = _try(colors, i, to)["balance"] - data["balance"]
        cost = native.delta_e(colors[i].hex, to)
        if gain >= .03 and cost and _distinct(colors, i, to) and (best is None or gain / cost > best[0]):
            best = (gain / cost, i, to, l - lch[i][0], data["balance"] + gain)
    if not best:
        return []
    _, i, to, dl, after = best
    reason = (f"The palette spans only {data['lightness_range'] * 100:.0f} points of lightness. Taking {names[i]} "
              f"{abs(dl) * 100:.0f} points {'lighter' if dl > 0 else 'darker'} opens it up.") if abs(dl) > .01 else (
        f"Several colours are equally strong. Calming {names[i]} lets the others lead.")
    return [_suggestion("balance", i, colors, to, reason, data["balance"], after, "score")]


def _fix_harmony(colors, names, data) -> list[dict]:
    fit = data["harmony"]
    if fit["scheme"] == "neutral" or fit["deviation"] < 7:
        return []
    best = None
    for i, c in enumerate(colors):
        l, chroma, h = engine.oklch(c.hex)
        if c.locked or chroma < CHROMATIC or not fit["anchors"]:
            continue
        way = min((turn(h, a) for a in fit["anchors"]), key=abs)
        if not 4 <= abs(way) <= 40:
            continue
        to = engine.to_hex(l, chroma, h + way)
        after = _try(colors, i, to)["harmony"]
        gain = after["score"] - fit["score"]
        if gain >= .05 and _distinct(colors, i, to) and (best is None or gain > best[0]):
            best = (gain, i, to, way, after)
    if not best:
        return []
    _, i, to, way, after = best
    return [_suggestion("harmony", i, colors, to, f"Turning {names[i]} by {abs(way):.0f}° of hue brings the palette closer to {_a(after['scheme'])} scheme.",
                        fit["score"], after["score"], "score")]


def _a(word: str) -> str:
    return f"{'an' if word[0] in 'aeiou' else 'a'} {word}"


# variations and regeneration

def variations(colors: list[Color]) -> list[Take]:
    """Six relatives that keep hue order and lightness order, so the palette stays recognisable."""
    moves = {
        "Lighter": lambda l, c, h: (l + (.97 - l) * .35, c * (1 - .25 * l), h),
        "Deeper": lambda l, c, h: (max(.1, l * .78), c * .95, h),
        "Softer": lambda l, c, h: (l + (.68 - l) * .2, c * .55, h),
        "Brighter": lambda l, c, h: (l + (.97 - l) * .06, c * 1.35 if c > .02 else c, h),
        "Warmer": lambda l, c, h: lean(l, c, h, .8),
        "Cooler": lambda l, c, h: lean(l, c, h, -.8),
    }
    before = [engine.oklch(c.hex) for c in colors]
    takes = []
    for title, move in moves.items():
        hexes = [c.hex if c.locked else engine.to_hex(*move(*x)) for c, x in zip(colors, before)]
        names = name_colours(hexes)
        out = [c if c.locked else c.model_copy(update={"hex": h, "name": n}) for c, h, n in zip(colors, hexes, names)]
        takes.append(Take(id=title.lower(), title=title, interpretation=title.lower(), colors=out,
                          rationale=_variation_note(title, before, [engine.oklch(h) for h in hexes], hexes, colors)))
    return takes


def _variation_note(title, before, after, hexes, colors) -> str:
    if all(h == c.hex for h, c in zip(hexes, colors)):
        return "Every colour is locked, so nothing changed." if all(c.locked for c in colors) else \
            "These colours are already at that end, so nothing changed."

    def mean(values) -> float:
        values = list(values)
        return sum(values) / len(values)

    kept = sum(c.locked for c in colors)
    locked = f", with {kept} locked {'colour' if kept == 1 else 'colours'} untouched" if kept else ""
    if title in ("Lighter", "Deeper"):
        return f"Mean lightness goes from {mean(x[0] for x in before) * 100:.0f} to {mean(x[0] for x in after) * 100:.0f} while hues hold{locked}."
    if title in ("Softer", "Brighter"):
        return f"Mean chroma goes from {mean(x[1] for x in before):.3f} to {mean(x[1] for x in after):.3f} at nearly the same lightness{locked}."
    old, new = (mean(native.color_info(h)["temperature"] for h in hs) for hs in ([c.hex for c in colors], hexes))
    return f"Mean temperature goes from {old:+.2f} to {new:+.2f}, with chromatic hues turning 15° at most{locked}."


def regenerate(colors: list[Color], seed: int) -> list[Color]:
    """Fresh companions for the locked colours; with nothing locked, a new direction from the seed."""
    rng = random.Random(f"regenerate:{seed}")
    locked = {i: c.hex for i, c in enumerate(colors) if c.locked}
    if len(locked) == len(colors):
        return colors
    anchor = max(locked.values() or [c.hex for c in colors], key=lambda h: engine.oklch(h)[1])
    l, c, h = engine.oklch(anchor)
    if not locked or c < CHROMATIC:
        anchor = engine.to_hex(rng.uniform(.45, .7), rng.uniform(.08, .16), rng.uniform(0, 360))
    scheme = rng.choice(["analogous", "complementary", "split", "triadic", "analogous"])
    pool = []
    for k, hex in enumerate(native.harmony(anchor, scheme, 5, seed)):
        _, c, h = engine.oklch(hex)
        for l, scale in ((.24, .5), (.42, .8), (.6, 1), (.78, .7), (.93, .25)):
            shade = engine.to_hex(l + rng.uniform(-.04, .04), c * scale * (1 if k < 2 else .6), h)
            sl, sc, sh = engine.oklch(shade)
            pool.append({"hex": shade, "l": sl, "c": sc, "h": sh, "weight": rng.uniform(.5, 1.5), "salience": min(1, sc * 5),
                         "image_share": 1.0, "x": .5, "y": .5, "image_index": 0})
    total = sum(p["weight"] for p in pool)
    for p in pool:
        p["weight"] /= total
    swatches = engine.call(native.compose, pool, max(2, len(colors)), "composed", 1.0, seed, list(locked.items()))[: len(colors)]
    return fill(colors, [s["hex"] for s in swatches])


def fill(colors: list[Color], hexes: list[str]) -> list[Color]:
    """New hexes into the unlocked places; locked colours, names and weights stay verbatim."""
    names = name_colours(hexes)
    return [c if c.locked else c.model_copy(update={"hex": h, "name": n}) for c, h, n in zip(colors, hexes, names)]


# comparison

def compare(a: list[Color], b: list[Color]) -> dict:
    sides = []
    for side in (a, b):
        weights = [c.weight for c in side]
        sides += [[c.hex for c in side], weights if sum(weights) > 0 else [1.0] * len(side)]
    result = engine.call(native.compare_palettes, *sides)
    an, bn = ([n.lower() for n in _names(s)] for s in (a, b))
    ra, rb = analyse(a), analyse(b)
    close = ("almost the same palette" if result["similarity"] > .85 else "close relatives" if result["similarity"] > .65
             else "loosely related" if result["similarity"] > .4 else "clearly different")
    summary = [f"These are {close}: {result['similarity']:.0%} similar by colour and area."]
    if result["shared"]:
        best = min(result["shared"], key=lambda s: s["delta_e"])
        count = len(result["shared"])
        x, y = an[best["a"]], bn[best["b"]]
        pair = f"{x} appears in both" if x == y else f"{x} in A matches {y} in B"
        summary.append(f"{count} {'colour is' if count == 1 else 'colours are'} shared. Closest, {pair}, {best['delta_e']:.1f} ΔE apart.")
    else:
        summary.append("No colour in A has a near match in B.")
    gaps = [("lighter", "darker", (sum(x["oklch"][0] for x in ra["colors"]) / len(a) - sum(x["oklch"][0] for x in rb["colors"]) / len(b)) * 100, 4, "{:.0f} points of mean lightness"),
            ("warmer", "cooler", ra["temperature"] - rb["temperature"], .15, "{:.2f} on the temperature scale"),
            ("more colourful", "quieter", ra["mean_chroma"] - rb["mean_chroma"], .015, "{:.3f} mean chroma")]
    for more, less, gap, least, unit in gaps:
        if abs(gap) >= least:
            summary.append(f"A is {more if gap > 0 else less} than B by {unit.format(abs(gap))}.")
    if len(summary) == 2:
        summary.append("Lightness, temperature and chroma are nearly equal.")
    return {**result, "a": a, "b": b, "summary": summary}
