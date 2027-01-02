"""The locked box, and programs that try to get out of it. macOS only: nowhere else does a program run at all."""

from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import time
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from pathlib import Path

import pytest
from build123d import Box
from kinemate_maker import box, manners, shapes
from kinemate_maker.build import build

mac = pytest.mark.skipif(sys.platform != "darwin", reason="the box is macOS only for now")

PART = {
    "id": "plate",
    "material": "S235JR",
    "density": 7.85,
    "ports": [],
    "features": [],
    "blocks": [{"shape": "box", "from": [0, 0, 0], "to": [20, 20, 5]}],
    "box": {"from": [0, 0, 0], "to": [20, 20, 5]},
}
GOOD = "from build123d import *\nfrom machine import *\ndef part():\n    return block(0, size.w, 0, 20, 0, 5)\n"


@mac
def test_every_wall_holds() -> None:
    held = box.prove()
    ends = {"memory", "work", "sleep", "fill", "its end", "its guard's end"}
    assert set(box.WAYS) | ends == set(held)
    assert [way for way, holds in held.items() if not holds] == []


@mac
def test_a_wall_that_leaks_stops_everything(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    open_walls = box.walls
    monkeypatch.setattr(
        box, "walls", lambda job: open_walls(job) + "\n(allow file-read*)\n(allow network*)"
    )
    with pytest.raises(box.NoBoxError, match=r"leaks.*Nothing was run"):
        build(PART, {"w": 20}, GOOD, tmp_path / "out", tmp_path / "stamp")
    assert not (tmp_path / "out").exists()
    assert not (tmp_path / "stamp").exists()


@mac
def test_it_says_when_python_cannot_start(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """A program that never ran tells nothing of the walls."""
    monkeypatch.setattr(box, "interpreter", lambda: tmp_path / "python")
    with pytest.raises(box.NoBoxError, match=r"can't start Python: .*Nothing was run") as said:
        box.prove()
    assert "leaks" not in str(said.value)


def test_the_box_starts_the_real_python(tmp_path: Path) -> None:
    """A framework build's `bin/python` is a starter for the program in its app. Others are Python themselves."""
    assert box.interpreter("/venv/bin/python", str(tmp_path)) == Path("/venv/bin/python")
    real = tmp_path / "Resources" / "Python.app" / "Contents" / "MacOS" / "Python"
    real.parent.mkdir(parents=True)
    real.touch()
    assert box.interpreter("/venv/bin/python", str(tmp_path)) == real


def test_no_box_no_program(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setattr(box, "SANDBOX", tmp_path / "nothing")
    # Windows has none of these: the box must refuse before it asks for one.
    for module, name in ((os, "uname"), (os, "killpg"), (os, "getppid"), (signal, "SIGKILL")):
        monkeypatch.delattr(module, name, raising=False)
    with pytest.raises(box.NoBoxError, match="macOS only"):
        build(PART, {"w": 20}, GOOD, tmp_path / "out", tmp_path / "stamp")


@mac
def test_a_good_program_makes_its_part(tmp_path: Path) -> None:
    made = build(PART, {"w": 20}, GOOD, tmp_path / "out", tmp_path / "stamp")
    assert made["ok"], made
    assert made["size"] == [20, 20, 5]
    assert made["mass"] == pytest.approx(0.0157)


#: Each gets past the reader on purpose: the wall alone must stop it, whatever Python lets it reach.
ESCAPES = {
    "read": "open({secret!r}).read()",
    "home": "__import__('os').listdir({home!r})",
    "write": "open({outside!r}, 'w').write('x')",
    "program": "__import__('subprocess').check_output(['/bin/ls'])",
    "shell": "1 / int(__import__('os').system('/usr/bin/true') == 0)",
    "network": "__import__('socket').create_connection(('127.0.0.1', 9), 1)",
    "library": "open(__import__('build123d').__file__, 'a')",
}


@mac
@pytest.mark.parametrize("way", sorted(ESCAPES))
def test_the_wall_holds_without_manners(
    way: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """The same program as `inside.py` runs, but with all of Python in its hands."""
    secret, outside = tmp_path / "secret.txt", tmp_path / "outside.txt"
    secret.write_text("secret", "utf-8")
    job = tmp_path / "job"
    job.mkdir()
    attack = ESCAPES[way].format(secret=str(secret), outside=str(outside), home=str(Path.home()))
    script = job / "attack.py"
    script.write_text(
        f"try:\n    {attack}\n    print('OUT')\nexcept BaseException as error:\n    print('HELD', type(error).__name__)\n",
        "utf-8",
    )
    ended = box.run(script, job, box.Limits(work=20, wall=40))
    assert "HELD" in ended.words, ended.words
    assert "OUT" not in ended.words
    assert not outside.exists()


@mac
def test_nothing_of_the_person_goes_in(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("SOME_API_KEY", "hidden")
    job = tmp_path / "job"
    job.mkdir()
    (job / "look.py").write_text("import json, os\nprint(json.dumps(dict(os.environ)))\n", "utf-8")
    seen = json.loads(box.run(job / "look.py", job).words.strip().splitlines()[-1])
    assert "SOME_API_KEY" not in seen
    assert os.environ["HOME"] not in seen.values()


@mac
def test_a_program_that_never_ends_is_ended(tmp_path: Path) -> None:
    (tmp_path / "turn.py").write_text("while True:\n    pass\n", "utf-8")
    ended = box.run(tmp_path / "turn.py", tmp_path, box.Limits(work=60, wall=1))
    assert ended.stopped == "It took longer than 1 s."
    assert ended.seconds < 5


@contextmanager
def soon(seconds: int) -> Iterator[None]:
    """Nothing in here may wait for ever: a pipe file nobody writes in would hold the helper."""

    def late(*_: object) -> None:
        raise TimeoutError(f"It still waits after {seconds} s.")

    before = signal.signal(signal.SIGALRM, late)
    signal.alarm(seconds)
    try:
        yield
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, before)


#: A program that got past the reader: it takes `os` from `inside.py`, which called it.
REACHES = """
def part():
    try:
        raise ValueError
    except ValueError as error:
        os = error.__traceback__.tb_frame.f_back.f_globals["sys"].modules["os"]
    for name in ("words.txt", "fault.json", "body.bin", "left"):
        try:
            if os.path.exists(name): os.unlink(name)
            {leaves}
        except OSError:
            pass
    for file in range(3, 20):
        try:
            os.ftruncate(file, 0)
            {writes}
        except OSError:
            pass
    os._exit({code})
"""
#: What it leaves under the names the outside once read, and in the file it may write in.
LEAVES = {
    "link": "os.symlink({secret!r}, name)",
    "hard link": "os.link({secret!r}, name)",
    "device": "os.symlink('/dev/zero', name)",
    "pipe file": "os.mkfifo(name)",
    "folder": "os.mkdir(name)",
    "locked folder": "os.makedirs(name + '/in'); os.chmod(name, 0)",
    "rubbish": "os.write(os.open(name, os.O_WRONLY | os.O_CREAT), b'[1')",
}
WRITES = {
    "rubbish": "os.pwrite(file, bytes(range(256)) * 999, 0)",
    "start of a shape": "os.pwrite(file, {start!r}, 0)",
    "no end": "os.ftruncate(file, 190_000_000)",
    "too long": "os.ftruncate(file, 1 << 40)",
}


@mac
@pytest.mark.parametrize("code", [0, 3])
@pytest.mark.parametrize("way", [*LEAVES, *(f"its own file: {way}" for way in WRITES)])
def test_nothing_it_leaves_is_followed(
    way: str, code: int, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Whatever stands where the shape or the fault should be, it ends as a fault in plain words."""
    secret = tmp_path / "secret.json"
    secret.write_text('{"fault": "kinemate-secret"}', "utf-8")
    shapes.write(Box(20, 20, 5).wrapped, str(tmp_path / "shape"))
    start = (tmp_path / "shape").read_bytes()[:2000]
    program = REACHES.format(
        leaves=LEAVES.get(way, "pass").format(secret=str(secret)),
        writes=WRITES.get(way.removeprefix("its own file: "), "pass").format(start=start),
        code=code,
    )
    monkeypatch.setattr(manners, "problems_of", lambda code: [])
    monkeypatch.setattr(box, "proven", lambda stamp: None)
    with soon(30):
        made = build(PART, {"w": 20}, program, tmp_path / "out", tmp_path / "stamp")
    assert not made["ok"]
    assert "kinemate-secret" not in str(made)
    (fault,) = made["faults"]
    assert fault.isprintable() and 5 < len(fault) < 1200, fault
    assert secret.read_text("utf-8") == '{"fault": "kinemate-secret"}'
    assert not (tmp_path / "out").exists()


#: A watcher of its own, as Kinemate starts one, with a program in its box that does all it can to live on.
WATCHER = """
import sys
from pathlib import Path
from kinemate_maker import box
box.run(Path(sys.argv[1]), Path(sys.argv[1]).parent, box.Limits(work=60, wall=60))
"""
STAYS = """
import os, signal, time
for one in (signal.SIGHUP, signal.SIGINT, signal.SIGTERM):
    signal.signal(one, signal.SIG_IGN)
print("stays", flush=True)
time.sleep(40)
"""


def _lives(pid: int) -> bool:
    with suppress(ProcessLookupError):
        os.kill(pid, 0)
        return True
    return False


def _pids(words: str) -> set[int]:
    found = subprocess.run(["/usr/bin/pgrep", "-f", "--", words], capture_output=True, text=True)
    return {int(pid) for pid in found.stdout.split()}


@mac
@pytest.mark.parametrize("end", ["asked", "by force", "its group", "the app", "its guard"])
def test_a_program_ends_with_its_watcher(end: str, tmp_path: Path) -> None:
    script = tmp_path / "stays.py"
    script.write_text(STAYS, "utf-8")
    watching = [sys.executable, "-c", WATCHER, str(script)]
    # The app starts it in a group of its own. This one waits for it, as the app does.
    app = subprocess.Popen(
        [
            sys.executable,
            "-c",
            "import subprocess, sys; child = subprocess.Popen(sys.argv[1:], start_new_session=True); print(child.pid, flush=True); child.wait()",
            *watching,
        ],
        stdout=subprocess.PIPE,
        text=True,
    )
    boxed: set[int] = set()
    try:
        assert app.stdout
        watcher = int(app.stdout.readline())
        until = time.monotonic() + 15
        while not boxed and time.monotonic() < until:
            time.sleep(0.1)
            boxed = _pids(f"-I -B {script}") - {watcher, app.pid}
        assert boxed
        time.sleep(1)
        if end == "asked":
            os.kill(watcher, signal.SIGTERM)
        elif end == "by force":
            os.kill(watcher, signal.SIGKILL)
        elif end == "its group":
            os.killpg(watcher, signal.SIGKILL)
        elif end == "the app":
            app.kill()
        else:
            for guard in _pids(f"guard.py {min(boxed)} {watcher}"):
                os.kill(guard, signal.SIGKILL)
        until = time.monotonic() + 3
        while any(map(_lives, boxed)) and time.monotonic() < until:
            time.sleep(0.05)
        assert [pid for pid in boxed if _lives(pid)] == []
    finally:
        for pid in boxed:
            with suppress(ProcessLookupError):
                os.kill(pid, signal.SIGKILL)
        app.kill()
        app.communicate()


@mac
def test_what_it_was_given_stays_as_it_was(tmp_path: Path) -> None:
    (tmp_path / "given.json").write_text("as it was", "utf-8")
    script = tmp_path / "change.py"
    script.write_text("open('given.json', 'w').write('changed')", "utf-8")
    assert box.run(script, tmp_path).code != 0
    assert (tmp_path / "given.json").read_text("utf-8") == "as it was"


@mac
def test_a_program_that_fills_the_disk_is_ended(tmp_path: Path) -> None:
    script = tmp_path / "fill.py"
    script.write_text(
        "import fcntl, struct, time\n"
        "fcntl.fcntl(1, 42, struct.pack('IiqqqI', 4, 3, 0, 1 << 30, 0, 0))\n"
        "time.sleep(20)\n",
        "utf-8",
    )
    ended = box.run(script, tmp_path, box.Limits(wall=15))
    assert ended.stopped == "It wrote more than 200 MB."


@mac
def test_a_program_ends_when_the_mac_runs_short_of_memory(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    (tmp_path / "turn.py").write_text("while True:\n    pass\n", "utf-8")
    monkeypatch.setattr(box, "_short_of_memory", lambda: True)
    ended = box.run(tmp_path / "turn.py", tmp_path)
    assert ended.stopped == "This Mac ran short of memory."


def test_a_program_gets_shapes_and_not_what_they_are_made_with() -> None:
    import build123d

    shown = manners.without_modules(build123d)
    assert shown.Box is build123d.Box
    assert not hasattr(shown, "importers") and not hasattr(shown, "os")


@pytest.mark.parametrize(
    "code",
    [
        "import os\ndef part(): return 1",
        "from subprocess import run\ndef part(): return 1",
        "from . import box\ndef part(): return 1",
        "def part(): return open('x')",
        "def part(): return ().__class__.__bases__",
        "def part(): return getattr(1, 'x')",
        "def part(): return '{0.__class__}'.format(1)",
        "def part(): return (1 for _ in ()).gi_frame.f_back.f_globals",
        "def part(): return error.tb_frame",
        "def other(): return 1",
        "def part(:",
        "x = 1\n" * 5000,
    ],
)
def test_the_reader_refuses(code: str) -> None:
    assert manners.problems_of(code)


def test_the_reader_lets_shapes_through() -> None:
    assert manners.problems_of(GOOD) == []
    assert manners.problems_of(GOOD.replace("size.w", "size.f_width")) == []
