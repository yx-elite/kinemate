"""Runs one job: `python -m kinemate_maker <job folder>`, or with `--serve` every job whose folder comes in on a line.

The folder holds `request.json`; the answer goes in `answer.json` beside it. What goes wrong on the way comes back as
`{"error": "..."}`, in words.
"""

from __future__ import annotations

import json
import sys
import traceback
from pathlib import Path
from typing import Any

Json = dict[str, Any]


def _prove(request: Json) -> Json:
    """Tries every way out of the locked box."""
    from .box import prove

    return {"held": prove()}


def _build(request: Json) -> Json:
    """One made part, from Kinora's program."""
    from .build import build

    return build(
        request["part"],
        request["sizes"],
        request["code"],
        Path(request["folder"]),
        Path(request["stamp"]),
    )


def _kit(request: Json) -> Json:
    """Made parts our own kit can make from the plan's data, each measured against the plan."""
    from .build import from_kit

    return {
        "parts": {
            one["part"]["id"]: from_kit(one["part"], Path(one["folder"]))
            for one in request["parts"]
        }
    }


def _welds(request: Json) -> Json:
    """The seams of welded parts, and what is wrong with them."""
    from .welds import told

    return {"parts": {part["id"]: told(part) for part in request["parts"]}}


def _rough(request: Json) -> Json:
    """Every bought part from our own list, and the rest from the plan's data, whatever it lacks."""
    from . import kit
    from .build import keep
    from .shapes import drill, from_blocks
    from .stock import draw

    def made_of(part: Json) -> Any:
        try:
            return kit.shape(part)
        except Exception:
            return from_blocks(part["blocks"])

    made = {}
    for one in request["parts"]:
        part, folder = one["part"], Path(one["folder"])
        solid = (
            draw(part["stock"]["item"], part["stock"]["sizes"])
            if part["stock"]
            else drill(made_of(part), part["ports"], part["box"])
        )
        made[part["id"]] = keep(solid, part, folder)
    return {"parts": made}


def _pictures(request: Json) -> Json:
    """Small pictures for Kinora's eyes, as PNG in base64: of one part, or of the machine."""
    import base64
    import tempfile

    from .picture import of_machine, of_part
    from .step import COLOURS

    with tempfile.TemporaryDirectory() as room:
        if "part" in request:
            files = of_part(request["folder"], COLOURS[request["part"]["colour"]], Path(room))
        else:
            files = of_machine(
                request["parts"], request["folders"], COLOURS, request["shots"], Path(room)
            )
        return {"pictures": [base64.b64encode(Path(file).read_bytes()).decode() for file in files]}


def _check(request: Json) -> Json:
    from .check import check

    return check(
        request["parts"],
        request["folders"],
        request["poses"],
        Path(request["remembered"]),
        request["hands"],
        request["meshes"],
        request.get("seams"),
    )


def _step(request: Json) -> Json:
    from .step import write_step

    return {
        "names": write_step(
            request["name"], request["parts"], request["folders"], Path(request["file"])
        )
    }


def _drawing(request: Json) -> Json:
    from .package import draw_all

    return draw_all(request)


def _opened(request: Json) -> Any:
    from .given import Given

    return Given(Path(request["step"]), Path(request["copy"]))


def _fates(given: Any, now: Json, fates: Json) -> Json:
    """What became of each part a change names, with its size before and after."""
    from .bounds import bounds

    def size(part: Any) -> list[float]:
        low, high = bounds(part.world())
        return [round(float(v), 2) for v in high - low]

    told = {}
    for path, fate in fates.items():
        was, became, mark = size(given.parts[path]), size(now[path]), now[path].body.mark
        what = fate.what
        if mark != given.parts[path].body.mark:
            grown = [b - a for a, b in zip(was, became, strict=True)]
            other = [by for by in grown if abs(by) > 0.01]
            what = "changed" if len(other) != 1 else "longer" if other[0] > 0 else "shorter"
        told[path] = {"what": what, "by": fate.by, "fault": fate.fault, "was": was, "now": became}
        told[path]["mark"] = mark
    return told


def _given_measure(request: Json) -> Json:
    """Parts of a given machine, each measured where it stands."""
    from .given_look import measured

    given = _opened(request)
    return {"parts": {path: measured(given.parts[path]) for path in request["paths"]}}


