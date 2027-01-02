"""The words of a drawing: numbers, deviations and the widths we plan with."""

from __future__ import annotations

import pytest
from kinemate_maker.drawing.sheet import Text
from kinemate_maker.drawing.words import (
    Limits,
    Sign,
    limits,
    number,
    safe,
    text_width,
    words_width,
    write,
)


@pytest.mark.parametrize(
    ("value", "words"),
    [(15.0, "15"), (32.5, "32.5"), (0.021, "0.021"), (-0.0, "0"), (100, "100"), (6.60001, "6.6")],
)
def test_a_number_has_no_trailing_zeros(value: float, words: str) -> None:
    assert number(value) == words


def test_deviations_have_the_same_number_of_places() -> None:
    assert limits(0.021, 0) == Limits("+0.021", "0")
    assert limits(0.02, -0.005) == Limits("+0.020", "\u20130.005")
    assert limits(0, -0.011) == Limits("0", "\u20130.011")


def test_widths_are_those_of_helvetica() -> None:
    assert text_width("0123", 10) == pytest.approx(4 * 5.56)
    assert text_width("M", 10, bold=True) == pytest.approx(8.33)


def test_signs_are_strokes_and_words_start_where_they_show() -> None:
    """A web page drops the space before "THRU", which would glue it to the number."""
    row = ["4x ", Sign.DIAMETER, "9", " THRU"]
    items = write(row, 0, 0)
    words = [item for item in items if isinstance(item, Text)]
    assert [one.words for one in words] == ["4x", "9", "THRU"]
    assert words[2].at[0] > words[1].at[0] + words[1].width + 0.5
    assert words[2].at[0] + words[2].width == pytest.approx(words_width(row))


def test_a_letter_the_pdf_font_lacks_is_replaced() -> None:
    assert safe("x ≤ 5") == "x <= 5"
    assert safe("底板") == "??"
