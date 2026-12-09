"""A particle in a liquid (#144): Stokes drag, the overdamped motion and what a tweezer is read by."""

import math

import pytest

from levtrap.derived import KB
from levtrap.rates import liquid_viscosity
from levtrap.setup import SetupError, parse
from levtrap.solve import UnsupportedSetup, solve


def _water(radius=0.2e-6, **env):
    return {"version": 1, "particle": {"radius": radius, "material": "Polystyrene"},
            "environment": {"temperature": 293.15, "liquid": "water", **env},
            "trap": {"fields": [{"kind": "beam", "wavelength": 1.064e-6, "power": 0.1,
                                 "focus": {"kind": "lens", "NA": 1.2}}]}}


@pytest.fixture(scope="module")
def bead():
    return solve(_water())


def test_water_viscosity():
    """Vogel's equation against the tabulated viscosity of water (IAPWS 2008: 1.0016 mPa s at 20 C,
    0.8900 at 25 C, 0.5465 at 50 C, 0.2822 at 100 C)."""
    for t_c, eta in [(20, 1.0016e-3), (25, 0.8900e-3), (50, 0.5465e-3), (100, 0.2822e-3)]:
        assert liquid_viscosity("water", 273.15 + t_c) == pytest.approx(eta, rel=0.025)
    assert liquid_viscosity("water", 300.0, viscosity=2e-3) == 2e-3


def test_the_setup_of_a_liquid():
    env = parse(_water())["environment"]
    assert env["liquid"] == "water" and env["medium_index"] == 1.33 and env["viscosity"] is None
    # the index given wins
    assert parse(_water(medium_index=1.326))["environment"]["medium_index"] == 1.326
    with pytest.raises(SetupError, match="viscosity"):
        parse(_water(liquid="other", medium_index=1.47))
    other = parse(_water(liquid="other", medium_index=1.47, viscosity=1.4))["environment"]
    assert other["viscosity"] == 1.4
    with pytest.raises(SetupError, match="liquid"):
        parse({**_water(), "environment": {"viscosity": 1e-3, "medium_index": 1.33}})
    with pytest.raises(SetupError, match="above 1"):
        parse(_water(medium_index=1))
    with pytest.raises(SetupError):
        parse(_water(liquid="honey"))
    # a gas setup is as before
    assert "liquid" not in parse({**_water(), "environment": {"medium_index": 1.33}})["environment"]


def test_the_liquid_block_reads_like_a_tweezer(bead):
    """kappa, f_c = kappa / (2 pi 6 pi eta R), <x^2> = k_B T / kappa; overdamped."""
    assert bead["stable"]
    block = bead["liquid"]
    eta = liquid_viscosity("water", 293.15)
    drag = 6 * math.pi * eta * 0.2e-6
    assert block["viscosity"] == pytest.approx(eta) and block["drag"] == pytest.approx(drag)
    assert block["damping"] == pytest.approx(drag / bead["particle"]["mass"])
    for mode, m in zip(bead["modes"], block["modes"], strict=True):
        k = mode["stiffness"]
        assert m["stiffness"] == k and m["stiffness_pN_per_nm"] == pytest.approx(k * 1e3)
        assert m["corner_frequency"] == pytest.approx(k / (2 * math.pi * drag))
        assert m["variance"] == pytest.approx(KB * 293.15 / k) and m["rms"] == pytest.approx(math.sqrt(m["variance"]))
        assert m["quality"] < 0.5, "a bead in water does not oscillate"
    assert any(mod["quantity"] == "liquid" and mod["model"] == "stokes" for mod in bead["models"])


def test_no_gas_number_in_a_liquid(bead):
    """Gas damping and heating, recoil occupation, Γ/Ω and the pressure to stop a spiral have no meaning here."""
    assert bead["rates"] is None and "recoil_ratio" not in bead
    assert bead["dynamics"]["pressure_threshold"] is None
    assert bead["dynamics"]["gas_damping"] == pytest.approx(bead["liquid"]["damping"])
    assert not any(m["quantity"] in ("gas_damping", "recoil_heating") for m in bead["models"])
    assert any("overdamped" in w and "kHz" in w or "overdamped" in w and " Hz" in w for w in bead["warnings"])
    assert not any("dilute" in w for w in bead["warnings"])


def test_an_index_without_a_liquid_is_warned():
    s = _water()
    s["environment"] = {"medium_index": 1.33}
    r = solve(s)
    assert r["rates"] is not None and "liquid" not in r
    assert any("no liquid is set" in w for w in r["warnings"])


def test_a_paul_trap_in_a_liquid_is_not_computed():
    s = _water()
    s["trap"]["fields"] = [{"kind": "paul", "geometry": "linear", "rf_voltage": 300, "rf_frequency": 5000,
                            "dc_voltage": 0, "endcap_voltage": 5, "r0": 1e-3, "z0": 2e-3}]
    s["particle"]["charge"] = 30
    with pytest.raises(UnsupportedSetup, match="liquid"):
        solve(s)
