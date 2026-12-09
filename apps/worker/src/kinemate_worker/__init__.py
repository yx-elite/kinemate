"""Kinemate's geometry worker. The helper runs it as `python -m kinemate_worker <job folder>`."""


def main() -> None:
    import sys

    from .__main__ import main as run

    sys.exit(run())
