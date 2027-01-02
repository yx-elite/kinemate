"""Draws one made part: chooses its views, its scale and its sheet, and writes the three files."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date
from itertools import product
from pathlib import Path
from typing import Any

import numpy as np
from OCP.TopoDS import TopoDS_Shape

from .. import welds
from . import callouts
from .board import Drawn, box_about, crossings, moved
from .choose import Choice, choose_views
from .dwg import write_dwg
from .dxf import write_dxf
from .features import Features, Snap, both_sides, drilled_by, read_features
from .lengths import Lanes, Planner, step_lengths
from .pdf import write_pdf
from .said import unsaid
from .seams import call_welds, draw_cut_list, out_of_sight, piece_at, tube_rounds, weld_notes
from .sheet import Box, Item, Sheet, box_of, grown, joined, overlap, placed
from .sketch import Sketch
from .solid import Solid, read_solid
from .svg import write_svg
from .teeth import draw_teeth
from .title import (
    ROUGH,
    SHEETS,
    Sizes,
    draw_block,
    draw_frame,
    draw_notes,
    draw_reasons,
    draw_word_draft,
    inside,
    scale_words,
)
from .views import Frame, View, look_at, picture

SCALES = (10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50)
"""The scales of ISO 5455 a workshop likes best."""
CLEAR = 2.4
"""The least size in mm on the paper for the smallest hole or wall: smaller ones can't be read."""
BETWEEN = 9.0
"""The least room between two views with all that hangs on them."""


@dataclass
class Plan:
    """All of a sheet but its place on the paper."""

    scale: float
    sketches: dict[str, Sketch]
    notes: list[str]


def _marks_to_steps(features: Features, cut: bool) -> set[int]:
    """Gives the middle holes of a turned part to its section, where a bore's diameter is read
    best. Threads and holes with a tolerance frame keep their callout. Says which steps are
    said by a callout."""
    if features.axis is None:
        return set()
    axis, foot = features.axis
    for hole in list(features.holes):
        on_axis = abs(float(hole.out @ axis)) > 0.999 and len(hole.spots) == 1
        if on_axis:
            way = hole.spots[0] - foot
            on_axis = float(np.linalg.norm(way - axis * float(way @ axis))) < 0.02
        if not (on_axis and cut) or hole.thread or hole.marks.controls or hole.marks.datum:
            continue
        # By what it is, not by what it holds: two holes' spots don't compare to one yes or no.
        features.holes[:] = [one for one in features.holes if one is not hole]
        for k, step in enumerate(features.steps):
            if step.inside and abs(step.r - hole.d / 2) < 0.02 and not features.step_marks[k]:
                features.step_marks[k] = hole.marks
    return {k for k, step in enumerate(features.steps) if drilled_by(step, features.holes)}


def _round_notes(solid: Solid, sketches: dict[str, Sketch], bought: set[float]) -> list[str]:
    """Round corners and broken edges: a leader for the few, one line of words for the many."""
    notes = []
    order = [sketches[place] for place in ("top", "front", "left") if place in sketches]
    corners = {one: n for one, n in callouts.corner_sizes(solid).items() if not any(abs(one[0] - r) < 0.02 for r in bought)}  # fmt: skip
    small_round = sum(n for (r, _), n in corners.items() if r <= 1.5)
    for (r, axis), count in corners.items():
        small = r <= 1.5 and small_round + len(solid.rings) > 4
        facing = [one for one in order if abs(float(one.look.n @ np.array(axis))) > 0.99]
        shown = not small and any(callouts.call_radius(one, r, count) for one in facing)
        if not shown:
            what = "Edges rounded" if small else f"{count}x" if count > 1 else ""
            note = f"{what} R{r:g}".strip()
            notes += [note] if note not in notes else []
    rings = {r for r in solid.rings if r not in solid.fillets}
    notes += [f"Round edges R{r:g}" for r in sorted(rings)]
    bevels = sorted(callouts.bevel_sizes(solid).items(), key=lambda one: -one[1])
    for k, (leg, count) in enumerate(bevels):
        most = k == 0 and count > 2
        if most or not any(callouts.call_bevel(one, leg, count) for one in order):
            what = "Other edges broken" if k == 0 and len(bevels) > 1 else "Edges broken"
            notes.append(f"{what} {leg:g} x 45°")
    return notes


def _joint_note(part: dict[str, Any]) -> list[str]:
    """What holds for the edges that lie in a joint: they are the only outer ones left sharp, so one note says it."""
    sharp = any(one["kind"] == "edges" and one["sharp"] for one in part.get("features", []))
    return (
        ["Sharp outer edges lie in a joint: deburr only, ISO 13715 \u22120.1 \u2026 \u22120.3"]
        if sharp
        else []
    )


