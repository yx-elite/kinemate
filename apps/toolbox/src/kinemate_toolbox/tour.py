"""The tour guide: how to film a showcase tour of any machine, as a film crew would, with the
machine's own numbers, and the checks on a camera that Kinora places itself."""

from __future__ import annotations

import math
from typing import Any

from .machine import Machine

FIELD_OF_VIEW = 35
"""The 3D view's lens, in degrees from the top of the picture to its bottom."""
CLOSE_LEAST = 250
"""The closest a camera stands to what it looks at in a close-up, in mm."""

PLAYBOOK = [
    "Tell one story: open wide on the whole machine, follow the product through it in cycle "
    "order with one shot for each thing worth seeing at work, and close wide on the whole cycle. "
    "Six to ten shots, 4 to 8 seconds each, 8 to 12 for a long move.",
    "The product is the star. On a machine that carries things (pallets, boxes, parts), film "
    "each station as the product gets there and is worked on: give the shot that `step`, and "
    "place its camera from where `cycle` says the product stands as that step starts.",
    "Follow what travels. Give at least one shot of the product on its way (riding a belt, a "
    "lift or a transfer) a camera with `follow` set to the product's id and the `step` that moves "
    "it. Set its poses from where `cycle` says the product stands as that step starts: the camera "
    "then rides along with it, so it stays in the picture the whole way.",
    "Follow a part when the group is too big: `follow` also takes the path of a part or "
    "sub-assembly inside a moving group or carried thing, such as the gripper at the end of a "
    "turning arm, which swings far from the arm's middle. Place its poses from where that part "
    "stands as the step starts: from its box in the part list, turned as far as `cycle` says its "
    "turn has turned by then.",
    "Get close. A close-up stands 3 to 6 times the size of what it shows away, at least "
    f"{CLOSE_LEAST} mm, a station shot about a third to half the machine's length, a wide shot "
    "about the machine's length. Look down 10 to 25 degrees, never straight down.",
    "Move with purpose, as a camera on a dolly: from `start` to `end` in a straight line, what "
    "it looks at moving with it. Push in: end a third closer on the same line. Pull back: the "
    "other way. Slide: move both along the belt or the travel, a third to half its length. Crane: "
    "raise the end 20 to 30 degrees. Round a thing: end 30 to 50 degrees round it at the same "
    "distance (a straight line cuts inside the circle, so keep it short).",
    "Choose the way into each shot with `transition`. Leave it out to glide, for a shot near the "
    "one before. `cut` for one far off or seen from another side, as films cut: cut to a station "
    "as its step starts. `fade` through dark for a new chapter, once or twice a tour at most, "
    "such as into the last wide shot of the whole cycle.",
    "See through only when something hides what the shot shows, such as a part behind a guard "
    "or inside a frame: set `seeThrough` to `auto` and the parts in the way turn to glass while "
    "it shows, or list the paths of the parts to see through. Leave it out when the view is clear.",
    "Film from the front, where people stand, and its corners. Go round the back only for what "
    "moves there.",
    "Stay outside the machine: a camera inside a part is refused. Above a belt, beside a lift "
    "and outside the frame are clear.",
    "Give `parts`, `from` and `move` too, as for a shot without a camera: the engineer can take "
    "the camera off, and the shot frames itself from them.",
]

RECIPES = {
    "conveyor or line": "Wide; the product comes in (follow it, low along the belt); each stop, "
    "lift or pusher as it acts (close, from a front corner, its step); the product leaves; wide.",
    "pick and place or robot cell": "Wide; the part arrives; the gripper picks (close, from the "
    "side, its step); the move (wide enough to see both ends); the place; wide.",
    "lift, elevator or press": "Side on, square to the motion, the camera rising with it.",
    "index table or turntable": "From 35 to 45 degrees above, going slowly round; then each "
    "station's tool as it acts.",
    "linkage or mechanism": "Square to the plane it moves in, close enough to see every pin.",
}


def _axis(side: str) -> list[float]:
    """A side such as "-y" as a direction."""
    way = [0.0, 0.0, 0.0]
    way["xyz".index(side[1])] = 1.0 if side[0] == "+" else -1.0
    return way


def _cross(a: list[float], b: list[float]) -> list[float]:
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def _unit(way: list[float]) -> list[float]:
    length = math.hypot(*way)
    return [part / length for part in way]


def _rounded(point: list[float]) -> list[int]:
    return [round(part) for part in point]


def _inside(point: list[float], box: list[list[float]]) -> bool:
    low, high = box
    return all(lo < at < hi for lo, at, hi in zip(low, point, high, strict=True))


