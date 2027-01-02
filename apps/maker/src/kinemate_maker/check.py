"""Checks a whole machine on its real shapes: what runs into what, at rest and through the cycle, and what hangs in the air.

Boxes are compared first and exact shapes only for near pairs. Every pair is measured once for each way it
stands to the other, and remembered in a file, so a second check only measures what changed.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np
from build123d import Location, Plane, Vector
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt, gp_Trsf
from OCP.TopAbs import TopAbs_State
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS_Shape

from . import shapes
from .bounds import bounds
from .remembered import recalled
from .touch import Skin, touch

Json = dict[str, Any]
#: mm3 two parts may share before it counts, and mm between two parts that still touch.
SHARED, GAP = 1.0, 0.15
#: mm3 that teeth in mesh may share: nothing but what rounding adds.
TEETH = 0.05


def _matrix(rows: list[float]) -> np.ndarray:
    return np.vstack([np.array(rows, dtype=float).reshape(3, 4), [0, 0, 0, 1]])


def location(matrix: np.ndarray) -> TopLoc_Location:
    move = gp_Trsf()
    move.SetValues(*[float(v) for v in matrix[:3].ravel()])
    return TopLoc_Location(move)


def rows(place: TopLoc_Location) -> np.ndarray:
    """The place as a 4 x 4 matrix."""
    move = place.Transformation()
    return np.array(
        [*[[move.Value(r, c) for c in range(1, 5)] for r in range(1, 4)], [0, 0, 0, 1]], dtype=float
    )


def opened(shape: TopoDS_Shape, part: Json) -> TopoDS_Shape:
    """The shape with its threaded holes as wide as the thread, so the right screw in the right thread shares nothing."""
    from build123d import Compound, Cylinder

    cutters = []
    for port in part["ports"]:
        hole = port["hole"]
        if not hole or not hole["thread"]:
            continue
        deep = hole["depth"] or sum(
            b - a for a, b in zip(part["box"]["from"], part["box"]["to"], strict=True)
        )
        for spot in port["spots"]:
            way = Vector(*port["out"])
            place = Location(Plane(origin=Vector(*spot) - way * deep, z_dir=way))
            cutters.append(
                place * Cylinder(hole["outer"] / 2 + 0.01, deep + 0.01, align=shapes.LOW)
            )
    return (Compound(shape) - cutters).wrapped if cutters else shape


class Machine:
    """Every part's shape once, and where its copies stand."""

    def __init__(self, parts: list[Json], folders: dict[str, str], remembered: Path):
        self.shapes: dict[str, TopoDS_Shape] = {}
        #: The same with real teeth, of the parts that have any.
        self.toothed: dict[str, Path] = {}
        self.marks: dict[str, str] = {}
        self.boxes: dict[str, tuple[np.ndarray, np.ndarray]] = {}
        self.copies: list[Json] = []
        for part in parts:
            body = shapes.plain(Path(folders[part["id"]]))
            self.shapes[part["id"]] = opened(shapes.read(str(body)), part)
            if body.name == shapes.PLAIN:
                self.toothed[part["id"]] = body.with_name("body.bin")
            self.boxes[part["id"]] = bounds(self.shapes[part["id"]])
            threads = json.dumps([p["hole"] for p in part["ports"]])
            self.marks[part["id"]] = hashlib.sha256(
                body.read_bytes() + threads.encode()
            ).hexdigest()[:20]
            self.copies += [{**copy, "matrix": _matrix(copy["place"])} for copy in part["copies"]]
        self.file = remembered
        self.known: dict[str, Any] = recalled(remembered)
        self.measured = 0

    def keep(self) -> None:
        self.file.write_text(json.dumps(self.known), "utf-8")

    def at(self, moves: dict[str, list[float]]) -> list[np.ndarray]:
        """Where every copy stands, with what each joint does to it."""
        return [
            _matrix(moves[copy["id"]]) @ copy["matrix"] if copy["id"] in moves else copy["matrix"]
            for copy in self.copies
        ]

    def near(self, places: list[np.ndarray], grow: float) -> list[tuple[int, int]]:
        lows, highs = [], []
        for copy, place in zip(self.copies, places, strict=True):
            low, high = self.boxes[copy["part"]]
            corners = (
                np.array([[(low, high)[k >> i & 1][i] for i in range(3)] for k in range(8)])
                @ place[:3, :3].T
                + place[:3, 3]
            )
            lows.append(corners.min(0) - grow / 2)
            highs.append(corners.max(0) + grow / 2)
        low, high = np.array(lows), np.array(highs)
        touch = ((low[:, None] < high[None]) & (high[:, None] > low[None])).all(2)
        return [(int(i), int(j)) for i, j in np.argwhere(np.triu(touch, 1))]

    def _pair(
        self,
        what: str,
        i: int,
        j: int,
        places: list[np.ndarray],
        measure: Any,
        real: list[TopoDS_Shape] | None = None,
        marks: list[str] | None = None,
    ) -> Any:
        between = np.linalg.inv(places[i]) @ places[j]
        ids = (self.copies[i]["part"], self.copies[j]["part"])
        one, other = real or [self.shapes[part] for part in ids]
        first, second = marks or [self.marks[part] for part in ids]
        key = f"{what} {first} {second} {' '.join(f'{v + 0.0:.3f}' for v in np.round(between[:3].ravel(), 3) + 0.0)}"
        if key not in self.known:
            self.measured += 1
            self.known[key] = measure(one, other.Moved(location(between)))
        return self.known[key]

    def shared(
        self,
        i: int,
        j: int,
        places: list[np.ndarray],
        real: list[TopoDS_Shape] | None = None,
        marks: list[str] | None = None,
    ) -> tuple[float, list[float]]:
        """The mm3 two copies share, and where the middle of it is, in the machine. `real`: their shapes with teeth."""
        least = TEETH if real else SHARED

        def measure(one: TopoDS_Shape, other: TopoDS_Shape) -> list[Any]:
            common = BRepAlgoAPI_Common(one, other).Shape()
            size = abs(shapes.volume(common))
            if size < least:
                return [size, [0, 0, 0], [0, 0, 0]]
            low, high = bounds(common)
            return [size, ((low + high) / 2).tolist(), (high - low).tolist()]

        size, middle, wide = self._pair("cut", i, j, places, measure, real, marks)
        where = places[i] @ np.array([*middle, 1.0])
        across = np.abs(places[i][:3, :3] @ np.array(wide))
        return size, [*where[:3].round(1).tolist(), *across.round(1).tolist()]

    def touches(self, i: int, j: int, places: list[np.ndarray]) -> bool:
        def measure(one: TopoDS_Shape, other: TopoDS_Shape) -> bool:
            where = other.Location()
            return touch(Skin(one), Skin(other.Located(TopLoc_Location())), rows(where), where, GAP)

        return bool(self._pair("gap", i, j, places, measure))


