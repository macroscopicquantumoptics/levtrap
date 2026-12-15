"""C4 (issue #16): levtrap against published experiments, and its models
against each other.

* Every *verified* entry of docs/validation/references.json is solved and
  compared at its stated tolerance. An entry that disagrees is not fixed by
  loosening the tolerance: it gets an issue, and ``known_disagreement:
  {"issue": N}`` in the entry marks its test xfail with that number.
* Every *wanted* entry has a documented reason it is not tested yet.
* docs/validation/README.md is the generated table (``python3 -m
  levtrap.validation``); it must list every reference.
"""

import copy
import json
import re

import pytest

from levtrap import validation as V
from levtrap.solve import solve

REFS = V.load_references()


@pytest.mark.parametrize("entry", REFS["verified"], ids=lambda e: e["id"])
def test_verified_reference_agrees(entry, request):
    known = entry.get("known_disagreement")
    if known:
        # still compared: once the disagreement is resolved the test XPASSes, which fails a
        # strict xfail, so the entry's known_disagreement cannot outlive it
        request.applymarker(pytest.mark.xfail(reason=f"known disagreement, issue #{known['issue']}", strict=True))
    rows = V.compare_reference(entry)
    assert rows, "a verified entry must expect something"
    bad = [r for r in rows if not r["ok"]]
    assert not bad, "; ".join(f"{r['quantity']}: paper {r['reference']} {r['unit']}, levtrap {r['computed']} "
                              f"(tolerance ±{100 * r['tolerance_rel']:.3g} %)" for r in bad)


def test_every_check_is_held_by_a_test():
    """An entry's ``check`` is shown on the app's preset card (#111): each one has its test here."""
    checked = {e["id"] for e in REFS["verified"] + REFS["wanted"] if e.get("check")}
    assert checked == {"jain2016_recoil"}
    for e in REFS["verified"]:
        assert not e.get("check") or e.get("known_disagreement"), f"{e['id']}: a check goes with a known disagreement"


def test_jain_with_the_objective_filled_to_0_7():
    """jain2016_recoil's check (#61, #111): with the objective's back aperture filled to 0.7
    (``focus.filling``, #63), which the paper does not state, every frequency is within
    about 6 % of the paper's (116, 141, 50 kHz against 123, 150, 49) and the power-free
    f_x/f_y is within its own ±5 % (0.824 against 0.82). The entry keeps its stated setup."""
    entry = next(e for e in REFS["verified"] if e["id"] == "jain2016_recoil")
    assert "filled to 0.7" in entry["check"] and "about 6 %" in entry["check"]
    setup = copy.deepcopy(entry["setup"])
    setup["trap"]["fields"][0]["focus"]["filling"] = 0.7
    result = solve(setup)
    paper = {e["quantity"]: e for e in entry["expected"]}
    for axis in "xyz":
        got = V.quantity(result, f"frequency.{axis}")
        assert abs(got / paper[f"frequency.{axis}"]["value"] - 1) < 0.065, (axis, got)
    ratio = paper["frequency.x/frequency.y"]
    assert abs(V.quantity(result, "frequency.x/frequency.y") / ratio["value"] - 1) <= ratio["tolerance_rel"]


def test_every_check_of_the_physics_links_a_test_that_exists():
    """Help -> Validation shows CHECKS (#111): every claim links its test or document, every
    link leads to a file in the repository, and every test named is defined in one of the
    claim's linked files. A renamed or removed test fails here, not as a dead link."""
    here = V.README.parent
    for title, text in V.CHECKS:
        links = re.findall(r"\]\(([^)]+)\)", text)
        assert links, f"{title}: no link to the test or document behind it"
        files = [(here / link).resolve() for link in links]
        for link, path in zip(links, files, strict=True):
            assert path.is_file(), f"{title}: {link} does not exist"
        sources = "\n".join(p.read_text(encoding="utf-8") for p in files)
        for name in re.findall(r"`(test_\w+)`", text):
            assert re.search(rf"^def {name}\(", sources, re.M), f"{title}: {name} is not in {links}"


def test_the_validation_page_links_only_files_that_exist():
    for link in re.findall(r"\]\(([^)#]+)(?:#[^)]*)?\)", V.readme()):
        if not re.match(r"[a-z]+:", link):
            assert (V.README.parent / link).resolve().exists(), link


