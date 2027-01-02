"""Real teeth on a made part: gears, worms and the wheels they turn, racks, and the thread of a ball screw.

The plan gives each as numbers, and how far its teeth stand from where they would, so that two that mesh
fit into each other where the machine stands at rest. All but a rack are one outline that repeats round an
axis: its points make the exact body as well as the light one on the screen.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass, replace
from typing import Any

import numpy as np
from build123d import Cylinder, Edge, Face, Location, Part, Plane, Solid, Vector, Wire
from OCP.BRepBuilderAPI import (
    BRepBuilderAPI_MakeEdge,
    BRepBuilderAPI_MakeFace,
    BRepBuilderAPI_MakeSolid,
    BRepBuilderAPI_Sewing,
)
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.collections import Array1_double as Reals
from OCP.collections import Array1_gp_Pnt as gp_Pnts
from OCP.collections import Array1_int as Whole
from OCP.collections import Array2_gp_Pnt as gp_Pnts2
from OCP.Geom import Geom_BSplineCurve, Geom_BSplineSurface
from OCP.gp import gp_Pnt
from OCP.TopAbs import TopAbs_IN
from OCP.TopoDS import TopoDS
from scipy.interpolate import make_interp_spline

from .mesh import joined, packed, triangles
from .shapes import LOW, drill
from .teeth import HEAD, ROOT, Teeth, flank, span
from .wheel import space as wheel_space

Json = dict[str, Any]
#: Pieces of an outline, each a smooth line of (radius, angle) that starts where the one before ends.
Outline = list[np.ndarray]
#: How many points of the root curve and of the involute a tooth's outline is drawn through.
POINTS = (7, 9)
#: How far a cutter stands out over the tips, in modules.
OUT = 0.3
#: The groove of a ball screw: how round it is, and how far out the balls run, in ball diameters.
GROOVE, RUNS = 0.53, 0.12


@dataclass
class Ring:
    """The toothed ring of a part. What lies inside `core` belongs to the part, and is the same with or without teeth."""

    count: int
    width: float
    core: float
    #: The outline of one of its repeats at a height, its points one way round.
    at: Callable[[float], Outline]
    heights: np.ndarray
    #: After this height the same comes again: the lead of a screw. Its heights go over one.
    again: float | None = None


def teeth_of(one: Json) -> Teeth:
    return Teeth(
        one["module"],
        one["count"],
        one["pressure"],
        abs(one["helix"]),
        one["shift"],
        one["thinner"],
    )


def frame(one: Json) -> Location:
    """Where its own axes stand in the part: z along the axis, x where the angles start."""
    return Location(
        Plane(origin=Vector(*one["at"]), x_dir=Vector(*one["start"]), z_dir=Vector(*one["axis"]))
    )


def _round(r: float, a: float, b: float) -> np.ndarray:
    """A piece of a circle, with a point every 10 degrees or closer."""
    angles = np.linspace(a, b, max(3, math.ceil(abs(math.degrees(b - a)) / 10)) + 1)
    return np.stack([np.full(len(angles), r), angles], axis=1)


def _on(piece: np.ndarray, turn: float) -> np.ndarray:
    """A piece of an outline, turned on."""
    return piece + np.array([0, turn])


def _gear(one: Json) -> Ring:
    """A tooth with half a root on each side, turned on along the gear when it is helical."""
    t, width = teeth_of(one), one["width"]
    root, rise = flank(t, POINTS[1])
    root = root[np.unique(np.linspace(0, len(root) - 1, POINTS[0]).astype(int))]
    half, low, thin = math.pi / t.count, root[0][1], rise[-1][1]
    left = [1, -1] * np.ones((1, 2))
    tooth = [
        _round(root[0][0], -half, -low),
        root * left,
        rise * left,
        _round(rise[-1][0], -thin, thin),
        rise[::-1],
        root[::-1],
        _round(root[0][0], low, half),
    ]
    turn = 2 * math.tan(math.radians(one["helix"])) / t.reference
    first = one["phase"] * 2 * half
    steps = max(1, math.ceil(abs(math.degrees(turn * width)) / 6))
    if steps > 1:
        steps = max(steps, 2)
    return Ring(
        t.count,
        width,
        t.root / 2 - 0.5 * t.module,
        lambda z: [_on(piece, first + turn * z) for piece in tooth],
        np.linspace(0, width, steps + 1),
    )


def _wheel(one: Json) -> Ring:
    """A worm wheel: at each height the space its worm's own thread leaves, with half a tooth on each side."""
    worm, width, m = one["worm"], one["width"], one["module"]
    half, first = math.pi / one["count"], (one["phase"] + 0.5) * 2 * math.pi / one["count"]

    def at(z: float) -> Outline:
        left, right = wheel_space(one, worm, z - width / 2, sum(POINTS))
        # The teeth lean along the wheel, so one repeat starts and ends in the middle of a tip at every height.
        end = (right[-1][1] + left[0][1]) / 2 + half
        pieces = [
            _round(left[0][0], end - 2 * half, left[0][1]),
            left,
            _round(left[-1][0], left[-1][1], right[0][1]),
            right,
            _round(right[-1][0], right[-1][1], end),
        ]
        return [_on(piece, first) for piece in pieces]

    deep = m * one["count"] / 2 - (ROOT - one["shift"]) * m
    return Ring(one["count"], width, deep - 0.5 * m, at, np.linspace(0, width, 9))