def _in_mesh(machine: Machine, meshes: list[Json]) -> list[Json]:
    """Teeth that run into each other, as those in mesh go on by parts of a pitch. What goes on after one pitch is the same again."""
    index = {copy["id"]: k for k, copy in enumerate(machine.copies)}
    found = []
    for mesh in meshes:
        i, j = (index[copy] for copy in mesh["pair"])
        ids = [machine.copies[k]["part"] for k in (i, j)]
        if any(part not in machine.toothed for part in ids):
            continue
        real = [shapes.read(str(machine.toothed[part])) for part in ids]
        marks = [
            hashlib.sha256(machine.toothed[part].read_bytes()).hexdigest()[:20] for part in ids
        ]
        worst = (0.0, [0.0] * 6)
        for moves in mesh["poses"]:
            places = machine.at(moves)
            size, where = machine.shared(i, j, places, real, marks)
            if size > worst[0]:
                worst = (size, where)
        if worst[0] > TEETH:
            found.append(
                {"parts": mesh["pair"], "mm3": worst[0], "at": 0, "where": worst[1], "rest": True}
            )
    return found


def _empty(machine: Machine, hands: list[Json]) -> list[Json]:
    """The steps where a part is taken by, or given to, something it doesn't touch."""
    index = {copy["id"]: k for k, copy in enumerate(machine.copies)}
    empty = []
    for hand in hands:
        places = machine.at(hand["moves"])
        thing, one = index[hand["thing"]], {index[copy] for copy in hand["one"]}
        near = [pair for pair in machine.near(places, GAP * 2) if thing in pair and one & set(pair)]
        if not any(machine.touches(i, j, places) for i, j in near):
            empty.append({key: hand[key] for key in ("step", "thing", "by")})
    return empty


#: How far inside both faces a corner is felt for, in mm: a burr taken off (0.3 at most) is no groove. And the sizes a groove is told in.
FEEL, WIDE = 0.15, (0.3, 0.5, 1.0, 1.5, 2.0, 3.0, 5.0)
#: So far from its ends a joint is looked at, in mm: there the edges that run across it are broken.
ENDS = 4.0


