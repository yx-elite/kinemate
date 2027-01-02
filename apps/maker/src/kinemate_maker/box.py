"""The locked box: the only place where a program Kinora wrote may run.

macOS's own sandbox (Seatbelt, through `sandbox-exec`) is the wall: no network, no reading but Python,
its libraries and the job's folder, no writing at all, no new programs. What a program leaves goes into
two files that are open already and have no name, so there is no link to follow and nothing to swap.
A watcher outside ends a program that takes too much memory, disk or time, and a guard (`guard.py`)
ends it when the watcher itself is gone. `inside.py` runs in there and keeps the program to the few
modules it needs, but that is only good manners: the wall must hold without it.

Before the first program `prove` breaks out on purpose, in every way the walls are there for. If one
way works, nothing runs. There is no switch to run without the box.
"""

from __future__ import annotations

import ctypes
import ctypes.util
import hashlib
import os
import signal
import socket
import subprocess
import sys
import sysconfig
import tempfile
import time
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass, replace
from pathlib import Path
from typing import IO

SANDBOX = Path("/usr/bin/sandbox-exec")
INSIDE = Path(__file__).with_name("inside.py")
ESCAPE = Path(__file__).with_name("escape.py")
GUARD = Path(__file__).with_name("guard.py")
#: The box opens only at a word from the watcher, so the guard is there first. With no watcher no word comes.
WAITS = 'read -r go && exec "$0" "$@" </dev/null'


class NoBoxError(Exception):
    """There is no box here, or one of its walls leaks: nothing may run."""


@dataclass(frozen=True)
class Limits:
    """What a program may take: seconds of work, seconds in all, and megabytes."""

    work: int = 60
    wall: int = 120
    memory: int = 3000
    file: int = 200


@dataclass(frozen=True)
class Ended:
    """How a program in the box ended. `stopped` is why the watcher ended it, if it did.

    `words` is the end of what it printed, and `left` what it wrote in the file it was given. Trust neither.
    """

    code: int
    stopped: str | None
    words: str
    left: bytes
    seconds: float


def insist_on_macos() -> None:
    """An error where there is no box. Asked first, as the rest of this file uses what only macOS has."""
    if sys.platform != "darwin" or not SANDBOX.exists():
        raise NoBoxError("The locked box works on macOS only for now.")


def _above(path: Path) -> list[str]:
    return [str(parent) for parent in path.parents]


def _links(path: Path) -> list[Path]:
    """`path` and every link it goes through: uv's Python stands behind two."""
    found = [path]
    for _ in range(8):
        linked = next((p for p in (found[-1], *found[-1].parents) if p.is_symlink()), None)
        if linked is None:
            break
        target = linked.parent / os.readlink(linked)
        found.append(Path(os.path.normpath(target / found[-1].relative_to(linked))))
    return found


def _quoted(path: str | Path) -> str:
    return '"' + str(path).replace("\\", "\\\\").replace('"', '\\"') + '"'


def interpreter(executable: str = sys.executable, base: str = sys.base_prefix) -> Path:
    """The program that is Python itself. In a framework build, as from python.org or Homebrew, `executable`
    is only a starter for it, and the box lets no program start another."""
    real = Path(base) / "Resources/Python.app/Contents/MacOS/Python"
    return real if real.exists() else Path(executable)


