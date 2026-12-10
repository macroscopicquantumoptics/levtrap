"""Validation against the literature, and cross-checks between models (C4, issue #16).

* :func:`compare_reference`: run a *verified* entry of
  ``docs/validation/references.json`` (C3) through :func:`levtrap.solve.solve`
  and compare each expected value with the computed one, at the entry's
  stated tolerance.
* :func:`mie_vs_dipole`: the same optical tweezer solved with Mie theory and
  with the light as a point dipole, for growing spheres: the stiffness along
  each axis agrees for small spheres and parts as the size parameter grows.
* :func:`pseudo_vs_exact`: a ring Paul trap at growing q: the
  pseudopotential secular frequency against the exact Mathieu one; they part
  as q^2.

``python3 -m levtrap.validation`` writes ``docs/validation/README.md``, the
table of all three, after :data:`CHECKS`: the checks of the physics, each
with the test that holds it, and each paper's status
(:func:`reference_status`). The app's Help -> Validation links that page
(#111).
"""

from __future__ import annotations

import copy
import json
import math
import pathlib
import re
from typing import Any

import numpy as np

from .setup import DEFAULT_SETUP
from .solve import solve

__all__ = [
    "REFERENCES",
    "axial_stiffness",
    "axis_force",
    "compare_reference",
    "force_on_axis",
    "load_references",
    "max_backward_force",
    "mie_vs_dipole",
    "model_of",
    "pseudo_vs_exact",
    "quantity",
    "reference_status",
    "setup_quantity",
    "short_citation",
    "write_readme",
]

ROOT = pathlib.Path(__file__).resolve().parents[2]
REFERENCES = ROOT / "docs" / "validation" / "references.json"
README = ROOT / "docs" / "validation" / "README.md"


def load_references(path: pathlib.Path = REFERENCES) -> dict:
    return json.loads(pathlib.Path(path).read_text())


# --- reading a computed quantity -----------------------------------------------------------

def quantity(result: dict, name: str) -> float | None:
    """A number of a Result by the names references.json uses in ``expected``:

    * ``frequency.x`` / ``.y`` / ``.z``: a mode's frequency [Hz], by name;
    * ``frequency.max`` / ``frequency.min``: the highest / lowest mode;
    * ``depth.kT``, ``depth.K``: the trap depth;
    * ``equilibrium.x`` / ``.y`` / ``.z``: where the particle rests [m];
    * ``gas_damping``: [1/s];
    * ``secular.exact.<axis>`` / ``secular.pseudopotential.<axis>``: Paul secular frequencies [Hz];
    * ``recoil_heating.<axis>``: [phonons/s], photon recoil alone;
    * ``reheating.<axis>``: [phonons/s], recoil plus gas, what a reheating
      measurement with the feedback off sees;
    * ``stiffness.<axis>``: a mode's stiffness [N/m] (#151);
    * ``recoil_ratio.<axis>``: levtrap's own recoil over the trap frequency,
      ``recoil_ratio_dipole.<axis>`` the dipole formula's (physical P_sca) (#139, #149);
    * ``cavity.<key>.<axis>``: a cavity mode's ``coupling``, ``cooling_rate``,
      ``occupation``, ``frequency_shift`` ... [Hz, 1/s, quanta] (#150);
    * ``<quantity>/<quantity>``: a ratio, e.g. ``frequency.y/frequency.x``,
      which a paper that does not state the power at the focus can still
      test: frequency ratios depend on the shape of the focus only.
    """
    if "/" in name:
        top, _, bottom = name.partition("/")
        a, b = quantity(result, top), quantity(result, bottom)
        return None if a is None or not b else a / b
    head, _, tail = name.partition(".")
    if head == "frequency":
        freqs = {m["name"]: m["frequency"] for m in result["modes"] if m.get("frequency")}
        if tail == "max":
            return max(freqs.values(), default=None)
        if tail == "min":
            return min(freqs.values(), default=None)
        return freqs.get(tail)
    if head == "depth":
        return result["depth"].get(tail)
    if head == "equilibrium":
        eq = result.get("equilibrium")
        return None if eq is None else eq["xyz".index(tail)]
    if head == "gas_damping":
        return (result.get("rates") or {}).get("gas_damping")
    if head == "secular":
        kind, _, axis = tail.partition(".")
        return ((result.get("paul") or {}).get("secular") or {}).get(kind, {}).get(axis)
    if head == "stiffness":
        return next((m["stiffness"] for m in result["modes"] if m["name"] == tail), None)
    if head in ("recoil_ratio", "recoil_ratio_dipole"):
        modes = (result.get("recoil_ratio") or {}).get("modes", [])
        key = "levtrap" if head == "recoil_ratio" else "physical"
        return next((m[key] for m in modes if m["name"] == tail), None)
    if head == "cavity":
        key, _, axis = tail.partition(".")
        modes = (result.get("cavity") or {}).get("modes", [])
        return next((m.get(key) for m in modes if m["name"] == axis), None)
    if head in ("recoil_heating", "reheating"):
        rates = result.get("rates") or {}
        return next((m[head] for m in rates.get("modes", []) if m["name"] == tail), None)
    raise KeyError(f"unknown quantity {name!r}")


