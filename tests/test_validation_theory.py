"""The theory-paper validation (#151): references.json's ``theory`` entries,
and examples/validation/run.py, which compares a paper's digitised curves."""

import json
import pathlib
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "examples" / "validation"))

import run as R  # noqa: E402
from levtrap import validation as V  # noqa: E402

THEORY = V.load_references()["theory"]


@pytest.mark.parametrize("entry", THEORY, ids=[e["id"] for e in THEORY])
def test_each_entry_is_complete(entry):
    assert entry["status"] in ("pass", "fail", "not read")
    assert (ROOT / entry["script"].split(" ")[0]).exists(), entry["script"]
    assert entry["why"].strip() and entry["compares"].strip() and entry["tolerance"].strip()
    if entry["folder"] is None:
        # a check held by a test, not by digitised curves
        assert entry["script"].startswith("tests/")
        return
    case = R.DIGITISED / entry["folder"] / "case.json"
    # an entry is read exactly when its case is written down
    assert case.exists() == (entry["status"] != "not read"), entry["id"]
    if entry["status"] == "not read":
        assert entry["needed"], f"{entry['id']}: say what is still to be read"


def test_every_issue_of_the_plan_has_an_entry():
    assert sorted(e["issue"] for e in THEORY) == [145, 146, 147, 148, 149, 150]


def test_an_entry_not_read_says_what_to_read():
    out = R.run(next(e for e in THEORY if e["status"] == "not read"))
    assert out["status"] == "not read" and out["needed"]


def test_the_validation_page_lists_the_theory_entries():
    text = V.README.read_text()
    for e in THEORY:
        assert f"(#{e['issue']})" in text


def test_points_and_paths(tmp_path):
    f = tmp_path / "c.csv"
    f.write_text("# Fig. 1, read by hand\nx,y\n1,2\n3,4.5\n")
    assert R.read_points(f) == [(1.0, 2.0), (3.0, 4.5)]
    s = {"trap": {"fields": [{"power": 1}]}, "particle": {"radius": 1}}
    assert R.set_path(s, "trap.fields.0.power", 2)["trap"]["fields"][0]["power"] == 2
    assert R.set_path(s, "particle.radius", 3)["particle"]["radius"] == 3
    assert s["particle"]["radius"] == 1  # the case itself is untouched


PAUL = {
    "version": 1,
    "particle": {"radius": 1e-7, "material": "SiO2", "charge": 30},
    "environment": {"pressure": 1e-4},
    "trap": {"fields": [{"kind": "paul", "geometry": "ring", "rf_voltage": 300, "rf_frequency": 5000, "r0": 1e-3, "z0": 7.07e-4}]},
}


def test_a_curve_is_compared_point_by_point_within_its_tolerance(tmp_path):
    """A made-up "paper": the pseudopotential f_z, which is linear in the RF voltage at small q.
    levtrap's exact frequency agrees at small q and parts from it at large q."""
    rows = []
    for v in (50, 100, 400):
        r = V.quantity(R.solve(R.set_path(PAUL, "trap.fields.0.rf_voltage", v)), "secular.pseudopotential.z")
        rows.append(f"{v},{r}")
    (tmp_path / "fz.csv").write_text("V,f_z\n" + "\n".join(rows) + "\n")
    curve = dict(source="made up", file="fz.csv", quantity="secular.exact.z", sweep="trap.fields.0.rf_voltage", tolerance_rel=0.01)
    out = R.compare_curve(PAUL, curve, tmp_path)
    assert [p["ok"] for p in out["points"]] == [True, True, False]
    assert not out["ok"]
    assert out["points"][0]["ratio"] == pytest.approx(1, abs=5e-3)  # q_z = 0.11: they part by 0.2 %


def test_record_writes_the_status(tmp_path, monkeypatch):
    refs = tmp_path / "references.json"
    refs.write_text(json.dumps({"theory": [{"id": "a", "status": "not read"}]}))
    monkeypatch.setattr(R, "REFERENCES", refs)
    R.record({"id": "a", "status": "fail"})
    entry = json.loads(refs.read_text())["theory"][0]
    assert entry["status"] == "fail" and "checked" in entry


# --- the particle held at the focus (#149) -----------------------------------------------------