def _screw(one: Json, profile: list[list[tuple[float, float]]], lead: float, core: float) -> Ring:
    """A body whose section along the axis is `profile`, (radius, distance along) once for each start, carried round a helix."""
    hand, width = math.copysign(1, one["helix"]), one["width"]
    first = -hand * one["phase"] * 2 * math.pi / one["count"]
    pieces = []
    for points in profile:
        # Further along the axis is the same as further back round it.
        line = np.array(points, dtype=float) * [1, -hand * 2 * math.pi / lead] + [0, first]
        flat = np.ptp(line[:, 0]) < 1e-9
        pieces.append(_round(line[0][0], line[0][1], line[-1][1]) if flat else line)
    if hand > 0:
        pieces = [line[::-1] for line in pieces[::-1]]
    heights = np.linspace(0, lead, 25)
    return Ring(
        one["count"],
        width,
        core,
        lambda z: [_on(line, hand * 2 * math.pi * z / lead) for line in pieces],
        heights,
        lead,
    )


def _worm(one: Json) -> Ring:
    """A worm with straight sides in the plane of its axis (form A of ISO 1122-2). Its module is the one along the axis."""
    m, lean, r = one["module"], math.radians(one["pressure"]), one["d"] / 2
    lead = math.pi * m * one["count"]
    steep = math.tan(lean) / math.cos(math.atan(lead / (2 * math.pi * r)))
    half = math.pi * m / 4 - one["thinner"] / 2
    low, high = r - ROOT * m, r + HEAD * m
    foot, top, end = half + (r - low) * steep, half - (high - r) * steep, math.pi * m / 2
    side = [(low + (high - low) * k / 3, foot + (top - foot) * k / 3) for k in range(4)]
    profile = [
        [(low, -end), (low, -foot)],
        [(q, -a) for q, a in side],
        [(high, -top), (high, top)],
        side[::-1],
        [(low, foot), (low, end)],
    ]
    return _screw(one, profile, lead, low - 0.3 * m)


def _ball(one: Json) -> Ring:
    """A shaft with the round groove its balls run in, once for each start."""
    r, lead, ball = one["d"] / 2, one["lead"], one["ball"]
    bend, middle = GROOVE * ball, r + RUNS * ball
    wide = math.sqrt(bend**2 - (middle - r) ** 2)
    lean = math.asin(wide / bend)
    groove = [
        (middle - bend * math.cos(a), bend * math.sin(a)) for a in np.linspace(-lean, lean, 13)
    ]
    end = lead / one["count"] / 2
    profile = [[(r, -end), (r, -wide)], groove, [(r, wide), (r, end)]]
    return _screw(one, profile, lead, middle - bend - 0.3)


RINGS = {"gear": _gear, "wheel": _wheel, "worm": _worm, "ball": _ball}