# --- forces at given points, for papers that plot a force against the offset from the focus -----

def axis_force(setup: dict, axis: str = "z"):
    """F(positions) -> the force along a lab axis [N] with the sphere centred at those
    positions [m] on it; the fields are built once."""
    from .fields import total_force
    from .solve import _mass, build_fields, read_setup
    s, given, _ = read_setup(setup)
    fields = build_fields(s, given, _mass(s["particle"])).fields
    u = np.eye(3)["xyz".index(axis)]

    def force(positions) -> np.ndarray:
        r = np.atleast_1d(np.asarray(positions, dtype=float))[:, None] * u
        # a few points at a time: a large sphere's field at many points at once takes gigabytes
        return np.concatenate([total_force(fields, r[i:i + 8]) @ u for i in range(0, len(r), 8)])
    return force


def force_on_axis(setup: dict, positions, axis: str = "z") -> np.ndarray:
    """The force along a lab axis [N] with the sphere's centre at ``positions``
    [m] on that axis (the other two coordinates 0), with every field of the
    setup: the force a theory paper plots against the offset from the focus,
    e.g. Maia Neto and Nussenzveig's Q(q) = F_z c / (n1 P) at q = z (#147).
    Unlike the ``curves`` block of :func:`levtrap.solve.solve`, which cuts
    through the equilibrium over a fixed box, it is evaluated exactly at the
    points asked, wherever they are, and needs no trap."""
    return axis_force(setup, axis)(positions)


def _golden_min(f, lo: float, hi: float, xtol: float) -> tuple[float, float]:
    """The minimum of a unimodal f on [lo, hi] by golden-section search: (x, f(x))."""
    g = (np.sqrt(5.0) - 1) / 2
    c, d = hi - g * (hi - lo), lo + g * (hi - lo)
    fc, fd = f(c), f(d)
    while hi - lo > xtol:
        if fc < fd:
            hi, d, fd = d, c, fc
            c = hi - g * (hi - lo)
            fc = f(c)
        else:
            lo, c, fc = c, d, fd
            d = lo + g * (hi - lo)
            fd = f(d)
    return (c, fc) if fc < fd else (d, fd)


def max_backward_force(setup: dict, axis: str = "z", reach: float = 3.0, points: int = 241) -> dict:
    """The largest force against the beam on its axis, ``-min_q F(q)`` [N],
    and the q [m] where it is: Maia Neto and Nussenzveig's Q_m (n1 P / c)
    (#147). The axis is scanned over ``+-reach`` radii from the focus
    (``points`` points), then the minimum is refined between the scan points
    either side of it (golden-section search; the engine imports no SciPy, #112)."""
    F = axis_force(setup, axis)
    a = float(setup["particle"]["radius"])
    q = np.linspace(-reach * a, reach * a, points)
    f = F(q)
    i = int(np.clip(np.argmin(f), 1, points - 2))
    zbest, fbest = _golden_min(lambda z: float(F([z])[0]), q[i - 1], q[i + 1], 1e-4 * a)
    fmin, qmin = (fbest, zbest) if fbest < f[i] else (f[i], q[i])
    return dict(force=-float(fmin), position=float(qmin))


