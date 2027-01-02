"""Runs in the locked box: one part's program, and nothing else. Leaves its shape, or what went wrong, in the one file it was given."""

from __future__ import annotations

import builtins
import contextlib
import io
import json
import os
import resource
import sys
import traceback
import types
from pathlib import Path


def main() -> int:
    job = Path(sys.argv[1])
    work, most, left = (int(number) for number in sys.argv[2:5])
    resource.setrlimit(resource.RLIMIT_CPU, (work, work + 2))
    resource.setrlimit(resource.RLIMIT_FSIZE, (most * 1_000_000, most * 1_000_000))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    if sys.argv[5:] == ["again"]:
        return _again(job, left)
    given = json.loads((job / "given.json").read_text("utf-8"))
    # build123d looks for fonts as it starts and says that the box refuses them: that is nobody's news.
    with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
        sys.path.insert(0, str(Path(__file__).parents[1]))
        import build123d
        from OCP.BinTools import BinTools

        from kinemate_maker import library, manners
    code = (job / "part.py").read_text("utf-8")
    library.size = library.Sizes(given["sizes"])
    library._ports.update({port["name"]: port for port in given["ports"]})
    library._sharp.extend(given["sharp"])
    machine = types.ModuleType("machine")
    for name in ("size", "port", "block", "rod", "round_corners", "break_edges"):
        setattr(machine, name, getattr(library, name))
    machine.__all__ = ["size", "port", "block", "rod", "round_corners", "break_edges"]  # type: ignore[attr-defined]
    modules = {
        "build123d": manners.without_modules(build123d),
        "math": __import__("math"),
        "machine": machine,
    }
    asked = manners.MODULES

    def only(name: str, *_: object, **__: object) -> object:
        if name not in asked:
            raise ImportError(f'"{name}" can\'t be imported')
        return modules[name]

    allowed = {
        name: value
        for name, value in vars(builtins).items()
        if name not in manners.REFUSED and not name.startswith("_")
    }
    allowed |= {"__import__": only, "__build_class__": builtins.__build_class__}
    space = {"__builtins__": allowed, "__name__": "part"}
    try:
        exec(compile(code, "part.py", "exec"), space)
        made = _solid(space["part"](), build123d)
        shape = io.BytesIO()
        BinTools.Write_s(made.wrapped, shape)
        _leave(left, shape.getvalue())
    except BaseException as error:
        _leave(left, _words(error, code).encode("utf-8", "replace"))
        return 3
    return 0


def _again(job: Path, left: int) -> int:
    """Reads the shape another program left and writes it anew. A broken one breaks no more than this box."""
    from OCP.BinTools import BinTools
    from OCP.BRepCheck import BRepCheck_Analyzer
    from OCP.TopoDS import TopoDS_Shape

    shape, anew = TopoDS_Shape(), io.BytesIO()
    BinTools.Read_s(shape, io.BytesIO((job / "shape.bin").read_bytes()))
    if not BRepCheck_Analyzer(shape).IsValid():
        return 1
    BinTools.Write_s(shape, anew)
    _leave(left, anew.getvalue())
    return 0


def _leave(left: int, what: bytes) -> None:
    os.ftruncate(left, 0)
    with os.fdopen(left, "wb", closefd=False) as file:
        file.seek(0)
        file.write(what)


def _solid(made: object, build123d: types.ModuleType) -> object:
    """The one solid a program gave back, whatever it came in."""
    made = getattr(made, "part", made)
    solids = (
        build123d.ShapeList(made).solids()
        if isinstance(made, (list, tuple))
        else made.solids()
        if hasattr(made, "solids")
        else None
    )
    if solids is None:
        raise ValueError(f"part() must return a solid, not {type(made).__name__}")
    if len(solids) != 1:
        raise ValueError(
            f"part() must return one solid, but this has {len(solids)}. Pieces that only touch at an edge, or lie apart, don't join: let them overlap by 0.1 mm or more"
        )
    return solids[0]


def _words(error: BaseException, code: str) -> str:
    """What went wrong, and on which line of the program."""
    lines = [
        frame.lineno
        for frame in traceback.extract_tb(error.__traceback__)
        if frame.filename == "part.py"
    ]
    rows = code.splitlines()
    place = (
        f" in line {lines[-1]}: {rows[lines[-1] - 1].strip()}"
        if lines and lines[-1] and lines[-1] <= len(rows)
        else ""
    )
    return f"{type(error).__name__}: {str(error)[:600]}{place}"


if __name__ == "__main__":
    sys.exit(main())
