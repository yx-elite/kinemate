"""Measures a finished part against what the plan asked for. Every number comes from the solid, never from a picture.

It does not look at: whether a shape Kinora wrote from words looks as the words say, sharp inner corners, thin walls
away from the asked features, and threads (they are drilled, not cut).
"""

from __future__ import annotations

import math
from typing import Any

from build123d import Axis, Cylinder, GeomType, Location, Plane, Solid, Vector
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.TopAbs import TopAbs_REVERSED

from . import kit
from .library import block
from .shapes import LOW, drill, ends_of, head_cutter, places, volume

Json = dict[str, Any]
SLACK = 0.05
ROUND = 2 * math.pi


class Round:
    """A round face of the solid: a hole's wall when it is hollow, a bar or a rounded corner when not."""

    def __init__(self, face: Any):
        surface = BRepAdaptor_Surface(face.wrapped)
        cylinder = surface.Cylinder()
        line = cylinder.Axis()
        self.at = Vector(line.Location().X(), line.Location().Y(), line.Location().Z())
        self.way = Vector(line.Direction().X(), line.Direction().Y(), line.Direction().Z())
        self.d = cylinder.Radius() * 2
        self.turn = surface.LastUParameter() - surface.FirstUParameter()
        bounds = face.bounding_box()
        ends = [Vector(*p).dot(self.way) for p in _corners(bounds)]
        self.low, self.high = min(ends), max(ends)
        # An outward normal that points at the axis means that the material stands outside.
        self.hollow = (
            face.wrapped.Orientation() == TopAbs_REVERSED
        ) == cylinder.Position().Direct()

    def on(self, spot: Vector, way: Vector) -> bool:
        """Is the line through `spot` along `way` its axis?"""
        off = self.at - spot
        return abs(self.way.dot(way)) > 0.9999 and (off - way * off.dot(way)).length < 0.01


def _corners(bounds: Any) -> list[tuple[float, float, float]]:
    return [
        (x, y, z)
        for x in (bounds.min.X, bounds.max.X)
        for y in (bounds.min.Y, bounds.max.Y)
        for z in (bounds.min.Z, bounds.max.Z)
    ]


def measure(solid: Solid, part: Json) -> list[str]:
    """What the solid lacks or has too much, each in one line: what was asked and what was found."""
    rounds = [Round(face) for face in solid.faces().filter_by(GeomType.CYLINDER)]
    found = [
        *_size(solid, part["box"]),
        *_holes(solid, rounds, part),
        *_features(solid, rounds, part),
    ]
    # A shape told in words is only bound by its outer size. Any other one is its blocks and features, no more and no less.
    return found or ([] if part.get("build") else _body(solid, part))


def _body(solid: Solid, part: Json) -> list[str]:
    """Pieces of the blocks that are gone, or that stand where none was asked for. What corners and edges take is let through."""
    asked = _blocks(part)
    for one in part["features"]:
        if one["kind"] == "wedge":
            asked += kit.wedge(one)
    for one in part["features"]:
        if one["kind"] == "pocket":
            asked -= kit.pocket(one)
    asked = drill(asked, part["ports"], part["box"])
    wide = [b - a for a, b in zip(part["box"]["from"], part["box"]["to"], strict=True)]
    slack, ring = 0.0, False
    for one in part["features"]:
        if one["kind"] == "corners":
            slack += (1 - math.pi / 4) * one["r"] ** 2 * wide["xyz".index(one["axis"])]
        elif one["kind"] == "chamfer":
            ring = True
            slack += one["width"] ** 2 * 2 * (sum(wide) - wide["xyz".index(one["axis"])])
        elif one["kind"] == "edges":
            # Every edge of every block may be broken, and all of them in one piece.
            ring = True
            most = max([one["width"], *(groove["width"] for groove in one["grooves"])])
            slack += most**2 / 2 * sum(_edges(block) for block in part["blocks"])
    # Broken edges join the corners they pass into one piece.
    most = 20 + 1.1 * slack * (4 if ring else 1)
    found = []
    for words, rest in (
        ("is missing", asked - solid),
        ("stands where nothing was asked for", solid - asked),
    ):
        pieces = sorted(rest.solids(), key=lambda piece: -piece.volume) if rest is not None else []
        if pieces and pieces[0].volume > most:
            size, at = pieces[0].bounding_box().size, pieces[0].center()
            found.append(
                f"{pieces[0].volume:.0f} mm3 of material {words} round ({at.X:.1f}, {at.Y:.1f}, {at.Z:.1f}), {size.X:.1f} x {size.Y:.1f} x {size.Z:.1f} mm"
            )
    return found