def axial_stiffness(setup: dict, axis: str = "z", reach: float = 3.0, points: int = 241) -> dict | None:
    """The stiffness on the beam axis at the stable zero of the force,
    ``-dF/dq`` at ``F(q_eq) = 0`` [N/m], and ``q_eq`` [m]: Maia Neto and
    Nussenzveig's Eq. (12), kappa = -(n1 P / c) dQ/dq at Q(q_eq) = 0 (#147).
    The axis is scanned over ``+-reach`` radii from the focus; the zero where
    the force turns from pushing forward to pushing back (the stable one) is
    refined by Brent's method, the nearest to the focus if there are several,
    and the slope taken by a central difference over 1e-3 radii. None when
    the force has no stable zero in the scan. It reads the force along the
    axis only, without the solve's 3D search, so it also works for spheres
    whose 3D search needs more memory than the machine has."""
    from ._numeric import brentq
    F = axis_force(setup, axis)
    a = float(setup["particle"]["radius"])
    q = np.linspace(-reach * a, reach * a, points)
    f = F(q)
    stable = [i for i in range(points - 1) if f[i] > 0 >= f[i + 1]]
    if not stable:
        return None
    i = min(stable, key=lambda j: abs(q[j] + q[j + 1]))
    q_eq = brentq(lambda z: float(F([z])[0]), q[i], q[i + 1], xtol=1e-7 * a)
    h = 1e-3 * a
    fp, fm = F([q_eq + h, q_eq - h])
    return dict(stiffness=-float(fp - fm) / (2 * h), position=float(q_eq))


def setup_quantity(setup: dict, name: str) -> float | None:
    """A quantity read from the fields at given points, not from a solved
    Result (see :func:`quantity` for those):

    * ``force_on_axis.<axis>@<q>``: the force along a lab axis [N] with the
      sphere centred at q [m] on it (:func:`force_on_axis`), e.g.
      ``force_on_axis.z@0``, the force with the sphere at the focus;
    * ``max_backward_force.<axis>``: ``-min_q F(q)`` along the axis [N]
      (:func:`max_backward_force`);
    * ``axial_stiffness.<axis>``: ``-dF/dq`` at the stable zero of the force
      on the axis [N/m] (:func:`axial_stiffness`).
    """
    head, _, tail = name.partition(".")
    if head == "force_on_axis":
        axis, _, at = tail.partition("@")
        return float(force_on_axis(setup, [float(at)], axis)[0])
    if head == "max_backward_force":
        return max_backward_force(setup, tail)["force"]
    if head == "axial_stiffness":
        out = axial_stiffness(setup, tail)
        return None if out is None else out["stiffness"]
    raise KeyError(f"unknown quantity {name!r}")


SETUP_QUANTITIES = ("force_on_axis", "max_backward_force", "axial_stiffness")


#: The entries of a Result's ``models`` each quantity is computed with: a
#: reheating rate is recoil plus gas, so it names both.
_MODELS_OF = {"stiffness": ("modes",), "recoil_ratio": ("recoil_heating",), "recoil_ratio_dipole": ("recoil_heating",), "cavity": ("cavity",),
              "frequency": ("modes",), "depth": ("modes",), "equilibrium": ("modes",), "gas_damping": ("gas_damping",),
              "recoil_heating": ("recoil_heating",), "reheating": ("recoil_heating", "gas_damping")}


