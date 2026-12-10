"""A particle in a liquid (#144): Stokes drag, the overdamped motion and what a tweezer is read by."""

import math

import pytest

from levtrap.derived import KB
from levtrap.rates import iapws_viscosity, liquid_density, liquid_viscosity, water_density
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


def test_iapws_viscosity_reproduces_the_standards_check_values():
    """IAPWS R12-08, Table 4: eta [uPa s] at (T [K], rho [kg/m^3]), to the printed digits."""
    for T, rho, eta in [(298.15, 998, 889.735100), (298.15, 1200, 1437.649467), (373.15, 1000, 307.883622),
                        (433.15, 1, 14.538324), (433.15, 1000, 217.685358), (873.15, 1, 32.619287),
                        (873.15, 100, 35.802262), (873.15, 600, 77.430195), (1173.15, 1, 44.217245),
                        (1173.15, 100, 47.640433), (1173.15, 400, 64.154608)]:
        assert iapws_viscosity(T, rho) * 1e6 == pytest.approx(eta, abs=6e-7)


def test_water_viscosity():
    """Water at 1 atm (IAPWS 2008 at Kell's density) against the tabulated viscosity: 1.0016 mPa s
    at 20 C, 0.8900 at 25 C, 0.5465 at 50 C, and 0.2817 for saturated water at 100 C."""
    for t_c, eta in [(20, 1.0016e-3), (25, 0.8900e-3), (50, 0.5465e-3), (100, 0.2817e-3)]:
        assert liquid_viscosity("water", 273.15 + t_c) == pytest.approx(eta, rel=1e-3)
    assert water_density(298.15) == pytest.approx(997.05, abs=0.01)  # Kell 1975
    assert liquid_viscosity("water", 300.0, viscosity=2e-3) == 2e-3


def test_glycerol():
    """Pure glycerol: 1.412 Pa s at 20 C (Segur & Oberstar 1951, the data Cheng 2008 fits),
    1261 kg/m^3 at 20 C (Volk & Kaehler 2018); index 1.47. Cheng's fit falls with temperature."""
    assert liquid_viscosity("glycerol", 293.15) == pytest.approx(1.412, rel=0.01)
    assert liquid_viscosity("glycerol", 303.15) < liquid_viscosity("glycerol", 293.15) / 2
    assert liquid_density("glycerol", 293.15) == pytest.approx(1261, abs=1)
    env = parse(_water(liquid="glycerol"))["environment"]
    assert env["liquid"] == "glycerol" and env["medium_index"] == 1.47
    r = solve(_water(liquid="glycerol"))
    water = solve(_water())
    # about 1400 times water's drag: the corner frequency kappa / (2 pi 6 pi eta R) falls by orders of magnitude
    assert r["liquid"]["viscosity"] / water["liquid"]["viscosity"] == pytest.approx(1410, rel=0.01)
    drag = 6 * math.pi * r["liquid"]["viscosity"] * 0.2e-6
    for g, w in zip(r["liquid"]["modes"], water["liquid"]["modes"], strict=True):
        assert g["corner_frequency"] == pytest.approx(g["stiffness"] / (2 * math.pi * drag), rel=1e-12)
        assert g["corner_frequency"] < w["corner_frequency"] / 100


def _with_gravity(setup):
    setup["trap"]["fields"].append({"kind": "gravity"})
    return setup


def test_gravity_in_a_liquid_pulls_on_the_buoyant_mass():
    """Archimedes: polystyrene (1050 kg/m^3) in water (998 kg/m^3) weighs about 5 % of its mass's
    weight; the gravity share of the force at the equilibrium says so."""
    r = solve(_with_gravity(_water(radius=0.5e-6)))
    rho_p, rho_l = r["particle"]["density"], r["liquid"]["density"]
    assert rho_l == pytest.approx(998.2, abs=0.1)  # water at 20 C
    weight = next(b for b in r["breakdown"] if b["kind"] == "gravity")["force"]
    m = r["particle"]["mass"]
    assert math.hypot(*weight) == pytest.approx(m * 9.81 * (1 - rho_l / rho_p), rel=1e-9)
    assert any("buoyant mass" in n for x in r["models"] if x["quantity"] == "liquid" for n in x["notes"])
    # a liquid denser than the sphere lifts it: the force points up
    up = solve(_with_gravity(_water(radius=0.5e-6, liquid="other", viscosity=1e-3, medium_index=1.33,
                                    liquid_density=1100)))
    assert next(b for b in up["breakdown"] if b["kind"] == "gravity")["force"][1] > 0


def test_liquid_density_needs_a_liquid():
    bad = _water()
    bad["environment"] = {"liquid_density": 1000}
    with pytest.raises(SetupError, match="liquid_density"):
        parse(bad)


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
