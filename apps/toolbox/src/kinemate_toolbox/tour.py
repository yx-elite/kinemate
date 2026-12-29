"""The tour guide: how to film a showcase tour of any machine, as a film crew would, with the
machine's own numbers, and the checks on a camera that Kinora places itself."""

from __future__ import annotations

import itertools
import math
import re
from typing import Any

from .cycle import SAID_AT_ONCE
from .machine import Machine

FIELD_OF_VIEW = 35
"""The 3D view's lens, in degrees from the top of the picture to its bottom."""
CLOSE_LEAST = 250
"""The closest a camera stands to what it looks at in a close-up, in mm."""
STANDS_AWAY = 1
"""The least a camera stands away from the point it looks at, in mm. `ShotPose` in packages/schema's
look.ts."""
EYES = 1600
"""How high over the floor a grown person's eyes are, in mm."""
OVER_EYES = 100
"""How far a walker's head goes on over their eyes, in mm."""
SHOULDERS = 225
"""The room a walker takes to each side, in mm."""
KNEE = 350
"""What lies lower than this over the floor, such as a cable duct, a walker steps over, in mm."""
STEP_SAID = re.compile(r"- ([\d.]+) s to ([\d.]+) s, step ")
"""How the helper's facts say a step (`tourText`): from when to when it goes, then what it does."""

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
    "Walk in once, as a visitor would: a `camera` with two to six `points` on the floor and "
    f"`eye`, how high the camera is over it ({EYES} is a person's eyes). The camera goes through "
    "them in one smooth way and at each `looks` at what you name, or straight ahead. Give it "
    "about a second for each 700 mm. Keep to clear floor: round the guards, not through them. To "
    "walk through one on purpose, set `seeThrough` to `auto`.",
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

NO_CYCLE = "No cycle to film yet: shots of the whole machine and its parts only, with no step."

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


def cycle_from(facts: str, skip: int) -> str:
    """The helper's facts of the cycle after its first `skip` steps: as many steps as one answer
    holds, at least one, then where the next answer goes on. It counts steps, not seconds, as many
    may run at one moment. From 0 it says what moves first."""
    told: list[str] = []
    room = SAID_AT_ONCE - 100
    steps = 0
    for line in facts.split("\n"):
        steps += STEP_SAID.match(line) is not None
        if skip > 0 and steps <= skip:
            continue
        room -= len(line) + 1
        if room < 0 and steps > skip + 1:
            told.append(f"The cycle goes on: call tour_guide with `skip` {steps - 1} for the rest.")
            break
        told.append(line)
    return "\n".join(told) or f"The cycle has only {steps} steps."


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
        "cycle": cycle_from(facts, 0) if facts else NO_CYCLE,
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


def _goes_into(start: list[float], end: list[float], box: list[list[float]]) -> bool:
    """Whether the straight way from `start` to `end` goes into `box`."""
    enters, leaves = 0.0, 1.0
    for at, to, low, high in zip(start, end, *box, strict=True):
        way = to - at
        if way == 0:
            if not low < at < high:
                return False
            continue
        near, far = sorted(((low - at) / way, (high - at) / way))
        enters, leaves = max(enters, near), min(leaves, far)
    return enters < leaves


def _walk_problems(
    name: str, shot: dict[str, Any], machine: Machine, groups: list[dict[str, Any]]
) -> list[str]:
    """What is wrong with the walk of `shot`: it starts, turns or ends far off, it looks at
    something the machine hasn't, or it goes through a part and the shot doesn't look through it."""
    walk = shot["camera"]
    box = machine.box()
    size, middle = box.facts()["size"], box.facts()["at"]
    up = "xyz".index(machine.up)
    floor = box.low[up]
    problems: list[str] = []

    def stood(at: list[float]) -> list[float]:
        """A point on the floor the machine stands on, whatever height it was given."""
        return [floor if axis == up else part for axis, part in enumerate(at)]

    points = [stood(point["at"]) for point in walk["points"]]
    for n, point in enumerate(points, start=1):
        if math.dist(point, stood(middle)) > 3 * math.hypot(*size):
            problems.append(f"Point {n} of the walk in {name} is too far off the machine.")
        looks = walk["points"][n - 1].get("looks")
        known = looks is None or looks in machine.nodes or _followable(looks, machine, groups)
        if not known:
            problems.append(
                f'Point {n} of the walk in {name} looks at "{looks}", which is no path in the '
                "part list and nothing the cycle moves."
            )
    if shot.get("seeThrough"):
        return problems
    # A walker is a point once each part is grown by the room they take, from their knees up.
    low, high = floor + KNEE, floor + walk["eye"] + OVER_EYES
    rooms = [
        (
            path,
            [[at - SHOULDERS for at in part["box"][0]], [at + SHOULDERS for at in part["box"][1]]],
        )
        for path, part in machine.parts.items()
        if part["box"][0][up] < high and part["box"][1][up] > low
    ]
    for _, (least, most) in rooms:
        least[up], most[up] = floor - 1, floor + 1
    for n, (start, end) in enumerate(itertools.pairwise(points), start=1):
        met = [path for path, room in rooms if _goes_into(start, end, room)]
        if met:
            more = f" and {len(met) - 1} more" if len(met) > 1 else ""
            problems.append(
                f'The walk in {name} goes through "{met[0]}"{more} between points {n} and '
                f"{n + 1}: go round it, or set `seeThrough` to `auto` to walk through on purpose."
            )
    return problems


