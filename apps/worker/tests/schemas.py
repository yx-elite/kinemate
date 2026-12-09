"""Checks what the worker writes against the JSON Schema copies of the Zod shapes in
packages/schema, so Python and TypeScript always agree on every file and message."""

from __future__ import annotations

from typing import Any

from kinemate_worker.shapes import shape_problem


def check_shape(name: str, data: Any) -> None:
    """Fails with the first problem when `data` doesn't fit the shape `name`, such as "TreeFile"."""
    problem = shape_problem(name, data)
    assert problem is None, f"{name}: {problem}"
