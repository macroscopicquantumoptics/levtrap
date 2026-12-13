"""Anchoring a prediction to a measurement (#143): calibrate the power to a frequency, and the range over a
real objective."""

import copy
import sys
from pathlib import Path

import pytest

from levtrap.calibrate import calibrate_power, objective_range
from levtrap.setup import DEFAULT_SETUP

sys.path.insert(0, str(Path(__file__).parent.parent / "examples"))
from tutorial_cavity_cooling import delic  # noqa: E402


def test_delic_calibrates_to_the_tutorials_power():
    """The cavity tutorial matches Delić et al.'s f_x = 305 kHz by hand, at 206 mW; calibration finds it from
    the 400 mW they quote. The cavity's spring makes f_x grow faster than √P: the secant steps converge."""
    c = calibrate_power(delic(0.4), "x", 305e3)
    assert c["converged"]
    assert c["powers"][0] == pytest.approx(0.206, rel=0.01)
    x = next(m for m in c["result"]["modes"] if m["name"] == "x")
    assert x["frequency"] == pytest.approx(305e3, rel=1e-4)


def test_light_alone_is_exact_in_one_step():
    """With light alone the frequency goes as √P: one step lands on it, and the other axes follow by √factor."""
    s = copy.deepcopy(DEFAULT_SETUP)
    s["environment"] = {"pressure": 1e-4}
    c = calibrate_power(s, "z", 80e3)
    assert c["converged"] and c["steps"] <= 3
    z = next(m for m in c["result"]["modes"] if m["name"] == "z")
    assert z["frequency"] == pytest.approx(80e3, rel=1e-4)
    assert c["factor"] == pytest.approx((80e3 / 96842.8) ** 2, rel=5e-3)


def test_calibration_refuses_what_it_cannot_do():
    with pytest.raises(ValueError, match="positive"):
        calibrate_power(DEFAULT_SETUP, "x", 0)


@pytest.fixture(scope="module")
def tweezer_range():
    return objective_range(DEFAULT_SETUP)


def test_the_tweezer_over_a_real_objective(tweezer_range):
    """The ideal lens is the stiffest focus: every real objective (pupil filled 0.7-1.0, 0-0.1 waves rms of
    spherical aberration) gives lower frequencies, by 15-55 % here; the ratios, which the power does not set,
    move by a few per cent only."""
    r = tweezer_range
    assert len(r["corners"]) == 9 and all(c["stable"] for c in r["corners"])
    for axis in "xyz":
        low, high = r["range"][axis]
        assert low < high < r["ideal"][axis]
        assert 0.45 < low / r["ideal"][axis] and high / r["ideal"][axis] < 0.9
    for ratio in ("y/x", "z/x", "z/y"):
        low, high = r["range"][ratio]
        assert 0 < (high - low) / low < 0.1
    # the objectives are a 3 x 3 grid: filling 0.7, 0.85, 1.0 by 0, 0.05, 0.1 waves rms
    assert {(c["filling"], c["spherical"]) for c in r["corners"]} == {(f, a) for f in (0.7, 0.85, 1.0)
                                                                      for a in (0.0, 0.05, 0.1)}
