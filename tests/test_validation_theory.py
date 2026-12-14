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
    scripts = V.theory_scripts(entry)
    assert scripts and len(set(scripts)) == len(scripts), entry["id"]
    for script in scripts:
        assert (ROOT / script.split(" ")[0]).exists(), script
    assert entry["why"].strip() and entry["compares"].strip() and entry["tolerance"].strip()
    runs = [c for c in scripts if c.startswith("examples/validation/run.py")]
    # run.py names the entry's own folder; any other script is a test
    assert runs == ([] if entry["folder"] is None else [f"examples/validation/run.py {entry['id']}"]), entry["id"]
    assert all(c.startswith("tests/") for c in scripts if c not in runs), entry["id"]
    # digitised_status is the curves' own result, kept apart only where a test checks printed numbers too
    assert ("digitised_status" in entry) == (len(runs) == 1 and len(scripts) > 1), entry["id"]
    if "digitised_status" in entry:
        assert entry["digitised_status"] in ("pass", "fail") and entry["status"] != "not read", entry["id"]
    if entry["folder"] is None:
        return
    case = R.DIGITISED / entry["folder"] / "case.json"
    # an entry is read exactly when its case is written down
    assert case.exists() == (entry["status"] != "not read"), entry["id"]
    if entry["status"] == "not read":
        assert entry["needed"], f"{entry['id']}: say what is still to be read"


def test_every_issue_of_the_plan_has_an_entry():
    # #151's plan, then the Innsbruck Paul trap and its H2 damping (#271)
    assert sorted(e["issue"] for e in THEORY) == [145, 146, 147, 148, 149, 150, 271, 271]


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
    refs.write_text(json.dumps({"theory": [{"id": "a", "status": "not read", "script": "examples/validation/run.py a"}]}))
    monkeypatch.setattr(R, "REFERENCES", refs)
    R.record({"id": "a", "status": "fail"})
    entry = json.loads(refs.read_text())["theory"][0]
    assert entry["status"] == "fail" and "checked" in entry and "digitised_status" not in entry


def test_record_keeps_a_status_that_also_sums_up_printed_numbers(tmp_path, monkeypatch):
    """An entry with a test of printed numbers and digitised curves (#147-#150): run.py --record writes the
    curves' result as digitised_status and leaves the entry's status, which sums up both, alone."""
    refs = tmp_path / "references.json"
    scripts = ["tests/test_theory_papers.py", "examples/validation/run.py a"]
    refs.write_text(json.dumps({"theory": [{"id": "a", "status": "partly", "script": scripts}]}))
    monkeypatch.setattr(R, "REFERENCES", refs)
    R.record({"id": "a", "status": "pass"})
    entry = json.loads(refs.read_text())["theory"][0]
    assert entry["status"] == "partly" and entry["digitised_status"] == "pass" and "checked" in entry


def test_an_entry_can_name_a_test_and_its_digitised_curves():
    """The report and README list every script of an entry, and the digitised curves' own result."""
    e = {"id": "a", "issue": 1, "citation": {"authors": "A. B", "journal": "J", "doi": None, "arxiv": None},
         "compares": "c", "tolerance": "t", "status": "partly", "digitised_status": "fail", "why": "w",
         "script": ["tests/test_theory_papers.py", "examples/validation/run.py a"]}
    one = dict(e, script="tests/test_mie_published.py", status="pass")
    one.pop("digitised_status")
    assert V.theory_scripts(e) == e["script"] and V.theory_scripts(one) == ["tests/test_mie_published.py"]
    both, single = V.theory_rows({"theory": [e, one]})
    assert both["script"] == "tests/test_theory_papers.py and examples/validation/run.py a"
    assert both["script_path"] == "tests/test_theory_papers.py"
    assert [c["path"] for c in both["scripts"]] == ["tests/test_theory_papers.py", "examples/validation/run.py"]
    assert both["status"] == "partly agrees" and both["digitised"] == "disagrees" and single["digitised"] is None
    lines = V.theory_section({"theory_intro": "", "theory": [both, single]})
    assert "[`examples/validation/run.py a`](../../examples/validation/run.py)" in lines[-3]
    assert "**partly agrees; digitised curves: disagrees**: w" in lines[-3]
    assert "**agrees**: w" in lines[-2]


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


def test_the_encircled_waist_of_an_overfilled_lens_is_converged_at_low_na():
    """#234: a near-uniform pupil (filling 10) has an Airy focus, whose 1 - e^-2 radius is at k NA w close
    to the scalar 5.08 at every low NA. The expansion at Nmax 100 holds only part of the beam's 1 W (the
    Airy tail reaches higher orders), so P(infinity) is the beam's power before truncation, not the
    truncated sum, which put the level inside the first dark ring (3.18 at NA 0.15)."""
    import math

    from levtrap.beams import single_beam
    lam = 1.064e-6
    kw = {}
    for NA in (0.15, 0.5):
        beam = single_beam({"wavelength": lam, "mode": {"type": "lg", "indices": [0, 0]}, "polarisation": "x",
                            "focus": {"kind": "lens", "NA": NA, "filling": 10}}, 1.0)
        assert beam.power < 0.99  # the truncated expansion holds less than the 1 W
        kw[NA] = 2 * math.pi / lam * NA * V.encircled_waist(beam)
    assert kw[0.15] == pytest.approx(5.08, rel=0.01)
    assert kw[0.15] == pytest.approx(kw[0.5], rel=2e-3)


# --- the cavity block's numbers and its shift of the equilibrium (#150) ---------------------------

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


def test_the_depth_along_one_axis_is_that_modes_depth():
    """depth.<unit>.<axis> (#233): a paper that reads its depth along x gets the x mode's, not the lowest barrier."""
    kb = 1.380_649e-23
    r = {"depth": {"J": 2e-20, "K": 2e-20 / kb, "kT": 2e-20 / (kb * 300)},
         "modes": [{"name": "x", "depth": 5e-20}, {"name": "y", "depth": 2e-20}, {"name": "z", "depth": None}]}
    assert V.quantity(r, "depth.K") == pytest.approx(2e-20 / kb)
    assert V.quantity(r, "depth.J.x") == 5e-20
    assert V.quantity(r, "depth.K.x") == pytest.approx(5e-20 / kb)
    assert V.quantity(r, "depth.kT.x") == pytest.approx(5e-20 / (kb * 300))
    assert V.quantity(r, "depth.K.z") is None  # no depth found along z
    assert V.quantity(r, "depth.K.q") is None  # no such mode
    with pytest.raises(KeyError):
        V.quantity(r, "depth.eV.x")


def test_the_lepeshov_si_depths_read_along_x():
    """#233 item 3, recorded in the case: Si's depth curves read along x, the paper's radial direction."""
    import json
    case = json.loads((V.ROOT / "docs/validation/digitised/lepeshov2023/case.json").read_text())
    depth = {c["source"]: c["quantity"] for c in case["curves"] if c["quantity"].startswith("depth")}
    assert [q for s, q in depth.items() if s.startswith("Fig. 3(a), Si ")] == ["depth.K.x", "depth.K.x"]
    assert [q for s, q in depth.items() if s.startswith("Fig. 3(a), SiO2")] == ["depth.K"]
    assert any("#233, item 3" in n for n in case["notes"])
