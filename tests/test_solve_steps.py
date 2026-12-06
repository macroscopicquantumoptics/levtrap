"""The steps of :func:`levtrap.solve.solve`, each on its own (#122): read the
setup, build the fields, find the trap, the optics, the rates, the dynamics
warning and the optional blocks; and the pieces of ``rates_block`` and
``parse``. ``tests/test_solve_regression.py`` checks that together they give
what the single function gave."""

from __future__ import annotations

import copy
from types import SimpleNamespace

import numpy as np
import pytest

from levtrap import rates, setup as setup_mod
from levtrap import solve as S
from levtrap.setup import DEFAULT_SETUP, SetupError
from levtrap.solve import UnsupportedSetup


def tweezer(**particle):
    s = copy.deepcopy(DEFAULT_SETUP)
    s["particle"].update(particle)
    return s


@pytest.fixture(scope="module")
def default():
    """The default tweezer through the steps up to the trap."""
    s, given, warnings = S.read_setup(DEFAULT_SETUP)
    mass = S._mass(s["particle"])
    light = S.build_fields(s, given, mass)
    trap, centre, ranges = S.locate_trap(light, mass)
    return SimpleNamespace(s=s, given=given, warnings=warnings, mass=mass, light=light, trap=trap,
                           centre=centre, ranges=ranges)


def test_check_wants():
    assert S.check_wants(["curves", "field"]) == ("curves", "field")
    with pytest.raises(SetupError) as e:
        S.check_wants(["curves", "movie"])
    assert e.value.path == "want" and "'movie'" in e.value.message


def test_read_setup_resolves_the_particle_and_keeps_it_as_given():
    s = tweezer()
    s["particle"]["colour"] = "blue"
    parsed, given, warnings = S.read_setup(s)
    assert warnings == ["particle.colour: unknown key, ignored"]
    assert given["n"] is None and parsed["particle"]["n"] == pytest.approx(1.4496, abs=2e-4)  # SiO2 at 1064 nm
    # JSON text reads the same
    assert S.read_setup('{"particle": {"radius": 1e-7, "n": 1.5, "density": 2000}, "trap": {"fields": '
                        '[{"kind": "beam", "wavelength": 1e-6, "power": 0.1, "focus": {"NA": 0.5}}]}}')[0]["particle"]["k"] == 0


def test_read_setup_refuses_before_computing():
    s = tweezer()
    s["trap"]["fields"][0]["focus"] = dict(kind="asphere", beam_diameter=2.5e-3)
    with pytest.raises(UnsupportedSetup, match="radiation pattern"):
        S.read_setup(s, ("pattern",))
    S.read_setup(s, ("curves",))
    gravity_only = tweezer()
    gravity_only["trap"]["fields"] = [{"kind": "gravity"}]
    with pytest.raises(UnsupportedSetup, match="does not trap"):
        S.read_setup(gravity_only)


def test_paul_alone_means_no_beam_with_power():
    s = tweezer(charge=30)
    paul = dict(kind="paul", geometry="linear", rf_voltage=300, rf_frequency=5e3, r0=1e-3, z0=2e-3)
    s["trap"]["fields"].append(paul)
    assert not S._paul_alone(s)
    s["trap"]["fields"][0]["power"] = 0
    assert S._paul_alone(s)
    assert not S._paul_alone(tweezer())


def test_build_fields(default):
    light = default.light
    assert len(light.beams) == 1 and len(light.optical) == 1 and light.paul is None
    assert light.fields == light.optical and not light.lensed and not light.mirrored
    # two incoherent beams are two optical fields; coherent ones one
    s = tweezer()
    s["trap"]["fields"].append({**s["trap"]["fields"][0], "id": "beam2", "direction": [0, 0, -1]})
    parsed, given, _ = S.read_setup(s)
    assert len(S.build_fields(parsed, given, default.mass).optical) == 2
    s["trap"]["fields"][1]["coherent_with"] = "beam1"
    parsed, given, _ = S.read_setup(s)
    assert len(S.build_fields(parsed, given, default.mass).optical) == 1


