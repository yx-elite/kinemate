"""The tooth against what is known of gears, and against itself: nothing here comes from the same sum twice."""

import math

import numpy as np
import pytest
from kinemate_maker.teeth import Teeth, flank, least_teeth, span


def measured(t: Teeth, teeth: int) -> float:
    """What a micrometer reads over so many teeth of the outline itself: the widest reach of both outer flanks."""
    _, rise = flank(t, points=400)
    first, last = 0.0, (teeth - 1) * 2 * math.pi / t.count
    middle = (first + last) / 2
    right = [r * math.sin(last + half - middle) for r, half in rise]
    left = [r * math.sin(first - half - middle) for r, half in rise]
    return max(right) - min(left)


@pytest.mark.parametrize("t", [Teeth(1, 20), Teeth(2, 40), Teeth(3, 24, shift=0.4), Teeth(2, 60)])
def test_span_is_what_a_micrometer_reads_on_the_outline(t):
    teeth, reads = span(t)
    assert measured(t, teeth) == pytest.approx(reads, abs=0.002)


def test_span_of_a_known_gear():
    # Module 1, 20 teeth, 20 degrees: 7.6604 mm over 3 teeth, as tables of standard gears print it.
    teeth, reads = span(Teeth(1, 20))
    assert (teeth, round(reads, 4)) == (3, 7.6604)


@pytest.mark.parametrize("count", [17, 18, 34, 40, 41, 42, 60, 100])
def test_root_runs_into_the_flank_whatever_the_number_of_teeth(count):
    root, rise = flank(Teeth(2, count))
    assert root[-1] == pytest.approx(rise[0], abs=1e-9)
    assert root[0][0] == pytest.approx(Teeth(2, count).root / 2)
    # The same way on both sides of the seam: no corner where a crack would start.
    one, two = np.diff(root[-2:], axis=0)[0], np.diff(rise[:2], axis=0)[0]
    lean = [math.atan2(d[1] * rise[0][0], d[0]) for d in (one, two)]
    assert lean[0] == pytest.approx(lean[1], abs=0.06)


def test_few_teeth_are_undercut_and_a_profile_shift_heals_it():
    assert least_teeth() == pytest.approx(17.1, abs=0.01)
    thinnest = min(half for _, half in flank(Teeth(2, 8))[0])
    assert thinnest < flank(Teeth(2, 8))[1][0][1]
    assert least_teeth(shift=0.53) < 8.1


def test_a_shift_that_leaves_no_tip_is_refused():
    with pytest.raises(ValueError, match="come to a point"):
        flank(Teeth(2, 8, shift=1.2))


def test_span_is_that_of_a_published_example():
    """Ilya Bass, "Gear Span Measurement: An Analytical Approach", Gear Technology, May/June 1989, page 29: a helical
    gear with diametral pitch 8, 19 teeth, 27.266667 degrees, 14.5 degrees, teeth 0.1962 inch thick."""
    inch, helix = 25.4, 27.266667
    thin = (math.pi / 16 - 0.1962) * inch / math.cos(math.radians(helix))
    gear = Teeth(inch / 8, 19, 14.5, helix, 0, thin)
    teeth, size = span(gear)
    assert (teeth, round(size / inch, 4)) == (3, 0.9683)
    assert round(gear.reference / inch, 5) == 2.67189
    assert round(gear.base / inch, 5) == 2.56551
