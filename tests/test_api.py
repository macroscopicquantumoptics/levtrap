"""api.py: what the engine runs besides ``solve`` (the Pyodide check's
benchmark and field volume, the material table), and the beams' builder
(``levtrap.beams``)."""

import base64
import json

import numpy as np
import pytest

from levtrap import api
from levtrap.beams import coherent_beam, single_beam
from levtrap.materials import get_material

SILICA = dict(setup=dict(version=1, particle=dict(material="SiO2", radius=100e-9),
                         trap=dict(fields=[dict(kind="beam", wavelength=1064e-9, power=0.2, focus=dict(NA=0.9))])),
              options=dict(scan=dict(z_range=2.5e-6, x_range=1.2e-6)))


def test_material_fills_n_and_k():
    """A setup naming only a material gets n, k and density at the beam wavelength."""
    s, _ = api._prepare(dict(setup=dict(
        version=1, particle=dict(material="SiO2", radius=100e-9),
        trap=dict(fields=[dict(kind="beam", wavelength=1550e-9, power=0.1, focus=dict(NA=0.9))]))))
    m = get_material("SiO2", 1550e-9)
    assert (s["particle"]["n"], s["particle"]["k"], s["particle"]["density"]) == (m["n"], m["k"], m["density"])


def test_materials():
    m = get_material("SiO2", 1550e-9)
    assert m["valid"] and m["n"] == pytest.approx(1.44)
    m = get_material("SiO2", 1064e-9)
    assert m["valid"] and m["n"] == pytest.approx(1.4496, abs=2e-4)  # Malitson
    assert not get_material("WS2", 1064e-9)["valid"]
    assert json.loads(api.materials(1550e-9))["WS2"]["n"] == pytest.approx(3.79)


def test_benchmark_endpoint():
    b = json.loads(api.benchmark())
    assert abs(b["z"] - b["expected"]["z"]) < 1e-9


def test_field3d_volume():
    """The field map's data: decodes to the right size and matches direct field evaluation."""
    out = json.loads(api.field3d(json.dumps(SILICA), json.dumps({"nxy": 24, "nz": 32, "forces": True, "force_n": [3, 3]})))
    assert len(base64.b64decode(out["I"])) == 24 * 24 * 32
    assert len(out["forces"]["pos"]) == 27
    beam = coherent_beam(api._prepare(SILICA)[0])
    I, x, y, z = api._intensity_volume(beam, 1e-6, 2e-6, 48, 64)
    rng = np.random.default_rng(1)
    ijk = [tuple(int(rng.integers(0, s)) for s in I.shape) for _ in range(40)]
    pts = np.array([[x[i], y[j], z[k]] for i, j, k in ijk])
    direct = 4 * beam.k_medium**2 * np.sum(np.abs(beam.em_field_xyz(pts)) ** 2, 1)
    vol = np.array([I[t] for t in ijk])
    assert np.max(np.abs(vol - direct)) < 0.02 * I.max()  # interpolated: visual accuracy


def test_two_coherent_beams_carry_the_total_power():
    """coherent_beam: the sum of the power entries is the power of the coherent
    superposition (the beams are not orthogonal), split as the entries say."""
    beams = [dict(kind="beam", id="a", wavelength=1550e-9, power=0.3, focus=dict(waist=1.59e-6)),
             dict(kind="beam", id="b", coherent_with="a", wavelength=1550e-9, power=0.5, focus=dict(waist=0.866e-6),
                  mode=dict(type="lg", indices=[1, 0]), phase=np.pi)]
    req = dict(setup=dict(version=1, particle=dict(radius=300e-9, n=3.79, density=7500), trap=dict(fields=beams)))
    s = api._prepare(req)[0]
    beam = coherent_beam(s)
    assert beam.power == pytest.approx(0.8, rel=1e-9)
    # the sum sqrt(0.3) u_a + sqrt(0.5) e^{i pi} u_b of the unit beams, scaled as a whole
    a, b = (single_beam(f, 1.0) for f in s["trap"]["fields"])
    raw = a * np.sqrt(0.3) + b * (np.sqrt(0.5) * np.exp(1j * np.pi))
    np.testing.assert_allclose(beam.a, raw.a * np.sqrt(0.8 / raw.power), atol=1e-12 * np.abs(beam.a).max())


def test_one_entry_point():
    """solve_json is the way to a Result (#122): the old entry points are gone."""
    for gone in ("handle", "prepare", "lens_trap", "lens_sweep", "intensity_volume", "build_beam", "build_tmatrix",
                 "compute", "sweep", "presets"):
        assert not hasattr(api, gone), gone


@pytest.mark.parametrize("change", [
    lambda s: s["trap"]["fields"][0].update(direction=[0, 0, -1]),
    lambda s: s["trap"]["fields"][0].update(position=[0, 0, 1e-6]),
    lambda s: s["trap"]["fields"].append({**s["trap"]["fields"][0], "id": "beam2"}),
    lambda s: s["trap"]["fields"].append({"kind": "paul", "geometry": "linear", "rf_voltage": 300, "rf_frequency": 5e3,
                                          "r0": 1e-3, "z0": 2e-3}) or s["particle"].update(charge=30),
])
def test_the_field_volume_keeps_its_limits(change):
    """solve() computes these; the field volume (azimuthal orders about z) does not."""
    from levtrap.solve import UnsupportedSetup
    req = json.loads(json.dumps(SILICA))
    req["setup"]["trap"]["fields"][0]["id"] = "beam1"
    change(req["setup"])
    with pytest.raises(UnsupportedSetup):
        api._prepare(req)
