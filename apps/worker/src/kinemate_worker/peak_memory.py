"""This program's highest memory use, measured the honest way for each system.

On a Mac it is the lifetime peak "footprint", the number `/usr/bin/time -l` and Activity Monitor
report. The resident size undercounts it, because macOS compresses memory. On Windows it is the
peak of the memory the system set aside for the program. Elsewhere it is the peak resident size.
"""

from __future__ import annotations

import ctypes
import os
import sys


def peak_memory() -> int:
    """Bytes."""
    if sys.platform == "darwin":
        return _mac()
    if sys.platform == "win32":
        return _windows()
    import resource

    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024


class _RusageInfoV4(ctypes.Structure):
    # struct rusage_info_v4 in <sys/resource.h>: a 16-byte id, then 35 numbers.
    _fields_ = [("uuid", ctypes.c_uint8 * 16), ("values", ctypes.c_uint64 * 35)]


_RUSAGE_INFO_V4 = 4
# ri_lifetime_max_phys_footprint is the 29th number.
_LIFETIME_MAX_FOOTPRINT = 28


def _mac() -> int:
    libc = ctypes.CDLL("/usr/lib/libc.dylib", use_errno=True)
    info = _RusageInfoV4()
    if libc.proc_pid_rusage(os.getpid(), _RUSAGE_INFO_V4, ctypes.byref(info)) != 0:
        raise OSError(ctypes.get_errno(), "proc_pid_rusage failed")
    return int(info.values[_LIFETIME_MAX_FOOTPRINT])


class _ProcessMemoryCounters(ctypes.Structure):
    _fields_ = [
        ("cb", ctypes.c_ulong),
        ("PageFaultCount", ctypes.c_ulong),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
    ]


def _windows() -> int:
    from ctypes import wintypes

    # Typed, because ctypes reads an untyped answer as a 32-bit int. The handle of this program
    # is -1, which would then come back as 0xFFFFFFFF, and Windows rejects that handle.
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)  # type: ignore[attr-defined]
    kernel32.GetCurrentProcess.restype = wintypes.HANDLE
    psapi = ctypes.WinDLL("psapi", use_last_error=True)  # type: ignore[attr-defined]
    get_info = psapi.GetProcessMemoryInfo
    get_info.argtypes = [wintypes.HANDLE, ctypes.POINTER(_ProcessMemoryCounters), wintypes.DWORD]
    get_info.restype = wintypes.BOOL
    counters = _ProcessMemoryCounters()
    counters.cb = ctypes.sizeof(counters)
    if not get_info(kernel32.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
        raise ctypes.WinError(ctypes.get_last_error())  # type: ignore[attr-defined]
    return int(counters.PeakPagefileUsage)
