"""What a part's program may use besides build123d: the plan's sizes and places, and a few shapes that often go wrong.

In the box this module is called `machine`.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from build123d import (
    Align,
    Axis,
    Box,
    Cylinder,
    GeomType,
    Location,
    Part,
    Plane,
    Pos,
    Solid,
    Vector,
    chamfer,
    fillet,
)


class Sizes:
    """The plan's sizes by name, such as `size.plate_w`, in mm and degrees."""

    def __init__(self, values: dict[str, float]):
        self._values = values

    def __getattr__(self, name: str) -> float:
        try:
            return self._values[name]
        except KeyError:
            raise AttributeError(
                f'the plan has no size "{name}". It has: {", ".join(sorted(self._values))}'
            ) from None


size = Sizes({})
_ports: dict[str, dict[str, Any]] = {}
#: The edges of the part that lie in a joint: nothing here breaks or rounds them.
_sharp: list[list[list[float]]] = []


def port(name: str) -> list[Location]:
    """Every place of one of the part's ports, as a location whose Z points out of the face."""
    if name not in _ports:
        raise ValueError(f'the part has no port "{name}". It has: {", ".join(sorted(_ports))}')
    found = _ports[name]
    out, along = Vector(*found["out"]), Vector(*found["along"])
    return [
        Location(Plane(origin=Vector(*spot), x_dir=along, z_dir=out)) for spot in found["spots"]
    ]


def block(x0: float, x1: float, y0: float, y1: float, z0: float, z1: float) -> Part:
    """A box between two corners."""
    return Pos(min(x0, x1), min(y0, y1), min(z0, z1)) * Box(
        abs(x1 - x0), abs(y1 - y0), abs(z1 - z0), align=(Align.MIN,) * 3
    )


def rod(
    d: float, length: float, at: tuple[float, float, float] = (0, 0, 0), axis: str = "+z"
) -> Part:
    """A round bar from `at` along `axis`."""
    way = Vector(*{"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}[axis[-1]]) * (
        -1 if axis.startswith("-") else 1
    )
    return Location(Plane(origin=Vector(*at), z_dir=way)) * Cylinder(
        d / 2, length, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )


def round_corners(
    solid: Part, radius: float, axis: Axis = Axis.Z, sharp: Iterable[list[list[float]]] = ()
) -> Part:
    """Rounds the outer straight edges along `axis`. Those that can't take the radius stay sharp, and so do those on `sharp`."""
    edges = [
        edge
        for edge in solid.edges().filter_by(axis)
        if _outer(solid, edge) and not any(edge_lies(edge, line) for line in (*sharp, *_sharp))
    ]
    return _one_by_one(solid, edges, radius, fillet)


def break_edges(solid: Part, width: float = 1, faces: Axis | None = None) -> Part:
    """Chamfers the outer edges by `width` x 45°: all of them, or those of the two outermost faces along `faces`."""
    edges = solid.edges()
    if faces is not None:
        groups = solid.faces().sort_by(faces)
        edges = groups[0].edges() + groups[-1].edges()
    free = [
        edge
        for edge in edges
        if _outer(solid, edge) and not any(edge_lies(edge, line) for line in _sharp)
    ]
    return _one_by_one(solid, free, width, chamfer)


def _outer(solid: Part, edge: Any) -> bool:
    """An edge that sticks out. In an inner corner the material goes on beside each of its two faces, and there it would be filled up."""
    if edge.geom_type not in (GeomType.LINE, GeomType.CIRCLE):
        return False
    near = [face for face in solid.faces() if any(other.is_same(edge) for other in face.edges())]
    if len(near) != 2:
        return False
    at = edge.position_at(0.5)
    ways = [face.normal_at(at) for face in near]
    if abs(ways[0].dot(ways[1])) > 0.95:
        return False
    inside = at - (ways[0] + ways[1]).normalized() * 0.05
    beside = at + (ways[0] - ways[1]).normalized() * 0.05
    solids = [solid] if isinstance(solid, Solid) else solid.solids()
    return any(s.is_inside(inside) for s in solids) and not any(s.is_inside(beside) for s in solids)


def edge_lies(edge: Any, line: list[list[float]], far: float = 0.02) -> bool:
    """Whether a straight edge runs along `line` for a part of it."""
    if edge.geom_type != GeomType.LINE:
        return False
    low, high = (Vector(*end) for end in line)
    way = (high - low).normalized()
    ends = [edge.position_at(0), edge.position_at(1)]
    along = sorted((end - low).dot(way) for end in ends)
    if any((end - low - way * (end - low).dot(way)).length > far for end in ends):
        return False
    return min(along[1], (high - low).length) - max(along[0], 0) > 0.5


def finish(solid: Part, asked: dict[str, Any], own: dict[str, float]) -> Part:
    """Breaks every outer edge in the machine's one style, but those that lie in a joint: they stay sharp. `own`: the widths
    a part asks for on its two end faces along an axis."""
    ends = {
        axis: [f for face in (group[0], group[-1]) for f in face.edges()]
        for axis in own
        if (group := solid.faces().sort_by({"x": Axis.X, "y": Axis.Y, "z": Axis.Z}[axis]))
    }
    groups: dict[tuple[str, float], list[Any]] = {}
    for edge in solid.edges():
        if not _outer(solid, edge) or any(edge_lies(edge, line) for line in asked["sharp"]):
            continue
        groove = next((g for g in asked["grooves"] if edge_lies(edge, g["line"])), None)
        end = next((a for a, edges in ends.items() if any(e.is_same(edge) for e in edges)), None)
        if groove:
            key = ("chamfer", groove["width"])
        elif end:
            key = ("chamfer", own[end])
        else:
            key = (asked["style"], asked["width"])
        groups.setdefault(key, []).append(edge)
    # The most first: each one after it finds its edges again, as the ones before may have cut their ends.
    for (style, width), edges in sorted(groups.items(), key=lambda one: -len(one[1])):
        solid = _again(solid, edges, width, chamfer if style == "chamfer" else fillet)
    return solid


def _again(solid: Part, edges: list[Any], amount: float, work: Any) -> Part:
    middles = [edge.position_at(0.5) for edge in edges]
    found = []
    for middle in middles:
        edge = min(solid.edges(), key=lambda e: e.distance_to(middle))
        if edge.distance_to(middle) < 0.01 and not any(edge.is_same(one) for one in found):
            found.append(edge)
    return _one_by_one(solid, found, amount, work)


def _one_by_one(solid: Part, edges: Iterable[Any], amount: float, work: Any) -> Part:
    """All edges in one go, or else as many as the shape can take."""
    edges = list(edges)
    if not edges:
        return solid
    try:
        made = work(edges, amount)
        if made.is_valid and made.volume > 0:
            return made
    except Exception:
        pass
    middles = [edge.position_at(0.5) for edge in edges]
    for middle in middles:
        edge = min(solid.edges(), key=lambda e: (e.position_at(0.5) - middle).length)
        try:
            made = work([edge], amount)
            if made.is_valid and made.volume > 0:
                solid = made
        except Exception:
            continue
    return solid