def _camera_problems(
    name: str, shot: dict[str, Any], machine: Machine, groups: list[dict[str, Any]]
) -> list[str]:
    """What is wrong with the camera of `shot`: one on the point it looks at, one inside a part, one
    that looks away from the machine or stands far off it, and a `follow` that nothing in `groups`
    moves."""
    camera = shot["camera"]
    box = machine.box()
    size, middle = box.facts()["size"], box.facts()["at"]
    reach = 3 * math.hypot(*size)
    margin = [0.2 * part for part in size]
    problems: list[str] = []
    for end in ("start", "end"):
        position, target = camera[end]["position"], camera[end]["target"]
        if math.dist(position, target) < STANDS_AWAY:
            problems.append(
                f"At its {end}, the camera of {name} stands on the point it looks at: move it "
                "back. Use the distances of tour_guide."
            )
        inside = next(
            (path for path, part in machine.parts.items() if _inside(position, part["box"])),
            None,
        )
        if inside is not None:
            problems.append(
                f'The camera of {name} {end}s inside "{inside}": move it into clear air.'
            )
        if not all(
            low - pad <= point <= high + pad
            for low, point, high, pad in zip(box.low, target, box.high, margin, strict=True)
        ):
            problems.append(
                f"The camera of {name} looks at {_rounded(target)} at its "
                f"{end}, away from the machine: aim at what the shot shows."
            )
        if math.dist(position, middle) > reach:
            problems.append(
                f"The camera of {name} stands too far off at its {end}: the machine "
                "would be a dot. Use the distances of tour_guide."
            )
    follow = camera.get("follow")
    if follow is not None and not _followable(follow, machine, groups):
        ids = sorted(
            {group["id"] for group in groups}
            | {copy["id"] for group in groups for copy in group.get("copies", [])}
        )
        problems.append(
            f'{_start(name)} follows "{follow}", which the cycle doesn\'t move. It can follow '
            f"{', '.join(ids) or 'nothing'}, or the path of a part inside one of them."
        )
    return problems


def _start(name: str) -> str:
    """`name` as a sentence starts with it: "Shot 3"."""
    return name[0].upper() + name[1:]


def needs_cycle(shot: dict[str, Any]) -> bool:
    """Whether `shot` names something only the cycle knows: a step, or what moves."""
    camera = shot.get("camera") or {}
    looks = any("looks" in point for point in camera.get("points", []))
    return "step" in shot or "follow" in camera or looks


def shot_problems(
    shots: list[tuple[str, dict[str, Any]]],
    machine: Machine,
    steps: set[str],
    groups: list[dict[str, Any]],
    title_max: int,
) -> list[str]:
    """What is wrong with `shots`, each with its name in words, such as "shot 3": its camera or
    its walk, its title, blank words, no side to look from, a path the part list hasn't, and a step
    the cycle hasn't. A shot may be only the fields a change sets."""
    problems: list[str] = []
    for name, shot in shots:
        camera = shot.get("camera")
        if camera is not None:
            check = _walk_problems if "points" in camera else _camera_problems
            problems += check(name, shot, machine, groups)
        title = shot.get("title", "-").strip()
        if not title:
            problems.append(f"{_start(name)} has no title: give each a short one.")
        elif len(title.encode("utf-16-le")) // 2 > title_max:
            problems.append(f'"{title}" is too long: keep a title to {title_max} characters.')
        if not shot.get("words", "-").strip():
            problems.append(
                f"{_start(name)} has blank words: say what to watch for, or leave them out."
            )
        if not any(shot.get("from", [1])):
            problems.append(f'{_start(name)} looks from no side: give "from" a -1 or 1.')
        glass = shot.get("seeThrough")
        listed = [
            *shot.get("parts", []),
            *(glass if isinstance(glass, list) else []),
            *shot.get("hides", []),
            *shot.get("shows", []),
        ]
        unknown = next((path for path in listed if path not in machine.nodes), None)
        if unknown is not None:
            problems.append(
                f'"{unknown}" in {name} is no path in the part list. Copy paths from the tools.'
            )
        step = shot.get("step")
        if step is not None and step not in steps:
            problems.append(
                f'{_start(name)} waits for step "{step}", which the cycle hasn\'t. '
                f"The steps are: {', '.join(sorted(steps)) or 'none'}."
            )
    return problems
