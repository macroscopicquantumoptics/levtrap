"""The cavity field: coherent scattering of a tweezer into a cavity (#120)."""

import copy
import math

import numpy as np
import pytest

from levtrap.fields.cavity import HBAR
from levtrap.setup import SetupError, parse, unknown_keys
from levtrap.solve import build_fields, read_setup, solve

#: a tweezer driving a cavity across it, the particle at a node (after Delić et al., Science 367, 892 (2020))
SETUP = {
    "particle": {"radius": 71.5e-9, "material": "SiO2"},
    "environment": {"pressure": 1e-6, "temperature": 300, "gas": "N2", "medium_index": 1},
    "trap": {"fields": [
        {"kind": "beam", "id": "tweezer", "wavelength": 1064e-9, "power": 0.4,
         "focus": {"kind": "lens", "NA": 0.8}, "polarisation": "y"},
        {"kind": "cavity", "driven_by": "tweezer", "direction": [1, 0, 0], "length": 1.07e-2,
         "waist": 41.1e-6, "finesse": 73000, "detuning": -315e3},
    ]},
}


def with_cavity(**kw) -> dict:
    s = copy.deepcopy(SETUP)
    s["trap"]["fields"][1].update(kw)
    for k, v in kw.items():
        if v is None:
            del s["trap"]["fields"][1][k]
    return s


def light_of(s):
    s, given, _ = read_setup(s)
    from levtrap.solve import _mass
    mass = _mass(s["particle"])
    return build_fields(s, given, mass), mass


@pytest.fixture(scope="module")
def node():
    return solve(SETUP)


@pytest.fixture(scope="module")
def bare():
    s = copy.deepcopy(SETUP)
    s["trap"]["fields"].pop()
    return solve(s)


# -- the setup ---------------------------------------------------------------

def test_parse_defaults():
    f = parse(SETUP)["trap"]["fields"][1]
    assert f["phase"] == pytest.approx(math.pi / 2)
    assert f["position"] == [0, 0, 0] and f["linewidth"] is None and f["finesse"] == 73000
    assert unknown_keys(SETUP) == []


@pytest.mark.parametrize("change, key", [
    (dict(driven_by="nope"), "driven_by"),
    (dict(linewidth=1e5), "finesse"),
    (dict(finesse=None), "finesse"),
    (dict(waist=2e-2), "waist"),
    (dict(length=0), "length"),
])
def test_parse_errors(change, key):
    with pytest.raises(SetupError) as e:
        parse(with_cavity(**change))
    assert key in e.value.path


def test_linewidth_or_finesse_agree():
    light, _ = light_of(SETUP)
    c = light.cavity
    assert c.fsr == pytest.approx(299792458.0 / (2 * 1.07e-2))
    assert c.kappa == pytest.approx(math.pi * 299792458.0 / (1.07e-2 * 73000))
    light2, _ = light_of(with_cavity(finesse=None, linewidth=c.kappa / (2 * math.pi)))
    assert light2.cavity.finesse == pytest.approx(73000)


# -- the fields --------------------------------------------------------------

def test_field_in_volts_per_metre():
    """The beam's field in V/m gives the tweezer's dipole force: 1/2 Re(alpha E . grad E^*)."""
    light, _ = light_of(SETUP)
    c, opt = light.cavity, light.optical[0]
    r = np.array([[60e-9, -40e-9, 150e-9]])
    h = c.h
    E = c.beam_field(r)[0]
    F = np.array([0.5 * np.real(c.alpha * E @ np.conj((c.beam_field(r + h * e) - c.beam_field(r - h * e))[0]
                                                      / (2 * h))) for e in np.eye(3)])
    expected = opt.dipole_force(r, 71.5e-9)[0]
    assert F == pytest.approx(expected, rel=1e-4, abs=1e-6 * np.abs(expected).max())


def test_mode_function_and_gradient():
    light, _ = light_of(with_cavity(position=[1e-7, 2e-7, -3e-7], direction=[1, 1, 0], phase=0.3))
    c = light.cavity
    r = np.array([[0.4e-6, -0.2e-6, 0.5e-6]])
    f, g = c.mode(r)
    num = [(c.mode(r + 1e-10 * e)[0] - c.mode(r - 1e-10 * e)[0])[0] / 2e-10 for e in np.eye(3)]
    assert g[0] == pytest.approx(num, rel=1e-5)
    assert c.mode(np.array([c.centre]))[0][0] == pytest.approx(math.cos(0.3))


# -- the result --------------------------------------------------------------

def test_node_coupling_is_the_formula(node):
    """At a node, the motion along the cavity couples with hbar g = Re(alpha)/4 E_c k |E_d| x_zpf
    (E_d the tweezer's field across the cavity axis, at the particle)."""
    light, mass = light_of(SETUP)
    c = light.cavity
    x = next(m for m in node["cavity"]["modes"] if m["name"] == "x")
    W = 2 * math.pi * x["frequency"]
    x_zpf = math.sqrt(HBAR / (2 * mass * W))
    E = c.beam_field(np.array([node["equilibrium"]]))[0]
    E_d = np.linalg.norm(E - (c.axis @ E) * c.axis)
    g = c.alpha.real / 4 * c.E_c * c.k * E_d * x_zpf / HBAR
    assert 2 * math.pi * x["coupling"] == pytest.approx(g, rel=1e-3)
    assert node["cavity"]["photons"] < 1e-12  # nothing scattered into the cavity at the node


