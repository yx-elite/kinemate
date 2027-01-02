"""Ends the program in the box once its watcher is gone, in whatever way: `guard.py <program> <watcher>`.

It runs outside the box, in a session of its own, so what ends the watcher and its group leaves the guard alone. The
system itself says when one of the two has ended, so nothing is asked of the program, and waiting costs nothing.
"""

from __future__ import annotations

import os
import select
import signal
import sys


def main() -> None:
    for asked in (signal.SIGHUP, signal.SIGINT, signal.SIGTERM):
        signal.signal(asked, signal.SIG_IGN)
    program, watcher = int(sys.argv[1]), int(sys.argv[2])
    ends = select.kqueue()
    ends.control(
        [
            select.kevent(one, select.KQ_FILTER_PROC, select.KQ_EV_ADD, select.KQ_NOTE_EXIT)
            for one in (program, watcher)
        ],
        0,
    )
    print("here", flush=True)
    gone: set[int] = set()
    while watcher not in gone:
        gone |= {one.ident for one in ends.control(None, 2)}
    # Its number may belong to another program by now, if it ended before.
    if program not in gone:
        os.killpg(program, signal.SIGKILL)


if __name__ == "__main__":
    main()