def _edges(block: Json) -> float:
    """How long all edges of a block are, in mm."""
    if block["shape"] == "box":
        return 4 * sum(b - a for a, b in zip(block["from"], block["to"], strict=True))
    return 2 * math.pi * (block["d"] + block["bore"])


def _size(solid: Solid, asked: Json) -> list[str]:
    bounds = solid.bounding_box()
    found = []
    for axis, low, high, least, most in zip(
        "XYZ", bounds.min, bounds.max, asked["from"], asked["to"], strict=True
    ):
        if abs(low - least) > SLACK or abs(high - most) > SLACK:
            found.append(
                f"outer size along {axis}: asked {least:.2f} to {most:.2f}, found {low:.2f} to {high:.2f}"
            )
    return found


def _holes(solid: Solid, rounds: list[Round], part: Json) -> list[str]:
    found: list[str] = []
    known: set[int] = set()
    for port in part["ports"]:
        hole, out = port["hole"], Vector(*port["out"])
        if not hole:
            continue
        for what, d, depth in [("holes", hole["d"], hole["depth"])] + (
            [("counterbores", hole["head"]["d"], hole["head"]["depth"])]
            if hole["head"] and not hole["head"].get("angle")
            else []
        ):
            good = 0
            wrong = ""
            spots = [end for p in port["spots"] for end in ends_of(port, Vector(*p))]
            for spot in spots:
                walls = [
                    (k, r)
                    for k, r in enumerate(rounds)
                    if r.hollow and abs(r.d - d) < 0.01 and r.on(spot, out)
                ]
                known.update(k for k, _ in walls)
                if not walls:
                    continue
                deep = _depth([r for _, r in walls], spot.dot(out), out)
                if (
                    depth is not None
                    and abs(deep - depth) > SLACK
                    and not (deep < depth and _opens(solid, spot, out, d, deep, depth))
                ):
                    wrong = f", one is {deep:.2f} deep and not {depth:.2f}"
                    continue
                good += 1
            if good < len(spots):
                found.append(
                    f'port "{port["name"]}": asked {len(port["spots"])} {what} d {d:g}'
                    + (f" x {depth:g} deep" if depth is not None else " right through")
                    + f", found {good}{wrong}"
                )
        if hole["head"] and hole["head"].get("angle"):
            good = sum(_sunk(solid, place, hole["head"]) for place in places(port))
            if good < len(port["spots"]):
                found.append(
                    f'port "{port["name"]}": asked {len(port["spots"])} sinks of 90 degrees d {hole["head"]["d"]:g}, found {good}'
                )
    asked = [one for one in part["features"] if one["kind"] == "pocket"]
    bores = [b for b in part["blocks"] if b["shape"] == "round" and b["bore"]]
    for k, one in enumerate(rounds):
        whole = (
            sum(
                r.turn
                for r in rounds
                if r.hollow and abs(r.d - one.d) < 0.01 and r.on(one.at, one.way)
            )
            > ROUND - 0.1
        )
        if (
            not one.hollow
            or k in known
            or not whole
            or _in_pocket(one, asked)
            or any(one.on(Vector(*b["at"]), Vector(*b["axis"])) for b in bores)
        ):
            continue
        at = one.at + one.way * ((one.low + one.high) / 2 - one.at.dot(one.way))
        found.append(
            f"a hole d {one.d:.2f} nobody asked for at ({at.X:.1f}, {at.Y:.1f}, {at.Z:.1f})"
        )
        known.update(j for j, r in enumerate(rounds) if r.hollow and r.on(one.at, one.way))
    return found


def _sunk(solid: Solid, place: Location, head: Json) -> bool:
    """Is a sink for a countersunk head there: empty inside its cone, with material right round it?"""
    down = Location((0, 0, 0), (180, 0, 0))
    inner, outer = (
        place * down * head_cutter(head, 0, way * SLACK * 2 - 0.001 * (way < 0)) for way in (-1, 1)
    )
    shell = outer - inner
    full = volume((shell & solid).wrapped) / volume(shell.wrapped)
    return volume((inner & solid).wrapped) < 0.01 and 0.3 < full < 0.8