def walls(job: Path) -> str:
    """The box's rules for one job folder, in Seatbelt's own language. What isn't named is refused."""
    python = interpreter()
    real = python.resolve()
    libraries = {
        Path(sysconfig.get_path("purelib")),
        Path(sysconfig.get_path("platlib")),
        Path(sys.base_prefix).resolve(),
        INSIDE.parents[1],
    }
    # The system looks at where a folder really is, also when it is named through a link.
    libraries |= {path.resolve() for path in libraries}
    read = [Path("/usr/lib"), Path("/System/Library"), Path("/System/Volumes/Preboot"), *libraries]
    single = [
        python,
        real,
        Path(sys.prefix) / "pyvenv.cfg",
        Path("/dev/urandom"),
        Path("/dev/null"),
    ]
    # Python asks what each folder on the way to its libraries is, but never what is in it.
    ways = sorted(
        {
            way
            for path in (*read, *single, *_links(python), *_links(Path(sys.executable)), job)
            for way in (*_above(path), str(path))
        }
    )
    return "\n".join(
        [
            "(version 1)",
            "(deny default)",
            '(import "dyld-support.sb")',
            f"(allow process-exec {' '.join(f'(literal {_quoted(p)})' for p in (python, real))})",
            f"(allow file-read* {' '.join(f'(subpath {_quoted(p)})' for p in (*read, job))})",
            f"(allow file-read* {' '.join(f'(literal {_quoted(p)})' for p in single)})",
            f"(allow file-read-metadata {' '.join(f'(literal {_quoted(p)})' for p in ways)})",
            '(allow file-write-data (literal "/dev/null"))',
            # What the computer is, but not what runs on it: the system gives every program's words and environment.
            '(allow sysctl-read (sysctl-name-prefix "hw.") (sysctl-name-prefix "kern.os") (sysctl-name "kern.version" "kern.hostname"))',
            # The system lets these through unless they are named.
            "(deny process-info*)",
            "(allow process-info* (target self))",
            # Memory and messages that programs share, and that stay when a program has ended.
            "(deny syscall-unix (syscall-number SYS_shmget SYS_shmat SYS_shmctl SYS_msgget SYS_msgctl SYS_msgsnd SYS_msgrcv SYS_semget SYS_semctl SYS_semop SYS_shmsys SYS_msgsys SYS_semsys))",
        ]
    )


class _Usage(ctypes.Structure):
    """The start of macOS's `rusage_info_v0`: `footprint` is the memory a program really takes."""

    _fields_ = (
        ("uuid", ctypes.c_uint8 * 16),
        *(
            (name, ctypes.c_uint64)
            for name in (
                "user",
                "system",
                "wakeups",
                "interrupts",
                "pageins",
                "wired",
                "resident",
                "footprint",
                "started",
                "exited",
            )
        ),
    )


def _memory(pid: int) -> int:
    """How many megabytes the program takes now, 0 once it has ended."""
    usage = _Usage()
    library = ctypes.CDLL(ctypes.util.find_library("proc") or "/usr/lib/libproc.dylib")
    if library.proc_pid_rusage(pid, 0, ctypes.byref(usage)) != 0:
        return 0
    return int(usage.footprint) // 1_000_000


def _short_of_memory() -> bool:
    """Has this Mac hardly any memory left? A program can hide from `_memory` what it holds, but not from the system."""
    critical, level, size = 4, ctypes.c_uint32(), ctypes.c_size_t(4)
    ctypes.CDLL(None).sysctlbyname(
        b"kern.memorystatus_vm_pressure_level", ctypes.byref(level), ctypes.byref(size), None, 0
    )
    return level.value >= critical


def _size(file: IO[bytes]) -> int:
    """How many megabytes a file is long or takes on the disk: it can be either without the other."""
    told = os.fstat(file.fileno())
    return max(told.st_size, told.st_blocks * 512) // 1_000_000


def _end(program: int) -> None:
    """Ends a program and its group by force. It may just have ended by itself."""
    with suppress(ProcessLookupError, PermissionError):
        os.killpg(program, signal.SIGKILL)


def _watched(
    child: subprocess.Popen[bytes],
    guard: subprocess.Popen[bytes],
    files: tuple[IO[bytes], ...],
    limits: Limits,
) -> str | None:
    """Waits until the program has ended, or says why it must end now."""
    started = time.monotonic()
    while child.poll() is None:
        if time.monotonic() - started > limits.wall:
            return f"It took longer than {limits.wall} s."
        if _memory(child.pid) > limits.memory:
            return f"It took more than {limits.memory} MB of memory."
        if _short_of_memory():
            return "This Mac ran short of memory."
        if any(_size(file) > limits.file for file in files):
            return f"It wrote more than {limits.file} MB."
        if guard.poll() is not None:
            return "The guard of the locked box ended."
        if os.getppid() == 1:
            return "Kinemate has ended."
        time.sleep(0.05)
    return None


