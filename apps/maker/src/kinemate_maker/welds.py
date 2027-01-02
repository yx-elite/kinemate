"""The welds of a part put together from pieces: where their seams run on the real solids, what kind each is, whether a
torch gets there, and what stands too near.

It does not look at: how the heat bends the part, the order of welding, and seams under a part that is screwed on.
"""

from __future__ import annotations

import itertools
import math
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Fuse
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.BRepGProp import BRepGProp_Face
from OCP.collections import (
    IndexedDataMap_TopoDS_Shape_List_TopoDS_Shape_TopTools_ShapeMapHasher as SidesByEdge,
)
from OCP.collections import IndexedMap_TopoDS_Shape_TopTools_ShapeMapHasher as Shapes
from OCP.collections import List_TopoDS_Shape as Row
from OCP.GeomAbs import GeomAbs_Plane
from OCP.gp import gp_Dir, gp_Lin, gp_Pnt, gp_Vec
from OCP.IntCurvesFace import IntCurvesFace_ShapeIntersector
from OCP.ShapeAnalysis import ShapeAnalysis_Surface
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE, TopAbs_FORWARD, TopAbs_IN, TopAbs_ShapeEnum
from OCP.TopExp import TopExp, TopExp_Explorer
from OCP.TopoDS import TopoDS

from . import kit, shapes

Json = dict[str, Any]
Vec = np.ndarray

ALONG, ASIDE = math.radians(40), math.radians(25)
"""How far a torch may lean along its seam, and to one of its sides. Our own numbers."""
SHORT = 10.0
"""mm: a seam shorter than this is the end of another one."""
MOST = 0.7
"""From this share of a whole round on, one kind of seam goes all the way: the rest are its corners."""


@dataclass(eq=False)
class Beside:
    """What is beside a seam at one point of it: `ways` lead from it into the two faces, and `outs` out of them."""

    at: Vec
    along: Vec
    ways: tuple[Vec, Vec]
    outs: tuple[Vec, Vec]
    flat: int
    """Which of the two is flat, for a seam where a round corner leaves a plate."""


@dataclass(eq=False)
class Edge:
    """A piece of a seam, with what is beside it near its start, in its middle and near its end."""

    points: list[Vec]
    beside: list[Beside]
    kind: str
    length: float

    @property
    def ways(self) -> tuple[Vec, Vec]:
        return self.beside[1].ways

    @property
    def outs(self) -> tuple[Vec, Vec]:
        return self.beside[1].outs


@dataclass(eq=False)
class Weld:
    """One weld: its two pieces, its kind, its throat or depth, and its edges."""

    of: tuple[int, int]
    kind: str
    size: float
    edges: list[Edge]
    round: bool
    """It closes on itself, so it is welded all round."""
    both: bool
    """It runs on both sides of a plate."""
    length: float
    beads: tuple[int, float, float] | None = None
    """How many beads, how long each, and the gap between them. None: all along."""

    @property
    def leg(self) -> float:
        return self.size * math.sqrt(2) if self.kind == "fillet" else self.size


@dataclass(eq=False)
class Welded:
    welds: list[Weld] = field(default_factory=list)
    body: Any = None
    """What was looked at, for who wants to know whether a seam can be seen."""
    faults: list[str] = field(default_factory=list)


def _vec(one: gp_Pnt | gp_Vec | gp_Dir) -> Vec:
    return np.array([one.X(), one.Y(), one.Z()])


def _unit(v: Vec) -> Vec:
    return v / (np.linalg.norm(v) or 1)


def pieces_of(part: Json) -> list[Any]:
    """Each piece as it lies before it is welded, its pockets cut."""
    solids = [shapes.from_block(block) for block in part["blocks"]]
    features = part["features"]
    solids += [kit.wedge(one, 0) for one in features if one["kind"] == "wedge"]
    for one in features:
        if one["kind"] == "pocket":
            cut = kit.pocket(one)
            solids = [solid - cut for solid in solids]
    return solids


class _Body:
    """The welded body with the piece every outer face belongs to."""

    def __init__(self, solids: list[Any]) -> None:
        fuse = BRepAlgoAPI_Fuse()
        given, tools = Row(), Row()
        given.Append(solids[0].wrapped)
        for solid in solids[1:]:
            tools.Append(solid.wrapped)
        fuse.SetArguments(given)
        fuse.SetTools(tools)
        fuse.SetFuzzyValue(0.001)
        fuse.Build()
        self.shape = fuse.Shape()
        self.faces = Shapes()
        self.piece: dict[int, int] = {}
        for k, solid in enumerate(solids):
            for face in _each(solid.wrapped, TopAbs_FACE):
                images = list(fuse.Modified(face))
                for image in images or ([] if fuse.IsDeleted(face) else [face]):
                    self.piece[self.faces.Add(image)] = k
        self._within = BRepClass3d_SolidClassifier(self.shape)
        self._rays = IntCurvesFace_ShapeIntersector()
        self._rays.Load(self.shape, 1e-5)

    def solid(self, at: Vec) -> bool:
        self._within.Perform(gp_Pnt(*at), 1e-6)
        return self._within.State() == TopAbs_IN

    def free(self, at: Vec, way: Vec) -> bool:
        """Does the line from `at` get out of the part with nothing in its way?"""
        self._rays.Perform(gp_Lin(gp_Pnt(*at), gp_Dir(*way)), 0.0, 1e5)
        return self._rays.NbPnt() == 0


