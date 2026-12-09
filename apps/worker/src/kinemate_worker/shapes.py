"""The shapes the helper and the worker share: the JSON Schema copies of the Zod shapes in
packages/schema. Make the copies again after changing a shape, with
`pnpm --filter @kinemate/schema json`."""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import best_match

# The worker always runs from the Kinemate folder, so the copies sit beside its code.
SCHEMAS = Path(__file__).resolve().parents[4] / "packages" / "schema" / "json"


@cache
def _validator(name: str) -> Draft202012Validator:
    schema = json.loads((SCHEMAS / f"{name}.schema.json").read_text(encoding="utf-8"))
    return Draft202012Validator(schema, format_checker=Draft202012Validator.FORMAT_CHECKER)


def shape_problem(name: str, data: Any) -> str | None:
    """The first way `data` doesn't fit the shape `name`, such as "WorkerRequest", or None when
    it fits."""
    error = best_match(_validator(name).iter_errors(data))
    return None if error is None else f"{error.message} at {list(error.absolute_path)}"