def model_of(result: dict, name: str) -> str:
    """The model(s) behind a quantity of :func:`quantity`, as the Result names
    them, e.g. ``mie`` or ``dipole-pattern + knudsen-interpolation``. A Paul
    secular frequency is the model it names (``secular.exact.z``: ``mathieu``)."""
    head, _, tail = name.partition("/")[0].partition(".")
    if head == "secular":
        kind = tail.partition(".")[0]
        return "mathieu" if kind == "exact" else kind
    models = {m["quantity"]: m["model"] for m in result.get("models", [])}
    return " + ".join(models[q] for q in _MODELS_OF.get(head, ()) if q in models)


def compare_reference(entry: dict) -> list[dict]:
    """Solve a verified entry's Setup; per expected value: the reference, the
    computed value, their ratio, whether it is within the tolerance, and the
    model it was computed with."""
    result = solve(entry["setup"])
    out = []
    for e in entry["expected"]:
        got = quantity(result, e["quantity"])
        ok = got is not None and abs(got / e["value"] - 1) <= e["tolerance_rel"]
        out.append(dict(quantity=e["quantity"], reference=e["value"], computed=got, unit=e["unit"],
                        ratio=None if got is None else got / e["value"], tolerance_rel=e["tolerance_rel"],
                        ok=ok, model=model_of(result, e["quantity"])))
    return out


# --- cross-checks between models ------------------------------------------------------------

def _slope(curve: dict, key: str) -> float:
    """-dF/ds at the middle of a cut [N/m], by a central difference."""
    s, f = np.asarray(curve["position"]), np.asarray(curve[key])
    i = len(s) // 2
    return float(-(f[i + 1] - f[i - 1]) / (s[i + 1] - s[i - 1]))


def mie_vs_dipole(radii=(20e-9, 50e-9, 100e-9, 200e-9, 400e-9)) -> list[dict]:
    """The default tweezer (1064 nm, NA 0.8, silica, in vacuum) at each
    radius: the stiffness along each eigen-axis at the Mie equilibrium, from
    Mie theory and from the dipole approximation (same difference scheme),
    and the size parameter k a."""
    rows = []
    for a in radii:
        s = copy.deepcopy(DEFAULT_SETUP)
        s["particle"]["radius"] = a
        r = solve(s, want=["dipole"])
        if not r["stable"]:
            rows.append(dict(radius=a, size_parameter=r["optical"]["size_parameter"], stable=False))
            continue
        ratio = {name: _slope(c, "dipole") / _slope(c, "force") for name, c in r["curves"].items()}
        rows.append(dict(radius=a, size_parameter=r["optical"]["size_parameter"], stable=True, dipole_over_mie=ratio))
    return rows


def _paul_setup(q: float) -> dict:
    """A ring trap (z0 = r0 / sqrt(2)) for a charged 5 um silica sphere, the RF set for radial |q| = q."""
    from .derived import sphere_mass
    from .fields.paul import E_CHARGE
    radius, density, charge, r0, f_rf = 5e-6, 2200.0, 1e4, 1e-3, 500.0
    mass, omega = sphere_mass(radius, density), 2 * math.pi * f_rf
    V = q * mass * omega**2 * r0**2 / (2 * charge * E_CHARGE)
    return dict(version=1, particle=dict(radius=radius, n=1.45, density=density, charge=charge),
                trap=dict(fields=[dict(kind="paul", geometry="ring", rf_voltage=V, rf_frequency=f_rf,
                                       r0=r0, z0=r0 / math.sqrt(2))]))


def pseudo_vs_exact(qs=(0.05, 0.1, 0.2, 0.3, 0.4, 0.45, 0.5)) -> list[dict]:
    """A ring Paul trap at each radial q (|q_z| = 2 q): the secular
    frequencies of the pseudopotential and of the exact Mathieu solution,
    the model solve() picked, and its warnings."""
    rows = []
    for q in qs:
        r = solve(_paul_setup(q))
        sec = r["paul"]["secular"]
        rows.append(dict(q_radial=q, q_z=abs(r["paul"]["q"]["z"]), model=r["models"][0]["model"],
                         pseudo=sec["pseudopotential"], exact=sec["exact"], stable=r["stable"]))
    return rows


