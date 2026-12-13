"""Writes shared/color-names.json, the frontend's copy of the colour vocabulary. Run after editing the lexicon."""
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from chroia.vibe.lexicon import COLOURS, name_colours  # noqa: E402

rng = random.Random(7)
cases = [[f"#{rng.randrange(1 << 24):06x}" for _ in range(6)] for _ in range(12)]
cases.append(["#729a8f", "#bcb69c", "#203e2c", "#000000", "#ffffff", "#808080"])
data = {"names": {n.capitalize(): h for n, h in COLOURS.items()}, "cases": [{"hexes": c, "names": name_colours(c)} for c in cases]}
(ROOT / "shared" / "color-names.json").write_text(json.dumps(data, indent=1) + "\n", "utf8", newline="\n")
