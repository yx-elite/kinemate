"""The fonts that scripts draw from or cut down, each from one pinned place."""

from __future__ import annotations

import io
import urllib.request

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

# Pinned so a font never changes unless this line does.
FONTS = (
    "https://raw.githubusercontent.com/google/fonts/8b80d4f3f73cfe02b69a6f0dc71da5a1cc574bd3/ofl"
)
FILES = {
    "unbounded": "unbounded/Unbounded%5Bwght%5D.ttf",
    "noto-sans-sc": "notosanssc/NotoSansSC%5Bwght%5D.ttf",
}


def font_at(name: str, weight: int) -> TTFont:
    """One weight of a font, as a font of its own."""
    with urllib.request.urlopen(f"{FONTS}/{FILES[name]}") as response:
        data = response.read()
    return instantiateVariableFont(TTFont(io.BytesIO(data)), {"wght": weight})