# --- the table ------------------------------------------------------------------------------

def _fmt(v: Any, digits: int = 3) -> str:
    if v is None:
        return "—"
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, (int, float)):
        return f"{v:.{digits}g}"
    return str(v)


# What this page says about the physics, each claim with the test that holds it (#111). GitHub renders
# this README as the app's Help -> Validation page; the links are relative to docs/validation/.
# tests/test_literature.py checks that every linked file exists and every `test_...` named is in one of
# its claim's linked files.
CHECKS = [
    ("OTT's own test values",
     "levtrap reproduces the values of OTT v1's tests: the `testExamples.m` sphere benchmark "
     "(z_eq = 4.0234748e-7 m, k_z, k_x; [`test_examples.py`](../../tests/test_examples.py)), the beam tests "
     "([`test_bsc.py`](../../tests/test_bsc.py)), force and torque "
     "([`test_forcetorque.py`](../../tests/test_forcetorque.py)), the T-matrix "
     "([`test_tmatrix_mie.py`](../../tests/test_tmatrix_mie.py)), translation and rotation "
     "([`test_translate.py`](../../tests/test_translate.py)) and the trap search "
     "([`test_find_traps.py`](../../tests/test_find_traps.py)). The benchmark also runs through `solve` "
     "([`test_solve.py`](../../tests/test_solve.py)) and, in CI, in the browser's Python "
     "([`pyodide_check.mjs`](../../scripts/pyodide_check.mjs))."),
    ("OTT itself",
     "On the two-beam dark trap of arXiv:2607.09896, levtrap's beam agrees with OTT v1 run in MATLAB to 1e-12 "
     "and its forces to 1e-10 ([`test_ott_dark_trap.py`](../../tests/test_ott_dark_trap.py))."),
    ("An independent Mie code",
     "The Mie efficiencies and coefficients match Bohren and Huffman's BHMIE, written apart from levtrap's "
     "T-matrix, to 1e-6 for eight sizes and indices, absorbing ones included "
     "([`test_tmatrix_mie.py`](../../tests/test_tmatrix_mie.py), `test_mie_efficiencies_vs_bohren_huffman`)."),
    ("Energy conservation",
     "Q_ext = Q_sca + Q_abs to 1e-10. For an absorbing sphere, Q_abs matches a volume integral of the "
     "internal field to 0.2 % ([`test_tmatrix_mie.py`](../../tests/test_tmatrix_mie.py), "
     "`test_energy_conservation`). A lossless sphere absorbs none of a focused beam "
     "([`test_analytic.py`](../../tests/test_analytic.py), `test_beam_power_balance_lossless_and_absorbing`)."),
    ("The dipole limit",
     "The force on a 20 nm sphere matches the point-dipole force to 3 % "
     "([`test_analytic.py`](../../tests/test_analytic.py), `test_small_sphere_dipole_limit`). Section 2 "
     "shows where the two part as the sphere grows ([`test_literature.py`](../../tests/test_literature.py))."),
    ("The focus of an objective",
     "levtrap's filled objective matches an independent Richards-Wolf integral. The test holds the focal "
     "intensity to 2e-4 of the peak and the curvature ratios to 1e-3 "
     "([`test_focus_richards_wolf.py`](../../tests/test_focus_richards_wolf.py), "
     "`test_the_filled_objective_is_the_richards_wolf_focus`); [`focus.md`](focus.md) reports 2e-5 at "
     "fillings 0.7 and 1.25. With spherical aberration in the pupil it matches to 2e-5 "
     "(`test_an_aberrated_objective_is_the_richards_wolf_focus_with_that_pupil_phase`)."),
]