def _opens(solid: Solid, spot: Vector, out: Vector, d: float, deep: float, depth: float) -> bool:
    """Is a hole whose wall ends early still drilled to its full depth, because it opens into a bore or a pocket there?"""
    rest = Cylinder(d / 2 - 0.02, depth - deep, align=LOW)
    left = solid & (Location(Plane(origin=spot - out * depth, z_dir=out)) * rest)
    return sum(volume(one.wrapped) for one in (left.solids() if left else [])) < 0.01


def _depth(walls: list[Round], top: float, out: Vector) -> float:
    """How deep a hole goes from its mouth at `top`. Another one of its size may come from the far side, so only walls that meet count."""
    spans = sorted(
        tuple(sorted(top - r.way.dot(out) * end for end in (r.low, r.high))) for r in walls
    )
    deep = spans[0][1]
    for near, far in spans:
        if near <= deep + SLACK:
            deep = max(deep, far)
    return deep


def _in_pocket(one: Round, pockets: list[Json]) -> bool:
    at = one.at + one.way * ((one.low + one.high) / 2 - one.at.dot(one.way))
    return any(
        all(
            low - 1 <= value <= high + 1
            for low, value, high in zip(p["from"], at, p["to"], strict=True)
        )
        for p in pockets
    )


def _features(solid: Solid, rounds: list[Round], part: Json) -> list[str]:
    found: list[str] = []
    for one in part["features"]:
        kind = one["kind"]
        if kind in ("pocket", "clear"):
            tool = (
                kit.pocket(one, -SLACK)
                if kind == "pocket"
                else block(*(v for pair in zip(one["from"], one["to"], strict=True) for v in pair))
            )
            left = volume((tool & solid).wrapped) if tool is not None else 0.0
            if left > 1:
                found.append(
                    f'{"pocket" if kind == "pocket" else "room to keep free"} "{one["name"]}": {left:.0f} mm3 of material still stand in it'
                )
            if kind == "pocket" and volume((kit.pocket(one, 0) & _blocks(part)).wrapped) < 1:
                found.append(f'pocket "{one["name"]}" lies outside the part: it takes nothing away')
        elif kind == "wedge":
            rib = kit.wedge(one)
            lacks = volume(rib.wrapped) - volume((rib & solid).wrapped)
            if lacks > volume(rib.wrapped) * 0.1:
                found.append(
                    f'rib "{one["name"]}": {lacks:.0f} of its {volume(rib.wrapped):.0f} mm3 are missing'
                )
        elif kind == "corners":
            way = Vector(*(1.0 if one["axis"] == axis else 0.0 for axis in "xyz"))
            seen = {
                (round(r.at.X, 2), round(r.at.Y, 2), round(r.at.Z, 2))
                if way.Z < 0.5
                else (round(r.at.X, 2), round(r.at.Y, 2))
                for r in rounds
                if not r.hollow
                and abs(r.d / 2 - one["r"]) < 0.01
                and abs(r.way.dot(way)) > 0.9999
                and r.turn < ROUND - 0.1
            }
            least = one["n"] or 1
            if len(seen) < least:
                found.append(
                    f"asked {'' if one['n'] else 'at least '}{least} corners r {one['r']:g} along {one['axis']}, found {len(seen)}"
                )
        elif kind == "chamfer":
            axis = {"x": Axis.X, "y": Axis.Y, "z": Axis.Z}[one["axis"]]
            slopes = [
                f
                for f in solid.faces()
                if f.geom_type in (GeomType.PLANE, GeomType.CONE)
                and abs(abs(_normal(f).dot(axis.direction)) - math.sqrt(0.5)) < 0.01
            ]
            if not any(abs(_reach(f, axis) - one["width"]) < 0.02 for f in slopes):
                found.append(
                    f"asked edges broken {one['width']:g} x 45 degrees along {one['axis']}, found none"
                )
    return found


def _normal(face: Any) -> Vector:
    return face.normal_at(None)


def _reach(face: Any, axis: Axis) -> float:
    return abs(face.bounding_box().size.dot(axis.direction))


def _blocks(part: Json) -> Any:
    from .shapes import from_blocks

    return from_blocks(part["blocks"])