def ring_body(ring: Ring) -> Solid:
    """The ring as an exact body, with a plain bore as wide as its core."""
    around = [Location((0, 0, 0), (0, 0, 360 / ring.count * k)) for k in range(ring.count)]
    times = math.floor(ring.width / ring.again + 1e-9) if ring.again else 1
    sheets = [_Sheet(line) for line in _sheets(ring, ring.heights)]
    sides = [
        sheet.face().moved(Location((0, 0, ring.again * k)) if k else Location())
        for sheet in sheets
        for k in range(times)
    ]
    last = sheets
    done = times * ring.again if ring.again else ring.width
    if ring.width - done > 1e-6:
        steps = max(4, math.ceil(24 * (ring.width - done) / ring.again))
        last = [_Sheet(line) for line in _sheets(ring, np.linspace(done, ring.width, steps + 1))]
        sides += [sheet.face() for sheet in last]
    lift = Location((0, 0, ring.width - float(last[0].points[-1, 0, 2])))
    rims = [
        [sheet.end(0) for sheet in sheets],
        [sheet.end(-1).moved(lift) for sheet in last],
    ]
    ends = [
        Face(
            Wire([edge.moved(at) for at in around for edge in rim]),
            [Wire.make_circle(ring.core, Plane(origin=(0, 0, z)))],
        )
        for rim, z in zip(rims, (0, ring.width), strict=True)
    ]
    wall = Cylinder(ring.core, ring.width, align=LOW).faces()
    bore = next(face for face in wall if face.geom_type.name == "CYLINDER")
    return _sewn([*ends, bore, *(side.moved(at) for at in around for side in sides)])


def _sheets(ring: Ring, heights: np.ndarray) -> list[np.ndarray]:
    """What each piece of the outline leaves behind along the axis: points by height, then along the piece."""
    levels = [[_at(piece, float(z)) for piece in ring.at(float(z))] for z in heights]
    return [np.stack([level[n] for level in levels]) for n in range(len(levels[0]))]


def _at(polar: np.ndarray, z: float) -> np.ndarray:
    r, a = polar[:, 0], polar[:, 1]
    return np.stack([r * np.cos(a), r * np.sin(a), np.full(len(r), z)], axis=1)


class _Sheet:
    """A smooth face through a grid of points. Two that share a row of points share the whole line there, so they join exactly."""

    def __init__(self, points: np.ndarray):
        self.points = points
        rows, across = points.shape[:2]
        apart = np.linalg.norm(np.diff(points, axis=1), axis=2).mean(0)
        u = np.concatenate([[0], np.cumsum(apart)]) / apart.sum()
        v = np.linspace(0, 1, rows)
        self.ku, self.kv = min(3, across - 1), min(3, rows - 1)
        along = make_interp_spline(v, points, self.kv, axis=0)
        over = make_interp_spline(u, along.c, self.ku, axis=1)
        self.poles, self.tu, self.tv = over.c, over.t, along.t

    def face(self) -> Face:
        poles = gp_Pnts2(1, len(self.poles), 1, self.poles.shape[1])
        for i, row in enumerate(self.poles):
            for j, p in enumerate(row):
                poles.SetValue(i + 1, j + 1, gp_Pnt(*map(float, p)))
        (ku, mu), (kv, mv) = _knots(self.tu), _knots(self.tv)
        surface = Geom_BSplineSurface(poles, ku, kv, mu, mv, self.ku, self.kv)
        return Face(BRepBuilderAPI_MakeFace(surface, 1e-7).Face())

    def end(self, which: int) -> Edge:
        poles = gp_Pnts(1, len(self.poles))
        for i, p in enumerate(self.poles[:, which]):
            poles.SetValue(i + 1, gp_Pnt(*map(float, p)))
        return Edge(
            BRepBuilderAPI_MakeEdge(Geom_BSplineCurve(poles, *_knots(self.tu), self.ku)).Edge()
        )


def _knots(t: np.ndarray) -> tuple[Reals, Whole]:
    values, often = np.unique(t, return_counts=True)
    knots, times = Reals(1, len(values)), Whole(1, len(values))
    for k, (value, n) in enumerate(zip(values, often, strict=True)):
        knots.SetValue(k + 1, float(value))
        times.SetValue(k + 1, int(n))
    return knots, times