def short_citation(entry: dict) -> str:
    """"Jain et al., Phys. Rev. Lett. 116, 243601 (2016)", as the app's preset cards cite a paper."""
    c = entry["citation"]
    # "J. Vovrosh et al. (full author list to be read from the paper)": a note in brackets is not a name
    names = re.sub(r"\s*\([^)]*\)", "", c["authors"])
    authors = [a.strip() for a in names.split(",")]
    etal = authors[0].endswith(" et al.")
    first = authors[0].removesuffix(" et al.").split(" ")[-1]
    more = " et al." if etal or len(authors) > 2 else f" and {authors[1].split(' ')[-1]}" if len(authors) == 2 else ""
    return f"{first}{more}, {c.get('journal') or ''}".rstrip(", ")


def reference_status(entry: dict, rows: list[dict] | None) -> str:
    """One paper's status in words: what agrees, what does not and its issue, and the
    entry's ``check`` (what does match, on what assumption); or why it is not tested.
    ``rows`` is :func:`compare_reference` of a verified entry, None for a wanted one."""
    if rows is None:
        return "not tested: " + untested_reason(entry).removeprefix("read: ")
    good = [r["quantity"] for r in rows if r["ok"]]
    bad = [r["quantity"] for r in rows if not r["ok"]]
    known = entry.get("known_disagreement")
    issue = f" (issue #{known['issue']})" if known else ""
    if not bad:
        text = "agrees: " + ", ".join(good)
    elif not good:
        text = f"disagrees{issue}"
    else:
        text = f"agrees: {', '.join(good)}; disagrees: {', '.join(bad)}{issue}"
    if entry.get("check"):
        text += f"; {entry['check']}"
    return text


def readme() -> str:
    refs = load_references()
    compared = {e["id"]: compare_reference(e) for e in refs["verified"]}
    lines = [
        "# Validation",
        "",
        "Generated by `python3 -m levtrap.validation` (`src/levtrap/validation.py`); do not edit.",
        "`tests/test_literature.py` runs the same comparisons, and checks this file lists every reference.",
        "",
        "What levtrap is checked against, with the test or document behind each claim. `pytest -q` runs",
        "the tests; CI runs them on every push.",
        "",
        "## Checks of the physics",
        "",
    ]
    lines += [f"- **{title}.** {text}" for title, text in CHECKS]
    lines += [
        "",
        "## 1. Published experiments",
        "",
        "The references are [`references.json`](references.json) (C3, issue #15; how they were chosen and read:",
        "[`references.md`](references.md)). Only *verified* entries, whose numbers were read from the paper with",
        "their page, figure or table (or, where the paper leaves out an input, from the authors' code, which the",
        "entry's provenance names), are compared. A disagreement is not fixed by loosening a tolerance: it gets",
        "an issue, and its test is marked `xfail` with the issue number.",
        "",
        "| Paper | Entry | Status |",
        "|---|---|---|",
    ]
    for e in refs["verified"] + refs["wanted"]:
        lines.append(f"| {short_citation(e)} | {e['id']} | {reference_status(e, compared.get(e['id']))} |")
    lines.append("")
    if refs["verified"]:
        lines += ["Every comparison:", "",
                  "| Reference | Quantity | Paper | levtrap | Ratio | Tolerance | Agrees | Model |", "|---|---|---|---|---|---|---|---|"]
        for e in refs["verified"]:
            known = e.get("known_disagreement")
            name = f"{e['id']} (#{known['issue']})" if known else e["id"]
            for c in compared[e["id"]]:
                unit = "" if c["unit"] == "1" else f" {c['unit']}"  # a ratio has no unit
                lines.append(f"| {name} | {c['quantity']} | {_fmt(c['reference'])}{unit} | {_fmt(c['computed'])}{unit} "
                             f"| {_fmt(c['ratio'])} | ±{_fmt(100 * c['tolerance_rel'], 2)} % | {_fmt(c['ok'])} | {c['model']} |")
        lines.append("")
    else:
        lines += ["No entry is verified yet, so nothing is compared.", ""]
    lines += theory_section(refs)
    lines += [
        "## 2. Mie theory against the dipole approximation",
        "",
        "The default tweezer (1064 nm, 200 mW, NA 0.8, silica, in vacuum) at growing radius: the stiffness along",
        "each eigen-axis at the Mie equilibrium in the dipole approximation, over the Mie stiffness (the same",
        "central difference on the same cut). Small spheres agree to a fraction of a percent; the two part by",
        "a few percent at k a ≈ 0.6 and by tens of percent at k a ≈ 1.2, where the dipole approximation also",
        "misplaces the axial equilibrium. At 400 nm Mie theory finds no stable trap at NA 0.8.",
        "",
        "| Radius | k a | x | y | z |",
        "|---|---|---|---|---|",
    ]
    for row in mie_vs_dipole():
        if not row["stable"]:
            lines.append(f"| {_fmt(row['radius'] * 1e9)} nm | {_fmt(row['size_parameter'])} | no stable trap (Mie) | | |")
            continue
        q = row["dipole_over_mie"]
        lines.append(f"| {_fmt(row['radius'] * 1e9)} nm | {_fmt(row['size_parameter'])} | {_fmt(q.get('x'))} | {_fmt(q.get('y'))} | {_fmt(q.get('z'))} |")
    lines += [
        "",
        "## 3. Pseudopotential against the exact Mathieu solution",
        "",
        "A ring Paul trap (z0 = r0/√2, so |q_z| = 2 q_r) at growing q: the secular frequency along z",
        "from the pseudopotential, (Ω/2)·|q|/√2, and from the Mathieu characteristic exponent, β Ω/2.",
        "They part as q²; above |q| = 0.4 solve() uses the exact one and warns; beyond 0.908 there is no",
        "stable solution.",
        "",
        "| q_r | q_z | Pseudopotential f_z | Exact f_z | Exact / pseudo | Model used |",
        "|---|---|---|---|---|---|",
    ]
    for row in pseudo_vs_exact():
        p, x = row["pseudo"].get("z"), row["exact"].get("z")
        ratio = None if (p is None or x is None) else x / p
        hz = lambda v: "—" if v is None else f"{_fmt(v)} Hz"
        lines.append(f"| {_fmt(row['q_radial'])} | {_fmt(row['q_z'])} | {hz(p)} | {hz(x)} | {_fmt(ratio, 4)} | {row['model']} |")
    lines.append("")
    return "\n".join(lines)