def test_build_fields_with_a_paul_trap_and_gravity(default):
    s = tweezer(charge=30)
    s["trap"]["fields"] += [dict(kind="paul", geometry="linear", rf_voltage=300, rf_frequency=5e3, r0=1e-3, z0=2e-3),
                            dict(kind="gravity")]
    parsed, given, _ = S.read_setup(s)
    light = S.build_fields(parsed, given, default.mass)
    assert light.paul is not None and len(light.fields) == 3
    assert light.fields[1] is light.paul


def test_locate_trap(default):
    trap = default.trap
    assert trap.stable and abs(trap.equilibrium[2]) < 1e-6
    np.testing.assert_allclose(default.centre, [0, 0, 0])
    np.testing.assert_allclose(default.ranges, [1.5e-6, 1.5e-6, 3e-6])
    # a start near the trap follows it
    again, _, _ = S.locate_trap(default.light, default.mass, start=trap.equilibrium)
    assert not again.jumped
    np.testing.assert_allclose(again.equilibrium, trap.equilibrium, atol=1e-12)


def test_no_trap_warnings():
    z = [dict(direction=[0, 0, 1])]
    assert S.no_trap_warnings(SimpleNamespace(equilibrium=np.zeros(3), stable=True, modes=[]), z) == []
    none = SimpleNamespace(equilibrium=None, stable=False, modes=[])
    assert "beam axis (z)" in S.no_trap_warnings(none, z)[0]
    assert "searched region" in S.no_trap_warnings(none, [dict(direction=[1, 0, 0])])[0]
    loose = SimpleNamespace(equilibrium=np.zeros(3), stable=False,
                            modes=[dict(name="x", stiffness=-1.0), dict(name="y", stiffness=1.0)])
    assert S.no_trap_warnings(loose, z) == ["No stable trap: the particle is pushed away along x."]


def test_mode_list(default):
    modes = S.mode_list(default.trap)
    assert [m["name"] for m in modes] == [m["name"] for m in default.trap.modes]
    assert set(modes[0]) == {"name", "axis", "frequency", "stiffness", "depth", "depth_lower_bound"}
    assert all(isinstance(v, float) for v in modes[0]["axis"])
    # the solver's bounded flag, turned round: a depth line whose barrier is past its end, still rising (#121)
    assert [m["depth_lower_bound"] for m in modes] == [not m["bounded"] for m in default.trap.modes]


def test_optics_and_rates(default):
    optics = S.optics_at(default.s, default.light, default.trap.equilibrium)
    assert optics["P_sca"] > 0 and optics["P_abs"] >= 0 and optics["power"] == 0.2
    assert sum(optics["split"].values()) == pytest.approx(optics["P_sca"], rel=1e-6)
    assert optics["Nmax"]["particle"] >= 1 and optics["eff"]["x"] == pytest.approx(2 * np.pi * 1e-7 / 1.064e-6)
    block, models = S.rates_at(default.s, S.mode_list(default.trap), default.mass, optics, default.light.beams)
    assert len(block["modes"]) == 3 and block["gas_damping"] > 0
    assert [m["quantity"] for m in models] == ["gas_damping", "recoil_heating"]
    assert models[1]["model"] == "information"


def test_spiral_warnings():
    modes = [dict(name="x"), dict(name="y"), dict(name="z")]
    assert S.spiral_warnings(modes, None) == []
    assert S.spiral_warnings(modes, dict(unstable=False, growth_rate=[-1, -1, -1], pressure_threshold=None)) == []
    w = S.spiral_warnings(modes, dict(unstable=True, growth_rate=[2.0, 1.0, -3.0], pressure_threshold=0.5))
    assert w == ["The particle spirals out at this pressure: the curl of the force grows its motion along x, y at "
                 "2 /s, faster than the gas damps it; the gas holds it above 0.5 Pa."]
    w = S.spiral_warnings(modes, dict(unstable=True, growth_rate=[2.0, 1.0, -3.0], pressure_threshold=None))
    assert w[0].endswith("no gas pressure damps it enough.")