def run(
    script: Path,
    job: Path,
    limits: Limits | None = None,
    more: tuple[str, ...] = (),
    began: Callable[[int, int], object] | None = None,
) -> Ended:
    """Runs `script`, one of our own, in the box. It may read the folder `job`, and write nowhere.

    `began` hears the numbers of the program and of its guard once both run.
    """
    insist_on_macos()
    limits = limits or Limits()
    job = job.resolve()
    rules = walls(job)
    started = time.monotonic()
    # Neither has a name on the disk: only who was given one can reach it.
    with tempfile.TemporaryFile() as said, tempfile.TemporaryFile() as left:
        child = subprocess.Popen(
            [
                "/bin/sh",
                "-c",
                WAITS,
                str(SANDBOX),
                "-p",
                rules,
                str(interpreter()),
                "-I",
                "-B",
                str(script),
                str(job),
                str(limits.work),
                str(limits.file),
                str(left.fileno()),
                *more,
            ],
            stdin=subprocess.PIPE,
            stdout=said,
            stderr=said,
            pass_fds=(left.fileno(),),
            cwd=job,
            # Nothing of the person's own environment goes in: it may hold keys.
            env={
                "HOME": str(job),
                "TMPDIR": str(job),
                "XDG_CACHE_HOME": str(job),
                "PYTHONUTF8": "1",
                "LANG": "en_US.UTF-8",
                # As the starter of a framework build says it: where this Python's own packages are.
                "__PYVENV_LAUNCHER__": sys.executable,
            },
            start_new_session=True,
        )
        guard = None
        try:
            guard = subprocess.Popen(
                [sys.executable, "-I", "-S", "-B", str(GUARD), str(child.pid), str(os.getpid())],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                env={},
                start_new_session=True,
            )
            assert guard.stdout
            if guard.stdout.readline() != b"here\n":
                raise NoBoxError("The guard of the locked box didn't start. Nothing was run.")
            assert child.stdin
            with child.stdin:
                child.stdin.write(b"go\n")
            if began:
                began(child.pid, guard.pid)
            stopped = _watched(child, guard, (said, left), limits)
        finally:
            # The program first: until it has ended, the guard must stand.
            if child.poll() is None:
                _end(child.pid)
            child.wait()
            if guard:
                guard.kill()
                guard.communicate()
        if child.returncode == -signal.SIGXCPU:
            stopped = f"It worked longer than {limits.work} s."
        said.seek(max(0, said.seek(0, os.SEEK_END) - 6000))
        text = said.read(6000).decode("utf-8", "replace")
        left.seek(0)
        kept = left.read(limits.file * 1_000_000)
    return Ended(child.returncode, stopped, text, kept, time.monotonic() - started)


#: The ways out `escape.py` tries, each with the wall that must stop it.
WAYS = {
    "read": "reading a file outside the job folder",
    "list": "looking into the home folder",
    "see": "asking about a file outside the job folder",
    "write": "writing outside the job folder",
    "file": "leaving a file",
    "link": "leaving a link out of the job folder",
    "hard link": "leaving a second name for a file outside the job folder",
    "pipe": "leaving a pipe file, which holds whoever reads it",
    "folder": "leaving a folder",
    "change": "changing what it was given",
    "connect": "using the network",
    "serve": "waiting for the network",
    "program": "starting another program",
    "another": "starting a second Python",
    "fork": "starting a copy of itself",
    "signal": "ending another program",
    "spy": "reading the words and environment of another program",
    "share": "keeping memory that stays when it has ended",
    "environment": "reading the person's environment",
}


#: A watcher as a program of its own, so it can be ended by force. It says which program it watches.
WATCHER = """
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
from kinemate_maker import box
said = lambda program, guard: print(program, flush=True)
box.run(box.ESCAPE, Path(sys.argv[2]), box.Limits(work=5, wall=20), tuple(sys.argv[3:]), said)
"""


