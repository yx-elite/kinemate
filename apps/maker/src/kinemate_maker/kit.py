"""Our own kit: a part's finished shape straight from the plan's data, with no program of Kinora's.

Blocks joined, ribs added, outer corners rounded, pockets cut and edges broken, but where the part meets another. What it can't do is measured
afterwards (see measure.py), and then Kinora writes the part.
"""

from __future__ import annotations

from typing import Any

from build123d import Axis, Face, Part, Solid, Vector, Wire, extrude, fillet

from .library import block, break_edges, finish, rod, round_corners
from .shapes import from_blocks

Json = dict[str, Any]
AXES = {"x": Axis.X, "y": Axis.Y, "z": Axis.Z}


def shape(part: Json) -> Part:
    """The part without its holes."""
    made = from_blocks(part["blocks"])
    features = part["features"]
    for one in features:
        if one["kind"] == "wedge":
            made += wedge(one)
    if len(part["blocks"]) > 1:
        made = made.clean()
    edges = next((one for one in features if one["kind"] == "edges"), None)
    for one in features:
        if one["kind"] == "corners":
            sharp = edges["sharp"] if edges else []
            made = round_corners(_solid(made), one["r"], AXES[one["axis"]], sharp)
    for one in features:
        if one["kind"] == "pocket":
            made -= pocket(one)
    if edges:
        own = {one["axis"]: one["width"] for one in features if one["kind"] == "chamfer"}
        return finish(_solid(made), edges, own)
    for one in features:
        if one["kind"] == "chamfer":
            made = break_edges(_solid(made), one["width"], AXES[one["axis"]])
    return made


def _solid(made: Part) -> Any:
    solids = made.solids()
    return solids[0] if len(solids) == 1 else made


def pocket(one: Json, grow: float = 0.0) -> Part:
    """What a pocket takes away. `grow` makes it a little smaller when below 0."""
    low, high = [at - grow for at in one["from"]], [at + grow for at in one["to"]]
    made = block(*(corner[k] for k in range(3) for corner in (low, high)))
    radius = one["r"] + grow
    if radius <= 0.01:
        return made
    up, *flat = sorted(range(3), key=lambda k: -abs(one["opens"][k]))
    long, short = sorted(flat, key=lambda k: low[k] - high[k])
    half = (high[short] - low[short]) / 2
    if radius < half - 0.01:
        made = fillet(made.edges().filter_by(AXES["xyz"[up]]), radius)
    else:
        made = _slot(low, high, (up, long, short), half)
    for spot in one.get("relief", []):
        at = (*(low[k] if k == up else spot[k] for k in range(3)),)
        made += rod(2 * radius, high[up] - low[up], at, "xyz"[up])
    return made


def _slot(low: list[float], high: list[float], axes: tuple[int, int, int], r: float) -> Part:
    """A pocket as wide as its two rounds: a slot, or one plain bore when it is no longer than wide."""
    up, long, short = axes
    ends = []
    for at in sorted({round(low[long] + r, 6), round(high[long] - r, 6)}):
        foot = [0.0, 0.0, 0.0]
        foot[up], foot[long], foot[short] = low[up], at, low[short] + r
        ends.append(foot)
    made = rod(2 * r, high[up] - low[up], (*ends[0],), "xyz"[up])
    if len(ends) == 1:
        return made
    corners = [[*low], [*high]]
    corners[0][long], corners[1][long] = ends[0][long], ends[1][long]
    between = block(*(corner[k] for k in range(3) for corner in corners))
    return (made + between + rod(2 * r, high[up] - low[up], (*ends[1],), "xyz"[up])).clean()


def wedge(one: Json, sunk: float = 0.2) -> Solid:
    """A rib in a corner. It sinks a little into both walls, or the pieces would only touch."""
    corner, (a, b) = Vector(*one["corner"]), (Vector(*leg) for leg in one["legs"])
    into_a, into_b = a.normalized() * sunk, b.normalized() * sunk
    sloped = [corner + a - into_b, corner + a, corner + b, corner + b - into_a]
    face = Face(Wire.make_polygon([corner - into_a - into_b, *sloped]))
    return extrude(face, one["thick"] / 2, dir=tuple(a.cross(b).normalized()), both=True).solids()[
        0
    ]
