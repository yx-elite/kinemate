"""Small pictures of parts and machines for Kinora's eyes, drawn from the triangles with numpy alone.

They are for form and place only: no check ever reads a number from them.
"""

from __future__ import annotations

import base64
import json
import struct
import zlib
from pathlib import Path
from typing import Any

import numpy as np

from .check import _matrix

Json = dict[str, Any]
#: Where the viewer stands. The front of a machine looks to -y.
VIEWS = {
    "front left": (-1.0, -1.6, 0.9),
    "back right": (1.0, 1.6, 0.9),
    "below": (-1.0, -1.3, -1.2),
    "front": (0.0, -1.0, 0.0),
    "left": (-1.0, 0.0, 0.0),
}
GROUND = np.array([255.0, 255.0, 255.0])
LINE = np.array([40.0, 44.0, 50.0])


def _unpacked(text: str, kind: str, wide: int) -> np.ndarray:
    return np.frombuffer(base64.b64decode(text), dtype=kind).reshape(-1, wide)


class Body:
    """One part's triangles and edges, in its own frame."""

    def __init__(self, folder: str):
        mesh = json.loads((Path(folder) / "mesh.json").read_text("utf-8"))
        points = _unpacked(mesh["points"], "<f4", 3).astype(float)
        self.threes = points[_unpacked(mesh["index"], "<u4", 3)]
        self.edges = _unpacked(mesh["edges"], "<f4", 3).astype(float).reshape(-1, 2, 3)


def _steps(sizes: np.ndarray) -> np.ndarray:
    """How finely to walk over things so many pixels wide: 1, 2, 4, ... steps."""
    return 2 ** np.ceil(np.log2(np.maximum(1.0, sizes / 0.7))).astype(int)