def _each(shape: Any, kind: TopAbs_ShapeEnum) -> list[Any]:
    found, walk = [], TopExp_Explorer(shape, kind)
    while walk.More():
        found.append(walk.Current())
        walk.Next()
    return found


def _out(face: Any, at: Vec) -> Vec:
    """The way out of a face at a point on it."""
    face = TopoDS.Face(face)
    uv = ShapeAnalysis_Surface(BRep_Tool.Surface_s(face)).ValueOfUV(gp_Pnt(*at), 1e-4)
    point, out = gp_Pnt(), gp_Vec()
    BRepGProp_Face(face).Normal(uv.X(), uv.Y(), point, out)
    return _unit(_vec(out))


def _into(face: Any, edge: Any, out: Vec, along: Vec) -> Vec:
    """The way from an edge into a face beside it: always to the left of the edge as the face has it."""
    own = next(one for one in _each(face, TopAbs_EDGE) if one.IsSame(edge))
    turned = own.Orientation() != edge.Orientation()
    return _unit(np.cross(out, -along if turned else along))


def _is_flat(face: Any) -> bool:
    return BRepAdaptor_Surface(TopoDS.Face(face)).GetType() == GeomAbs_Plane


def _beside(edge: Any, faces: list[Any], points: list[Vec], n: int, flat: int) -> Beside:
    at, along = points[n], _unit(points[n + 1] - points[n - 1])
    outs = _out(faces[0], at), _out(faces[1], at)
    ways = _into(faces[0], edge, outs[0], along), _into(faces[1], edge, outs[1], along)
    return Beside(at, along, ways, outs, flat)


def _kind(one: Beside) -> str:
    """By the angle of the air between two faces."""
    ways, outs = one.ways, one.outs
    turn = math.degrees(math.acos(float(np.clip(ways[0] @ ways[1], -1, 1))))
    if turn > 150:
        return "flush"
    if float(ways[0] @ outs[1]) < -1e-6:
        return "corner"
    return "flare" if turn < 30 else "fillet"


def _edges(body: _Body) -> dict[tuple[int, int], list[Edge]]:
    """Every edge where two pieces meet on the outside, by the two."""
    beside = SidesByEdge()
    TopExp.MapShapesAndAncestors_s(body.shape, TopAbs_EDGE, TopAbs_FACE, beside)
    found: dict[tuple[int, int], list[Edge]] = defaultdict(list)
    for k in range(1, beside.Extent() + 1):
        edge, faces = (
            TopoDS.Edge(beside.FindKey(k).Oriented(TopAbs_FORWARD)),
            list(beside.FindFromIndex(k)),
        )
        owners = [body.piece.get(body.faces.FindIndex(face)) for face in faces]
        if len(faces) != 2 or None in owners or owners[0] == owners[1]:
            continue
        curve = BRepAdaptor_Curve(edge)
        a, b = curve.FirstParameter(), curve.LastParameter()
        points = [_vec(curve.Value(a + (b - a) * n / 8)) for n in range(9)]
        length = sum(float(np.linalg.norm(q - p)) for p, q in itertools.pairwise(points))
        if length < 0.5:
            continue
        if owners[0] > owners[1]:
            faces, owners = faces[::-1], owners[::-1]
        flat = 0 if _is_flat(faces[0]) else 1
        sides = [_beside(edge, faces, points, n, flat) for n in (1, 4, 7)]
        found[owners[0], owners[1]].append(Edge(points, sides, _kind(sides[1]), length))
    return found


def air_of(edge: Edge, one: Beside | None = None) -> Vec:
    """The way from a seam out into the middle of the air beside it."""
    one = one or edge.beside[1]
    if edge.kind in ("flush", "corner"):
        return _unit(one.outs[0] + one.outs[1])
    if edge.kind == "flare":
        return _unit(one.ways[one.flat] + one.outs[one.flat])
    return _unit(one.ways[0] + one.ways[1])


