"""One made part, from Kinora's program to a checked shape: box, holes, checks, triangles."""

from __future__ import annotations

import json
import math
import tempfile
from pathlib import Path
from typing import Any

from build123d import GeomType, Solid, Vector
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt
from OCP.TopAbs import TopAbs_IN

from . import box, gears, kit, manners, mesh, shapes
from .measure import Round, measure

Json = dict[str, Any]


def sharp_edges(part: dict[str, Any]) -> list[Any]:
    """The edges of a part that lie in a joint."""
    return [line for one in part["features"] if one["kind"] == "edges" for line in one["sharp"]]


def mass_of(part: Json, mm3: float) -> float | None:
    """kg of `mm3` of a part, or None when nobody knows its material. The plan says what it weighs, in kg/dm3."""
    density = part.get("density")
    return None if density is None else round(mm3 * density / 1e6, 4)


def build(part: Json, sizes: dict[str, float], code: str, folder: Path, stamp: Path) -> Json:
    """Runs `code` in the locked box and checks what comes out. Only a part without a fault is kept in `folder`."""
    faults = manners.problems_of(code)
    if faults:
        return {"ok": False, "at": "code", "faults": faults}
    box.proven(stamp)
    with tempfile.TemporaryDirectory(prefix="kinemate-part-") as room:
        job = Path(room).resolve()
        (job / "part.py").write_text(code, "utf-8")
        (job / "given.json").write_text(
            json.dumps({"sizes": sizes, "ports": part["ports"], "sharp": sharp_edges(part)}),
            "utf-8",
        )
        ran = box.run(box.INSIDE, job)
        seconds, fault = ran.seconds, _fault_of(ran)
        shape = job / "shape.bin"
        if not fault:
            # Some broken shapes end the program that reads them. So another box reads it first, and writes it anew if it is valid.
            shape.write_bytes(ran.left)
            again = box.run(box.INSIDE, job, more=("again",))
            seconds += again.seconds
            fault = again.stopped or (
                _fault_of(again)
                and "The shape is broken: OpenCascade can't read it, or finds it not valid. Build it in simpler steps"
            )
        if fault:
            return {"ok": False, "at": "box", "faults": [fault], "seconds": seconds}
        shape.write_bytes(again.left)
        try:
            return {"seconds": seconds, **_measured(Solid(shapes.read(str(shape))), part, folder)}
        except OSError:
            # A full disk, and not the shape's fault.
            raise
        except Exception as error:
            return {
                "ok": False,
                "at": "shape",
                "faults": [f"The shape can't be measured: {type(error).__name__} {error}"],
                "seconds": seconds,
            }


def _fault_of(ended: box.Ended) -> str | None:
    """Why a program in the box came to nothing, in words a person can read whatever it wrote."""
    if ended.code == 0 and not ended.stopped:
        return None
    # `inside.py` ends with 3 once it has written down what went wrong.
    told = ended.left.decode("utf-8", "replace") if ended.code == 3 else ended.words[-600:]
    plain = "".join(letter if letter.isprintable() else " " for letter in told[:1000]).strip()
    return ended.stopped or plain or f"It ended with {ended.code}"


def from_kit(part: Json, folder: Path) -> Json:
    """A part our own kit can make from the plan's data, measured the same way. No program of Kinora's runs."""
    try:
        return {"seconds": 0, **_measured(kit.shape(part), part, folder)}
    except Exception as error:
        return {
            "ok": False,
            "at": "shape",
            "faults": [f"The kit can't make it: {error}"],
            "seconds": 0,
        }


def _measured(raw: Any, part: Json, folder: Path) -> Json:
    """Keeps the shape when it is what the plan asks for. Its teeth are cut last, so all else is measured on the blank."""
    solid, faults = finished(raw, part)
    if solid is not None and gears.teeth_in(part):
        blank = solid
        solid, rings = gears.toothed(blank, part)
        faults = gears.faults_of(solid, part)
        if not faults:
            done = keep(solid, part, folder, blank, gears.light(blank, solid, rings))
            shapes.write(blank.wrapped, str(folder / shapes.PLAIN))
            return {"ok": True, **done}
    if solid is None or faults:
        return {"ok": False, "at": "shape", "faults": faults}
    (folder / shapes.PLAIN).unlink(missing_ok=True)
    return {"ok": True, **keep(solid, part, folder)}


def finished(raw: Any, part: Json) -> tuple[Any, list[str]]:
    """The shape with the plan's holes drilled, or why it isn't what the plan asks for."""
    if len(raw.solids()) != 1:
        return None, [
            f"It is {len(raw.solids())} pieces that don't join. Let them overlap by 0.1 mm or more"
        ]
    if not raw.is_valid:
        return None, [
            "The shape is broken: OpenCascade finds it not valid. Build it in simpler steps"
        ]
    raw = raw.solids()[0]
    made = shapes.drill(raw, part["ports"], part["box"])
    if len(made.solids()) != 1 or not made.is_valid:
        return None, [
            f"With its holes drilled it falls into {len(made.solids())} pieces or is not valid. A wall beside a hole is missing"
        ]
    solid = made.solids()[0]
    faults = [*_missing(raw, solid, part["ports"]), *measure(solid, part)]
    return (None if faults else solid), faults