def test_red_detuning_cools(node):
    x = next(m for m in node["cavity"]["modes"] if m["name"] == "x")
    assert x["cooling_rate"] > 0 and x["anti_stokes"] > x["stokes"]
    assert x["occupation_min"] == pytest.approx(x["stokes"] / x["cooling_rate"])
    rates = next(m for m in node["rates"]["modes"] if m["name"] == "x")
    assert x["occupation"] == pytest.approx(
        (rates["reheating"] + x["stokes"]) / (x["cooling_rate"] + node["rates"]["gas_damping"]))
    assert x["occupation"] < 1  # ground-state cooling, as the experiment
    m = next(m for m in node["models"] if m["quantity"] == "cavity")
    assert m["validity"] == "ok"


def test_blue_detuning_heats():
    r = solve(with_cavity(detuning=315e3))
    x = next(m for m in r["cavity"]["modes"] if m["name"] == "x")
    assert x["cooling_rate"] < 0 and x["occupation"] is None and x["occupation_min"] is None
    assert any("heats the motion along x" in w for w in r["warnings"])


def test_spring_at_the_motions_frequency(node, bare):
    """The modes hold the cavity's spring at their own frequency (#130): m W^2 = k_bare + S(W) |dG|^2 / hbar,
    S(W) = chi(Delta - W) + chi(Delta + W); the cavity block, the modes and the breakdown agree."""
    light, mass = light_of(SETUP)
    c = light.cavity
    W0 = 2 * math.pi * next(m["frequency"] for m in bare["modes"] if m["name"] == "x")
    x = next(m for m in node["modes"] if m["name"] == "x")
    W = 2 * math.pi * x["frequency"]
    dG = c.coupling(np.array([node["equilibrium"]]))[1][0, 0]
    dyn = c._spring(W, abs(dG) ** 2 / HBAR, c.delta)
    assert mass * (W**2 - W0**2) == pytest.approx(dyn, rel=2e-3)
    cx = next(m for m in node["cavity"]["modes"] if m["name"] == "x")
    assert cx["frequency"] == x["frequency"]
    static = 2 * abs(dG) ** 2 * c.delta / (HBAR * (c.delta**2 + c.kappa**2 / 4))
    W1 = math.sqrt(W0**2 + static / mass)
    assert cx["frequency_shift"] == pytest.approx((W - W1) / (2 * math.pi), rel=2e-3)
    total = sum(b["stiffness"]["x"] for b in node["breakdown"])
    assert total == pytest.approx(x["stiffness"], rel=2e-3)
    notes = next(m for m in node["models"] if m["quantity"] == "cavity")["notes"]
    assert any("not slow next to the cavity's linewidth" in n for n in notes)


def test_a_fast_cavity_follows_the_particle():
    """With kappa >> Omega the spring at the motion's frequency is the static one."""
    r = solve(with_cavity(finesse=None, linewidth=2e8, detuning=-1e8))
    x = next(m for m in r["cavity"]["modes"] if m["name"] == "x")
    assert abs(x["frequency_shift"]) < 1e-3 * x["frequency"]
    notes = next(m for m in r["models"] if m["quantity"] == "cavity")["notes"]
    assert not any("not slow next to" in n for n in notes)


def test_the_cavity_is_named_when_it_repels():
    """A larger particle in the app's default cavity (#130): the cavity's spring, not the tweezer, makes the
    motion along its axis loose, and the warning says so."""
    s = with_cavity(direction=[0, 1, 0])
    s["particle"]["radius"] = 150e-9
    s["trap"]["fields"][0].update(power=0.2, polarisation="x")
    r = solve(s)
    assert not r["stable"]
    assert "No stable trap: the cavity's spring pushes the particle away along y." in r["warnings"]
    assert not any(w.startswith("No stable trap: the particle is pushed away") for w in r["warnings"])


def test_breakdown_names_the_cavity(node):
    kinds = [b["kind"] for b in node["breakdown"]]
    assert kinds == ["beam", "cavity"]
    cav = node["breakdown"][1]
    # the motion along x (433 kHz) is faster than the detuning (315 kHz): the cavity's spring at that
    # frequency stiffens it, where its static spring would soften it
    assert cav["fields"] == [1] and cav["stiffness"]["x"] > 0


def test_antinode_couples_along_the_beam():
    """At an antinode the cavity's field is flat along its axis; the tweezer's phase couples z."""
    r = solve(with_cavity(phase=0.0))
    by = {m["name"]: m for m in r["cavity"]["modes"]}
    assert by["z"]["coupling"] > 10 * (by["x"]["coupling"] or 0)
    assert r["cavity"]["photons"] > 1e6