def _mark_faces(features: Features, sketches: dict[str, Sketch], part: dict[str, Any]) -> None:
    for face in features.faces:
        best = None
        for place, sketch in sketches.items():
            for way, axis in enumerate((sketch.look.u, sketch.look.v)):
                sign = float(face.out @ axis)
                if abs(sign) < 0.999:
                    continue
                level = sketch.at(face.at)[way]
                seen = sum(b - a for a, b in sketch.solid_spans(way, level))
                seen += 3 if place == "front" else 0
                if best is None or seen > best[0]:
                    best = seen, sketch, way, level, 1 if sign > 0 else -1
        if best:
            _, sketch, way, level, sign = best
            within = None
            piece = piece_at(part, face.at, face.out)
            if piece:
                axis = sketch.look.v if way == 0 else sketch.look.u
                ends = sorted(float(np.array(end) @ axis) * sketch.scale for end in piece)
                within = ends[0], ends[1]
            callouts.mark_face(sketch, way, level, sign, face.marks, within)


def _annotate(
    views: dict[str, View],
    choice: Choice,
    solid: Solid,
    features: Features,
    snap: Snap,
    called: set[int],
    scale: float,
    part: dict[str, Any],
    welded: welds.Welded,
) -> Plan:
    sketches = {place: Sketch(place, view, scale, features, solid) for place, view in views.items()}
    planner = Planner(solid, features, snap, sketches)
    planner.plan()
    if features.axis is not None:
        planner.axes["front"].add(1)
        planner.axes.get("left", set()).update((0, 1))
    for place, sketch in sketches.items():
        sketch.start(planner.axes[place])
    given = planner.shared()
    if choice.cut and choice.carrier:
        levels = [(one.way, end) for one in given[choice.carrier] for end in (one.low, one.high)]
        sketches[choice.carrier].mark_cut(views[choice.cut[0]], levels)
    marked = {k for k, marks in features.step_marks.items() if marks.controls or marks.datum}
    if features.axis is not None:
        given["front"] += step_lengths(sketches["front"], features, snap, called | marked)
    # The marks of a face stand close to it, so they come first and the dimensions go round them.
    _mark_faces(features, sketches, part)
    for place, lengths in given.items():
        lanes = Lanes(sketches[place])
        for length in lengths:
            lanes.place(length)
    if choice.cut:
        sketches[choice.cut[0]].name_section()
    for k in sorted(marked - called):
        words = callouts.size_words(snap(2 * features.steps[k].r), features.step_marks[k])
        callouts.call_step(sketches["front"], features, k, words)
    missed = call_welds(part, welded, sketches)
    sketches["front"].missed += missed
    for sketch in sketches.values():
        # The near side comes first, so its holes speak for the same ones behind them.
        facing = [hole for hole in features.holes if sketch.faces_us(hole)]
        facing.sort(key=lambda hole: (-hole.widest, -float(hole.out @ sketch.look.n)))
        for k, hole in enumerate(facing):
            if any(both_sides(hole, other) for other in facing[:k]):
                continue
            both = any(both_sides(hole, other) for other in facing[k + 1 :])
            callouts.call_holes(sketch, hole, both)
            callouts.call_circles(sketch, hole)
    notes = [*weld_notes(part, welded), *_round_notes(solid, sketches, tube_rounds(part))]
    return Plan(scale, sketches, notes)


@dataclass
class Laid:
    size: Sizes
    sheet: Sheet
    drawn: list[Drawn]


def _taken(sketch: Sketch) -> list[Box]:
    """The room a view takes, in pieces, so a corner nothing stands in stays free."""
    boxes = [(*sketch.low, *sketch.high)]
    for one in sketch.board.drawn[1:]:
        boxes += [*one.boxes, *([box_about(one)] if one.lines and len(one.lines) < 9 else [])]
    return boxes


def _places(plan: Plan, gap: float) -> dict[str, tuple[float, float]]:
    """Where each view's own middle goes, with the front at 0, 0: the others line up with it."""
    extents = {place: sketch.board.extent() for place, sketch in plan.sketches.items()}
    front = extents["front"]
    places = {"front": (0.0, 0.0)}
    if "top" in extents:
        places["top"] = 0.0, front[1] - gap - extents["top"][3]
    if "left" in extents:
        places["left"] = front[2] + gap - extents["left"][0], 0.0
    return places


