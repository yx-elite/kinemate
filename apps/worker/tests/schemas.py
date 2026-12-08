"""Checks what the worker writes against the JSON Schema copies of the Zod shapes in
packages/schema, so Python and TypeScript always agree on every file and message."""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

SCHEMAS = Path(__file__).resolve().parents[3] / "packages" / "schema" / "json"


@cache
def _validator(name: str) -> Draft202012Validator:
    schema = json.loads((SCHEMAS / f"{name}.schema.json").read_text(encoding="utf-8"))
    return Draft202012Validator(schema, format_checker=Draft202012Validator.FORMAT_CHECKER)


def check_shape(name: str, data: Any) -> None:
    """Fails with the first problem when `data` doesn't fit the shape `name`, such as "TreeFile"."""
    errors = sorted(_validator(name).iter_errors(data), key=lambda error: list(error.path))
    assert not errors, f"{name}: {errors[0].message} at {list(errors[0].path)}"