def _sewn(faces: list[Face]) -> Solid:
    sewn = BRepBuilderAPI_Sewing(1e-4)
    for face in faces:
        sewn.Add(face.wrapped)
    sewn.Perform()
    made = Solid(BRepBuilderAPI_MakeSolid(TopoDS.Shell(sewn.SewedShape())).Solid())
    return made if made.volume > 0 else Solid(made.wrapped.Reversed())


def ring_mesh(ring: Ring) -> dict[str, np.ndarray]:
    """The ring as few triangles, with a line along every sharp edge. Its bore is left open: the part fills it."""
    if ring.again:
        # Points as far apart round it as its heights turn it: then the triangles follow the thread.
        turns = ring.width / ring.again
        a_turn = 24 if turns < 15 else 16
        thin = replace(ring, at=lambda z: [_even(line, a_turn) for line in ring.at(z)])
        sheets = _sheets(thin, np.linspace(0, ring.width, math.ceil(turns * a_turn) + 1))
    else:
        sheets = _sheets(ring, ring.heights)
    grown = []
    for at in sheets:
        across, up = (np.gradient(at, axis=k, edge_order=min(2, at.shape[k] - 1)) for k in (1, 0))
        out = np.cross(across, up)
        grown.append(out / np.linalg.norm(out, axis=-1, keepdims=True))
    if not ring.again:
        few = [_needed(sheet[0], ring.core / 500) for sheet in sheets]
        sheets = [sheet[:, kept] for sheet, kept in zip(sheets, few, strict=True)]
        grown = [out[:, kept] for out, kept in zip(grown, few, strict=True)]
    about = [_turn(k * 2 * math.pi / ring.count) for k in range(ring.count)]
    following = [*grown[1:], grown[0] @ _turn(2 * math.pi / ring.count)]
    sharp = [
        (one[:, -1] * other[:, 0]).sum(-1).min() < 0.94
        for one, other in zip(grown, following, strict=True)
    ]
    points, normals, index, lines = [], [], [], []
    count = 0

    def add(at: np.ndarray, out: np.ndarray, threes: np.ndarray) -> None:
        nonlocal count
        points.append(at.reshape(-1, 3))
        normals.append(out.reshape(-1, 3))
        index.append(threes + count)
        count += at.size // 3

    for turn in about:
        for sheet, out, edge in zip(sheets, grown, sharp, strict=True):
            at = sheet @ turn
            add(at, out @ turn, _quads(sheet))
            if edge:
                lines.append(_pairs(at[:, -1]))
        for end, way in ((0, -1), (-1, 1)):
            rim = np.concatenate([sheet[end] for sheet in sheets]) @ turn
            inner = rim * [1, 1, 0] * ring.core / np.linalg.norm(rim[:, :2], axis=1)[:, None]
            cap = np.stack([inner + rim * [0, 0, 1], rim])
            add(cap, np.broadcast_to([0.0, 0.0, way], cap.shape), _quads(cap)[:, ::-way])
            lines.append(_pairs(rim))
    return {
        "points": np.concatenate(points),
        "normals": np.concatenate(normals),
        "index": np.concatenate(index),
        "edges": np.concatenate(lines),
    }


def _even(line: np.ndarray, a_turn: int) -> np.ndarray:
    """A smooth line of (radius, angle) with points evenly round."""
    (_, first), (_, last) = line[0], line[-1]
    angles = np.linspace(first, last, max(1, round(abs(last - first) / 2 / math.pi * a_turn)) + 1)
    return np.stack([np.interp(angles, line[:, 1], line[:, 0]), angles], axis=1)


def _needed(line: np.ndarray, slack: float) -> list[int]:
    """The points a line can't do without: what is left out lies less than `slack` beside it."""

    def between(a: int, b: int) -> list[int]:
        if b - a < 2:
            return []
        way = line[b] - line[a]
        off = np.linalg.norm(np.cross(line[a + 1 : b] - line[a], way), axis=1)
        k = a + 1 + int(off.argmax())
        if off.max() < slack * np.linalg.norm(way):
            return []
        return [*between(a, k), k, *between(k, b)]

    return [0, *between(0, len(line) - 1), len(line) - 1]


