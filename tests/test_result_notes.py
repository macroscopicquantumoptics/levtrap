"""What the Result says next to its numbers (#121): the ideal lens's
frequencies are an upper estimate, and with beams of several wavelengths
which wavelength the particle and its efficiencies belong to."""

import copy

import pytest

from levtrap.setup import DEFAULT_SETUP
from levtrap.solve import IDEAL_LENS_NOTE, ideal_lens_notes, solve


def model(result, quantity):
    return next(m for m in result["models"] if m["quantity"] == quantity)


def test_the_ideal_lens_says_its_frequencies_are_an_upper_estimate():
    r = solve(DEFAULT_SETUP)
    assert IDEAL_LENS_NOTE in model(r, "modes")["notes"]
    # what the lens offers, not setup keys (#130)
    assert "filled objective" in IDEAL_LENS_NOTE and "aberration" in IDEAL_LENS_NOTE
    assert "focus." not in IDEAL_LENS_NOTE


def test_a_filled_objective_or_another_optic_does_not():
    beam = dict(power=0.1, focus=dict(kind="lens", NA=0.9, filling=0.7))
    assert ideal_lens_notes([beam]) == []
    assert ideal_lens_notes([dict(beam, focus=dict(kind="asphere"))]) == []
    assert ideal_lens_notes([dict(beam, focus=dict(kind="lens", NA=0.9))]) == [IDEAL_LENS_NOTE]
    # a beam without power traps nothing
    assert ideal_lens_notes([dict(beam, power=0.0, focus=dict(kind="lens", NA=0.9))]) == []


def two_colours() -> dict:
    s = copy.deepcopy(DEFAULT_SETUP)
    beam = s["trap"]["fields"][0]
    s["trap"]["fields"].append({**beam, "id": "beam2", "wavelength": 1.55e-6, "direction": [0, 0, -1]})
    return s


def test_one_wavelength_names_it_and_has_no_list():
    r = solve(DEFAULT_SETUP)
    assert r["optical"]["wavelength"] == r["particle"]["wavelength"] == 1.064e-6
    assert "by_wavelength" not in r["optical"] and model(r, "optical")["notes"] == []


def test_two_wavelengths_give_the_particle_and_efficiencies_at_each():
    r = solve(two_colours())
    o = r["optical"]
    assert o["wavelength"] == 1.064e-6
    first, second = o["by_wavelength"]
    assert [first["wavelength"], second["wavelength"]] == [1.064e-6, 1.55e-6]
    # the first is what the top-level block reports
    assert first["Qsca"] == o["Qsca"] and first["n"] == r["particle"]["n"]
    assert first["size_parameter"] == o["size_parameter"]
    # silica's index and the size parameter fall at the longer wavelength
    assert second["n"] < first["n"]
    assert second["size_parameter"] == pytest.approx(first["size_parameter"] * 1.064 / 1.55, rel=1e-9)
    assert "1064 nm" in model(r, "optical")["notes"][0]
