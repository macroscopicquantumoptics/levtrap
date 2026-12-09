"""The tutorials' numbers (docs/tutorials): each page quotes what its script prints.

If a change to the engine moves one of these, update the page and this test together.
"""

import importlib.util
from pathlib import Path

import pytest

from levtrap.solve import solve

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


def _load(name):
    spec = importlib.util.spec_from_file_location(name, EXAMPLES / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_dark_trap_tutorial_at_298_nm():
    """docs/tutorials/dark-trap.md: the paper's headline numbers (arXiv:2607.09896, Figs. 2-3)."""
    t = _load("tutorial_dark_trap")
    r = solve(t.dark_trap(298e-9))
    assert r["stable"]
    h = t.headline(r)
    # the paper, read from its figures (tolerance: the reading)
    assert h["z_eq"] == pytest.approx(0.047, abs=0.01)
    assert h["f_z"] / 1e3 == pytest.approx(16, rel=0.05)
    assert h["ratio_paper"] == pytest.approx(0.025, rel=0.1)
    # the page's own numbers
    assert h["z_eq"] == pytest.approx(0.054, abs=0.001)
    assert h["f_z"] / 1e3 == pytest.approx(15.8, abs=0.1)
    assert h["ratio_paper"] == pytest.approx(0.0260, abs=0.0005)
    assert h["ratio_physical"] == pytest.approx(0.104, abs=0.002)
    assert h["ratio_physical"] == pytest.approx(4 * h["ratio_paper"], rel=0.05)
    # "What the app adds": the curl makes it spiral out in vacuum, and the app's recoil counts more photons
    assert r["dynamics"]["unstable"]
    assert t.spirals_below(r) == pytest.approx(12.2, abs=0.1)
    assert h["ratio_app"] == pytest.approx(0.494, abs=0.002)
    parts = h["app_parts"]
    assert parts["scattered"] == pytest.approx(0.092, abs=0.002)
    assert parts["incident"] == pytest.approx(0.286, abs=0.002)
    assert parts["cross"] == pytest.approx(0.116, abs=0.002)
    assert sum(parts.values()) == pytest.approx(h["ratio_app"], rel=1e-9)
    # the app shows Gamma / Omega for x and y as well (the page quotes 0.277)
    x = next(m for m in r["rates"]["modes"] if m["name"] == "x")
    f_x = next(m["frequency"] for m in r["modes"] if m["name"] == "x")
    assert x["recoil_heating"] / (2 * 3.141592653589793 * f_x) == pytest.approx(0.277, abs=0.002)


def test_dark_trap_against_silica_tweezer():
    """docs/tutorials/dark-trap.md, "Against a silica tweezer": Magrini et al., Nature 595, 373 (2021).

    Their measured Gamma_ba / Omega_z = 18.8 / 104 = 0.18 lies inside levtrap's full recoil for their
    trap (ideal lens to filling 0.6). With every photon counted the WS2 dark trap is above every
    silica value; by the paper's formula the two are about equal.
    """
    t = _load("tutorial_dark_trap")
    ws2 = t.recoil_z(solve(t.dark_trap(298e-9)), t.WAVELENGTH)
    ideal = t.recoil_z(solve(t.silica_tweezer()), 1.064e-6)
    filled = t.recoil_z(solve(t.silica_tweezer(0.6)), 1.064e-6)
    # the page's own numbers
    assert ideal["f_z"] / 1e3 == pytest.approx(191.4, abs=0.5)
    assert filled["f_z"] / 1e3 == pytest.approx(109.0, abs=0.5)
    assert ideal["formula"] == pytest.approx(0.066, abs=0.001)
    assert filled["formula"] == pytest.approx(0.119, abs=0.001)
    assert ideal["app"] == pytest.approx(0.141, abs=0.001)
    assert filled["app"] == pytest.approx(0.314, abs=0.002)
    # the measurement lies inside the full model's range; the formula stays below it
    assert ideal["app"] < t.MAGRINI_GAMMA_OVER_OMEGA_Z < filled["app"]
    assert filled["formula"] < t.MAGRINI_GAMMA_OVER_OMEGA_Z
    # with every photon counted the dark trap is above the silica tweezer; by the formula, about equal
    assert ws2["app"] > filled["app"]
    assert ideal["formula"] < ws2["formula"] < filled["formula"]
    assert ws2["app"] / t.MAGRINI_GAMMA_OVER_OMEGA_Z == pytest.approx(2.7, abs=0.05)
    # Gamma / Omega depends on neither the power nor the density
    s = t.silica_tweezer()
    s["trap"]["fields"][0]["power"] = 0.15
    s["particle"]["density"] = 1850.0
    assert t.recoil_z(solve(s), 1.064e-6)["app"] == pytest.approx(ideal["app"], rel=1e-6)


def test_cavity_tutorial_defaults():
    """docs/tutorials/cavity-cooling.md: the app's default tweezer with its default cavity."""
    t = _load("tutorial_cavity_cooling")
    r = solve(t.tweezer_with_cavity())
    assert r["stable"]
    c = r["cavity"]
    assert c["linewidth"] / 1e3 == pytest.approx(192, abs=1)
    y = {m["name"]: m for m in c["modes"]}["y"]
    assert y["frequency"] / 1e3 == pytest.approx(176.8, abs=0.5)
    assert y["coupling"] / 1e3 == pytest.approx(143.6, abs=1)
    assert y["cooling_rate"] == pytest.approx(7.79e5, rel=0.01)
    assert y["occupation"] == pytest.approx(0.422, abs=0.005)
    assert y["occupation_min"] == pytest.approx(0.127, abs=0.002)
    # only the motion along the cavity couples
    for name in ("x", "z"):
        assert abs({m["name"]: m for m in c["modes"]}[name]["cooling_rate"]) < 1


def test_cavity_tutorial_blue_detuning_heats():
    t = _load("tutorial_cavity_cooling")
    y = solve(t.tweezer_with_cavity(detuning=315e3))["cavity"]["modes"][1]
    assert y["cooling_rate"] < 0
    assert y["occupation"] is None


def test_cavity_tutorial_against_delic_2020():
    """docs/tutorials/cavity-cooling.md, "Against the paper": Delic et al., Science 367, 892 (2020) and its SM.

    With the power set so that f_x is the measured 305 kHz: recoil 4.3 +- 1 kHz (inferred), gas
    16.1 +- 1.2 kHz at "about 1e-6 mbar", cavity-limited occupation (kappa / 4 Omega_x)^2 = 0.025.
    The final occupation (0.43 measured) is not asserted against the paper: levtrap gives about half (the page says so).
    """
    t = _load("tutorial_cavity_cooling")
    r = solve(t.delic())
    f = {m["name"]: m["frequency"] for m in r["modes"]}
    assert f["x"] / 1e3 == pytest.approx(305, abs=2)
    heat = {m["name"]: m for m in r["rates"]["modes"]}["x"]
    two_pi = 2 * 3.141592653589793
    assert heat["recoil_heating"] / two_pi / 1e3 == pytest.approx(4.3, abs=1.0)
    assert heat["gas_heating"] / two_pi / 1e3 == pytest.approx(16.1, rel=0.2)
    x = r["cavity"]["modes"][0]
    assert x["occupation_min"] == pytest.approx(0.025, rel=0.1)
    # the page's own numbers
    assert x["occupation"] == pytest.approx(0.23, abs=0.01)
    assert heat["gas_heating"] / two_pi / 1e3 == pytest.approx(18.4, abs=0.2)
