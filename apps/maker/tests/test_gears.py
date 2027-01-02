"""Real teeth: the bodies, the light meshes, and what the checks find when two in mesh are planted wrong."""

import math

import numpy as np
import pytest
from kinemate_maker import build, check, gears
from kinemate_maker.drawing import draw_part
from kinemate_maker.drawing.sheet import Layer, Line
from kinemate_maker.drawing.teeth import outside

UP = {"at": [0, 0, 0], "axis": [0, 0, 1], "start": [1, 0, 0]}


def teeth(form, **more):
    return {
        **{"kind": "teeth", "name": "teeth", "form": form, "module": 2, "count": 18, "width": 12},
        **{"helix": 0, "shift": 0, "pressure": 20, "thinner": 0.05, "phase": 0, "d": 36, "tip": 40},
        **{"lead": 0, "ball": 0, "worm": None, **UP, **more},
    }


SPUR = teeth("gear")
HELICAL = teeth("gear", count=20, helix=-20, d=40 / math.cos(math.radians(20)), tip=46.6)
WORM = teeth("worm", count=2, helix=11.3, d=20, tip=24, lead=4 * math.pi, width=40)
WHEEL = teeth("wheel", count=30, d=60, tip=66, worm={"count": 2, "d": 20, "hand": 1})
BALL = teeth("ball", module=0, count=1, helix=1, d=16, tip=16, lead=5, ball=3.175, width=33)


def part(one, **more):
    half = one["tip"] / 2
    bar = {"shape": "round", "at": [0, 0, 0], "axis": [0, 0, 1], "length": one["width"]}
    box = {"from": [-half, -half, 0], "to": [half, half, one["width"]]}
    return {
        **{"id": "gear", "material": "C45", "ports": [], "build": None, "box": box},
        **{"blocks": [{**bar, "d": one["tip"], "bore": 0}], "features": [one], **more},
    }


@pytest.mark.parametrize("one", [SPUR, HELICAL, WORM, WHEEL, BALL], ids=lambda one: one["form"])
def test_a_ring_is_one_closed_body_and_its_light_mesh_is_the_same_shape(one):
    ring = gears.RINGS[one["form"]](one)
    body = gears.ring_body(ring)
    assert body.is_valid
    mesh = gears.ring_mesh(ring)
    corners = mesh["points"][mesh["index"]]
    # The mesh is open at the bore, so the bore's own share is added.
    volume = np.einsum("ij,ij->i", corners[:, 0], np.cross(corners[:, 1], corners[:, 2])).sum() / 6
    volume -= 2 / 3 * math.pi * ring.core**2 * ring.width
    assert volume == pytest.approx(body.volume, rel=0.03)
    out = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    assert (np.einsum("ij,ij->i", out, mesh["normals"][mesh["index"][:, 0]]) > -1e-6).mean() > 0.995


@pytest.mark.parametrize("one", [SPUR, WORM, WHEEL, BALL], ids=lambda one: one["form"])
def test_teeth_that_stand_elsewhere_than_asked_are_found(one):
    solid, _ = gears.toothed(gears_blank(one), part(one))
    assert gears.faults_of(solid, part(one)) == []
    moved = {**one, "phase": 0.4}
    assert "not where they must be" in gears.faults_of(solid, part(moved))[0]
    if one is SPUR:
        assert gears.faults_of(solid, part({**one, "count": 20}))


def gears_blank(one):
    return build.kit.shape(part(one)).solids()[0]


def test_a_rack_gets_its_teeth(tmp_path):
    one = teeth("rack", count=8, helix=10, width=15, d=0, tip=0, start=[0, 0, 1], axis=[1, 0, 0])
    long = 8 * 2 * math.pi / math.cos(math.radians(10))
    box = {"from": [0, -7.5, -10], "to": [long, 7.5, 0]}
    made = part({**one, "tip": 1}, box=box, blocks=[{"shape": "box", **box}], features=[one])
    assert build.from_kit(made, tmp_path)["ok"]


def test_teeth_in_mesh_share_nothing_and_a_wrong_distance_is_found(tmp_path):
    pinion, wheel = SPUR, teeth("gear", count=24, d=48, tip=52, phase=0.5)
    parts, folders = [], {}
    for name, one in (("pinion", pinion), ("wheel", wheel)):
        made = part(one, id=name)
        assert build.from_kit(made, tmp_path / name)["ok"]
        folders[name] = str(tmp_path / name)
        parts.append(made)

    def clashes(apart, mesh=True):
        # The wheel stands at -x, so its first tooth looks at the pinion's first space once half a pitch on.
        for made, x in zip(parts, (0, apart), strict=True):
            turn = (
                [1, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, 0]
                if x == 0
                else [-1, 0, 0, x, 0, -1, 0, 0, 0, 0, 1, 0]
            )
            made["copies"] = [
                {"id": f"{made['id']}#1", "part": made["id"], "place": turn, "on": None}
            ]
        meshes = [{"pair": ["pinion#1", "wheel#1"], "poses": [{}]}] if mesh else []
        found = check.check(
            parts, folders, [{"at": 0, "moves": {}}], tmp_path / "known", [], meshes
        )
        return [clash["mm3"] for clash in found["clashes"]]

    assert clashes(42) == []
    assert clashes(41.8)[0] > 0.3
    # Without the word that they mesh, their blanks count as any other part.
    assert clashes(42, mesh=False)[0] > 100


def test_a_hole_for_a_set_screw_goes_through_the_teeth(tmp_path):
    hole = {"d": 4, "thread": None, "outer": 4, "depth": None, "head": None}
    port = {"name": "pin", "at": [18.7, 0, 6], "out": [1, 0, 0], "along": [0, 1, 0]}
    one = part(SPUR, ports=[{**port, "spots": [port["at"]], "hole": hole}])
    solid, _ = gears.toothed(gears_blank(SPUR), one)
    inside = solid.is_inside
    assert not inside((15, 0, 6)) and not inside((17.5, 0, 6)) and inside((15, 0, 2))


def test_the_drawing_has_a_table_with_the_span_and_leaves_cut_teeth_unhatched(tmp_path):
    bore = {"d": 20, "thread": None, "outer": 20, "depth": None, "head": None}
    port = {"name": "bore", "at": [0, 0, 0], "out": [0, 0, -1], "along": [1, 0, 0], "fit": None}
    port |= {"spots": [[0, 0, 0]], "hole": bore, "datum": None, "controls": [], "ra": None}
    one = {**SPUR, "quality": "7", "mate": {"name": "Wheel, 24 teeth", "apart": 42}, "root": 31}
    made = part(one, ports=[{**port, "pattern": None}], name="Pinion", mass=None)
    solid, faults = build.finished(build.kit.shape(made), made)
    assert faults == []
    machine = {"name": "Test", "tolerances": "ISO 2768-mK", "sizes": {}}
    draw_part(made, solid.wrapped, machine, tmp_path)
    words = (tmp_path / "drawing.svg").read_text("utf-8")
    for said in (
        "Number of teeth",
        "Reference diameter",
        "class 7",
        "Span over 2 teeth",
        "Wheel, 24",
    ):
        assert said in words
    cut = Line((0, 0), (10, 10), Layer.HATCH)
    assert [(a.a, a.b) for a in outside(cut, (4, 4, 6, 20))] == [
        ((0, 0), (4, 4)),
        ((6, 6), (10, 10)),
    ]
    assert outside(cut, (20, 0, 30, 30)) == [cut]
