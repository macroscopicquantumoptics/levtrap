"""Dark or bright trap, and the recoil ratio Gamma/Omega (#139)."""

import sys
from pathlib import Path

import pytest

from levtrap.setup import DEFAULT_SETUP
from levtrap.solve import DARK_FRACTION, solve

sys.path.insert(0, str(Path(__file__).parent.parent / "examples"))
from tutorial_dark_trap import dark_trap  # noqa: E402


@pytest.fixture(scope="module")
def ws2():
    return solve(dark_trap(298e-9))


@pytest.fixture(scope="module")
def tweezer():
    return solve(DEFAULT_SETUP)


def test_the_bottle_beam_is_dark(ws2):
    light = ws2["light"]
    assert light["dark"] and light["fraction"] < DARK_FRACTION
    assert light["fraction"] == pytest.approx(light["intensity"] / light["peak"])
    assert 0.005 < light["fraction"] < 0.03  # 1.3 % of the peak


def test_the_tweezer_is_bright(tweezer):
    assert not tweezer["light"]["dark"] and tweezer["light"]["fraction"] > 0.9


def test_recoil_ratio_in_the_papers_convention(ws2):
    """arXiv:2607.09896's headline number at R = 298 nm: Gamma/Omega_z = 0.026 (Fig. 3 reads 0.025); the
    physical P_sca is 4 times theirs, and levtrap's own recoil (beyond the dipole) larger again."""
    z = next(m for m in ws2["recoil_ratio"]["modes"] if m["name"] == "z")
    assert z["paper"] == pytest.approx(0.026, abs=5e-4)
    assert z["physical"] == pytest.approx(4 * z["paper"], rel=0.05)
    assert z["levtrap"] > z["physical"]


def test_recoil_ratio_is_the_rates_recoil_over_omega(tweezer):
    import math
    for m, r, rate in zip(tweezer["modes"], tweezer["recoil_ratio"]["modes"], tweezer["rates"]["modes"], strict=True):
        assert r["name"] == m["name"] == rate["name"]
        assert r["levtrap"] == pytest.approx(rate["recoil_heating"] / (2 * math.pi * m["frequency"]))


def test_no_light_no_block():
    s = dict(version=1, particle=dict(radius=5e-6, n=1.45, density=2200, charge=1e4),
             trap=dict(fields=[dict(kind="paul", geometry="ring", rf_voltage=50.0, rf_frequency=500.0,
                                    r0=1e-3, z0=1e-3 / 2**0.5)]))
    r = solve(s)
    assert "light" not in r and "recoil_ratio" not in r


def test_two_traps_at_one_radius():
    """#138's case: the WS2 counter-propagating preset at R = 286 nm has two stable traps. Followed from
    R = 300 nm (where the trap is dark, at the focus) the sweep stays at the focus; a fresh search lands
    on a bright fringe about 2 um away. The app's Sweep runs both and says so where they differ."""
    import copy
    import json

    cases = json.loads((Path(__file__).parent / "fixtures" / "solve_regression.json").read_text())["cases"]
    setup = copy.deepcopy(next(c["setup"] for c in cases if c["name"] == "preset ws2-counter-bottle"))
    setup["particle"]["radius"] = 286e-9
    followed = solve(setup, start=[0.0, 0.0, 0.0])
    fresh = solve(setup)
    assert followed["stable"] and fresh["stable"] and not followed["followed"]["jumped"]
    assert abs(followed["equilibrium"][2]) < 1e-12
    assert 1.5e-6 < abs(fresh["equilibrium"][2]) < 3e-6
    # the bright fringe scatters about a hundred times more
    assert fresh["optical"]["P_sca"] > 50 * followed["optical"]["P_sca"]
    # both lie below the brightest light on the planes; the fringe nearer to it
    assert fresh["light"]["fraction"] > followed["light"]["fraction"]