def _turn(angle: float) -> np.ndarray:
    c, s = math.cos(angle), math.sin(angle)
    return np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])


def _quads(sheet: np.ndarray) -> np.ndarray:
    """The triangles of a sheet of points that looks to the right of the way it goes, each four points cut along the shorter way."""
    rows, across = sheet.shape[:2]
    a = (np.arange(rows - 1)[:, None] * across + np.arange(across - 1)).ravel()
    b, c, d = a + 1, a + across, a + across + 1
    flat = sheet.reshape(-1, 3)
    if (
        np.linalg.norm(flat[d] - flat[a], axis=1).sum()
        < np.linalg.norm(flat[c] - flat[b], axis=1).sum()
    ):
        return np.concatenate([np.stack([a, b, d], 1), np.stack([a, d, c], 1)])
    return np.concatenate([np.stack([a, b, c], 1), np.stack([b, d, c], 1)])


def _pairs(line: np.ndarray) -> np.ndarray:
    return np.stack([line[:-1], line[1:]], axis=1).reshape(-1, 3)


def _rack_cutters(one: Json) -> list[Solid]:
    """The teeth of a rack run along z from its start, look to x with the tips at 0, and go across y."""
    m, lean, slant = one["module"], math.radians(one["pressure"]), math.radians(one["helix"])
    pitch = math.pi * m / math.cos(slant)
    half = pitch / 4 + one["thinner"] / 2
    steep = math.tan(lean) / math.cos(slant)
    low, high, wide = -(ROOT + HEAD) * m, OUT * m, one["width"]
    made = []
    for k in range(-2, one["count"] + 3):
        middle = (k + 0.5 + one["phase"]) * pitch
        ends = []
        for y in (-wide / 2 - 0.01, wide / 2 + 0.01):
            z = middle - y * math.tan(slant)
            corners = [
                (x, z + s * (half + (x + m) * steep))
                for x, s in ((high, -1), (low, -1), (low, 1), (high, 1))
            ]
            ends.append(Wire.make_polygon([Vector(x, y, at) for x, at in corners]))
        made.append(Solid.loft(ends, True))
    return made


def toothed(solid: Solid, part: Json) -> tuple[Solid, list[Json]]:
    """The finished part with its real teeth, and the light meshes of its rings. The part itself has only what the teeth stand out of."""
    made, rings = Part() + solid, []
    for one in teeth_in(part):
        where = frame(one)
        if one["form"] == "rack":
            made -= [where * cutter for cutter in _rack_cutters(one)]
            continue
        ring = RINGS[one["form"]](one)
        rings.append((one, ring))
        made = bared(made, one, ring) + where * ring_body(ring)
    made = made.clean()
    if rings:
        made = Part() + drill(made, _in_teeth(part, rings), part["box"])
    return made.solids()[0], rings


def bared(solid: Any, one: Json, ring: Ring) -> Part:
    """The part without the ring where its teeth go."""
    wide = Cylinder(one["tip"] / 2 + 1, ring.width, align=LOW) - Cylinder(
        ring.core, ring.width, align=LOW
    )
    return Part() + solid - frame(one) * wide


def _in_teeth(part: Json, rings: list[Json]) -> list[Json]:
    """Ports with a hole that starts among the teeth, such as one for a set screw. They are drilled again through the teeth."""
    found = []
    for port in part["ports"]:
        for one, ring in rings:
            spot, way = Vector(*port["at"]) - Vector(*one["at"]), Vector(*one["axis"])
            up = spot.dot(way)
            if (
                port["hole"]
                and -0.01 < up < ring.width + 0.01
                and (spot - way * up).length > ring.core
            ):
                found.append(port)
    return found


def teeth_in(part: Json) -> list[Json]:
    return [one for one in part["features"] if one["kind"] == "teeth"]