def theory_section(refs: dict) -> list[str]:
    """The theory and simulation papers (#151): each entry's status, tolerance and script."""
    lines = [
        "## 1b. Theory and simulation papers",
        "",
        "Theory papers state every input, so they test the physics directly ([`theory.md`](theory.md) gives the",
        "method, issue #151). Each figure is digitised into [`digitised/`](digitised/README.md), its tolerance set",
        "before computing, and [`run.py`](../../examples/validation/run.py) compares levtrap point by point.",
        "",
        "| Paper | Compares | Tolerance | Script | Status |",
        "|---|---|---|---|---|",
    ]
    for e in refs.get("theory", []):
        script = e["script"].split(" ")[0]
        link = f"[`{e['script']}`](../../{script})"
        status = {"pass": "agrees", "fail": "disagrees", "not read": "not read"}[e["status"]]
        lines.append(f"| {e.get('short') or short_citation(e)} (#{e['issue']}) | {e['compares']} | {e['tolerance']} | {link} | **{status}**: {e['why']} |")
    lines.append("")
    return lines


def untested_reason(entry: dict) -> str:
    """Why a wanted entry has no test yet (C4's acceptance: a test or a
    documented reason): its ``why_not_verified``, which every wanted entry
    must carry (a KeyError otherwise)."""
    why = entry["why_not_verified"]
    if not why.strip():
        raise ValueError(f"{entry['id']}: why_not_verified is empty")
    return "read: " + why


def write_readme(path: pathlib.Path = README) -> None:
    pathlib.Path(path).write_text(readme())


if __name__ == "__main__":
    write_readme()
    print(f"wrote {README.relative_to(ROOT)}")