def _given_try(request: Json) -> Json:
    """A change to a given machine, and what it does through the whole cycle."""
    from .given import changed, through_cycle

    given = _opened(request)
    now, fates = changed(given.parts, request["changes"])
    found = through_cycle(
        given.parts, now, fates, request["movers"], request["poses"], Path(request["remembered"])
    )
    return {"fates": _fates(given, now, fates), **found}


def _given_show(request: Json) -> Json:
    import base64

    from .given import changed
    from .given_look import pictures

    given = _opened(request)
    now, _ = changed(given.parts, request["changes"])
    made = pictures(
        given,
        now,
        request["paths"],
        request["movers"],
        request["moves"],
        request["views"],
        Path(request["folder"]),
    )
    return {"pictures": [base64.b64encode(one).decode() for one in made]}


def _given_write(request: Json) -> Json:
    """The machine again with its changed parts, and each new part that has to be made as a STEP file and a drawing of its own."""
    from zipfile import ZIP_DEFLATED, ZipFile

    from . import shapes
    from .given import changed
    from .given_step import write, write_alone
    from .package import draw_all

    given = _opened(request)
    now, fates = changed(given.parts, request["changes"])
    folder = Path(request["folder"])
    alone = write_alone(given, now, request["own"], folder)
    told = _fates(given, now, fates)
    new = {alone[path]: path for path in reversed(alone)}
    drawn = []
    for file, path in sorted(new.items()):
        mark = now[path].body.mark
        room = folder / mark
        room.mkdir(exist_ok=True)
        shapes.write(now[path].body.shape, str(room / "body.bin"))
        part = {"id": mark, "name": file.removesuffix(".step"), "material": None, "mass": None}
        what = {"longer": "Longer than before", "shorter": "Shorter than before"}
        kind = what.get(told[path]["what"], "Changed shape")
        note = f"{kind}. Threads, fits and finish: as on its old drawing."
        drawn.append(
            {
                "part": {**part, "blocks": [], "ports": [], "notes": [note]},
                "folder": str(room),
                "out": str(room),
                "title": part["name"],
            }
        )
    machine = {"name": request["name"], "tolerances": "As before", "rough": None, "sizes": {}}
    package = folder / "changes.zip"
    found = draw_all({"parts": drawn, "machine": machine, "package": str(package)})
    with ZipFile(package, "a", ZIP_DEFLATED) as pack:
        for file in sorted(new):
            pack.write(folder / file, file)
    # Last, as it changes the document the parts come from.
    write(given, now, Path(request["file"]))
    drawings = {
        path: now[path].body.mark for path in alone if now[path].body.mark in found["drawings"]
    }
    dwg = [mark for mark, drawing in found["drawings"].items() if not drawing["no_dwg"]]
    return {
        "fates": told,
        "files": alone,
        "drawings": drawings,
        "dwg": dwg,
        "missed": {mark: one["missed"] for mark, one in found["drawings"].items()},
        "faults": found["faults"],
    }


JOBS = {
    "given measure": _given_measure,
    "given try": _given_try,
    "given show": _given_show,
    "given write": _given_write,
    "prove": _prove,
    "build": _build,
    "kit": _kit,
    "welds": _welds,
    "rough": _rough,
    "pictures": _pictures,
    "check": _check,
    "step": _step,
    "drawing": _drawing,
}


def run(folder: Path) -> None:
    """Does the job in `folder` and leaves its answer there."""
    request = json.loads((folder / "request.json").read_text("utf-8"))
    try:
        answer = JOBS[request["job"]](request)
    except Exception as error:
        answer = {
            "error": f"{type(error).__name__}: {error}",
            "trace": traceback.format_exc()[-3000:],
        }
    (folder / "answer.json").write_text(json.dumps(answer), "utf-8")


def serve() -> None:
    """One job after the other: a line with its folder comes in, and one that says it is done goes out."""
    from . import check, kit, shapes, stock  # noqa: F401  Loaded before the first job comes.

    for line in sys.stdin:
        run(Path(line.rstrip("\n")))
        # The geometry library prints too, sometimes without an end to its line.
        print(f"\nKINEMATE DONE {line.strip()}", flush=True)


def main() -> int:
    if sys.argv[1] == "--serve":
        serve()
    else:
        run(Path(sys.argv[1]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