def light(blank: Solid, solid: Solid, rings: list[tuple[Json, Ring]]) -> dict[str, Any]:
    """A toothed part's triangles. Its rings have light ones of their own, and the rest is meshed as any other part."""
    if not rings:
        return packed(triangles(solid.wrapped))
    rest: Any = blank
    for one, ring in rings:
        rest = bared(rest, one, ring)
    meshes = [triangles(Part(rest.wrapped).wrapped)] if rest.volume > 1e-6 else []
    for one, ring in rings:
        at, across = Vector(*one["at"]), Vector(*one["axis"]).cross(Vector(*one["start"]))
        turn = np.array([one["start"], [*across], one["axis"]], dtype=float)
        if meshes:
            # Where the ring sits on the rest there is no edge.
            pairs = meshes[0]["edges"].reshape(-1, 2, 3)
            own = (pairs - np.array([*at])) @ turn.T
            inside = abs(np.hypot(own[..., 0], own[..., 1]) - ring.core) < 0.01
            level = (abs(own[..., 2]) < 0.01) | (abs(own[..., 2] - ring.width) < 0.01)
            meshes[0]["edges"] = pairs[~(inside & level).all(1)].reshape(-1, 3)
        made = ring_mesh(ring)
        made |= {key: made[key] @ turn for key in ("points", "normals", "edges")}
        made |= {key: made[key] + np.array([*at]) for key in ("points", "edges")}
        meshes.append(made)
    return packed(joined(meshes))


def faults_of(solid: Any, part: Json) -> list[str]:
    """Measures the teeth on the finished solid: a tooth and a space wherever one must be, at both ends."""
    found = []
    if not solid.is_valid:
        return ["With its teeth the shape is broken: OpenCascade finds it not valid"]
    look = BRepClass3d_SolidClassifier(solid.wrapped)

    def inside(place: Location, at: tuple[float, float, float]) -> bool:
        p = (place * Location(at)).position
        look.Perform(gp_Pnt(p.X, p.Y, p.Z), 1e-6)
        return bool(look.State() == TopAbs_IN)

    for one in teeth_in(part):
        place, wrong = frame(one), 0
        spots = list(_spots(one))
        for tooth, space in spots:
            wrong += not inside(place, tooth)
            wrong += inside(place, space)
        if wrong:
            found.append(
                f'teeth "{one["name"]}": {wrong} of {2 * len(spots)} teeth and spaces are not where they must be'
            )
    return found


def _spots(one: Json) -> Any:
    """The middle of teeth and of the spaces beside them, half as high as the teeth, in their own frame."""
    form, width, count, phase = one["form"], one["width"], one["count"], one["phase"]
    for z in (0.02 * width, 0.98 * width):
        if form == "rack":
            slant = math.radians(one["helix"])
            pitch = math.pi * one["module"] / math.cos(slant)
            y = z - width / 2
            for k in range(1, count - 1):
                # Of a rack the outline starts with a tooth.
                along = (k + phase) * pitch - y * math.tan(slant)
                yield (-one["module"], y, along), (-one["module"], y, along + pitch / 2)
            continue
        r = one["d"] / 2
        if form in ("gear", "wheel"):
            r += one["shift"] * one["module"]
            turn = (
                2 * math.tan(math.radians(one["helix"])) / one["d"] * z if form == "gear" else None
            )
            if turn is None:
                z, turn = width / 2, 0.0
            first = phase * 2 * math.pi / count
        else:
            hand = math.copysign(1, one["helix"])
            turn, first = hand * 2 * math.pi * z / one["lead"], -hand * phase * 2 * math.pi / count
            r -= 0.15 * one["ball"]
        for k in range(0, count, max(1, count // 24)):
            angles = [first + turn + (k + half) * 2 * math.pi / count for half in (0, 0.5)]
            tooth, space = ((r * math.cos(a), r * math.sin(a), z) for a in angles)
            yield (space, tooth) if form == "ball" else (tooth, space)


def span_of(one: Json) -> tuple[int, float] | None:
    """The teeth a micrometer goes over and what it reads, when it reaches over them in the gear's width."""
    if one["form"] != "gear":
        return None
    k, size = span(teeth_of(one))
    return (k, size) if size * math.sin(math.radians(abs(one["helix"]))) < one["width"] else None