def _over(threes: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Points all over every triangle, near enough to leave no pixel out, and whose each is."""
    sides = np.linalg.norm(threes[:, [0, 1, 2], :2] - threes[:, [1, 2, 0], :2], axis=2)
    # Each is turned so that its longest side comes first: a long thin one is then walked along, not across.
    first = sides.argmax(1)
    rows = np.arange(len(threes))
    a, b, c = (threes[rows, (first + k) % 3] for k in range(3))
    long = sides.max(1)
    ab, ac = b - a, c - a
    area = np.abs(ab[:, 0] * ac[:, 1] - ab[:, 1] * ac[:, 0])
    steps = np.stack([_steps(long), _steps(area / np.maximum(long, 1e-9))], axis=1)
    points, owners = [], []
    for n, m in np.unique(steps, axis=0):
        mine = np.flatnonzero((steps == (n, m)).all(1))
        u, v = (
            grid.ravel() for grid in np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, m + 1))
        )
        shares = np.stack([(1 - u) * (1 - v), u * (1 - v), v])
        for some in np.array_split(mine, len(mine) * len(u) // 2_000_000 + 1):
            at = np.einsum("kp,ktx->tpx", shares, np.stack([a[some], b[some], c[some]]))
            points.append(at.reshape(-1, 3))
            owners.append(np.repeat(some, len(u)))
    return np.concatenate(points), np.concatenate(owners)


def picture(
    things: list[tuple[Body, np.ndarray, tuple[float, float, float]]],
    view: str,
    size: int = 420,
    span: tuple[np.ndarray, np.ndarray] | None = None,
) -> bytes:
    """A PNG of `things`, each a body, where it stands and its colour (0 to 1). `span`: the corners to show, for pictures of one size."""
    to_eye = np.array(VIEWS[view]) / np.linalg.norm(VIEWS[view])
    right = np.cross([0.0, 0.0, 1.0], to_eye)
    right /= np.linalg.norm(right)
    turn = np.stack([right, np.cross(to_eye, right), to_eye])
    threes, edges, colours = [], [], []
    for body, place, colour in things:
        way = turn @ place[:3, :3]
        off = turn @ place[:3, 3]
        threes.append(body.threes @ way.T + off)
        edges.append(body.edges @ way.T + off)
        colours.append(np.tile(np.array(colour) * 255, (len(body.threes), 1)))
    faces, lines, tints = np.concatenate(threes), np.concatenate(edges), np.concatenate(colours)
    seen = faces.reshape(-1, 3)
    if span is not None:
        seen = np.array([[span[k >> i & 1][i] for i in range(3)] for k in range(8)]) @ turn.T
    low, high = seen.min(0), seen.max(0)
    scale = (size - 16) / max(high[0] - low[0], high[1] - low[1], 1e-6)
    wide, tall = (int((high[k] - low[k]) * scale) + 16 for k in (0, 1))
    shift = np.array([8 - low[0] * scale, 8 - low[1] * scale, 0.0])
    faces, lines = faces * scale + shift, lines * scale + shift
    normal = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
    length = np.linalg.norm(normal, axis=1)
    fronts = (normal[:, 2] > 1e-9) & (length > 1e-9)
    faces, tints, normal = faces[fronts], tints[fronts], normal[fronts] / length[fronts, None]
    light = 0.5 + 0.5 * np.clip(
        normal @ (np.array([0.35, 0.55, 0.75]) / np.linalg.norm([0.35, 0.55, 0.75])), 0, 1
    )
    points, owners = _over(faces)
    image = np.tile(GROUND, (wide * tall, 1))
    depth = np.full(wide * tall, -np.inf)
    _put(image, depth, points, (tints * light[:, None])[owners], wide, tall, 0.0)
    steps = _steps(np.linalg.norm(lines[:, 1, :2] - lines[:, 0, :2], axis=1))
    walked = np.repeat(np.arange(len(lines)), steps)
    t = (np.arange(len(walked)) - np.repeat(np.cumsum(steps) - steps, steps)) / np.repeat(
        steps, steps
    )
    along = lines[walked, 0] + (lines[walked, 1] - lines[walked, 0]) * t[:, None]
    _put(image, depth, along, np.tile(LINE, (len(along), 1)), wide, tall, 1.2)
    return _png(image.reshape(tall, wide, 3)[::-1].astype(np.uint8))


def _put(
    image: np.ndarray,
    depth: np.ndarray,
    points: np.ndarray,
    colours: np.ndarray,
    wide: int,
    tall: int,
    nearer: float,
) -> None:
    x, y = points[:, 0].astype(int), points[:, 1].astype(int)
    keep = (x >= 0) & (x < wide) & (y >= 0) & (y < tall)
    at, z, colours = (y * wide + x)[keep], points[keep, 2] + nearer, colours[keep]
    order = np.argsort(z, kind="stable")
    at, z, colours = at[order], z[order], colours[order]
    front = z > depth[at]
    image[at[front]] = colours[front]
    # They come from back to front, so the last one to land on a pixel is the nearest.
    depth[at[front]] = z[front]


def _png(pixels: np.ndarray) -> bytes:
    tall, wide, _ = pixels.shape
    rows = np.concatenate(
        [np.zeros((tall, 1), np.uint8), pixels.reshape(tall, -1)], axis=1
    ).tobytes()

    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", wide, tall, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows, 6))
        + chunk(b"IEND", b"")
    )


def of_part(folder: str, colour: tuple[float, float, float], out: Path) -> list[str]:
    """One part alone, from two sides."""
    body = Body(folder)
    files = []
    for view in ("front left", "below"):
        file = out / f"{view.replace(' ', '-')}.png"
        file.write_bytes(picture([(body, np.eye(4), colour)], view))
        files.append(str(file))
    return files


def of_machine(
    parts: list[Json],
    folders: dict[str, str],
    colours: dict[str, tuple[float, float, float]],
    shots: list[Json],
    out: Path,
) -> list[str]:
    """The whole machine, one picture for each shot: `{name, view, moves, only}`. `only` names the copies to show, or null for all."""
    bodies = {part["id"]: Body(folders[part["id"]]) for part in parts}
    files = []
    for shot in shots:
        things = [
            (
                bodies[part["id"]],
                (_matrix(shot["moves"][copy["id"]]) if copy["id"] in shot["moves"] else np.eye(4))
                @ _matrix(copy["place"]),
                colours[part["colour"]],
            )
            for part in parts
            for copy in part["copies"]
            if shot["only"] is None or copy["id"] in shot["only"]
        ]
        file = out / f"{shot['name'].replace(' ', '-')}.png"
        file.write_bytes(picture(things, shot["view"], 560))
        files.append(str(file))
    return files
