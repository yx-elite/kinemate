"""What Kinora reads and sees of a given machine's parts: their round walls, where they can be cut clean, and pictures."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
from OCP.TopoDS import TopoDS_Shape

from . import shapes
from .bounds import bounds
from .given import AXES, Given, Placed
from .mesh import mesh_of
from .picture import Body, picture
from .rounds import walls
from .stretch import clean

Json = dict[str, Any]
#: A grey for a part without a colour, and the one that shows a changed part.
PLAIN, CHANGED = (0.72, 0.74, 0.77), (0.95, 0.66, 0.2)


def measured(part: Placed) -> Json:
    """One part where it stands: its box, its round walls, and where along each axis a stretch cuts it clean."""
    world = part.world()
    low, high = bounds(world)
    return {
        "box": [low.round(2).tolist(), high.round(2).tolist()],
        "volume": round(shapes.volume(world), 1),
        "rounds": _rounds(world),
        "clean": {
            axis: [[round(a, 2), round(b, 2)] for a, b in clean(world, k)]
            for k, axis in enumerate(AXES)
        },
    }


def _rounds(world: TopoDS_Shape) -> list[Json]:
    """Every whole round wall, a hole or the outside: its diameter, its axis, and from where to where it goes."""
    found = [
        {
            "d": d,
            "inside": inside,
            "along": axis,
            "at": [x for i, x in enumerate(foot) if i != k],
            "from": round(wall.low, 2),
            "to": round(wall.high, 2),
        }
        for k, axis in enumerate(AXES)
        for (d, *foot, inside), wall in walls(world, k).items()
        # A corner of a pocket is round too, but never more than half a round.
        if wall.turn > 4.5
    ]
    return found[:60]


def pictures(
    given: Given,
    now: dict[str, Placed],
    shown: list[str],
    movers: dict[str, int],
    moves: list[list[float]],
    views: list[str],
    folder: Path,
) -> list[bytes]:
    """The parts of `shown` as they stand at one moment, changed ones in amber, one picture for each view."""
    things = []
    for path in shown:
        part = now[path]
        place = part.place
        if path in movers:
            move = np.vstack([np.array(moves[movers[path]]).reshape(3, 4), [0, 0, 0, 1]])
            place = move @ place
        room = folder / part.body.mark
        if not (room / "mesh.json").exists():
            room.mkdir(parents=True, exist_ok=True)
            (room / "mesh.json").write_text(json.dumps(mesh_of(part.body.shape)), "utf-8")
        same = part.body.mark == given.parts[path].body.mark
        things.append((Body(str(room)), place, PLAIN if same else CHANGED))
    return [picture(things, view, 560) for view in views]
