"""The particle's temperature from the light it absorbs (levtrap.thermal, #160).

Checked against the limits the model is built from: free-molecular
conduction (kinetic theory, linear in p), continuum conduction (4 pi R
kappa), a black body alone, and the steady balance itself; then the trend
the issue asks for (hotter as the pressure falls, as Millen et al. 2014
measured), the warning, the k-upper-bound variant and the liquid's rise.
"""

import copy
import math

import pytest

from levtrap.rates import AMU, KB
from levtrap.setup import DEFAULT_SETUP
from levtrap.solve import solve
from levtrap.thermal import SIGMA, gas_conductance, liquid_heating, steady_temperature, thermal_block

R, T0 = 100e-9, 300.0


def test_free_molecular_conductance_is_kinetic_theory():
    """Flux p / sqrt(2 pi m k T) on 4 pi R^2, each molecule carrying (gamma + 1) / (2 (gamma - 1)) k_B per
    kelvin: 3 k_B for a diatomic gas, 2 k_B for a monatomic one."""
    for gas, per_kelvin, molar in (("N2", 3.0, 28.0134), ("He", 2.0, 4.002602)):
        m = molar * AMU
        p = 1e-2
        expected = 4 * math.pi * R**2 * p / math.sqrt(2 * math.pi * m * KB * T0) * per_kelvin * KB
        assert gas_conductance(p, R, gas, T0)["free_molecular"] == pytest.approx(expected, rel=1e-3)


def test_the_gas_joins_its_two_limits():
    lo = gas_conductance(1e-3, R, "N2", T0)
    assert lo["total"] == pytest.approx(lo["free_molecular"], rel=1e-6)
    hi = gas_conductance(1e9, R, "N2", T0)
    assert hi["total"] == pytest.approx(4 * math.pi * R * 0.026, rel=1e-3)
    assert gas_conductance(0.0, R, "N2", T0)["total"] == 0.0


def test_radiation_alone_is_a_black_body():
    P = 1e-9
    T = steady_temperature(P, R, 0.0, "N2", T0)
    assert SIGMA * 4 * math.pi * R**2 * (T**4 - T0**4) == pytest.approx(P, rel=1e-9)


def test_the_balance_holds_and_a_lossless_particle_stays_at_the_gas_temperature():
    P, p = 3e-10, 1.0
    T = steady_temperature(P, R, p, "N2", T0)
    G = gas_conductance(p, R, "N2", T0)["total"]
    assert G * (T - T0) + SIGMA * 4 * math.pi * R**2 * (T**4 - T0**4) == pytest.approx(P, rel=1e-9)
    assert steady_temperature(0.0, R, p, "N2", T0) == T0


def test_hotter_as_the_pressure_falls_until_radiation_takes_over():
    """The trend of Millen et al., Nat. Nanotechnol. 9, 425 (2014), Fig. 2: the internal temperature rises
    as the pressure falls; in high vacuum radiation alone sets it."""
    P = 1e-8
    ps = [1e5, 1e3, 1e1, 1e-1, 1e-3, 1e-5, 1e-7]
    Ts = [steady_temperature(P, R, p, "N2", T0) for p in ps]
    assert Ts == sorted(Ts)
    assert Ts[-1] == pytest.approx(steady_temperature(P, R, 0.0, "N2", T0), rel=1e-3)
    # in the free-molecular regime, below radiation, the rise goes as 1 / p
    def rise(p):
        return steady_temperature(1e-15, R, p, "N2", T0, emissivity=0.0) - T0

    assert rise(1e-3) / rise(1e-2) == pytest.approx(10, rel=1e-6)


def test_the_block_reports_a_limit_and_the_k_upper_bound():
    env = dict(temperature=T0, pressure=1e-5, gas="N2")
    block, model = thermal_block(4e-8, 150e-9, env, "Polystyrene", k_upper_bound=True)
    assert block["bound"] == "lower" and model["validity"] == "approximate"
    assert block["limit"]["temperature"] == 373.0 and block["limit"]["exceeds"]
    assert block["limit"]["below_pressure"] >= 1e-5
    assert T0 < block["k_over_10"] < block["temperature"]
    assert len(block["curve"]) == 25
    none, _ = thermal_block(4e-8, 150e-9, env, "WS2")
    assert "limit" not in none and "k_over_10" not in none


def test_solve_reports_it_and_warns_in_words():
    s = copy.deepcopy(DEFAULT_SETUP)
    s["particle"] = {"radius": 150e-9, "material": "Polystyrene"}
    s["trap"]["fields"][0]["wavelength"] = 1064e-9
    s["environment"]["pressure"] = 1e-5
    r = solve(s)
    assert r["thermal"]["temperature"] > 373
    assert any("softens" in w and "at least" in w for w in r["warnings"])
    assert any(m["quantity"] == "thermal" for m in r["models"])
    # the default silica tweezer barely warms
    r = solve(DEFAULT_SETUP)
    assert r["thermal"]["rise"] < 1e-3 and not any("heats the particle" in w for w in r["warnings"])


def test_the_tmd_k_is_an_upper_bound_unless_typed_over():
    s = copy.deepcopy(DEFAULT_SETUP)
    s["particle"] = {"radius": 298e-9, "material": "WS2"}
    s["trap"]["fields"][0]["wavelength"] = 1550e-9
    assert "k_over_10" in solve(s)["thermal"]
    s["particle"]["k"] = 1e-6
    assert "k_over_10" not in solve(s)["thermal"]


def test_a_bead_in_water_warms_by_p_over_4_pi_r_kappa():
    h = liquid_heating(1e-6, 1e-6, "water")
    assert h["rise"] == pytest.approx(1e-6 / (4 * math.pi * 1e-6 * 0.61))