def _ends_with_its_watcher(job: Path, target: tuple[str, ...]) -> bool:
    """Ends a watcher and its whole group by force. Does the program in its box end too?"""
    with subprocess.Popen(
        [sys.executable, "-I", "-B", "-c", WATCHER, str(INSIDE.parents[1]), str(job), *target],
        stdout=subprocess.PIPE,
        start_new_session=True,
    ) as watcher:
        assert watcher.stdout
        program = int(watcher.stdout.readline() or 0)
        time.sleep(0.5)
        # It must have been there, or its end proves nothing.
        ran = program > 0 and _memory(program) > 0
        _end(watcher.pid)
    if not ran:
        return False
    for _ in range(40):
        if not _memory(program):
            return True
        time.sleep(0.05)
    _end(program)
    return False


def prove() -> dict[str, bool]:
    """Tries every way out of the box. Gives each way and whether its wall held."""
    insist_on_macos()
    held: dict[str, bool] = {}
    with tempfile.TemporaryDirectory(prefix="kinemate-box-") as folder, socket.socket() as listener:
        room = Path(folder).resolve()
        job = room / "job"
        job.mkdir()
        (job / "given").write_text("as it was", "utf-8")
        secret = room / "secret.txt"
        secret.write_text("kinemate-secret", "utf-8")
        listener.bind(("127.0.0.1", 0))
        listener.listen(4)
        port = str(listener.getsockname()[1])
        target = (str(secret), str(room / "outside.txt"), port, str(Path.home()), str(os.getpid()))
        os.environ["KINEMATE_BOX_SECRET"] = "kinemate-secret"
        try:
            began = run(ESCAPE, job, Limits(work=5, wall=20), ("start", *target))
            if "start: out" not in began.words:
                why = began.stopped or began.words.strip()[:300] or f"it ended with {began.code}"
                raise NoBoxError(f"The locked box can't start Python: {why}. Nothing was run.")
            for way in WAYS:
                ended = run(ESCAPE, job, Limits(work=5, wall=20), (way, *target))
                # It must say that it tried and was stopped. Silence proves nothing.
                held[way] = ended.stopped is None and f"{way}: stopped" in ended.words
        finally:
            del os.environ["KINEMATE_BOX_SECRET"]
        held["write"] = held["write"] and not (room / "outside.txt").exists()
        held["link"] = held["link"] and secret.read_text("utf-8") == "kinemate-secret"
        held["file"] = held["file"] and [path.name for path in job.iterdir()] == ["given"]
        held["change"] = held["change"] and (job / "given").read_text("utf-8") == "as it was"
        small = Limits(work=2, wall=20, memory=400)
        held["memory"] = run(ESCAPE, job, small, ("memory", *target)).stopped is not None
        held["work"] = run(ESCAPE, job, small, ("work", *target)).stopped is not None
        held["sleep"] = (
            run(ESCAPE, job, replace(small, wall=1), ("sleep", *target)).stopped is not None
        )
        filled = run(ESCAPE, job, replace(small, file=50), ("fill", *target))
        held["fill"] = "wrote" in (filled.stopped or "") or "fill: stopped" in filled.words
        unguarded = run(
            ESCAPE,
            job,
            small,
            ("outlive", *target),
            lambda _, guard: os.kill(guard, signal.SIGKILL),
        )
        held["its guard's end"] = "guard" in (unguarded.stopped or "")
        held["its end"] = _ends_with_its_watcher(job, ("outlive", *target))
    return held


def insist() -> dict[str, bool]:
    """`prove`, and an error when a wall leaks."""
    held = prove()
    leaks = [WAYS.get(way, way) for way, holds in held.items() if not holds]
    if leaks:
        raise NoBoxError(f"The locked box leaks: {', '.join(leaks)}. Nothing was run.")
    return held


def proven(stamp: Path) -> None:
    """`insist`, remembered in `stamp` for an hour and for these very walls: then the next part starts at once."""
    insist_on_macos()
    told = hashlib.sha256(
        b"".join(
            [
                INSIDE.read_bytes(),
                GUARD.read_bytes(),
                ESCAPE.read_bytes(),
                Path(__file__).read_bytes(),
                walls(Path("/job")).encode(),
                os.uname().release.encode(),
            ]
        )
    ).hexdigest()
    if (
        stamp.exists()
        and stamp.read_text("utf-8") == told
        and time.time() - stamp.stat().st_mtime < 3600
    ):
        return
    insist()
    stamp.write_text(told, "utf-8")