def _free_room(
    page: Box, taken: list[Box], shape: tuple[float, float], most: float
) -> tuple[float, float, float] | None:
    """The best free place for the small picture: its middle and its scale."""
    wide, high = shape
    most = min(most, 130 / wide, 95 / high)
    boxes = np.array(taken)
    for part in (0.7, 0.6, 0.5, 0.42, 0.35, 0.28):
        half = wide * most * part / 2 + 4, high * most * part / 2 + 4
        xs = np.arange(page[2] - half[0] - 2, page[0] + half[0], -6)
        ys = np.arange(page[3] - half[1] - 2, page[1] + half[1], -6)
        if not len(xs) or not len(ys):
            continue
        x, y = (grid.ravel()[:, None] for grid in np.meshgrid(xs, ys))
        # How far each place is from each box taken, below zero where they overlap.
        aside = np.maximum(boxes[:, 0] - x, x - boxes[:, 2]) - half[0]
        above = np.maximum(boxes[:, 1] - y, y - boxes[:, 3]) - half[1]
        air = np.maximum(aside, above).min(axis=1)
        if (air > 0).any():
            liked = np.where(air > 0, np.minimum(air, 14) + y[:, 0] * 0.01, -np.inf)
            k = int(np.argmax(liked))
            return float(x[k, 0]), float(y[k, 0]), most * part
    return None


def _lay_out(
    plan: Plan,
    size: Sizes,
    slanted: list[Item],
    part: dict[str, Any],
    machine: dict[str, Any],
    features: Features,
    volume: float,
    day: str,
) -> Laid | None:
    """Puts the views on a sheet, or says that they don't fit."""
    sheet = Sheet(size.name, size.width, size.height, f"{part['name']} \u2013 {machine['name']}")
    if size.name == "A2":
        sheet.thick, sheet.thin = 0.7, 0.35
    page = inside(size)
    draw_frame(sheet, size)
    block = draw_block(sheet, size, plan.scale, part, machine, volume, day)
    finer = any(
        marks.ra
        for marks in (
            *(hole.marks for hole in features.holes),
            *(face.marks for face in features.faces),
            *features.step_marks.values(),
        )
    )
    notes = [*part.get("notes", []), *_joint_note(part), *plan.notes]
    fixed = [
        block,
        draw_notes(
            sheet,
            block,
            notes,
            finer,
            None if part.get("weldment") else machine.get("rough", ROUGH),
        ),
    ]
    reasons = draw_reasons(sheet, size, features, fixed[1])
    fixed += [reasons] if reasons else []
    fixed.append(draw_word_draft(sheet, size))
    corner = page[2], fixed[-1][1] - 3
    table = draw_teeth(sheet, part, *corner) or draw_cut_list(sheet, part, *corner)
    fixed += [table] if table else []
    picture_box = box_of(slanted)
    shape = picture_box[2] - picture_box[0], picture_box[3] - picture_box[1]
    best = None
    for gap in (18, 13, BETWEEN):
        places = _places(plan, gap)
        own = [
            (box[0] + dx, box[1] + dy, box[2] + dx, box[3] + dy)
            for place, (dx, dy) in places.items()
            for box in _taken(plan.sketches[place])
        ]
        whole = joined(own)
        room_x = page[2] - page[0] - 10 - (whole[2] - whole[0])
        room_y = page[3] - page[1] - 10 - (whole[3] - whole[1])
        if room_x < 0 or room_y < 0:
            continue
        for a, b in product((0.5, 0.35, 0.2, 0.05, 0.65, 0.8, 0.95), (0, 0.15, 0.3, 0.5, 0.75, 1)):
            dx = page[0] + 5 + room_x * a - whole[0]
            dy = page[3] - 5 - room_y * b - whole[3]
            boxes = [(x0 + dx, y0 + dy, x1 + dx, y1 + dy) for x0, y0, x1, y1 in own]
            if any(overlap(grown(box, 3), other) for box in boxes for other in fixed):
                continue
            small = _free_room(page, [*boxes, *fixed], shape, plan.scale)
            score = 60 * min(small[2] / plan.scale, 0.7) if small else 0
            score -= abs(a - 0.35) * 12 + abs(b - 0.45) * 8 - gap * 0.3
            if best is None or score > best[0]:
                shifts = {place: (x + dx, y + dy) for place, (x, y) in places.items()}
                best = score, shifts, small
    if best is None:
        return None
    _, shifts, small = best
    drawn = [
        moved(one, *shifts[place], placed)
        for place, sketch in plan.sketches.items()
        for one in sketch.board.drawn
    ]
    for one in drawn:
        sheet.items += one.items
    if small:
        x, y, scale = small
        middle = (
            (picture_box[0] + picture_box[2]) / 2 * scale,
            (picture_box[1] + picture_box[3]) / 2 * scale,
        )
        sheet.items += placed(slanted, x - middle[0], y - middle[1], scale)
    return Laid(size, sheet, [*drawn, Drawn([], fixed)])


