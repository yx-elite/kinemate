"""Every check on a sheet, each with a planted fault. A check that never fails says nothing."""

from __future__ import annotations

import math
import re
from pathlib import Path

import pytest
from kinemate_maker.drawing import callouts, draw, draw_part
from kinemate_maker.drawing.board import BAD, Board, Drawn, On, crossings
from kinemate_maker.drawing.sheet import Box, Text
from test_drawing_parts import MACHINE, built

WORDS: Box = (10, 10, 20, 12.5)


def line(x0: float, y0: float, x1: float, y1: float, on: On = On.OUTLINE) -> Drawn:
    return Drawn([], [], [((x0, y0, x1, y1), on)])


def words(box: Box = WORDS) -> Drawn:
    return Drawn([], [box])


def test_words_beside_each_other_are_fine() -> None:
    assert crossings([words(), words((21, 10, 30, 12.5)), line(0, 9, 40, 9)]) == []


def test_words_on_words_are_found() -> None:
    (found,) = crossings([words(), words((19, 11, 30, 13))])
    assert found["what"] == "words on words"


@pytest.mark.parametrize("on", list(On))
def test_words_on_a_line_are_found(on: On) -> None:
    (found,) = crossings([words(), line(15, 0, 15, 40, on)])
    assert found["what"] == f"words on {on}"


def test_a_short_line_inside_the_words_is_found() -> None:
    assert len(crossings([words(), line(13, 11, 15, 11.5)])) == 1


def test_a_leader_through_its_own_words_is_found() -> None:
    own = Drawn([], [WORDS], [((5, 5, 25, 16), On.DIMENSION)])
    assert len(crossings([own])) == 1
    assert Board().cost(own) >= BAD


def test_a_leader_may_touch_its_own_words() -> None:
    assert crossings([Drawn([], [WORDS], [((0, 0, 10, 10), On.DIMENSION)])]) == []


def test_the_whole_drawing_reports_words_that_cross(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """With a board that finds every place good, the report must say how bad the sheet is."""
    monkeypatch.setattr(Board, "cost", lambda *_: 0.0)
    assert draw_part(*built("base"), MACHINE, tmp_path)["crossings"] > 0


def test_the_whole_drawing_reports_what_it_could_not_say(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    best = Board.best

    def none_for_callouts(board: Board, tries, enough: float = math.inf):
        tries = list(tries)
        return None if len(tries) > 400 else best(board, tries, enough)

    monkeypatch.setattr(Board, "best", none_for_callouts)
    missed = draw_part(*built("base"), MACHINE, tmp_path)["missed"]
    assert any("6.6" in words for words in missed)


@pytest.mark.parametrize(
    ("name", "gone"), [("wheel", "ø16 H7"), ("pin", "ø10 h9"), ("base", "ø11")]
)
def test_a_size_that_no_view_says_is_named(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, name: str, gone: str
) -> None:
    """The drawing forgets one size without a word. The look over the finished sheet still finds it."""
    number = gone[1:].split()[0]
    put = Board.put

    def forgets(board: Board, drawn: Drawn) -> Drawn:
        done = put(board, drawn)
        words = " ".join(item.words for item in done.items if isinstance(item, Text))
        if re.search(rf"(?<![\d.]){number}(?![\d.])", words):
            done.items = [item for item in done.items if not isinstance(item, Text)]
        return done

    monkeypatch.setattr(Board, "put", forgets)
    assert gone in draw_part(*built(name), MACHINE, tmp_path)["missed"]


def test_a_view_in_the_title_block_is_found(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """The base plate at 1:1 is too big for an A4 sheet. When nobody keeps the views out of the
    title block, the report must say that words stand on lines there."""
    monkeypatch.setattr(draw, "SHEETS", draw.SHEETS[:1])
    monkeypatch.setattr(draw, "SCALES", (1,))
    monkeypatch.setattr(draw, "overlap", lambda *_: False)
    report = draw_part(*built("base"), MACHINE, tmp_path)
    assert (report["sheet"], report["scale"]) == ("A4", "1:1")
    assert report["crossings"] > 0


def test_a_line_that_runs_along_another_costs_more() -> None:
    board = Board()
    board.put(line(0, 0, 50, 0))
    far, near = (line(0, y, 50, y, On.DIMENSION) for y in (8, 1))
    assert board.cost(near) > board.cost(far) == 0


def test_a_shelf_that_goes_on_from_an_extension_line_costs_more() -> None:
    board = Board()
    board.put(line(0, 0, 50, 0, On.EXTENSION))
    assert board.cost(line(53, 0, 70, 0, On.DIMENSION)) >= 30
    assert board.cost(line(53, 4, 70, 4, On.DIMENSION)) == 0


def test_a_leader_through_a_hole_costs_more_than_one_beside_it() -> None:
    board = Board()
    board.put(line(-5, 0, 5, 0, On.HOLE))
    through = board.cost(line(0, -20, 1, 20, On.DIMENSION))
    assert through > board.cost(line(9, -20, 10, 20, On.DIMENSION))


def test_a_leader_through_the_very_corner_of_a_part_is_seen() -> None:
    board = Board()
    board.put(Drawn([], [], [((0, 0, 40, 0), On.OUTLINE), ((40, 0, 40, 40), On.OUTLINE)]))
    corner = board.cost(line(20, 20, 60, -20, On.DIMENSION))
    assert corner > board.cost(line(0, 20, 40, -20, On.DIMENSION)) > 0


def test_two_leaders_never_share_an_arrow() -> None:
    board = Board()
    board.put(line(0, 0, 40, 40, On.DIMENSION))
    there = Drawn([], [], [((20, 20, 40, 0), On.DIMENSION)], tip=(20, 20))
    beside = Drawn([], [], [((30, 20, 50, 0), On.DIMENSION)], tip=(30, 20))
    assert board.cost(there) >= 40 > board.cost(beside)


def test_an_arrow_never_points_at_the_end_of_a_round_corner() -> None:
    corner = callouts.Target((0, 0), 10, 0, 90)
    assert corner.tip((30, 30)) is not None
    assert corner.tip((30, 0.5)) is None
    assert corner.tip((-30, 30)) is None
