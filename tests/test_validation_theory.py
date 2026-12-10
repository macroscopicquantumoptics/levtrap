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


def test_the_cavity_block_numbers_are_read():
    result = {"cavity": {"photons": 2.4e6, "dispersive_shift": 3416.0, "modes": [{"name": "x", "coupling": 1.0}]}}
    assert V.quantity(result, "cavity.photons") == 2.4e6
    assert V.quantity(result, "cavity.dispersive_shift") == 3416.0
    assert V.quantity(result, "cavity.coupling.x") == 1.0
    assert V.quantity(result, "cavity.modes") is None  # not a number
    assert V.quantity({"cavity": None}, "cavity.photons") is None


def test_the_cavity_shift_is_the_equilibrium_with_it_minus_without():
    setup = {"trap": {"fields": [{"kind": "beam", "id": "t"}, {"kind": "cavity", "driven_by": "t"}]}}
    assert [f["kind"] for f in V.without_cavity(setup)["trap"]["fields"]] == ["beam"]
    assert len(setup["trap"]["fields"]) == 2  # the case itself is untouched
    with_it, bare = {"equilibrium": [1e-9, 0.0, 5e-8]}, {"equilibrium": [0.0, 0.0, 9e-8]}
    assert V.cavity_shift(with_it, bare, "z") == pytest.approx(-4e-8)
    assert V.cavity_shift(with_it, {"equilibrium": None}, "x") is None


def test_a_curve_sets_its_own_inputs_and_sweeps_an_angle():
    s = {"trap": {"fields": [{"power": 1}, {"phase": 0.0, "direction": [0, 1, 0]}]}}
    out = R.curve_setup(s, {"set": {"trap.fields.1.phase": -1.5, "trap.fields.0.power": 2}})
    assert out["trap"]["fields"][1]["phase"] == -1.5 and out["trap"]["fields"][0]["power"] == 2
    assert R.curve_setup(s, {}) == s and s["trap"]["fields"][0]["power"] == 1
    # a cavity axis at Theta to y in the x-y plane: [sin Theta, cos Theta, 0]
    assert R.unit_vector(0.3, ["y", "x"]) == pytest.approx([0.29552, 0.95534, 0.0], abs=1e-5)