def test_reference_status_in_words():
    rows = [{"quantity": "frequency.y/frequency.x", "ok": True}, {"quantity": "frequency.y/frequency.z", "ok": False}]
    assert V.reference_status({"known_disagreement": {"issue": 70}}, rows) == \
        "agrees: frequency.y/frequency.x; disagrees: frequency.y/frequency.z (issue #70)"
    assert V.reference_status({}, rows[:1]) == "agrees: frequency.y/frequency.x"
    assert V.reference_status({"known_disagreement": {"issue": 61}, "check": "levtrap gives its frequencies within 6 %"}, rows[1:]) == \
        "disagrees (issue #61); levtrap gives its frequencies within 6 %"
    assert V.reference_status({"id": "x", "why_not_verified": "no power"}, None) == "not tested: no power"


@pytest.mark.parametrize("entry", REFS["wanted"], ids=lambda e: e["id"])
def test_untested_reference_says_why(entry):
    assert V.untested_reason(entry).removeprefix("read: ").strip()


def test_an_untested_reference_without_a_reason_is_refused():
    with pytest.raises(KeyError):
        V.untested_reason({"id": "x"})
    with pytest.raises(ValueError):
        V.untested_reason({"id": "x", "why_not_verified": " "})


NUMBER = re.compile(r"[-+]?\d[\d.]*(e[-+]?\d+)?")


def test_the_table_is_current():
    """The README is what the script writes now: the same text, and the same numbers
    up to their last printed digit (which may differ between numpy builds)."""
    old, new = V.README.read_text(), V.readme()
    assert NUMBER.sub("#", old) == NUMBER.sub("#", new), "run: python3 -m levtrap.validation"
    for a, b in zip(NUMBER.finditer(old), NUMBER.finditer(new), strict=True):
        x, y = float(a.group().rstrip(".")), float(b.group().rstrip("."))
        assert x == pytest.approx(y, rel=0.01, abs=1e-12), f"{a.group()} is now {b.group()}: run python3 -m levtrap.validation"
    for e in REFS["verified"] + REFS["wanted"]:
        assert e["id"] in V.README.read_text()


def test_the_sites_report_is_the_readme():
    """The site's /validation/ page renders app/src/validation/report.json: rendered as markdown it is
    the README, so the two pages say the same, number for number."""
    data = json.loads(V.REPORT.read_text(encoding="utf-8"))
    assert V.readme(data) == V.README.read_text(), "run: python3 -m levtrap.validation"
    assert [g["id"] for g in data["groups"]] == [g["id"] for g in V.CHECK_GROUPS]
    assert {p["id"] for p in data["papers"]} == {e["id"] for e in REFS["verified"] + REFS["wanted"]}


def test_quantity_names():
    r = {"modes": [{"name": "x", "frequency": 2.0}, {"name": "z", "frequency": 1.0}], "depth": {"kT": 5.0},
         "rates": {"gas_damping": 3.0, "modes": [{"name": "x", "recoil_heating": 7.0, "reheating": 8.0}]},
         "paul": {"secular": {"exact": {"z": 9.0}}}}
    assert [V.quantity(r, q) for q in ("frequency.x", "frequency.max", "frequency.min", "depth.kT", "gas_damping",
                                       "recoil_heating.x", "reheating.x", "secular.exact.z", "frequency.y",
                                       "frequency.x/frequency.z", "frequency.x/frequency.y")] == [2, 2, 1, 5, 3, 7, 8, 9, None, 2, None]
    with pytest.raises(KeyError):
        V.quantity(r, "colour")



def test_each_quantity_names_its_own_model():
    """The table's Model column: a reheating rate is recoil plus gas, not the modes' model."""
    r = {"models": [{"quantity": "modes", "model": "mie"}, {"quantity": "gas_damping", "model": "knudsen"},
                    {"quantity": "recoil_heating", "model": "dipole-pattern"}]}
    assert [V.model_of(r, q) for q in ("frequency.y", "depth.kT", "gas_damping", "recoil_heating.y", "reheating.y",
                                       "secular.exact.z", "secular.pseudopotential.x", "frequency.y/frequency.z")] == \
        ["mie", "mie", "knudsen", "dipole-pattern", "dipole-pattern + knudsen", "mathieu", "pseudopotential", "mie"]

# --- cross-checks between models -----------------------------------------------------------

@pytest.fixture(scope="module")
def dipole_rows():
    return V.mie_vs_dipole(radii=(20e-9, 50e-9, 200e-9))


def test_small_spheres_agree_with_the_dipole_approximation(dipole_rows):
    for row in dipole_rows[:2]:
        assert row["stable"]
        for axis, ratio in row["dipole_over_mie"].items():
            assert ratio == pytest.approx(1, abs=0.02), (row["radius"], axis)
    # the agreement tightens as the sphere shrinks: the gap goes as (k a)^2
    small, mid = (max(abs(q - 1) for q in r["dipole_over_mie"].values()) for r in dipole_rows[:2])
    assert small < mid / 3