def _reached(body: _Body, edge: Edge) -> bool:
    """Does a torch get to it, straight or leaning along the seam or to one of its sides?"""
    good = 0
    for one in edge.beside:
        air = air_of(edge, one)
        start = one.at + air * 1.5
        if edge.kind == "flare":
            # It stands before the gap, where the round corner has left the plate.
            way, out = one.ways[one.flat], one.outs[one.flat]
            far = next(
                (n for n in range(2, 41) if not body.solid(one.at + way * n + out * n / 2)), 40
            )
            start = one.at + way * far + out * (far / 2)
        side = np.cross(air, one.along)
        ways = [air]
        for lean, way in ((ALONG, one.along), (ASIDE, side)):
            ways += [air + math.tan(lean * part) * way for part in (-1, -0.5, 0.5, 1)]
        good += any(body.free(start, _unit(way)) for way in ways)
    return good >= 2


def _runs(edges: list[Edge]) -> list[list[Edge]]:
    """The edges in rows that hang together."""
    rows: list[list[Edge]] = []
    for edge in edges:
        ends = edge.points[0], edge.points[-1]
        near = [
            row
            for row in rows
            if any(
                np.linalg.norm(end - other) < 0.01
                for one in row
                for other in (one.points[0], one.points[-1])
                for end in ends
            )
        ]
        rows = [row for row in rows if row not in near]
        rows.append([edge, *(one for row in near for one in row)])
    return rows


def _closed(edges: list[Edge]) -> bool:
    ends = [
        tuple(np.round(p, 2) + 0.0) for edge in edges for p in (edge.points[0], edge.points[-1])
    ]
    return all(ends.count(end) % 2 == 0 for end in ends)


def _opposite(edges: list[Edge]) -> bool:
    """Two long edges on the two sides of a plate."""
    long = [edge for edge in edges if edge.length >= 0.5 * max(one.length for one in edges)]
    return any(
        float(a.outs[k] @ b.outs[k]) < -0.99
        for a, b in itertools.combinations(long, 2)
        for k in (0, 1)
    )


def _in_a_tube(part: Json, pair: tuple[int, int], edge: Edge) -> bool:
    """Is it the seam along the inner wall of a tube? Nobody welds there, also where a line gets out at the tube's open end."""
    for k, out in zip(pair, edge.outs, strict=True):
        block = part["blocks"][k] if k < len(part["blocks"]) else {}
        if not block.get("tube"):
            continue
        axis = np.array(block["tube"]["axis"], float)
        round_ = block["shape"] == "round"
        middle = np.array(block["at"] if round_ else np.add(block["from"], block["to"]) / 2, float)
        off = edge.points[4] - middle
        off -= axis * float(off @ axis)
        if abs(float(out @ axis)) < 0.01 and float(out @ off) < 0:
            return True
    return False


def _wanted(part: Json, pair: tuple[int, int]) -> Json | None:
    return next((one for one in part["weldment"]["welds"] if sorted(one["of"]) == [*pair]), None)


def _welds(part: Json, pair: tuple[int, int], edges: list[Edge]) -> list[Weld]:
    """What is welded between two pieces, from the seams a torch gets to."""
    weldment = part["weldment"]
    throat = weldment["throats"][pair[0]][pair[1]]
    thin = min(weldment["pieces"][k]["thick"] for k in pair)
    wanted = _wanted(part, pair)
    found = []
    for row in _runs(edges):
        whole = sum(edge.length for edge in row)
        by_kind = {
            kind: [edge for edge in row if edge.kind == kind]
            for kind in ("fillet", "flush", "corner", "flare")
        }
        most = max(by_kind, key=lambda kind: sum(edge.length for edge in by_kind[kind]))
        closed = _closed(row)
        if sum(edge.length for edge in by_kind[most]) >= MOST * whole:
            by_kind = {most: row}
        for kind, own in by_kind.items():
            length = sum(edge.length for edge in own)
            if length < SHORT:
                continue
            # A seam in line with its plates goes as deep as the thinner one, up to what one pass fills.
            size = throat if kind == "fillet" else min(thin, max(throat, 6.0))
            if wanted and wanted["a"]:
                size = wanted["a"]
            round_ = closed and len(own) == len(row)
            found.append(Weld(pair, kind, size, own, round_, not round_ and _opposite(own), length))
    if wanted:
        if wanted["sides"] == "one":
            for one in found:
                if one.both:
                    first = max(one.edges, key=lambda edge: edge.length)
                    one.edges, one.both, one.length = [first], False, first.length
        if wanted["length"]:
            for one in found:
                side = max(edge.length for edge in one.edges)
                each, gap = wanted["length"], wanted["gap"] or wanted["length"]
                one.beads = max(1, int((side + gap) / (each + gap))), each, gap
    return found


