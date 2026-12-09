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


def test_a_curves_set_changes_the_setup_before_its_sweep(tmp_path):
    """A curve's "set" (dotted path -> value) is applied to the case before the sweep (#148): the
    same case, another RF voltage. With sweep "none" it is one solve, whatever x the CSV holds."""
    direct = V.quantity(R.solve(R.set_path(PAUL, "trap.fields.0.rf_voltage", 100)), "secular.exact.z")
    (tmp_path / "one.csv").write_text("label,f_z\n0," + repr(direct) + "\n7," + repr(direct) + "\n")
    curve = dict(source="made up", file="one.csv", quantity="secular.exact.z", sweep="none", tolerance_rel=1e-9,
                 set={"trap.fields.0.rf_voltage": 100})
    out = R.compare_curve(PAUL, curve, tmp_path)
    assert out["ok"] and [p["ratio"] for p in out["points"]] == [pytest.approx(1, abs=1e-12)] * 2
    assert R.curve_setup(PAUL, curve)["trap"]["fields"][0]["rf_voltage"] == 100
    assert PAUL["trap"]["fields"][0]["rf_voltage"] == 300  # the case itself is untouched


def test_collection_NA_reads_the_pattern_ladder_from_one_solve(tmp_path, monkeypatch):
    calls = []

    def fake_solve(setup, want=()):
        calls.append(list(want))
        return {"pattern": {"NA": [0.05, 0.1, 0.8], "information_efficiency": {"backward": {"z": [0.01, 0.02, 0.41]}}}}

    monkeypatch.setattr(R, "solve", fake_solve)
    (tmp_path / "eta.csv").write_text("NA,eta\n0.1,0.02\n0.8,0.41\n0.33,0.2\n")
    curve = dict(source="made up", file="eta.csv", quantity="pattern.information_efficiency.backward.z",
                 sweep="collection_NA", tolerance_rel=1e-9)
    out = R.compare_curve(PAUL, curve, tmp_path)
    assert calls == [["pattern"]]  # one solve, with the pattern
    assert [p["ok"] for p in out["points"]] == [True, True, False]
    assert out["points"][2]["levtrap"] is None  # 0.33 is not on the ladder: not read, never interpolated


def test_pattern_quantities():
    r = {"pattern": {"NA": [0.05, 0.8], "P_sca": 1e-3,
                     "information_efficiency": {"backward": {"z": [0.01, 0.41]}},
                     "at_trap_NA": {"backward": {"information": {"z": 0.42}}}}}
    assert V.quantity(r, "pattern.at_trap_NA.backward.information.z") == 0.42
    assert V.quantity(r, "pattern.P_sca") == 1e-3
    assert V.quantity(r, "pattern.information_efficiency.backward.z", NA=0.8) == 0.41
    assert V.quantity(r, "pattern.information_efficiency.backward.z", NA=0.3) is None
    assert V.quantity(r, "pattern.at_trap_NA.forward.information.z") is None
    with pytest.raises(KeyError):
        V.quantity(r, "pattern.information_efficiency.backward.z")  # a list needs its NA
    with pytest.raises(KeyError):
        V.quantity({}, "pattern.P_sca")  # solved without want=["pattern"]


def test_cross_section_sca_is_the_plane_wave_mie_cross_section():
    """sigma_sca = Q_sca pi a^2; for a small sphere, Rayleigh's (8 pi / 3) k^4 a^6 |(m^2-1)/(m^2+2)|^2."""
    import copy
    import math

    from levtrap.setup import DEFAULT_SETUP

    s = copy.deepcopy(DEFAULT_SETUP)
    a = 10e-9
    s["particle"].update(radius=a, n=1.46, k=0.0)
    r = R.solve(s)
    k = 2 * math.pi / s["trap"]["fields"][0]["wavelength"]
    m2 = 1.46**2
    rayleigh = 8 * math.pi / 3 * k**4 * a**6 * ((m2 - 1) / (m2 + 2)) ** 2
    assert V.quantity(r, "cross_section.sca") == pytest.approx(r["optical"]["Qsca"] * math.pi * a**2, rel=1e-12)
    assert V.quantity(r, "cross_section.sca") == pytest.approx(rayleigh, rel=1e-3)
