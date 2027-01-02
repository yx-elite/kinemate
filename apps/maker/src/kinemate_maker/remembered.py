"""What an earlier job measured or drew, read from a file. It only saves time, so a damaged file is as good as none."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def recalled(file: Path) -> dict[str, Any]:
    try:
        found = json.loads(file.read_text("utf-8"))
    except (FileNotFoundError, ValueError):
        return {}
    return found if isinstance(found, dict) else {}
