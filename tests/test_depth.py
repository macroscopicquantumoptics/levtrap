"""The trap depth (#121): when it is a lower bound, the ways out between the
mode axes, and a search that reaches as far as the optics."""

import json
import math
import pathlib

import numpy as np
import pytest

from levtrap.fields import ModelInfo
from levtrap.solve import optics_reach, solve
from levtrap.solver import find_trap, total_force
from levtrap.traps import DEPTH_RISE, well_depth

MASS = 1e-17  # kg
FIXTURE = pathlib.Path(__file__).parent / "fixtures" / "solve_regression.json"


def case(name: str) -> dict:
    return next(c for c in json.loads(FIXTURE.read_text())["cases"] if c["name"] == name)["setup"]


# --- well_depth: a depth and whether it is a lower bound ---------------------------------


def gaussian_line(edge: float, w: float = 1.0, U0: float = 1.0, points: int = 401):
    """Force along a line through U = -U0 exp(-x^2 / 2 w^2), out to +-edge."""
    x = np.linspace(-edge, edge, points)
    return x, -U0 / w**2 * x * np.exp(-x**2 / (2 * w**2))


def test_a_barrier_inside_the_line_is_exact():
    # U = x^2 - x^4 / 2: barriers of 1/2 at x = +-1, well inside +-2
    x = np.linspace(-2, 2, 801)
    depth, lower = well_depth(x, -(2 * x - 2 * x**3))
    assert depth == pytest.approx(0.5, rel=1e-4) and not lower


def test_a_flat_end_is_the_depth_and_a_rising_one_a_lower_bound():
    # far out the Gaussian's potential has flattened: the end's value is the depth to well within DEPTH_RISE
    depth, lower = well_depth(*gaussian_line(4.0))
    assert depth == pytest.approx(1 - math.exp(-8), rel=1e-4) and not lower
    # at one width it is still rising steeply: the true depth is higher
    depth, lower = well_depth(*gaussian_line(1.0))
    assert depth == pytest.approx(1 - math.exp(-0.5), rel=1e-3) and lower
    assert depth < 1 - DEPTH_RISE


def test_the_lower_side_decides():
    # a tilt makes the left barrier (inside the line) the lower one; the right side runs off rising
    x = np.linspace(-2, 2, 801)
    f = -(2 * x - 2 * x**3) * (x < 0) - 2 * x * (x >= 0)
    depth, lower = well_depth(x, f)
    assert depth == pytest.approx(0.5, rel=1e-3) and not lower


# --- find_trap: lines extended to their barrier, and the diagonals ------------------------


class GaussianWell:
    """U = -U0 exp(-|r|^2 / (2 w^2))."""
    kind = "test"

    def __init__(self, U0, w):
        self.U0, self.w, self.length_scale = U0, w, w

    def force(self, r):
        r = np.atleast_2d(r)
        return -self.U0 / self.w**2 * r * np.exp(-np.sum(r**2, 1) / (2 * self.w**2))[:, None]

    def model(self):
        return ModelInfo("exact")


class Bowl:
    """U = 1/2 sum k_i x_i^2 exp(-r^2 / 2 w(r)^2), a well with a rim. Its width
    w^2 = w0^2 (1 - c (x^2 y^2 + y^2 z^2 + z^2 x^2) / r^4) is narrowest between
    the axes, so the rim is lowest there. The force is -grad U by central
    differences (U is smooth)."""
    kind = "test"

    def __init__(self, k, w0, c):
        self.k, self.w0, self.c, self.length_scale = np.asarray(k, dtype=float), w0, c, w0

    def potential(self, r):
        r = np.atleast_2d(r)
        r2 = np.sum(r**2, 1)
        x, y, z = (r**2).T
        mixed = np.divide(x * y + y * z + z * x, r2**2, out=np.zeros_like(r2), where=r2 > 0)
        w2 = self.w0**2 * (1 - self.c * mixed)
        return 0.5 * (r**2 @ self.k) * np.exp(-r2 / (2 * w2))

    def force(self, r):
        r = np.atleast_2d(np.asarray(r, dtype=float))
        h = self.w0 * 1e-5
        return -np.stack([(self.potential(r + h * e) - self.potential(r - h * e)) / (2 * h)
                          for e in np.eye(3)], axis=1)

    def model(self):
        return ModelInfo("exact")


def test_a_line_is_extended_to_its_barrier_within_reach():
    U0, w = 1e-19, 0.5e-6
    well = [GaussianWell(U0, w)]
    # the box reaches one width: without a reach the depth is a lower bound
    short = find_trap(well, MASS, ranges=(w, w, w), points=61)
    assert all(not m["bounded"] for m in short.modes) and short.depth["lower_bound"]
    assert short.depth["J"] == pytest.approx(U0 * (1 - math.exp(-0.5)), rel=1e-2)
    # with a reach of four widths the lines double twice, to where the potential is flat
    far = find_trap(well, MASS, ranges=(w, w, w), points=61, reach=(4 * w, 4 * w, 4 * w))
    assert all(m["bounded"] for m in far.modes) and not far.depth["lower_bound"]
    for m in far.modes:
        assert m["depth"] == pytest.approx(U0 * (1 - math.exp(-8)), rel=2e-3)