def _grooves(machine: Machine, seams: list[Json], places: list[np.ndarray]) -> list[Json]:
    """The joints where two outer faces should run on as one, and a broken or round edge leaves a groove between them."""
    index = {copy["id"]: k for k, copy in enumerate(machine.copies)}
    felt: dict[str, Any] = {}

    def inside(k: int, spot: np.ndarray) -> bool:
        part = machine.copies[k]["part"]
        if part not in felt:
            felt[part] = BRepClass3d_SolidClassifier(machine.shapes[part])
        x, y, z = (np.linalg.inv(places[k]) @ np.array([*spot, 1.0]))[:3]
        felt[part].Perform(gp_Pnt(float(x), float(y), float(z)), 1e-4)
        return felt[part].State() != TopAbs_State.TopAbs_OUT

    found = []
    for seam in seams:
        low, high = (np.array(end, dtype=float) for end in seam["at"])
        out, over = np.array(seam["out"], dtype=float), np.array(seam["over"], dtype=float)
        long = float(np.linalg.norm(high - low))
        rim = min(ENDS, long / 4)
        spots = [low + (high - low) * (rim + (long - 2 * rim) * k / 6) / long for k in range(7)]
        for side, k in ((1, index[seam["a"]]), (-1, index[seam["b"]])):
            into = over * side - out
            most = len(spots) / 2
            if sum(not inside(k, spot + into * FEEL) for spot in spots) <= most:
                continue
            wide = next(
                (
                    w
                    for w in WIDE
                    if sum(not inside(k, spot + into * (w / 2 + 0.01)) for spot in spots) <= most
                ),
                WIDE[-1],
            )
            found.append(
                {
                    "parts": [seam["a"], seam["b"]],
                    "open": machine.copies[k]["id"],
                    "wide": wide,
                    "where": ((low + high) / 2).round(1).tolist(),
                }
            )
    return found


def check(
    parts: list[Json],
    folders: dict[str, str],
    poses: list[Json],
    remembered: Path,
    hands: list[Json] | None = None,
    meshes: list[Json] | None = None,
    seams: list[Json] | None = None,
) -> Json:
    """`poses`: each `{at, moves}`, the seconds of the cycle and a matrix for every copy that moves. The first one is at rest.

    `hands`: each `{step, thing, by, one, moves}`, a part that changes hands, and all that is one piece with who takes it.
    `meshes`: each `{pair, poses}`, two copies with their teeth in each other. Their blanks stand in each other, so they are checked
    on their own, with their real teeth.
    `seams`: each `{a, b, at, out, over}`, a line in the machine where the outer faces of two copies meet and run on as one.
    """
    machine = Machine(parts, folders, remembered)
    clashes: dict[tuple[str, str], Json] = {}
    rest = machine.at(poses[0]["moves"])
    in_mesh = {frozenset(mesh["pair"]) for mesh in meshes or []}
    for pose in poses:
        places = machine.at(pose["moves"])
        for i, j in machine.near(places, 0):
            if {machine.copies[i]["id"], machine.copies[j]["id"]} in in_mesh:
                continue
            size, where = machine.shared(i, j, places)
            if size < SHARED:
                continue
            pair = (machine.copies[i]["id"], machine.copies[j]["id"])
            worst = clashes.get(pair)
            if not worst:
                clashes[pair] = {
                    "parts": pair,
                    "mm3": size,
                    "at": pose["at"],
                    "where": where,
                    "rest": pose is poses[0],
                }
            elif size > worst["mm3"] * 1.01:
                worst |= {"mm3": size, "at": pose["at"], "where": where}
    held = {copy["id"] for copy in machine.copies if copy["on"] is None}
    links: dict[str, set[str]] = {copy["id"]: set() for copy in machine.copies}
    for i, j in machine.near(rest, GAP * 2):
        if machine.touches(i, j, rest):
            one, other = machine.copies[i]["id"], machine.copies[j]["id"]
            links[one].add(other)
            links[other].add(one)
    todo = list(held)
    while todo:
        new = links[todo.pop()] - held
        held |= new
        todo += new
    empty = _empty(machine, hands or [])
    machine.keep()
    return {
        "clashes": sorted(
            [*clashes.values(), *_in_mesh(machine, meshes or [])], key=lambda one: -one["mm3"]
        ),
        "floating": [copy["id"] for copy in machine.copies if copy["id"] not in held],
        "empty": empty,
        "grooves": _grooves(machine, seams or [], rest),
        "pairs": len(machine.known),
        "measured": machine.measured,
        "poses": len(poses),
    }