def _room(body: _Body, weld: Weld) -> float | None:
    """How much of its leg a fillet finds on the face that is too narrow for it, or None when it has room."""
    leg = weld.leg
    for edge in weld.edges:
        if edge.kind != "fillet" or edge.length < 0.3 * max(one.length for one in weld.edges):
            continue
        for way, out in zip(edge.ways, edge.outs, strict=True):
            middle = edge.points[4]
            if (
                body.solid(middle + way * leg - out * 0.05)
                or float(edge.ways[0] @ edge.ways[1]) > 0.3
            ):
                continue
            steps = [leg * n / 20 for n in range(1, 20)]
            good = [far for far in steps if body.solid(middle + way * far - out * 0.05)]
            return max(good, default=0.0)
    return None


def _near_holes(part: Json, weld: Weld) -> list[str]:
    """Holes whose screw head, washer or mouth a bead stands in the way of."""
    found = []
    spots = [point for edge in weld.edges for point in edge.points]
    for port in part["ports"]:
        hole = port["hole"]
        if not hole:
            continue
        out = np.array(port["out"], float)
        # A washer is about twice as wide as its screw.
        wide = hole["head"]["d"] / 2 if hole["head"] else hole["outer"] + hole.get("long", 0) / 2
        need = wide + weld.leg + 1
        for spot in (np.array(one, float) for one in port["spots"]):
            aside = [
                float(np.linalg.norm((p - spot) - out * float((p - spot) @ out)))
                for p in spots
                if abs(float((p - spot) @ out)) < weld.leg + 2
            ]
            if aside and min(aside) < need - 0.05:
                found.append(
                    f'runs {min(aside):.1f} mm from the middle of a hole of port "{port["name"]}", and {need:.1f} mm is needed for the head, its washer and the bead'
                )
                break
    return found


def _on_milled(part: Json, weld: Weld, solids: list[Any]) -> list[str]:
    """Milled faces a fillet stands on: no cutter gets past it."""
    found = []
    for port in part["ports"]:
        if port["name"] not in part["weldment"]["milled"]:
            continue
        at, out = np.array(port["at"], float), np.array(port["out"], float)
        if not any(solids[k].is_inside(tuple(at - out * 0.05)) for k in weld.of):
            continue
        for edge in weld.edges:
            on = any(float(one @ out) > 0.999 for one in edge.outs)
            if edge.kind == "fillet" and on and abs(float((edge.points[4] - at) @ out)) < 0.05:
                found.append(
                    f'stands on the face of port "{port["name"]}", which is milled after welding, and no cutter gets past it: screw that piece on, or weld it elsewhere'
                )
                break
    return found


def welded(part: Json) -> Welded:
    """Every weld of a part, and what is wrong with them."""
    weldment = part["weldment"]
    names = [piece["name"] for piece in weldment["pieces"]]
    solids = pieces_of(part)
    done = Welded()
    if len(solids) < 2:
        return done
    body = done.body = _Body(solids)
    shut = []
    tied = list(range(len(solids)))

    def root(k: int) -> int:
        return k if tied[k] == k else root(tied[k])

    for pair, edges in sorted(_edges(body).items()):
        said = f'the weld between "{names[pair[0]]}" and "{names[pair[1]]}"'
        outside = [edge for edge in edges if not _in_a_tube(part, pair, edge)]
        found = _welds(part, pair, [edge for edge in outside if _reached(body, edge)])
        if not found:
            shut.append((pair, said))
            continue
        tied[root(pair[0])] = root(pair[1])
        for weld in found:
            room = _room(body, weld) if weld.kind == "fillet" else None
            if room is not None:
                done.faults.append(
                    f"{said} (a {weld.size:g}) needs {weld.leg:.1f} mm of face beside it and finds {room:.1f}: let the wider piece stand out by {math.ceil(weld.leg + 1)} mm or more, or end both in one plane"
                )
            done.faults += [f"{said} {why}" for why in _near_holes(part, weld)]
            if not _wanted(part, pair):
                done.faults += [f"{said} {why}" for why in _on_milled(part, weld, solids)]
        done.welds += found
    for (a, b), said in shut:
        if root(a) != root(b):
            done.faults.append(
                f"no torch gets to {said}: the part's own pieces stand in its way. Open the part up there, or make it from two parts that are screwed together"
            )
    loose = {root(k) for k in range(len(solids))}
    if len(loose) > 1 and not shut:
        names_of = [
            " and ".join(f'"{names[k]}"' for k in range(len(solids)) if root(k) == one)
            for one in loose
        ]
        done.faults.append(f"its pieces don't meet: {names_of[0]} against {names_of[1]}")
    return done


def told(part: Json) -> Json:
    """The welds of a part in short, for the other side."""
    found = welded(part)
    return {
        "welds": [
            {
                "of": [*one.of],
                "kind": one.kind,
                "a": one.size,
                "length": round(one.length, 1),
                "round": one.round,
                "both": one.both,
            }
            for one in found.welds
        ],
        "faults": list(dict.fromkeys(found.faults)),
    }