def test_large_spheres_part_from_the_dipole_approximation(dipole_rows):
    """The cross-check has teeth: at k a = 1.2 the dipole stiffness is off by tens of percent."""
    big = dipole_rows[2]
    assert big["size_parameter"] > 1
    assert max(abs(q - 1) for q in big["dipole_over_mie"].values()) > 0.2


def test_pseudopotential_against_exact_mathieu():
    rows = V.pseudo_vs_exact(qs=(0.05, 0.1, 0.2, 0.3, 0.5))
    for row in rows:
        p, x = row["pseudo"]["x"], row["exact"]["x"]
        # a = 0: the exact frequency is above the pseudopotential, by at most q^2 (relative)
        assert x > p and x / p - 1 <= row["q_radial"] ** 2
    small = [r for r in rows if r["q_z"] <= 0.4]
    assert all(r["model"] == "pseudopotential" for r in small)
    assert all(r["model"] == "mathieu" for r in rows if r["q_z"] > 0.4)
    # the gap grows as q^2: halving q quarters it
    gap = {r["q_radial"]: r["exact"]["z"] / r["pseudo"]["z"] - 1 for r in rows if r["exact"]["z"]}
    assert gap[0.1] / gap[0.05] == pytest.approx(4, rel=0.1)
    # |q_z| = 1.0, beyond 0.908: no stable solution along z
    last = rows[-1]
    assert last["q_z"] == pytest.approx(1.0) and last["exact"]["z"] is None and not last["stable"]


def test_tebbenjohanns_the_filled_objective_misses_the_axial_ratio():
    """tebbenjohanns2021_ratios (#270) passes with the Gaussian-NA lens. The ideal filled objective of the
    same NA, physically the closer model, is kept visible: at every filling from 0.5 to 2 its f_y/f_z is
    at least 15 % above the measured 3.21 (its axial frequency too soft), and f_y/f_x below 1.23."""
    entry = next(e for e in REFS["verified"] if e["id"] == "tebbenjohanns2021_ratios")
    paper = {e["quantity"]: e["value"] for e in entry["expected"]}
    for filling in (0.5, 0.7, 1.0, 1.5, 2.0):
        setup = copy.deepcopy(entry["setup"])
        setup["trap"]["fields"][0]["focus"]["filling"] = filling
        result = solve(setup)
        assert V.quantity(result, "frequency.y/frequency.z") > 1.15 * paper["frequency.y/frequency.z"], filling
        assert V.quantity(result, "frequency.y/frequency.x") < paper["frequency.y/frequency.x"], filling


def test_the_axial_frequency_is_too_stiff_in_every_tweezer_experiment():
    """AXIAL_PATTERN (#270), on the validation page and in the app's Checks panel: with the lens each entry
    uses, levtrap's axial frequency is stiffer against the transverse ones than measured in all three
    tweezer experiments; f_z/f_y about 12 % high for Jain et al., f_y/f_z 7 % and 3 % low for Zheng et al.
    and Tebbenjohanns et al."""
    expected = {"jain2016_recoil": ("frequency.z/frequency.y", 1.12), "zheng2020_ratios": ("frequency.y/frequency.z", 0.93),
                "tebbenjohanns2021_ratios": ("frequency.y/frequency.z", 0.966)}
    for entry in REFS["verified"]:
        if entry["id"] not in expected:
            continue
        q, ratio = expected[entry["id"]]
        row = next(r for r in V.compare_reference(entry) if r["quantity"] == q)
        assert row["ratio"] == pytest.approx(ratio, abs=0.01), (entry["id"], row["ratio"])
    # Jain et al.'s second sphere compares no ratio; it is the same experiment
    assert {e["id"] for e in REFS["verified"] if e["slot"] == "single_beam_tweezer"} - {"jain2016_recoil_r527"} == set(expected)
    for words in ("all three", "Jain", "Zheng", "Tebbenjohanns", "#61", "#70", "#270"):
        assert words in V.AXIAL_PATTERN


# --- experiments compared as experimentalists do (#281) -------------------------------------------

#: Each experiment's verdict (#281), held here: a change needs a cause (#282), never a wider tolerance.
VERDICTS = {
    "jain2016_recoil": V.DIFFERS,  # after calibrating on f_x: f_y +14 %, f_z +28 % (#61)
    "jain2016_recoil_r527": V.DIFFERS,  # the reheating, 0.57 times the measured (#61)
    "zheng2020_ratios": V.DIFFERS,  # after calibrating on f_x: f_z +10 % (#70)
    "illetschek2026_ws2_dark_trap": V.AGREES,  # every input given, nothing calibrated
    "tebbenjohanns2021_ratios": V.CALIBRATED,  # after calibrating on f_x: f_y −0.7 %, f_z +2.7 %
}


