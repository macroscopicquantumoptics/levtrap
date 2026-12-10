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
    assert entry["status"] in ("pass", "partly", "fail", "not read")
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
    """An entry whose figures are not digitised yet: run.py says so, and what is still to read."""
    entry = dict(id="unread", folder="no_such_folder", status="not read", why="not read yet", needed=["Fig. 1"])
    out = R.run(entry)
    assert out["status"] == "not read" and out["needed"] == ["Fig. 1"]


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


TWEEZER = {
    "version": 1,
    "particle": {"radius": 0.5e-6, "n": 1.57, "k": 0, "density": 1050},
    "environment": {"liquid": "water", "medium_index": 1.33},
    "trap": {"fields": [{"kind": "beam", "wavelength": 1.064e-6, "power": 0.01, "focus": {"kind": "lens", "NA": 1.2, "filling": 1.0},
                         "mode": {"type": "lg", "indices": [0, 0]}, "polarisation": "circular+"}]},
}


def test_the_force_on_the_axis_is_the_force_of_the_curves_block():
    """force_on_axis (#147) evaluates the same force the solve's curves block cuts through the equilibrium."""
    import numpy as np
    r = R.solve(TWEEZER, want=["curves"])
    cut = r["curves"]["z"]
    assert abs(cut["axis"][2]) == pytest.approx(1) and r["equilibrium"][0] == pytest.approx(0, abs=1e-9)
    pos, f = np.asarray(cut["position"])[::10], np.asarray(cut["force"])[::10] * np.sign(cut["axis"][2])
    assert V.force_on_axis(TWEEZER, pos) == pytest.approx(f, rel=1e-6, abs=1e-6 * np.abs(f).max())
    assert V.setup_quantity(TWEEZER, "force_on_axis.z@0") == pytest.approx(V.force_on_axis(TWEEZER, [0.0])[0])


def test_the_largest_backward_force_is_the_minimum_of_the_axial_force():
    import numpy as np
    out = V.max_backward_force(TWEEZER)
    z = np.linspace(-1.5e-6, 1.5e-6, 601)
    f = V.force_on_axis(TWEEZER, z)
    assert out["force"] > 0 and out["position"] > 0  # behind the focus, pulling back
    assert out["force"] == pytest.approx(-f.min(), rel=2e-3) and out["force"] >= -f.min() * (1 - 1e-9)
    assert V.setup_quantity(TWEEZER, "max_backward_force.z") == pytest.approx(out["force"])
    with pytest.raises(KeyError):
        V.setup_quantity(TWEEZER, "force.z")


def test_a_curve_can_change_the_case_before_it_is_solved(tmp_path):
    """A curve's "set" (#147: Fig. 1's two radii) changes its own setup only."""
    curve = {"set": {"particle.radius": 0.4e-6, "trap.fields.0.power": 0.02}}
    s = R.curve_setup(TWEEZER, curve)
    assert s["particle"]["radius"] == 0.4e-6 and s["trap"]["fields"][0]["power"] == 0.02
    assert TWEEZER["particle"]["radius"] == 0.5e-6
    (tmp_path / "f.csv").write_text("z_um,F\n0,1\n")
    out = R.compare_curve(TWEEZER, dict(curve, source="made up", file="f.csv", quantity="force_on_axis.z", sweep="position",
                                        x_scale=1e-6, tolerance_rel=0.01), tmp_path)
    assert out["points"][0]["levtrap"] == pytest.approx(V.force_on_axis(s, [0.0])[0])


def test_the_axial_stiffness_is_the_solve_s_at_its_equilibrium():
    """axial_stiffness (#147, the paper's Eq. (12)) reads -dF/dz at the zero of the force on the axis:
    the solve's z stiffness at its equilibrium, for an axially symmetric trap."""
    out = V.axial_stiffness(TWEEZER)
    r = R.solve(TWEEZER)
    assert out["position"] == pytest.approx(r["equilibrium"][2], abs=2e-9)
    assert out["stiffness"] == pytest.approx(V.quantity(r, "stiffness.z"), rel=1e-2)
    assert V.setup_quantity(TWEEZER, "axial_stiffness.z") == pytest.approx(out["stiffness"])


def test_golden_min_finds_a_parabola_minimum():
    """max_backward_force refines its minimum without SciPy (#112, #147)."""
    from levtrap.validation import _golden_min
    x, fx = _golden_min(lambda z: (z - 0.3) ** 2 - 1.0, -1.0, 2.0, 1e-9)
    assert abs(x - 0.3) < 1e-8 and abs(fx + 1.0) < 1e-15
