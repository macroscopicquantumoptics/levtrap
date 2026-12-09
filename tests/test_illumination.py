"""Dark or bright trap, and the recoil ratio Gamma/Omega three ways (#139).

The Result's ``illumination`` says how bright the light is where the particle
rests, next to the light's peak in the box the trap is searched in; below
10 % the trap is dark. Each mode's rates carry Gamma/Omega: levtrap's own
recoil (``recoil_ratio``) and the dipole formula of arXiv:2607.09896 with the
physical scattered power (``recoil_ratio_dipole``) and the paper's
(``recoil_ratio_paper``: ED, MD, EQ and MQ without the factor 4).
"""

import math
import pathlib
import sys

import numpy as np
import pytest

from levtrap.derived import recoil_ratio
from levtrap.solve import DARK_THRESHOLD, light_peak, paper_scattered_power, solve

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "examples"))
from tutorial_dark_trap import WAVELENGTH, dark_trap  # noqa: E402

TWEEZER = {"version": 1, "particle": {"radius": 1e-7, "material": "SiO2"},
           "trap": {"fields": [{"kind": "beam", "wavelength": 1.064e-6, "power": 0.2,
                                "focus": {"kind": "lens", "NA": 0.8}}]}}


@pytest.fixture(scope="module")
def ws2():
    return solve(dark_trap(298e-9))


def mode(r, name):
    return next(m for m in r["rates"]["modes"] if m["name"] == name)


def test_the_ws2_dark_trap_is_dark_and_its_recoil_ratio_is_the_papers(ws2):
    ill = ws2["illumination"]
    assert ill["verdict"] == "dark"
    assert ill["threshold"] == DARK_THRESHOLD == 0.1
    # the particle sits where the light is about 1.4 % of its peak
    assert 0.005 < ill["fraction"] < 0.03
    assert ill["fraction"] == pytest.approx(ill["intensity"] / ill["peak"])
    # Fig. 3 of arXiv:2607.09896: Gamma / Omega_z = 0.025 (levtrap 0.026, docs/tutorials/dark-trap.md)
    z = mode(ws2, "z")
    assert z["recoil_ratio_paper"] == pytest.approx(0.0260, abs=5e-4)
    # the physical scattered power is about four times the paper's
    assert z["recoil_ratio_dipole"] == pytest.approx(0.104, abs=2e-3)


def test_the_recoil_ratios_are_the_formula_and_levtraps_own_recoil(ws2):
    mass = ws2["particle"]["mass"]
    P_paper = paper_scattered_power(ws2["optical"]["P_sca_multipoles"])
    assert P_paper == pytest.approx(sum(ws2["optical"]["P_sca_multipoles"][k] for k in ("ED", "MD", "EQ", "MQ")) / 4)
    for m in ws2["modes"]:
        r = mode(ws2, m["name"])
        Omega = 2 * math.pi * m["frequency"]
        assert r["recoil_ratio"] == pytest.approx(r["recoil_heating"] / Omega, rel=1e-12)
        assert r["recoil_ratio_dipole"] == pytest.approx(recoil_ratio(ws2["optical"]["P_sca"], WAVELENGTH, mass, Omega),
                                                         rel=1e-12)
        assert r["recoil_ratio_paper"] == pytest.approx(recoil_ratio(P_paper, WAVELENGTH, mass, Omega), rel=1e-12)
    # in the dark focus levtrap's own recoil (with the beam photons) is several times the dipole formula's
    assert mode(ws2, "z")["recoil_ratio"] > 3 * mode(ws2, "z")["recoil_ratio_dipole"]


def test_a_single_gaussian_tweezer_is_bright():
    r = solve(TWEEZER)
    ill = r["illumination"]
    assert ill["verdict"] == "bright"
    assert ill["fraction"] > 0.9
    # its peak is the focus
    assert np.allclose(ill["peak_at"], 0, atol=5e-9)
    for m in r["rates"]["modes"]:
        assert m["recoil_ratio"] > 0 and m["recoil_ratio_dipole"] > 0 and m["recoil_ratio_paper"] > 0


def test_a_paul_trap_alone_has_no_light_to_be_dark_or_bright_in():
    import json
    fixture = pathlib.Path(__file__).parent / "fixtures" / "solve_regression.json"
    case = next(c for c in json.loads(fixture.read_text())["cases"] if c["name"] == "preset paul-linear")
    assert solve(case["setup"])["illumination"] is None


def test_the_peak_is_searched_inside_the_box():
    """A dark focus is brighter farther along the beams; the peak stays in the searched box."""
    from levtrap import solve as S
    s, given, _ = S.read_setup(dark_trap(298e-9))
    light = S.build_fields(s, given, S._mass(s["particle"]))
    centre, ranges = S.scan_box(light.beams)
    peak, where = light_peak(light.optical, centre, ranges)
    assert np.all(np.abs(where - centre) <= ranges * (1 + 1e-12))
    assert peak > 0