def _side_name(way: list[float]) -> str:
    axis = max(range(3), key=lambda at: abs(way[at]))
    return f"{'+' if way[axis] > 0 else '-'}{'XYZ'[axis]}"


def guide(machine: Machine, front: str | None, facts: str | None) -> dict[str, Any]:
    """The playbook, the recipes by kind of machine, and the machine's numbers to place cameras
    with: its box, up, front and right, the distances for each kind of shot, and a wide shot from
    its front corner, worked out as an example."""
    box = machine.box()
    size, middle = box.facts()["size"], box.facts()["at"]
    up = _axis(f"+{machine.up}")
    toward = _axis(front) if front else [-part for part in _cross(up, [1.0, 0.0, 0.0])]
    right = _cross(up, toward)
    length = max(size[axis] for axis in range(3) if up[axis] == 0)
    # The wide shot: from the front and a little to the right, 20 degrees above.
    flat = _unit([t + 0.6 * r for t, r in zip(toward, right, strict=True)])
    rise = math.radians(20)
    away = [math.cos(rise) * f + math.sin(rise) * u for f, u in zip(flat, up, strict=True)]
    position = [m + a * length for m, a in zip(middle, away, strict=True)]
    return {
        "machine": {
            "middle": _rounded(middle),
            "size": _rounded(size),
            "low": _rounded(box.low),
            "high": _rounded(box.high),
            "up": _side_name(up),
            "front": _side_name(toward),
            "right": _side_name(right),
        },
        "lens": f"{FIELD_OF_VIEW} degrees top to bottom, about 58 side to side on a wide screen",
        "distances": {
            "wide": [round(0.9 * length), round(1.2 * length)],
            "station": [round(0.3 * length), round(0.5 * length)],
            "closeUp": f"3 to 6 times the size of what it shows, at least {CLOSE_LEAST}",
        },
        "example": {
            "title": "The whole machine",
            "camera": {"position": _rounded(position), "target": _rounded(middle)},
            "why": "From the front right corner, 20 degrees up, about one machine length away.",
        },
        "playbook": PLAYBOOK,
        "recipes": RECIPES,
        "cycle": facts
        or "No cycle to film yet: shots of the whole machine and its parts only, with no step.",
    }


def _within(path: str, other: str) -> bool:
    """Whether `path` is `other`, or a part or sub-assembly inside it."""
    return path == other or path.startswith(f"{other}/")


def _followable(follow: str, machine: Machine, groups: list[dict[str, Any]]) -> bool:
    """Whether a camera can follow `follow`: a group or carried thing of the cycle, a copy of one,
    or a part or sub-assembly inside one."""
    for group in groups:
        if follow == group["id"] or any(copy["id"] == follow for copy in group.get("copies", [])):
            return True
    return follow in machine.nodes and any(
        _within(follow, part) for group in groups for part in group.get("parts", [])
    )


def camera_problems(
    shots: list[dict[str, Any]], machine: Machine, groups: list[dict[str, Any]]
) -> list[str]:
    """What is wrong with the cameras of `shots`: one inside a part, one that looks away from the
    machine or stands far off it, and a `follow` that nothing in `groups` moves."""
    box = machine.box()
    size, middle = box.facts()["size"], box.facts()["at"]
    reach = 3 * math.hypot(*size)
    margin = [0.2 * part for part in size]
    problems: list[str] = []
    for at, shot in enumerate(shots, start=1):
        camera = shot.get("camera")
        if camera is None:
            continue
        for end in ("start", "end"):
            position, target = camera[end]["position"], camera[end]["target"]
            inside = next(
                (path for path, part in machine.parts.items() if _inside(position, part["box"])),
                None,
            )
            if inside is not None:
                problems.append(
                    f'The camera of shot {at} {end}s inside "{inside}": move it into clear air.'
                )
            if not all(
                low - pad <= point <= high + pad
                for low, point, high, pad in zip(box.low, target, box.high, margin, strict=True)
            ):
                problems.append(
                    f"The camera of shot {at} looks at {_rounded(target)} at its "
                    f"{end}, away from the machine: aim at what the shot shows."
                )
            if math.dist(position, middle) > reach:
                problems.append(
                    f"The camera of shot {at} stands too far off at its {end}: the machine "
                    "would be a dot. Use the distances of tour_guide."
                )
        follow = camera.get("follow")
        if follow is not None and not _followable(follow, machine, groups):
            ids = sorted(
                {group["id"] for group in groups}
                | {copy["id"] for group in groups for copy in group.get("copies", [])}
            )
            problems.append(
                f'Shot {at} follows "{follow}", which the cycle doesn\'t move. It can follow '
                f"{', '.join(ids) or 'nothing'}, or the path of a part inside one of them."
            )
    return problems
