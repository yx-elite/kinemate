"""The worker measures its own peak memory on every system it runs on."""

from __future__ import annotations

from kinemate_worker.peak_memory import peak_memory


def test_peak_memory_is_some_megabytes() -> None:
    # Every job ends with this number, so a system where it fails can't finish any job.
    assert 1 << 20 < peak_memory() < 1 << 40
