# /// script
# requires-python = ">=3.12"
# dependencies = ["brotli>=1.1", "fonttools>=4.60"]
# ///
"""Cut a font down to one weight and a few signs, as a small file for a website.

Run it from the repo root. `pnpm --filter site fonts` does so for every font of the website:

    uv run packages/design/scripts/cut-font.py unbounded 600 Kinemate out.woff2
"""

from __future__ import annotations

import argparse
from pathlib import Path

from font_source import FILES, font_at
from fontTools.subset import Options, Subsetter

# What the file says about itself: its name, who made it, and its licence.
NAMES = [0, 1, 2, 3, 4, 5, 6, 13, 14]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("font", choices=FILES)
    parser.add_argument("weight", type=int)
    parser.add_argument("signs")
    parser.add_argument("out", type=Path)
    given = parser.parse_args()

    font = font_at(given.font, given.weight)
    lacks = {sign for sign in given.signs if ord(sign) not in font.getBestCmap()}
    if lacks:
        raise SystemExit(f"{given.font} has no {' '.join(sorted(lacks))}")

    options = Options(layout_features=["kern"], name_IDs=NAMES, hinting=False)
    subsetter = Subsetter(options)
    subsetter.populate(text=given.signs)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(given.out)
    print(f"Wrote {given.out.name}: {given.out.stat().st_size / 1000:.1f} KB")


if __name__ == "__main__":
    main()