def keep(
    solid: Any, part: Json, folder: Path, blank: Any = None, light: Json | None = None
) -> Json:
    """Saves a finished shape and its triangles in `folder`. Of a toothed part its `blank` tells the size, and its triangles are there already."""
    folder.mkdir(parents=True, exist_ok=True)
    shapes.write(solid.wrapped, str(folder / "body.bin"))
    (folder / "mesh.json").write_text(json.dumps(light or mesh.mesh_of(solid.wrapped)), "utf-8")
    bounds = (blank or solid).bounding_box()
    return {
        "size": [round(v, 3) for v in bounds.size],
        "faces": len(solid.faces()),
        "mass": mass_of(part, shapes.volume(solid.wrapped)),
    }


def _missing(raw: Any, drilled: Any, ports: list[Json]) -> list[str]:
    """Ports with no material at them: a hole in the air, or a face that isn't where the plan says."""
    raw_in = _inside(raw)
    found = []
    for port in ports:
        out, along = Vector(*port["out"]), Vector(*port["along"])
        across = out.cross(along)
        hole = port["hole"]
        for number, spot in enumerate(port["spots"], 1):
            at = Vector(*spot)
            name = f'port "{port["name"]}"' + (
                f", place {number}" if len(port["spots"]) > 1 else ""
            )
            where = f"({at.X:.1f}, {at.Y:.1f}, {at.Z:.1f})"
            if hole:
                edge = (hole["head"]["d"] if hole["head"] else hole["d"]) / 2 + 0.5
                half = along * (hole.get("long", 0) / 2)
                ring = [
                    at + _round(along, across, edge, k / 8) + half * (1 if k in (7, 0, 1) else -1)
                    for k in range(8)
                ]
                under = 0.1 + _sag(raw, at, out, edge)
                solid = sum(raw_in(p - out * under) for p in ring)
                if solid < 8:
                    found.append(
                        f"{name} at {where}: the hole has no wall round it on {8 - solid} of 8 sides, or the face isn't there"
                    )
                elif any(raw_in(p + out * 0.1) for p in ring):
                    found.append(
                        f"{name} at {where}: material stands over the hole's mouth, so the face isn't where the plan says"
                    )
                continue
            if not (raw_in(at - out * 0.1) and not raw_in(at + out * 0.1)) and not _face_round(
                drilled, at, out
            ):
                found.append(
                    f"{name} at {where}: there is no face here that looks along {_way(out)}"
                )
    return found


def _sag(raw: Any, at: Vector, out: Vector, edge: float) -> float:
    """How far a round bar's side falls away from `at` within `edge` of it: a hole across a bar starts there."""
    for bar in (Round(face) for face in raw.faces().filter_by(GeomType.CYLINDER)):
        arm = at - bar.at
        arm -= bar.way * arm.dot(bar.way)
        if not bar.hollow and edge < bar.d / 2 and (arm - out * (bar.d / 2)).length < 0.01:
            return bar.d / 2 - math.sqrt((bar.d / 2) ** 2 - edge**2)
    return 0


def _face_round(solid: Any, at: Vector, out: Vector) -> bool:
    """Is `at` in the plan's plane among flat faces that look along `out`? A hole, a window or the gap between two feet may be right at `at`."""
    bounds = [
        face.bounding_box()
        for face in solid.faces().filter_by(GeomType.PLANE)
        if face.normal_at(None).dot(out) > 0.9999 and abs((face.center() - at).dot(out)) < 0.01
    ]
    return bool(bounds) and all(
        min(tuple(box.min)[k] for box in bounds) - 0.01
        <= value
        <= max(tuple(box.max)[k] for box in bounds) + 0.01
        for k, value in enumerate(at)
    )


def _round(along: Vector, across: Vector, radius: float, turn: float) -> Vector:
    angle = 2 * math.pi * turn
    return along * (radius * math.cos(angle)) + across * (radius * math.sin(angle))


def _way(out: Vector) -> str:
    return next(
        ("+" if value > 0 else "-") + axis
        for axis, value in zip("XYZ", out, strict=True)
        if abs(value) > 0.5
    )


def _inside(solid: Any) -> Any:
    look = BRepClass3d_SolidClassifier(solid.wrapped)

    def inside(at: Vector) -> bool:
        look.Perform(gp_Pnt(at.X, at.Y, at.Z), 1e-6)
        return look.State() == TopAbs_IN

    return inside