def _best_picture(shape: TopoDS_Shape, front: Frame, solid: Solid) -> list[Item]:
    """The slanted picture from the corner that shows the most. The front left one sees the same
    sides as the views, so another must hide clearly less."""
    best: tuple[float, list[Item]] | None = None
    for toward, aside in ((1, -1), (1, 1), (-1, -1), (-1, 1)):
        items, hides = picture(shape, _slanted_frame(front, toward, aside), solid.soft)
        if best is None or hides < best[0] * 0.9:
            best = hides, items
    assert best is not None
    return best[1]


def _slanted_frame(front: Frame, toward: int, aside: int) -> Frame:
    """An eye above a corner of the part: `toward` 1 is before its front, `aside` -1 its left."""
    n = toward * front.n + front.v + aside * front.u
    n = n / np.linalg.norm(n)
    u = np.cross(front.v, n)
    u = u / np.linalg.norm(u)
    return Frame(u, np.cross(n, u), n)


def _smallest(features: Features, solid: Solid) -> float:
    """The smallest thing a reader must be able to see, in mm."""
    sizes = [hole.widest for hole in features.holes]
    sizes += [2 * step.r for step in features.steps]
    sizes.append(float((solid.high - solid.low).min()))
    return min(sizes)


def _room_needed(views: dict[str, View], scale: float) -> tuple[float, float]:
    sizes = {p: (v.high[0] - v.low[0], v.high[1] - v.low[1]) for p, v in views.items()}
    wide = sum(sizes[p][0] * scale + 24 for p in ("front", "left") if p in sizes)
    high = sum(sizes[p][1] * scale + 18 for p in ("front", "top") if p in sizes)
    return wide, high


def draw_part(
    part: dict[str, Any],
    shape: TopoDS_Shape,
    machine: dict[str, Any],
    out: Path,
    volume: float | None = None,
) -> dict[str, Any]:
    """Writes the drawing of a made part as `drawing.pdf`, `.dxf`, `.dwg` and `.svg`.

    `part` is one part of a worked-out plan and `machine` the whole of it. `shape` is the finished
    solid in the part's own frame, with its holes cut, and with blanks in place of teeth: `volume` is
    then that of the real part. Gives back what was drawn: the sheet, the
    scale, how many words stand on other words or on lines, the general
    notes, what found no place on the sheet, and why there is no DWG when there is none.
    """
    solid = read_solid(shape)
    solid.flats = [flat for flat in solid.flats if not out_of_sight(part, flat)]
    weighed = solid.volume if volume is None else volume
    snap = Snap(part)
    features = read_features(part, solid)
    choice = choose_views(shape, solid, features)
    welded = welds.welded(part) if part.get("weldment") else welds.Welded()
    called = _marks_to_steps(features, bool(choice.cut))
    views = {}
    for place, look in choice.frames.items():
        cut = choice.cut[1] if choice.cut and choice.cut[0] == place else None
        views[place] = look_at(shape, look, cut, None if cut is not None else solid.soft)
    slanted = _best_picture(shape, choice.frames["front"], solid)
    smallest = _smallest(features, solid)
    day = date.today().isoformat()
    plans: dict[float, Plan] = {}
    found: tuple[int, Laid, Plan] | None = None
    for clear in (CLEAR, CLEAR / 2, 0.0):
        for size in SHEETS:
            page = inside(size)
            for scale in SCALES:
                wide, high = _room_needed(views, scale)
                small = smallest * scale < clear
                if small or wide > page[2] - page[0] or high > page[3] - page[1] - 20:
                    continue
                if scale not in plans:
                    plans[scale] = _annotate(
                        views, choice, solid, features, snap, called, scale, part, welded
                    )
                plan = plans[scale]
                laid = _lay_out(plan, size, slanted, part, machine, features, weighed, day)
                if laid is None:
                    continue
                count = len(crossings(laid.drawn))
                if found is None or count < found[0]:
                    found = count, laid, plan
                if count == 0:
                    break
            if found and found[0] == 0:
                break
        if found:
            break
    if found is None:
        raise ValueError(f"the part is too big for a sheet: {math.ceil(max(solid.high))} mm")
    count, laid, plan = found
    out.mkdir(parents=True, exist_ok=True)
    write_pdf(laid.sheet, out / "drawing.pdf")
    write_dxf(laid.sheet, out / "drawing.dxf")
    write_svg(laid.sheet, out / "drawing.svg")
    no_room = [words for sketch in plan.sketches.values() for words in sketch.missed]
    no_dwg = write_dwg(laid.sheet, out / "drawing.dxf", out / "drawing.dwg")
    return {
        "sheet": laid.size.name,
        "scale": scale_words(plan.scale),
        "crossings": count,
        "no_dwg": no_dwg,
        "notes": plan.notes,
        "missed": list(
            dict.fromkeys([*no_room, *unsaid(part, solid, plan.sketches.values(), plan.notes)])
        ),
    }
