"""A linear Paul trap's radial geometry factor from its rods (levtrap.fields.rods).

Checked against what is known independently of the solve: the closed form of
thin rods (each rod a line charge), the ratio a / r0 = 1.148 at which round rods
best match hyperbolic electrodes (eta about 1, Denison 1971), and its own
convergence; and through the setup and solve, q scaling with eta.
"""

import math

import pytest

from levtrap.fields.paul import PaulField
from levtrap.fields.rods import MAX_ROD_RATIO, _converged, rod_factor
from levtrap.setup import SetupError, parse
from levtrap.solve import solve
from test_paul import LINEAR, MASS, Q, R0, setup


def thin_rods(rho: float) -> float:
    """Four line charges at r0 + a, each rod's surface (radius a) at +-V/2:
    eta = 2 / ((1 + rho)^2 ln((1 + rho) / rho)), rho = a / r0, to O(rho^2)."""
    return 2 / ((1 + rho) ** 2 * math.log((1 + rho) / rho))


@pytest.mark.parametrize("rho", [1e-3, 3e-3, 1e-2, 3e-2])
def test_thin_rods_are_the_line_charge_closed_form(rho):
    """The difference is the rods' own polarisation, of order rho^2."""
    assert rod_factor(rho, 1.0) / thin_rods(rho) - 1 == pytest.approx(0, abs=1.5 * rho**2)


def test_rods_of_1_148_r0_match_hyperbolic_electrodes():
    """Denison, J. Vac. Sci. Technol. 8, 266 (1971): a / r0 = 1.148 best matches the
    hyperbolic trap, whose eta is 1."""
    assert rod_factor(1.148e-3, 1e-3) == pytest.approx(1.0, abs=0.005)


def test_thin_rods_of_a_real_trap():
    """0.5 mm rods with r0 = 1.52 mm: eta 0.771, so eta = 1 overstates q by 30 %."""
    assert rod_factor(0.25e-3, 1.52e-3) == pytest.approx(0.7706, abs=1e-4)


@pytest.mark.parametrize("rho", [1e-3, 0.164, 0.5, 1.148, 1.5, MAX_ROD_RATIO])
def test_the_solve_is_converged(rho):
    assert _converged(rho) < 1e-12


def test_eta_grows_with_the_rods_and_depends_on_their_ratio_alone():
    etas = [rod_factor(r, 1.0) for r in (0.05, 0.1, 0.3, 0.6, 1.0, 1.5, 2.0)]
    assert etas == sorted(etas)
    assert rod_factor(0.5e-3, 2e-3) == pytest.approx(rod_factor(0.25, 1.0), rel=1e-12)


def test_the_setup_takes_a_rod_radius_for_a_linear_trap_only():
    f = parse(setup({**LINEAR, "rod_radius": 0.3e-3}))["trap"]["fields"][0]
    assert f["rod_radius"] == 0.3e-3
    assert parse(setup(LINEAR))["trap"]["fields"][0]["rod_radius"] is None
    for bad, says in [({**LINEAR, "rod_radius": 0.0}, "rod_radius"),
                      ({**LINEAR, "rod_radius": 2.5 * R0}, "at most 2 r0"),
                      ({**LINEAR, "geometry": "ring", "rod_radius": 0.3e-3}, "linear trap")]:
        with pytest.raises(SetupError) as err:
            parse(setup(bad))
        assert err.value.path.endswith("rod_radius") and says in str(err.value)


def test_the_rods_set_q_and_replace_the_radial_factor():
    """q goes as eta: the rods' eta replaces geometry_factors.radial, whatever it says."""
    plain = PaulField(parse(setup(LINEAR))["trap"]["fields"][0], Q, MASS)
    rods = PaulField(parse(setup({**LINEAR, "rod_radius": 0.164 * R0,
                                  "geometry_factors": {"radial": 3.0, "axial": 0.3}}))["trap"]["fields"][0], Q, MASS)
    eta = rod_factor(0.164 * R0, R0)
    assert rods.radial_source == "rods" and rods.radial_factor == pytest.approx(eta)
    assert rods.q[0] == pytest.approx(eta * plain.q[0]) and rods.q[1] == pytest.approx(eta * plain.q[1])
    assert rods.a[2] == pytest.approx(plain.a[2])  # the end caps' well is the axial factor's
    assert plain.radial_source == "input" and plain.radial_factor == 1.0


def test_solve_reports_the_factor_and_where_it_came_from():
    r = solve(setup({**LINEAR, "rod_radius": 0.164 * R0}))
    assert r["paul"]["radial_factor"] == {"value": pytest.approx(rod_factor(0.164 * R0, R0)), "source": "rods"}
    assert solve(setup(LINEAR))["paul"]["radial_factor"] == {"value": 1.0, "source": "input"}


def test_an_entered_radial_factor_the_rods_replace_is_warned_about():
    ignored = "trap.fields[0].geometry_factors.radial: ignored, since rod_radius is set"
    rods = {**LINEAR, "rod_radius": 0.164 * R0}
    warned = solve(setup({**rods, "geometry_factors": {"radial": 0.8, "axial": 0.3}}))["warnings"]
    assert any(w.startswith(ignored) for w in warned)
    # the default, 1, is no entry to ignore; nor is a factor without rods
    assert not any(w.startswith(ignored) for w in solve(setup(rods))["warnings"])
    assert not any("ignored, since rod_radius" in w for w in solve(setup({**LINEAR, "geometry_factors": {"radial": 0.8, "axial": 0.3}}))["warnings"])