def test_the_way_out_between_two_axes_sets_the_depth():
    k, w0, c = [1e-6, 1.2e-6, 3e-6], 0.4e-6, 0.6
    bowl = Bowl(k, w0, c)
    t = find_trap([bowl], MASS, ranges=(1.5e-6, 1.5e-6, 1.5e-6), points=61)
    assert t.stable
    by = {m["name"]: m for m in t.modes}
    # the two lowest rims are along x and y; the way out between them is lower still
    assert t.depth["along"] == "between x and y"
    assert t.depth["J"] < min(m["depth"] for m in t.modes) * 0.99
    # the exact barrier along the diagonal: the potential's maximum on it
    s = np.linspace(0, 1.5e-6, 20001)
    diagonal = np.outer(s, [1, 1, 0]) / math.sqrt(2)
    assert t.depth["J"] == pytest.approx(bowl.potential(diagonal).max(), rel=2e-3)
    assert abs(abs(np.dot(t.depth["axis"], [1, 1, 0])) / math.sqrt(2) - 1) < 1e-9
    # each axis's own depth is its own rim
    for name, e in (("x", [1, 0, 0]), ("y", [0, 1, 0]), ("z", [0, 0, 1])):
        assert by[name]["depth"] == pytest.approx(bowl.potential(np.outer(s, e)).max(), rel=2e-3)


def test_a_symmetric_well_reports_an_axis():
    # no way out is lower between the axes: the depth stays along the lowest axis
    t = find_trap([GaussianWell(1e-19, 0.5e-6)], MASS, ranges=(2e-6, 2e-6, 2e-6), points=61)
    assert t.depth["along"] in ("x", "y", "z")


# --- through solve -------------------------------------------------------------------------


def test_the_result_says_where_the_depth_is_and_whether_it_is_a_lower_bound():
    r = solve(case("preset tweezer"))
    assert r["depth"]["along"] == "z" and r["depth"]["lower_bound"] is False
    assert all(m["depth_lower_bound"] is False for m in r["modes"])
    assert r["depth"]["J"] == min(m["depth"] for m in r["modes"])


def test_the_ws2_bottle_beam_is_shallower_between_its_axes():
    r = solve(case("preset ws2-bottle"))
    assert r["depth"]["along"] in ("between z and x", "between z and y")
    assert r["depth"]["J"] < 0.95 * min(m["depth"] for m in r["modes"])


def test_a_paul_trap_alone_is_deep_to_its_electrodes():
    # its depth lines end at the electrodes: the pseudopotential there is the depth, not a lower bound
    r = solve(case("preset paul-linear"))
    assert r["depth"]["lower_bound"] is False and not any(m["depth_lower_bound"] for m in r["modes"])


def levitated(power: float) -> dict:
    """A 1 um silica sphere held up by a weak NA 0.3 beam pointing up: the
    scattering force balances gravity above the focus, the further the
    weaker the beam."""
    return {"version": 1, "particle": {"radius": 0.5e-6, "material": "SiO2"}, "environment": {"pressure": 1e3},
            "trap": {"fields": [{"kind": "beam", "wavelength": 1.064e-6, "power": power,
                                 "focus": {"kind": "lens", "NA": 0.3}, "direction": [0, 0, 1]},
                                {"kind": "gravity", "g": [0, 0, -9.81]}]}}


def test_a_trap_several_rayleigh_ranges_from_the_focus_is_found():
    # before #121 the search reached 6 um along the beam whatever the optics: this one is at 10 um
    r = solve(levitated(1.07e-4))
    assert r["stable"]
    x, y, z = r["equilibrium"]
    assert abs(x) < 1e-12 and abs(y) < 1e-12 and 9.5e-6 < z < 10.5e-6
    assert all(m["frequency"] > 0 for m in r["modes"])


def test_the_reach_follows_the_optics():
    beam = levitated(1e-4)["trap"]["fields"][0]
    beam = {**beam, "position": [0, 0, 0], "mode": {"type": "lg", "indices": [0, 0]}}
    reach = optics_reach([beam], 1.0, 0.5e-6)
    theta = math.asin(0.3)
    w0 = 1.064e-6 / (math.pi * math.tan(theta))
    z_r = math.pi * w0**2 / 1.064e-6
    assert reach[2] == pytest.approx(4 * z_r + 0.5e-6, rel=1e-9)
    assert reach[0] == reach[1] == pytest.approx(3 * w0 + 0.5e-6, rel=1e-9)
    # a mirror's or a real lens's tight focus adds nothing
    assert not optics_reach([{**beam, "focus": {"kind": "parabolic_mirror"}}], 1.0, 0.5e-6).any()


def test_the_force_vanishes_at_the_far_trap():
    from levtrap.solve import _mass, build_fields, read_setup

    r = solve(levitated(1.07e-4))
    s, given, _ = read_setup(levitated(1.07e-4))
    light = build_fields(s, given, _mass(s["particle"]))
    F = total_force(light.fields, np.array([r["equilibrium"]]))[0]
    assert np.linalg.norm(F) < 1e-6 * _mass(s["particle"]) * 9.81


def test_tied_modes_keep_their_order_whatever_the_round_off():
    """x and y of a trap symmetric about the beam have the same depth; round-off,
    which differs between BLAS kernels, must not pick which one the depth's
    diagonal is named after (the WS2 bottle beam named "between z and y" on one
    CI runner and "between z and x" on another)."""
    from levtrap.solver import _two_lowest

    D = 2.1227642314015187e-17
    for dy in (-1e-16 * D, 0.0, 1e-16 * D, -1e-12 * D):
        modes = [dict(name="x", depth=D), dict(name="y", depth=D + dy), dict(name="z", depth=D / 6)]
        first, second = _two_lowest(modes)
        assert (first["name"], second["name"]) == ("z", "x")
    modes = [dict(name="x", depth=D), dict(name="y", depth=D * (1 - 1e-6)), dict(name="z", depth=D / 6)]
    assert [m["name"] for m in _two_lowest(modes)] == ["z", "y"]
