"""Which parts are fasteners: screws, bolts, nuts and washers. The 3D view hides them at first.

A part's name decides first. A standard word or number ("SHCS", "Washer M6", "DIN 912") makes it
a sure fastener, and a word for something else ("pin", "circlip", "spring") makes it none, however
it looks. Pins, keys, springs and the like stay on screen, and so do the screws and nuts that drive
an axis, such as a ball screw. A part whose name says neither is a maybe when its shape looks like
one: a round shank of a standard size with a wider head on the same centre line, a six-sided block
with a hole, or a thin ring. A maybe stays on screen until the builder says. Tried on a real machine
of 9,292 parts: no name was wrong, and half the maybes were fittings, a silencer and a shaft, which
is why the shape alone never hides a part.
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterator
from typing import Literal

import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane
from OCP.TopAbs import TopAbs_FACE, TopAbs_VERTEX
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS, TopoDS_Shape

Fastener = Literal["sure", "maybe"]

# ISO metric thread sizes, in mm.
METRIC = (1.6, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 27, 30, 36)
# Words and standards for screws, bolts, nuts and washers, in English and German, where words join
# ("Sechskantschraube"). "FW", "SW" and "LW" are flat, spring and lock washers; "NAT_" starts a
# nut's name in one library.
FASTENER_WORDS = re.compile(
    r"\b(SHCS|BHCS|FHCS|SSS|SCREWS?|BOLTS?|NUTS?|WASHERS?|FW|SW|LW)\b|SCHRAUBE|MUTTER|UNTERLEGSCHEIBE"
    r"|\bHEX(AGON)?\s*(HEAD|SOCKET|BOLT|NUT)|SCREW_|NUT[-_]|[-_]NUT\b|^NAT_"
    r"|\bISO\s*(4762|4014|4017|4032|4035|7380|10642|7045|7046|7089|7090|7091|7092|7093|10511|10673)\b"
    r"|\bDIN\s*(912|931|933|7984|7991|7985|965|966|934|985|439|125|9021|433|6798|127|913|914|916)\b",
    re.IGNORECASE,
)
# Words and standards for small parts that are not fasteners: pins, keys, circlips, springs and
# what goes into a wall or a hole. Read before the fastener words, so "Spring Washer Pin" and a
# "Schraubenfeder" (a coil spring) stay.
OTHER_WORDS = re.compile(
    r"\b(PINS?|DOWEL|CIRCLIP|SNAP\s*RING|RETAINING\s*RING|KEY|SPRINGS?|RIVET|WALL\s*PLUG|ANCHOR"
    r"|PLUG|INSERT|STANDOFF|SPACER|BUSH(ING)?)\b|SNAPRING|FEDER\b|STIFT\b"
    r"|\bISO\s*(2338|8734|8735|2341|1234|8752)\b|\bDIN\s*(471|472|6885|7979|1481)\b",
    re.IGNORECASE,
)
# Screws and nuts that drive an axis or carry goods, such as a "Ball Screw SFU1605" or a "Screw
# Conveyor DN150". They are often what moves, so they stay. These words are taken out before the
# fastener words are read, so a "Ball Screw Lock Nut" is still one. "Drive screw" is not here: it
# also names real screws, such as "Hex Drive Screw M5".
DRIVE_WORDS = re.compile(
    r"(?<![A-Z])((BALL|LEAD|FEED|TRAPEZOIDAL)[-_ ]?(SCREWS?([-_ ]?NUTS?)?|NUTS?)"
    r"|ANTI[-_ ]?BACKLASH[-_ ]?NUTS?|SCREW[-_ ]?(CONVEYOR|FEEDER|JACK)S?)(?![A-Z])"
    r"|KUGEL(GEWINDE|UMLAUF)[^\W_]*MUTTER|TRAPEZGEWINDEMUTTER|SPINDELMUTTER|SCHRAUBENF(Ö|OE)RDERER",
    re.IGNORECASE,
)
# A part longer or wider than this, in mm, is never a fastener by its shape alone.
LARGEST = 80
# A box from the exact surfaces' control points can be this much bigger than the part.
LOOSE_BOX = 1.5
# How far apart two centre lines may lie and still be one, in mm.
SAME_LINE = 0.05

# A screw, a nut or a washer has its round faces on a few centre lines. A part with more, such as a
# plate full of holes, is none, and is not measured further: each new line is checked against
# every line before it.
MOST_LINES = 16


def fastener(name: str, shape: TopoDS_Shape, size: float) -> Fastener | None:
    """Whether the part `name` with `shape` is a fastener: "sure" by its name, "maybe" by its
    shape, or None. `size` is the longest side of its box, in mm: a bigger part is never measured
    face by face, which keeps a big machine quick."""
    if OTHER_WORDS.search(name):
        return None
    rest = DRIVE_WORDS.sub(" ", name)
    if FASTENER_WORDS.search(rest):
        return "sure"
    if rest != name:
        return None
    return "maybe" if size <= LOOSE_BOX * LARGEST and looks_like_fastener(shape) else None


def looks_like_fastener(shape: TopoDS_Shape) -> bool:
    """Whether `shape` has the shape of a screw, a nut or a washer."""
    lines: list[tuple[np.ndarray, np.ndarray, set[float]]] = []
    planes: list[tuple[np.ndarray, np.ndarray]] = []
    for face in _faces(shape):
        kind = face.GetType()
        if kind == GeomAbs_Cylinder:
            cylinder = face.Cylinder()
            _add_round(lines, cylinder.Axis(), cylinder.Radius())
            if len(lines) > MOST_LINES:
                return False
        elif kind == GeomAbs_Plane:
            axis = face.Plane().Axis()
            planes.append((_vector(axis.Location()), _vector(axis.Direction())))
    points = _points(shape)
    if not lines or len(points) == 0:
        return False
    # The centre line with the most different round faces is the part's own.
    origin, axis, radii = max(lines, key=lambda line: len(line[2]))
    along = (points - origin) @ axis
    length = float(along.max() - along.min())
    width = 2 * float(np.linalg.norm(np.cross(points - origin, axis), axis=1).max())
    if max(length, width) > LARGEST:
        return False
    diameters = sorted(2 * radius for radius in radii)
    hexagons = _hexagons(planes, origin, axis)
    return (
        _washer(diameters, length)
        or _nut(diameters, hexagons, length, width)
        or _screw(diameters, hexagons, length, width)
    )


def _washer(diameters: list[float], length: float) -> bool:
    """A thin ring with a hole for a standard thread."""
    if len(diameters) != 2:
        return False
    hole, outside = diameters
    # The thread size first: a hole too small to see rounds to 0.
    return length < 0.3 * outside and _thread_hole(hole) and 1.5 <= outside / hole <= 3.5


def _nut(diameters: list[float], hexagons: list[float], length: float, width: float) -> bool:
    """A six-sided block, no longer than it is wide across its flats, with a threaded hole."""
    outside = [flats for flats in hexagons if flats > 0.7 * width]
    if not outside or not diameters or len(set(hexagons)) > 2:
        return False
    flats, hole = outside[0], diameters[0]
    return hole < 0.75 * flats and _thread_hole(hole) and length <= flats and width <= 1.4 * flats


def _screw(diameters: list[float], hexagons: list[float], length: float, width: float) -> bool:
    """A round shank of a standard size, with a wider head on its line. Or a set screw: no head,
    short, with a six-sided socket."""
    if len(diameters) > 3:
        return False
    shanks = [
        d for d in diameters if any(abs(d - m) < 0.15 or abs(d - 0.85 * m) < 0.15 for m in METRIC)
    ]
    if not shanks:
        return False
    shank = shanks[0]
    if width > 1.3 * shank:
        return 1.2 * shank < length < 30 * shank and width < 2.6 * shank + 0.5
    return length < 8 * shank and bool(hexagons)


def _thread_hole(diameter: float) -> bool:
    """A hole a standard thread goes through, or is cut into: a little wider than the thread, or
    near its core."""
    return any(m - 0.05 <= diameter <= m + 1.5 or 0.78 * m <= diameter <= 0.92 * m for m in METRIC)


def _hexagons(
    planes: list[tuple[np.ndarray, np.ndarray]], origin: np.ndarray, axis: np.ndarray
) -> list[float]:
    """The widths across flats of every six-sided ring of flat faces around the centre line."""
    side = np.cross(axis, (1, 0, 0)) if abs(axis[0]) < 0.9 else np.cross(axis, (0, 1, 0))
    side /= np.linalg.norm(side)
    other = np.cross(axis, side)
    rings: dict[float, list[float]] = {}
    for location, normal in planes:
        if abs(np.dot(normal, axis)) >= 0.02:
            continue
        distance = round(abs(float(np.dot(location - origin, normal))), 1)
        turn = math.degrees(math.atan2(np.dot(normal, other), np.dot(normal, side))) % 60
        rings.setdefault(distance, []).append(turn)
    # Six or more faces at one distance, turned by whole sixths of a circle from each other.
    return [
        2 * distance
        for distance, turns in rings.items()
        if len(turns) >= 6 and (max(turns) - min(turns) < 1 or max(turns) - min(turns) > 59)
    ]


def _add_round(lines: list[tuple[np.ndarray, np.ndarray, set[float]]], axis, radius: float) -> None:
    origin, direction = _vector(axis.Location()), _vector(axis.Direction())
    for line_origin, line_direction, radii in lines:
        parallel = abs(abs(float(np.dot(direction, line_direction))) - 1) < 1e-4
        if parallel and np.linalg.norm(np.cross(origin - line_origin, line_direction)) < SAME_LINE:
            radii.add(round(radius, 2))
            return
    lines.append((origin, direction, {round(radius, 2)}))


def _faces(shape: TopoDS_Shape) -> Iterator[BRepAdaptor_Surface]:
    explorer = TopExp_Explorer(shape, TopAbs_FACE)
    while explorer.More():
        yield BRepAdaptor_Surface(TopoDS.Face(explorer.Current()))
        explorer.Next()


def _points(shape: TopoDS_Shape) -> np.ndarray:
    explorer = TopExp_Explorer(shape, TopAbs_VERTEX)
    found = []
    while explorer.More():
        found.append(_vector(BRep_Tool.Pnt_s(TopoDS.Vertex(explorer.Current()))))
        explorer.Next()
    return np.array(found)


def _vector(xyz) -> np.ndarray:
    return np.array([xyz.X(), xyz.Y(), xyz.Z()])
