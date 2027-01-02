"""Reads a part's program before it runs, and says in words what it may not do.

This is not the wall: the box is (see box.py). It gives Kinora a clear answer at once, and keeps a
program to shapes.
"""

from __future__ import annotations

import ast
from types import ModuleType

MODULES = {"build123d", "math", "machine"}
REFUSED = {
    "open",
    "exec",
    "eval",
    "compile",
    "__import__",
    "globals",
    "locals",
    "vars",
    "getattr",
    "setattr",
    "delattr",
    "input",
    "breakpoint",
    "exit",
    "quit",
    "help",
    "memoryview",
    "classmethod",
    "type",
    "super",
    "dir",
}
#: These lead from a running program to what called it, and so to all of Python.
FRAMES = {
    "ag_frame",
    "cr_frame",
    "gi_frame",
    "tb_frame",
    "tb_next",
    "f_back",
    "f_builtins",
    "f_globals",
    "f_locals",
}
LONGEST = 20_000


def without_modules(module: ModuleType) -> ModuleType:
    """`module` with its shapes only. build123d also shows the modules it uses itself, such as `os`."""
    shown = ModuleType(module.__name__)
    vars(shown).update(
        {name: value for name, value in vars(module).items() if not isinstance(value, ModuleType)}
    )
    return shown


def problems_of(code: str) -> list[str]:
    """What the program may not do, in words, or nothing."""
    if len(code) > LONGEST:
        return [f"The program is longer than {LONGEST} letters."]
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError, RecursionError) as error:
        return [f"The program can't be read: {error}"]
    found: list[str] = []
    for node in ast.walk(tree):
        line = f"line {getattr(node, 'lineno', 0)}"
        if isinstance(node, ast.Import):
            found += [
                f'{line}: "{n.name}" can\'t be imported. Only build123d, math and machine can.'
                for n in node.names
                if n.name not in MODULES
            ]
        elif isinstance(node, ast.ImportFrom):
            if node.level or node.module not in MODULES:
                found.append(
                    f'{line}: "{node.module}" can\'t be imported. Only build123d, math and machine can.'
                )
        elif isinstance(node, ast.Attribute) and node.attr.startswith("_"):
            found.append(f'{line}: ".{node.attr}" is private and can\'t be used.')
        elif isinstance(node, ast.Attribute) and node.attr in FRAMES:
            found.append(f'{line}: ".{node.attr}" can\'t be used.')
        elif isinstance(node, ast.Name) and (node.id in REFUSED or node.id.startswith("__")):
            found.append(f'{line}: "{node.id}" can\'t be used.')
        elif isinstance(node, ast.Constant) and isinstance(node.value, str) and "__" in node.value:
            found.append(f"{line}: a text with two underscores can't be used.")
    if not any(isinstance(node, ast.FunctionDef) and node.name == "part" for node in tree.body):
        found.append("The program has no function `part()` that returns the finished solid.")
    return found