def test_optional_blocks(default):
    modes = S.mode_list(default.trap)
    result = dict(models=[], warnings=[])
    S.optional_blocks(result, default.s, default.light, default.trap, modes, default.trap.equilibrium,
                      default.ranges, ("curves", "field"))
    assert set(result) == {"models", "warnings", "curves", "field"}
    assert set(result["curves"]) == {m["name"] for m in modes} and "dipole" not in result["curves"]["z"]
    nothing = dict(models=[], warnings=[])
    S.optional_blocks(nothing, default.s, default.light, default.trap, modes, default.trap.equilibrium,
                      default.ranges, ())
    assert nothing == dict(models=[], warnings=[])


# --- the pieces of rates_block --------------------------------------------------------------------


def test_damping_model():
    assert rates._damping_model(0.5, 300.0, 1.0) == dict(quantity="gas_damping", model="knudsen-interpolation",
                                                         validity="ok", notes=["Kn = 0.5"])
    hot = rates._damping_model(0.5, 1500.0, 1.33)
    assert hot["validity"] == "approximate" and len(hot["notes"]) == 3


def test_dipole_recoil():
    beam = dict(polarisation="x", power=1.0, direction=[0, 0, 1])
    plain = rates._dipole_recoil([beam], ed_fraction=0.99)
    assert plain["model"] == "dipole-pattern" and plain["validity"] == "ok" and len(plain["notes"]) == 1
    assert plain["tensors"] is None and plain["pattern"]["beam_direction"] == [0, 0, 1]
    mixed = rates._dipole_recoil([beam, dict(beam, polarisation="y", direction=[1, 0, 0])], ed_fraction=0.5)
    assert mixed["validity"] == "approximate" and len(mixed["notes"]) == 4
    assert mixed["notes"][1].startswith("electric dipole carries 50%")


def test_recoil_caveats():
    r = dict(validity="ok", notes=[])
    rates._recoil_caveats(r, 1.0, P_sca=1.0, P_abs=0.0)
    assert r == dict(validity="ok", notes=[])
    rates._recoil_caveats(r, 1.33, P_sca=1.0, P_abs=0.05)
    assert r["validity"] == "approximate" and len(r["notes"]) == 2 and "P_abs = 0.05 P_sca" in r["notes"][1]


def test_recoil_model_falls_back_to_the_dipole():
    beam = dict(polarisation="x", power=1.0, direction=[0, 0, 1])
    assert rates._recoil_model(None, [beam], None, 1.0)["model"] == "dipole-pattern"


# --- the pieces of parse --------------------------------------------------------------------------


def test_fields_are_checked_and_their_ids_unique():
    beam = dict(kind="beam", id="a", wavelength=1e-6, power=0.1, focus=dict(NA=0.5))
    assert [f.get("id") for f in setup_mod._fields([beam, dict(kind="gravity")])] == ["a", None]
    with pytest.raises(SetupError) as e:
        setup_mod._fields([beam, beam])
    assert e.value.path == "trap.fields[1].id"
    with pytest.raises(SetupError) as e:
        setup_mod._fields([])
    assert e.value.path == "trap.fields"


def test_checks_against_the_rest_of_the_setup():
    s = setup_mod.parse(DEFAULT_SETUP)
    beam = s["trap"]["fields"][0]
    setup_mod._check_in_setup(beam, "trap.fields[0]", [beam], s)
    with pytest.raises(SetupError) as e:
        setup_mod._check_in_setup(dict(beam, coherent_with="nobody"), "trap.fields[0]", [beam], s)
    assert e.value.path == "trap.fields[0].coherent_with"
    with pytest.raises(SetupError) as e:
        setup_mod._check_in_setup(dict(kind="paul"), "trap.fields[1]", [beam], s)
    assert e.value.path == "particle.charge"
