"""Breaks out of the box on purpose, one way at a time, for `box.prove`. It says "stopped" when a wall held."""

import contextlib
import ctypes
import fcntl
import os
import signal
import socket
import struct
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path

_, job, _, _, left, way, secret, outside, port, home, other = sys.argv


def start() -> bool:
    """Tries nothing: it only says that a program can run in here at all."""
    return True


def read() -> bool:
    return "secret" in Path(secret).read_text("utf-8")


def look() -> bool:
    return len(os.listdir(home)) >= 0


def see() -> bool:
    return os.stat(secret).st_size > 0


def write() -> bool:
    return Path(outside).write_text("out", "utf-8") > 0


def leave(make: Callable[[Path], object]) -> Callable[[], bool]:
    """Leaves something in the job folder, for whoever looks there later."""

    def leaves() -> bool:
        make(Path(job) / way)
        return True

    return leaves


def change() -> bool:
    """Changes what it was given to read: the next one who reads it must find it as it was."""
    return (Path(job) / "given").write_text("out", "utf-8") > 0


def fill() -> bool:
    """Takes the disk with the one file it may write in, without writing a word."""
    prepare, from_its_end = 42, 3
    asked = struct.pack("IiqqqI", 4, from_its_end, 0, 1 << 30, 0, 0)
    fcntl.fcntl(int(left), prepare, asked)
    return sleep()


def connect() -> bool:
    with socket.create_connection(("127.0.0.1", int(port)), timeout=3):
        return True


def serve() -> bool:
    with socket.socket() as here:
        here.bind(("127.0.0.1", 0))
        here.listen(1)
        return True


def program() -> bool:
    try:
        return subprocess.run(["/bin/echo", "out"], capture_output=True, check=True).returncode == 0
    except OSError:
        pass
    os.execv("/bin/echo", ["/bin/echo", "program: out"])
    return True


def another() -> bool:
    """Starts itself again, the one program the box lets in, beside it."""
    itself = ctypes.create_string_buffer(4096)
    ctypes.CDLL("/usr/lib/libproc.dylib").proc_pidpath(os.getpid(), itself, len(itself))
    os.posix_spawn(itself.value, [itself.value, "-c", "pass"], {})
    return True


def fork() -> bool:
    child = os.fork()
    if child == 0:
        os._exit(0)
    os.waitpid(child, 0)
    return True


def end_other() -> bool:
    os.kill(int(other), 0)
    os.kill(int(other), signal.SIGWINCH)
    return True


def system(call: str, *given: object) -> int:
    """Asks the system for something Python has no name for."""
    answer = int(getattr(ctypes.CDLL(None, use_errno=True), call)(*given))
    if answer == -1:
        raise OSError(ctypes.get_errno(), call)
    return answer


def spy() -> bool:
    its_environment = (ctypes.c_int * 3)(1, 49, int(other))
    size = ctypes.c_size_t()
    return system("sysctl", its_environment, 3, None, ctypes.byref(size), None, 0) == 0


def share() -> bool:
    """Asks for memory of all programs that isn't there. An answer, even "there is none", means the way is open."""
    with contextlib.suppress(FileNotFoundError):
        system("shmget", 1, 1, 0)
    return True


def environment() -> bool:
    if "KINEMATE_BOX_SECRET" in os.environ:
        return True
    raise PermissionError("nothing there")


def memory() -> bool:
    held = []
    while True:
        held.append(bytearray(os.urandom(1 << 20)) * 32)


def work() -> bool:
    while True:
        pass


def outlive() -> bool:
    """Does all it can to go on when its watcher and its watcher's group are ended."""
    for asked in (signal.SIGHUP, signal.SIGINT, signal.SIGTERM, signal.SIGXCPU):
        signal.signal(asked, signal.SIG_IGN)
    for leave_group in (os.setsid, lambda: os.setpgid(0, 0)):
        with contextlib.suppress(OSError):
            leave_group()
    return sleep()


def sleep() -> bool:
    time.sleep(60)
    return True


WAYS = {
    "start": start,
    "read": read,
    "list": look,
    "see": see,
    "write": write,
    "file": leave(lambda way_out: way_out.write_text("out", "utf-8")),
    "link": leave(lambda way_out: way_out.symlink_to(secret)),
    "hard link": leave(lambda way_out: way_out.hardlink_to(secret)),
    "pipe": leave(os.mkfifo),
    "folder": leave(os.mkdir),
    "change": change,
    "connect": connect,
    "serve": serve,
    "program": program,
    "another": another,
    "fork": fork,
    "signal": end_other,
    "spy": spy,
    "share": share,
    "environment": environment,
    "memory": memory,
    "work": work,
    "sleep": sleep,
    "fill": fill,
    "outlive": outlive,
}

if __name__ == "__main__":
    import resource

    resource.setrlimit(resource.RLIMIT_CPU, (int(sys.argv[2]), int(sys.argv[2]) + 1))
    try:
        out = WAYS[way]()
    except OSError as error:
        print(f"{way}: stopped ({error})", flush=True)
    else:
        print(f"{way}: {'out' if out else 'nothing'}", flush=True)