def test_every_experiment_has_a_verdict():
    assert set(VERDICTS) == {e["id"] for e in REFS["verified"]}


@pytest.mark.parametrize("entry", REFS["verified"], ids=lambda e: e["id"])
def test_experiment_verdict(entry):
    rows, replication = V.compare_reference(entry), V.replicate(entry)
    verdict = V.classify(entry, rows, replication)
    assert verdict["kind"] == VERDICTS[entry["id"]], verdict
    if verdict["kind"] == V.DIFFERS:
        assert verdict["reason"] and (not entry.get("known_disagreement") or f"#{entry['known_disagreement']['issue']}" in verdict["reason"])


@pytest.mark.parametrize("entry", [e for e in REFS["verified"] if e.get("replication")], ids=lambda e: e["id"])
def test_a_replication_calibrates_one_transverse_frequency_and_predicts_the_rest(entry):
    """The rule set before running (#281): the power on f_x, the other frequencies within ±5 %, the lens as committed."""
    rep = entry["replication"]
    assert rep["calibrate_on"] == "frequency.x" and rep["tolerance_rel"] == 0.05 and rep["unstated"]
    assert {m["quantity"] for m in rep["measured"]} == {"frequency.x", "frequency.y", "frequency.z"}
    rows = V.replicate(entry)
    calibrated = [r for r in rows if r["calibrated"]]
    assert len(calibrated) == 1 and calibrated[0]["ratio"] == pytest.approx(1, abs=2e-4)


def test_tebbenjohanns_calibrated_on_f_x_predicts_f_y_and_f_z():
    """The paper-mode example (#272) and the validation page say the same: f_y −0.7 %, f_z +2.7 %."""
    entry = next(e for e in REFS["verified"] if e["id"] == "tebbenjohanns2021_ratios")
    got = {r["quantity"]: r["ratio"] for r in V.replicate(entry)}
    assert got["frequency.y"] == pytest.approx(0.993, abs=0.002)
    assert got["frequency.z"] == pytest.approx(1.027, abs=0.002)


def test_the_page_lists_reproduced_experiments_before_the_differences():
    """The validation page's order (#281): the exact checks, what levtrap reproduces, what partly agrees, then the
    open differences; every comparison stays on it."""
    text = V.README.read_text()
    order = ["## Against other codes", "## Theory and simulation papers that agree", "## Experiments reproduced",
             "## Theory and simulation papers that partly agree", "## Open differences", "## Every comparison"]
    at = [text.index(h) for h in order]
    assert at == sorted(at)
    reproduced = text[text.index("## Experiments reproduced"):text.index("## Theory and simulation papers that partly agree")]
    differences = text[text.index("## Open differences"):text.index("## Not compared yet")]
    for entry, verdict in VERDICTS.items():
        assert (f"({entry})" in differences) == (verdict == V.DIFFERS), entry
        if verdict != V.DIFFERS:
            assert f"| {entry} |" in reproduced, entry
    every = text[text.index("## Every comparison"):]
    for e in REFS["verified"]:
        assert f"| {e['id']} " in every


def test_every_open_difference_says_what_has_been_found():
    """#282: every experiment that differs, and every theory entry whose figures disagree, carries a cause: an
    outcome from the list, what was found, and notes that exist. The page lists each under Open differences."""
    root = V.README.parents[2]
    theory = [e for e in REFS["theory"] if e["status"] == "fail" or e.get("digitised_status") == "fail"]
    differing = [e for e in REFS["verified"] if VERDICTS.get(e["id"]) == V.DIFFERS]
    assert differing and theory
    text = V.README.read_text()
    found = text[text.index("### What has been found"):text.index("## Not compared yet")]
    for e in differing + theory:
        c = e.get("cause")
        assert c, e["id"]
        assert c["outcome"] in V.CAUSE_OUTCOMES, e["id"]
        assert c["text"].strip(), e["id"]
        for note in c["diagnostics"]:
            assert note.startswith("docs/validation/diagnostics/") and (root / note).is_file(), note
        assert f"({e['id']}): **{V.CAUSE_OUTCOMES[c['outcome']]}.**" in found, e["id"]
    # an entry that agrees carries no cause: there is nothing to explain
    for e in REFS["verified"]:
        if VERDICTS.get(e["id"]) != V.DIFFERS:
            assert "cause" not in e, e["id"]