def test_a_curve_s_set_is_applied_before_its_sweep():
    s = {"trap": {"fields": [{"focus": {"NA": 0.75}}]}, "particle": {"radius": 1}}
    out = R.curve_setup(s, {"set": {"trap.fields.0.focus.NA": 0.1, "particle.radius": 2}})
    assert out["trap"]["fields"][0]["focus"]["NA"] == 0.1 and out["particle"]["radius"] == 2
    assert s["trap"]["fields"][0]["focus"]["NA"] == 0.75  # the case itself is untouched
    assert R.curve_setup(s, {}) == s


def test_recoil_localization_is_the_information_over_hbar():
    """Lambda_u = Gamma_u / r0u^2 = 2 m Omega Gamma_u / hbar = T_uu / hbar, T in J/m^2."""
    T = [[1e-30, 0, 0], [0, 2e-30, 0], [0, 0, 7e-30]]
    res = {"information": {"total": T}}
    assert V.quantity(res, "recoil_localization.z") == pytest.approx(7e-30 / V.HBAR)
    # and so it is levtrap's phonon rate Gamma_u = T_uu / (2 m Omega) times 2 m Omega / hbar, at any Omega
    from levtrap.rates import information_heating
    zero = [[0.0] * 3] * 3
    m, Om = 1e-17, 2 * 3.14159 * 1e5
    g = information_heating(m, Om, [0, 1, 0], {"scattered": T, "incident": zero, "cross": zero})["total"]
    assert 2 * m * Om * g / V.HBAR == pytest.approx(V.quantity(res, "recoil_localization.y"))


SMALL = {
    "version": 1,
    "particle": {"radius": 20e-9, "n": 1.45, "k": 0, "density": 2200},
    "environment": {"pressure": 1e-7, "medium_index": 1.0},
    "trap": {"fields": [{"kind": "beam", "wavelength": 1.55e-6, "power": 0.1, "focus": {"kind": "lens", "NA": 0.1},
                         "mode": {"type": "lg", "indices": [0, 0]}, "polarisation": "x",
                         "direction": [0, 0, 1], "position": [0, 0, 0]}]},
}


def test_at_the_focus_a_small_sphere_is_a_dipole_and_its_detection_efficiency_is_the_pattern_s():
    """A 20 nm sphere at the focus of a weak (NA 0.1) beam: the plane-wave dipole's 1/5 : 2/5 : 7/5
    (Maurer et al. Sec. IV B), and the cheaper information_efficiency equals the pattern block's."""
    res = V.at_focus(SMALL, want=["detection", "pattern"])
    L = [V.quantity(res, f"recoil_localization.{a}") for a in "xyz"]
    assert L[1] / L[0] == pytest.approx(2, rel=2e-3)
    assert L[2] / L[0] == pytest.approx(7, rel=2e-2)  # the Gouy phase takes a little off the beam photons
    i = res["pattern"]["NA"].index(0.5)
    for way in ("backward", "forward"):
        for a in "xyz":
            got = V.quantity(res, f"detection_efficiency.{way}.{a}", NA=0.5)
            assert got == pytest.approx(res["pattern"]["information_efficiency"][way][a][i], rel=1e-4)
    # off the detection cache the pattern block is read, on its NA ladder only
    pat = {"pattern": res["pattern"]}
    assert V.quantity(pat, "detection_efficiency.backward.z", NA=0.5) == res["pattern"]["information_efficiency"]["backward"]["z"][i]
    assert V.quantity(pat, "detection_efficiency.backward.z", NA=0.123) is None


def test_the_encircled_waist_of_a_gaussian_focus_is_its_1_over_e2_radius():
    """A lens filled to 0.4 of its aperture (NA 0.5): a Gaussian angular spectrum of 1/e^2 half-width
    0.2 in sin(theta), whose focus has the 1/e^2 radius lambda / (0.2 pi), through which 1 - e^-2 of
    the power passes."""
    import math

    from levtrap.beams import single_beam
    beam = single_beam({"wavelength": 1.55e-6, "mode": {"type": "lg", "indices": [0, 0]}, "polarisation": "x",
                        "focus": {"kind": "lens", "NA": 0.5, "filling": 0.4}}, 1.0)
    assert V.encircled_waist(beam) == pytest.approx(1.55e-6 / (0.2 * math.pi), rel=2e-3)
    assert V.encircled_waist(beam, fraction=1 - math.exp(-8)) == pytest.approx(2 * 1.55e-6 / (0.2 * math.pi), rel=1e-2)
