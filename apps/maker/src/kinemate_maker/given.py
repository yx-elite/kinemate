"""A machine a person gives as a STEP file: its parts where they stand, a change to some of them, and what the change does through the whole cycle.

Everything is in the drawing's frame, in mm. The file itself is only read: the worker's fast copy of it holds the exact shapes.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
from kinemate_worker.part_list import designs
from kinemate_worker.step_doc import open_copy, read_step, save_copy, walk
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.TopoDS import TopoDS_Shape

from . import rounds, shapes, stretch
from .bounds import bounds
from .check import GAP, SHARED, location, rows
from .remembered import recalled
from .touch import Skin, touch

Json = dict[str, Any]
AXES = "xyz"


@dataclass(frozen=True)
class Body:
    """A shape in its own frame, with a mark of its own."""

    mark: str
    shape: TopoDS_Shape
    box: tuple[np.ndarray, np.ndarray]


@dataclass(frozen=True)
class Placed:
    """One part where it stands."""

    path: str
    body: Body
    place: np.ndarray

    def world(self) -> TopoDS_Shape:
        return self.body.shape.Moved(location(self.place))


@dataclass
class Fate:
    """What became of a part: it stays, it moves, or it has another shape (`changed`)."""

    what: str
    by: list[float] = field(default_factory=lambda: [0.0, 0.0, 0.0])
    fault: str | None = None


class Given:
    def __init__(self, step: Path, copy: Path):
        known = open_copy(copy) if copy.exists() else None
        self.doc = known or read_step(step)
        if known is None:
            save_copy(self.doc, copy, copy.parent)
        found = designs(self.doc)
        #: Every part and every sub-assembly, parents first.
        self.tree = {node.path: node for node in walk(self.doc)}
        bodies = {
            tag: Body(f"s{tag}", shape, bounds(shape))
            for tag, shape in found.shapes.items()
            if not shape.IsNull()
        }
        self.parts = {
            node.path: Placed(node.path, bodies[node.node.RefLabel.Tag()], rows(node.node.Location))
            for node in found.placed
            if node.node.RefLabel.Tag() in bodies
        }


def changed(
    parts: dict[str, Placed], changes: list[Json]
) -> tuple[dict[str, Placed], dict[str, Fate]]:
    """The parts after `changes`, one after the other, and what became of each part a change names."""
    now = dict(parts)
    fates: dict[str, Fate] = {}
    made: dict[str, Body] = {}
    for change in changes:
        for path in change["parts"]:
            part = now[path]
            fate = fates.setdefault(path, Fate("stays"))
            if fate.fault:
                continue
            if change["how"] == "move":
                _shift(now, part, fate, np.array(change["move"], dtype=float))
                continue
            _reshape(now, part, fate, change, made)
    return _one_design(parts, now), fates


def _reshape(
    now: dict[str, Placed], part: Placed, fate: Fate, change: Json, made: dict[str, Body]
) -> None:
    """Gives a part the new shape a change asks for, or moves it along when the change passes it by."""
    axis = AXES.index(change["axis"])
    # Two copies with the same change in their own frame are one new part.
    back = np.linalg.inv(part.place)
    way = back[:3, axis]
    turned = [part.body.mark, (way.round(6) + 0.0).tolist()]
    if change["how"] == "round":
        size, to = float(change["d"]), float(change["to"])
        asked = ["round", size, to]
    else:
        at, by, keep = float(change["at"]), float(change["by"]), change["keep"]
        spot = back @ np.array([*(at * np.eye(3)[axis]), 1.0])
        asked = [round(float(spot[:3] @ way), 4) + 0.0, by, keep]
    mark = hashlib.sha256(json.dumps([*turned, *asked]).encode()).hexdigest()[:16]
    if mark not in made:
        try:
            if change["how"] == "round":
                shape = rounds.resized(part.world(), axis, size, to)
            else:
                _, far, shape = stretch.pulled(part.world(), axis, at, by, keep)
        except rounds.NoRoundError as error:
            fate.fault = f"{error}"
            return
        except stretch.NoCleanCutError as error:
            places = str(error)
            fate.fault = (
                f"the plane {change['axis']} = {at:g} goes through a hole, a round or a slope of it. "
                + (
                    f"It can be cut at {change['axis']} {places}"
                    if places
                    else f"No plane along {change['axis']} cuts it clean: move it, or cut the part beside it"
                )
            )
            return
        if shape is None:
            _shift(now, part, fate, far)
            return
        local = shapes.placed(shape, location(back))
        if not shapes.valid(local):
            fate.fault = "the changed shape is not valid"
            return
        made[mark] = Body(mark, local, bounds(local))
    now[part.path] = Placed(part.path, made[mark], part.place)
    fate.what = "changed"


def _one_design(was: dict[str, Placed], now: dict[str, Placed]) -> dict[str, Placed]:
    """Copies of one old design that came to the same new shape on another way are one new design."""
    kinds: dict[str, list[Body]] = {}
    same: dict[str, Body] = {}
    for path, part in now.items():
        old, new = was[path].body.mark, part.body
        if new.mark == old or new.mark in same:
            continue
        known = kinds.setdefault(old, [])
        same[new.mark] = next((one for one in known if _alike(one, new)), new)
        if same[new.mark] is new:
            known.append(new)
    return {
        path: Placed(path, same[part.body.mark], part.place) if part.body.mark in same else part
        for path, part in now.items()
    }


def _alike(one: Body, other: Body) -> bool:
    if not np.allclose(one.box, other.box, atol=1e-3):
        return False
    both = BRepAlgoAPI_Common(one.shape, other.shape).Shape()
    sizes = [shapes.volume(shape) for shape in (one.shape, other.shape, both)]
    return bool(np.allclose(sizes, sizes[0], rtol=1e-6, atol=1e-2))


def _shift(now: dict[str, Placed], part: Placed, fate: Fate, by: np.ndarray) -> None:
    if np.abs(by).max() < 1e-9:
        return
    place = part.place.copy()
    place[:3, 3] += by
    now[part.path] = Placed(part.path, part.body, place)
    fate.by = (np.array(fate.by) + by).round(4).tolist()
    if fate.what == "stays":
        fate.what = "moves"


class Pairs:
    """What two parts do to each other, each way they ever stand measured once and remembered in a file."""

    def __init__(self, file: Path):
        self.file = file
        self.known: dict[str, Any] = recalled(file)
        self.skins: dict[str, Skin] = {}
        self.measured = 0

    def keep(self) -> None:
        self.file.parent.mkdir(parents=True, exist_ok=True)
        self.file.write_text(json.dumps(self.known), "utf-8")

    def skin(self, body: Body) -> Skin:
        if body.mark not in self.skins:
            self.skins[body.mark] = Skin(body.shape)
        return self.skins[body.mark]

    def _ask(self, what: str, one: Body, other: Body, between: np.ndarray, measure: Any) -> Any:
        stands = " ".join(f"{v:.3f}" for v in np.round(between[:3].ravel(), 3) + 0.0)
        key = f"{what} {one.mark} {other.mark} {stands}"
        if key not in self.known:
            self.measured += 1
            self.known[key] = measure(self.skin(one), self.skin(other), between, location(between))
        return self.known[key]

    def shared(self, one: Body, other: Body, between: np.ndarray) -> float:
        """mm3 both fill."""
        if not self.touches(one, other, between):
            return 0.0
        return float(
            self._ask(
                "cut",
                one,
                other,
                between,
                lambda a, b, _, where: abs(
                    shapes.volume(BRepAlgoAPI_Common(a.shape, b.shape.Moved(where)).Shape())
                ),
            )
        )

    def touches(self, one: Body, other: Body, between: np.ndarray) -> bool:
        return bool(
            self._ask(
                "touch", one, other, between, lambda a, b, at, where: touch(a, b, at, where, GAP)
            )
        )


def _boxes(parts: list[Placed], places: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The box round every part where it stands."""
    lows = np.array([part.body.box[0] for part in parts])
    highs = np.array([part.body.box[1] for part in parts])
    middle, half = (lows + highs) / 2, (highs - lows) / 2
    at = np.einsum("nij,nj->ni", places[:, :3, :3], middle) + places[:, :3, 3]
    wide = np.einsum("nij,nj->ni", np.abs(places[:, :3, :3]), half)
    return at - wide, at + wide


