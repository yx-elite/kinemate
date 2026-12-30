"""The shapes the helper, the worker and the tool box share: the JSON Schema copies of the Zod
shapes in packages/schema. Make the copies again after changing a shape, with
`pnpm --filter @kinemate/schema json`."""

from __future__ import annotations

import heapq
import json
from collections import defaultdict
from functools import cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import relevance

# The desktop app copies them into the installed worker. From the Kinemate folder they sit beside
# the worker's code.
_INSIDE = Path(__file__).resolve().parent / "schemas"
_BESIDE = Path(__file__).resolve().parents[4] / "packages" / "schema" / "json"
SCHEMAS = _INSIDE if _INSIDE.is_dir() else _BESIDE


@cache
def _validator(name: str) -> Draft202012Validator:
    schema = json.loads((SCHEMAS / f"{name}.schema.json").read_text(encoding="utf-8"))
    return Draft202012Validator(schema, format_checker=Draft202012Validator.FORMAT_CHECKER)


def shape_problem(name: str, data: Any) -> str | None:
    """The first way `data` doesn't fit the shape `name`, such as "WorkerRequest", or None when
    it fits."""
    return problem_with(_validator(name), data)


def problem_with(validator: Draft202012Validator, data: Any) -> str | None:
    """The first way `data` doesn't fit the shape of `validator`, or None when it fits."""
    # As jsonschema's best_match, but data that fits none of a few kinds, such as a step that is
    # a "move" or a "run", is judged by the one kind its `kind` or `do` names. Another kind only
    # says that name is wrong, which would send Claude to fix the wrong thing.
    best = max(validator.iter_errors(data), key=relevance, default=None)
    if best is None:
        return None
    while best.context:
        kinds = defaultdict(list)
        for inner in best.context:
            kinds[inner.relative_schema_path[0]].append(inner)
        named = [errors for errors in kinds.values() if all(e.validator != "const" for e in errors)]
        smallest = heapq.nsmallest(2, named[0] if len(named) == 1 else best.context, key=relevance)
        if len(smallest) == 2 and relevance(smallest[0]) == relevance(smallest[1]):
            break
        best = smallest[0]
    return f"{best.message} at {list(best.absolute_path)}"