def through_cycle(
    was: dict[str, Placed],
    now: dict[str, Placed],
    fates: dict[str, Fate],
    movers: dict[str, int],
    poses: list[Json],
    remembered: Path,
) -> Json:
    """Every pair with a changed part, at every moment of the cycle: does it run into something it didn't run into before, or lose what it touched?

    `movers` names the group that moves each part, and `poses` holds the move of each group, as it was and as it is now.
    """
    paths = list(was)
    touched = np.array([path in fates and fates[path].what != "stays" for path in paths])
    # When a slide goes further than before, what it carries counts too.
    other_way = {
        k
        for pose in poses
        for k, (a, b) in enumerate(zip(pose["was"], pose["now"], strict=True))
        if not np.allclose(a, b)
    }
    touched |= np.array([movers.get(path, -1) in other_way for path in paths])
    pairs = Pairs(remembered)
    before, after = [was[p] for p in paths], [now[p] for p in paths]
    clashes: dict[tuple[int, int], Json] = {}
    held: dict[tuple[int, int], bool] = {}
    first: dict[tuple[int, int], float] = {}
    for pose in poses:
        old, new = (
            _at(parts, movers, pose[key]) for parts, key in ((before, "was"), (after, "now"))
        )

        def ways(i: int, j: int) -> tuple[np.ndarray, np.ndarray, bool]:
            """How `j` stands to `i`, before and after, and whether nothing between the two is another."""
            way, now_way = np.linalg.inv(old[i]) @ old[j], np.linalg.inv(new[i]) @ new[j]  # noqa: B023
            same = before[i].body is after[i].body and before[j].body is after[j].body
            return way, now_way, same and np.allclose(way, now_way, atol=1e-6)

        for i, j in _near(after, new, touched, 0.0):
            way, now_way, same = ways(i, j)
            if same:
                continue
            volume = pairs.shared(after[i].body, after[j].body, now_way)
            if volume < SHARED:
                continue
            had = pairs.shared(before[i].body, before[j].body, way)
            if volume <= had * 1.05 + SHARED:
                continue
            worst = clashes.get((i, j))
            if worst is None or volume > worst["mm3"] * 1.01:
                low, high = _overlap(after, new, i, j)
                clashes[i, j] = {
                    "parts": [paths[i], paths[j]],
                    "mm3": round(volume, 1),
                    "had": round(had, 1),
                    "at": worst["at"] if worst else pose["at"],
                    "worst": pose["at"],
                    "deep": (high - low).round(2).tolist(),
                    "where": ((low + high) / 2).round(1).tolist(),
                }
        for i, j in _near(before, old, touched, GAP * 2):
            if held.get((i, j)):
                continue
            way, now_way, same = ways(i, j)
            if same or not pairs.touches(before[i].body, before[j].body, way):
                continue
            first.setdefault((i, j), pose["at"])
            held[i, j] = pairs.touches(after[i].body, after[j].body, now_way)
    pairs.keep()
    return {
        "clashes": sorted(clashes.values(), key=lambda one: -one["mm3"]),
        "loose": [
            {"parts": [paths[i], paths[j]], "at": first[i, j]}
            for (i, j), still in held.items()
            if not still
        ],
        "measured": pairs.measured,
        "moments": len(poses),
    }


def _at(parts: list[Placed], movers: dict[str, int], moves: list[list[float]]) -> np.ndarray:
    steps = [np.vstack([np.array(move, dtype=float).reshape(3, 4), [0, 0, 0, 1]]) for move in moves]
    return np.array(
        [steps[movers[p.path]] @ p.place if p.path in movers else p.place for p in parts]
    )


def _near(
    parts: list[Placed], places: np.ndarray, touched: np.ndarray, grow: float
) -> list[tuple[int, int]]:
    low, high = _boxes(parts, places)
    low, high = low - grow / 2, high + grow / 2
    rows = np.flatnonzero(touched)
    meets = ((low[rows][:, None] < high[None]) & (high[rows][:, None] > low[None])).all(2)
    found = {
        (min(int(rows[i]), int(j)), max(int(rows[i]), int(j)))
        for i, j in np.argwhere(meets)
        if rows[i] != j
    }
    return sorted(found)


def _overlap(
    parts: list[Placed], places: np.ndarray, i: int, j: int
) -> tuple[np.ndarray, np.ndarray]:
    low, high = _boxes([parts[i], parts[j]], places[[i, j]])
    return low.max(0), high.min(0)
