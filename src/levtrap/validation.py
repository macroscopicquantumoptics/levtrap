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

``python3 -m levtrap.validation`` writes ``docs/validation/README.md`` and
``app/src/validation/report.json`` from one :func:`report`: the checks of the
physics in their groups (:data:`CHECK_GROUPS`), each with the test that holds
it, each paper's status (:func:`reference_status`), every comparison and the
two model cross-checks. The site's /validation/ page renders the JSON; the
app's Help -> Validation links it (#111).
"""

from __future__ import annotations

import copy
import json
import math
import pathlib
import re
from typing import Any

import numpy as np

from .derived import KB
from .setup import DEFAULT_SETUP
from .solve import solve

__all__ = [
    "CHECK_GROUPS",
    "AXIAL_PATTERN",
    "CHECKS",
    "REFERENCES",
    "report",
    "at_focus",
    "axial_stiffness",
    "axis_force",
    "cavity_shift",
    "compare_reference",
    "encircled_waist",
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
    "theory_scripts",
    "without_cavity",
    "write_readme",
]

ROOT = pathlib.Path(__file__).resolve().parents[2]
REFERENCES = ROOT / "docs" / "validation" / "references.json"
README = ROOT / "docs" / "validation" / "README.md"


def load_references(path: pathlib.Path = REFERENCES) -> dict:
    return json.loads(pathlib.Path(path).read_text())


# --- reading a computed quantity -----------------------------------------------------------

def quantity(result: dict, name: str, NA: float | None = None) -> float | None:
    """A number of a Result by the names references.json uses in ``expected``:

    * ``frequency.x`` / ``.y`` / ``.z``: a mode's frequency [Hz], by name;
    * ``frequency.max`` / ``frequency.min``: the highest / lowest mode;
    * ``depth.kT``, ``depth.K``: the trap depth, the lowest barrier over the
      mode axes and the diagonals; ``depth.<J|K|kT>.<axis>`` the depth along
      one mode's axis, by name (#233: a paper that reads its depth along x);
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
    * ``cross_section.sca``: the plane-wave Mie scattering cross section
      sigma_sca = Q_sca pi a^2 [m^2], i.e. (2 pi / k^2) sum (2l+1)(|a_l|^2 + |b_l|^2)
      with k in the medium; a from the Result's mass and density (#148);
    * ``pattern.<path>``: a number of the Result's ``pattern`` block (solve with
      ``want=["pattern"]``) by its dotted path, e.g.
      ``pattern.at_trap_NA.backward.information.z`` or ``pattern.P_sca``. A
      path that ends on a list over the block's NA ladder, such as
      ``pattern.information_efficiency.backward.z`` (the fraction of the 4 pi
      information on z collected in a cone of half-angle asin(NA / n_medium)
      about -z), needs ``NA``: the value at that rung, None if NA is not on
      the ladder (#148);
    * ``recoil_localization.<axis>``: the recoil localization parameter
      Lambda_u = Gamma_u / r0u^2 = 2 m Omega_u Gamma_u / hbar = T_uu / hbar
      [1/(s m^2)], T = sum_f M_f / omega_f the information tensor of
      :func:`levtrap.rates.information_tensors` (beam photons, scattered
      photons and their interference); it does not depend on the trap
      frequency. Read from :func:`at_focus`'s ``information`` (#149);
    * ``detection_efficiency.<backward|forward>.<axis>``: the fraction of the
      4 pi position information on the axis collected by a cone of
      half-angle asin(NA / n_medium) about -z (backward) or +z (forward),
      the pattern block's ``information_efficiency`` at ``NA`` (on its NA
      ladder; None off it) (#149);
    * ``focus.waist_encircled``: the radius [m] of the focal-plane circle
      through which 1 - e^-2 of the first beam's power passes
      (:func:`encircled_waist`; from :func:`at_focus` with ``waist``) (#149);
    * ``cavity.<key>``: a number of the cavity block itself, such as
      ``cavity.photons`` (the steady photons in the cavity, |alpha_c|^2) or
      ``cavity.dispersive_shift`` [Hz], the shift of the cavity's resonance by
      the particle (#150);
    * ``<quantity>/<quantity>``: a ratio, e.g. ``frequency.y/frequency.x``,
      which a paper that does not state the power at the focus can still
      test: frequency ratios depend on the shape of the focus only.
    """
    if "/" in name:
        top, _, bottom = name.partition("/")
        a, b = quantity(result, top), quantity(result, bottom)
        return None if a is None or not b else a / b
    head, _, tail = name.partition(".")
    if head == "cross_section":
        if tail != "sca":
            raise KeyError(f"unknown quantity {name!r}")
        p = result["particle"]
        radius = (3 * p["mass"] / (4 * math.pi * p["density"])) ** (1 / 3)
        return result["optical"]["Qsca"] * math.pi * radius**2
    if head == "pattern":
        return _pattern_value(result, tail, NA)
    if head == "recoil_localization":
        info = result.get("information")
        if info is None:
            raise KeyError("recoil_localization needs the information tensor: use at_focus()")
        i = "xyz".index(tail)
        return float(info["total"][i][i]) / HBAR
    if head == "detection_efficiency":
        way, _, axis = tail.partition(".")
        det = result.get("detection")
        if det is not None and NA is not None:
            key = (way, round(NA, 12))
            if key not in det["cache"]:
                from .pattern import DIRECTIONS
                det["cache"][key] = information_efficiency(det["fields"], NA, DIRECTIONS[way], result["n_medium"])
            return float(det["cache"][key]["xyz".index(axis)])
        pattern = result.get("pattern")
        if pattern is None:
            raise KeyError("detection_efficiency needs the pattern block: at_focus(..., want=['pattern'])")
        if NA is None:
            raise KeyError(f"{name} needs the collection NA")
        j = next((k for k, na in enumerate(pattern["NA"]) if abs(na - NA) < 1e-9), None)
        return None if j is None else float(pattern["information_efficiency"][way][axis][j])
    if head == "focus":
        return (result.get("focus") or {}).get(tail)
    if head == "frequency":
        freqs = {m["name"]: m["frequency"] for m in result["modes"] if m.get("frequency")}
        if tail == "max":
            return max(freqs.values(), default=None)
        if tail == "min":
            return min(freqs.values(), default=None)
        return freqs.get(tail)
    if head == "depth":
        unit, _, axis = tail.partition(".")
        if not axis:
            return result["depth"].get(unit)
        # along one mode's axis (#233): the mode's own depth [J], in the units of the reported depth
        mode = next((m for m in result.get("modes") or [] if m["name"] == axis), None)
        if mode is None or mode.get("depth") is None:
            return None
        if unit not in ("J", "K", "kT"):
            raise KeyError(f"unknown quantity {name!r}")
        J = float(mode["depth"])
        if unit == "J":
            return J
        if unit == "K":
            return J / KB
        reported = result["depth"]
        return J * reported["kT"] / reported["J"] if reported.get("J") else None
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
        block = result.get("cavity") or {}
        if not axis:
            value = block.get(key)
            return None if value is None or isinstance(value, (dict, list)) else float(value)
        return next((m.get(key) for m in block.get("modes", []) if m["name"] == axis), None)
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


def _pattern_value(result: dict, path: str, NA: float | None) -> float | None:
    """A number of ``result["pattern"]`` by dotted path; a list over the NA ladder is read at ``NA``."""
    node: Any = result.get("pattern")
    if node is None:
        raise KeyError("the Result has no pattern block: solve with want=[\"pattern\"]")
    for k in path.split("."):
        if not isinstance(node, dict) or k not in node:
            return None
        node = node[k]
    if isinstance(node, list):
        if NA is None:
            raise KeyError(f"pattern.{path} is a list over the NA ladder: give NA")
        ladder = result["pattern"]["NA"]
        i = next((j for j, na in enumerate(ladder) if abs(na - NA) < 1e-9), None)
        return None if i is None else float(node[i])
    return None if node is None else float(node)


def without_cavity(setup: dict) -> dict:
    """The setup with its cavity taken out: the same particle in the same beams."""
    out = copy.deepcopy(setup)
    out["trap"]["fields"] = [f for f in out["trap"]["fields"] if f.get("kind") != "cavity"]
    return out


def cavity_shift(result: dict, bare: dict, axis: str) -> float | None:
    """How far the cavity moves the particle's equilibrium along ``axis`` [m]:
    the equilibrium of ``result`` (the setup with its cavity) minus that of
    ``bare`` (the same setup solved without it, :func:`without_cavity`). This
    is the displacement 2 beta_j r_0j of Gonzalez-Ballestero et al. (2019),
    Fig. 3(a), with whatever offset the beams alone give (along z, the Mie
    scattering force's) taken out (#150)."""
    a, b = quantity(result, f"equilibrium.{axis}"), quantity(bare, f"equilibrium.{axis}")
    return None if a is None or b is None else a - b


#: The entries of a Result's ``models`` each quantity is computed with: a
#: reheating rate is recoil plus gas, so it names both.
_MODELS_OF = {"recoil_localization": ("recoil_heating",), "detection_efficiency": ("pattern",), "focus": ("focus",),
              "stiffness": ("modes",), "pattern": ("pattern",), "cross_section": (), "recoil_ratio": ("recoil_heating",),
              "recoil_ratio_dipole": ("recoil_heating",), "cavity": ("cavity",),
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


# --- experiments compared as experimentalists do (#281) ---------------------------------------

#: How an experiment compares, in the order the validation page lists them (#281).
AGREES, CALIBRATED, DIFFERS = "agrees", "agrees after calibrating the unstated power", "differs"


def _axis_label(q: str) -> str:
    """"frequency.x" -> "f_x", "reheating.y" -> "the reheating rate along y"."""
    if q.startswith("frequency."):
        return "f_" + q.removeprefix("frequency.")
    if q.startswith("reheating."):
        return "the reheating rate along " + q.removeprefix("reheating.")
    return q


def replicate(entry: dict) -> list[dict] | None:
    """An experiment whose power at the focus is not stated, compared as its authors would (#281): the power is
    calibrated on the entry's ``replication.calibrate_on`` (levtrap.calibrate.calibrate_power), and every other
    measured frequency is predicted with the entry's lens as committed. One row per measured frequency: the paper's
    value, levtrap's, their ratio, ``calibrated`` for the one the power was set on, and ``ok`` (within the
    tolerance; the calibrated one trivially). None for an entry without ``replication``."""
    rep = entry.get("replication")
    if not rep:
        return None
    from .calibrate import calibrate_power

    on = rep["calibrate_on"]
    measured = {m["quantity"]: m["value"] for m in rep["measured"]}
    fit = calibrate_power(entry["setup"], on.removeprefix("frequency."), measured[on])
    rows = []
    for m in rep["measured"]:
        got = quantity(fit["result"], m["quantity"])
        calibrated = m["quantity"] == on
        ok = calibrated or (got is not None and abs(got / m["value"] - 1) <= rep["tolerance_rel"])
        rows.append(dict(quantity=m["quantity"], reference=m["value"], computed=got, unit="Hz",
                         ratio=None if got is None else got / m["value"], tolerance_rel=rep["tolerance_rel"],
                         calibrated=calibrated, ok=ok))
    return rows


def classify(entry: dict, rows: list[dict], replication: list[dict] | None) -> dict:
    """One experiment's verdict (#281): ``kind`` is AGREES (every stated input given, nothing calibrated, every
    compared number within its tolerance), CALIBRATED (the unstated power calibrated on one frequency, every other
    frequency predicted within its tolerance) or DIFFERS; ``calibrated_on`` ("f_x") and ``reason``, the misses in a
    phrase ("after calibrating the power on f_x, f_z is 10 % high"), with the issue that tracks them."""
    known = entry.get("known_disagreement")
    issue = f" (issue #{known['issue']})" if known else ""
    if replication is not None:
        on = _axis_label(entry["replication"]["calibrate_on"])
        bad = [r for r in replication if not r["ok"]]
        if not bad:
            return dict(kind=CALIBRATED, calibrated_on=on, reason=None)
        misses = ", ".join(f"{_axis_label(r['quantity'])} is {abs(100 * (r['ratio'] - 1)):.0f} % "
                           f"{'high' if r['ratio'] > 1 else 'low'}" for r in bad)
        return dict(kind=DIFFERS, calibrated_on=on, reason=f"after calibrating the power on {on}, {misses}{issue}")
    bad = [r for r in rows if not r["ok"]]
    if not bad:
        return dict(kind=AGREES, calibrated_on=None, reason=None)
    misses = ", ".join(f"{_axis_label(r['quantity'])} is {_fmt(r['ratio'])} times the paper's" for r in bad)
    return dict(kind=DIFFERS, calibrated_on=None, reason=f"{misses}{issue}")


# --- the particle held at a point (#149) ---------------------------------------------------

HBAR = 1.054_571_817e-34  # reduced Planck constant [J s]


def at_focus(setup: dict, want=(), r=(0.0, 0.0, 0.0)) -> dict:
    """What the light does to a particle held at ``r`` (the beams' common focus
    by default), whatever the forces there: a theory paper that puts the
    particle at the focus (Maurer et al., #149) does not ask where it would
    rest, and at a node of a standing wave or for a large sphere there is no
    stable equilibrium there. No trap is searched.

    Returns ``particle`` (``mass`` [kg]), ``optical`` (``P_sca``, ``P_abs``
    [W]), ``information``: the information tensor of
    :func:`levtrap.rates.information_tensors`, ``scattered``, ``incident``,
    ``cross`` and ``total`` (3x3, sum_f M_f / omega_f [J/m^2]); with
    ``"pattern"`` in ``want`` the ``pattern`` block at r
    (:func:`levtrap.solve.pattern_result`); with ``"detection"`` what
    :func:`information_efficiency` needs for a ``detection_efficiency``
    quantity (the pattern block's fractions without its whole-sphere grids,
    which take minutes for a filled objective's beam); with ``"waist"``
    ``focus``:
    ``waist_encircled`` of the first beam (:func:`encircled_waist`).
    ``models`` as a Result's.
    """
    from .rates import information_tensors
    from .solve import _mass, build_fields, pattern_result, read_setup

    s, given, warnings = read_setup(setup)
    mass = _mass(s["particle"])
    out: dict[str, Any] = dict(particle=dict(mass=mass), n_medium=float(s["environment"]["medium_index"]),
                               warnings=warnings, models=[])
    if "waist" in want:
        from .beams import single_beam
        beam = next(f for f in s["trap"]["fields"] if f["kind"] == "beam")
        out["focus"] = dict(waist_encircled=encircled_waist(single_beam(beam, float(s["environment"]["medium_index"]))))
        out["models"].append(dict(quantity="focus", model="vswf focal field, Poynting flux", validity="ok", notes=[]))
        if set(want) == {"waist"}:
            return out
    light = build_fields(s, given, mass)
    r = np.asarray(r, dtype=float)
    parts = [f.scattering(r) for f in light.optical]
    if any("k" not in p for p in parts):
        raise ValueError("a field scatters nothing at this point: no position information")
    tens = information_tensors(parts, float(s["environment"]["medium_index"]))
    tens["total"] = tens["scattered"] + tens["incident"] + tens["cross"]
    out["optical"] = dict(P_sca=sum(p["P_sca"] for p in parts), P_abs=sum(p["P_abs"] for p in parts))
    out["information"] = {k: np.asarray(v).tolist() for k, v in tens.items()}
    out["models"].append(dict(quantity="recoil_heating", model="information", validity="ok",
                              notes=["the particle held at a point; no equilibrium searched"]))
    if "pattern" in want:
        out["pattern"] = pattern_result(s, r, light.optical)
        out["models"].append(dict(quantity="pattern", model="mie", validity="ok", notes=[]))
    if "detection" in want:
        out["detection"] = dict(fields=[(f.incident_at(r), f.T) for f in light.optical], cache={})
    return out


def information_efficiency(fields, NA: float, direction, n_medium: float = 1.0) -> np.ndarray:
    """The fraction of the 4 pi position information on x, y, z that a cone
    of half-angle asin(NA / n_medium) about ``direction`` collects: the
    pattern block's ``information_efficiency`` (:func:`levtrap.pattern.pattern_block`)
    for one NA and one direction, computed the cheaper way of
    :func:`levtrap.pattern.recoil_information` (the incident beam cut to the
    particle's order + 2, dF/du = G_u - i k n_u F; #149).

    ``fields``: ``(beam, T)`` pairs, each beam expanded about the particle in
    the lab orientation (:meth:`levtrap.fields.OpticalField.incident_at`);
    fields that do not interfere add their information, each weighted by
    1 / omega as the pattern block weights it. Returns (3,)."""
    from .pattern import _min_nodes, _na_angles, cone_grid, far_field, sphere_grid

    k_ref = abs(fields[0][0].k_medium)
    cone, total = np.zeros(3), np.zeros(3)
    for ibeam, T in fields:
        T = T.to_type("scattered") if T.type == "total" else T
        k = abs(ibeam.k_medium)
        h = (2 * np.pi / k) * 1e-4
        b = ibeam.set_Nmax(min(ibeam.Nmax, int(np.max(T.Nmax)) + 2))
        s0, _ = b.scatter(T)
        N = s0.Nmax
        A, B = [2 * s0.a[:, 0]], [2 * s0.b[:, 0]]
        for j in range(3):
            e = np.zeros(3)
            e[j] = h
            sp = b.scatter(T, position=e)[0].set_Nmax(N)
            sm = b.scatter(T, position=-e)[0].set_Nmax(N)
            A.append((sp.a[:, 0] - sm.a[:, 0]) / h)
            B.append((sp.b[:, 0] - sm.b[:, 0]) / h)
        A, B = np.stack(A, axis=1), np.stack(B, axis=1)
        nt, nph = _min_nodes(N)

        def info(th, ph, w):
            Ft, Fp = far_field(A, B, th, ph)
            n = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], axis=1)
            F = np.stack([Ft[:, 0], Fp[:, 0]], axis=1)[:, :, None]       # (npts, 2, 1)
            G = np.stack([Ft[:, 1:], Fp[:, 1:]], axis=1)                 # (npts, 2, 3)
            dF = G - 1j * k * n[:, None, :] * F
            return (w[:, None] * np.sum(np.abs(dF) ** 2, axis=1)).sum(axis=0) * (k_ref / k)

        total += info(*sphere_grid(nt + 1, nph + 2))
        th, ph, w, _ = cone_grid(direction, _na_angles(NA, n_medium), nt + 1, nph + 2)
        cone += info(th, ph, w)
    return cone / total


def encircled_waist(beam, fraction: float = 1 - math.exp(-2), nr: int = 1200, nphi: int = 16, power: float = 1.0,
                    reach: float = 0.8) -> float:
    """The radius [m] of the circle in the focal plane (z = 0, perpendicular
    to the beam's axis z in its own frame) through which ``fraction`` of the
    beam's power passes: P(a) = integral over rho < a of Re(E x H*) . e_z
    (Maurer et al., App. B 1, Eq. (B14); 1 - e^-2, the Gaussian beam's
    1/e^2 radius, by default).

    ``beam`` is a regular :class:`levtrap.bsc.Bsc` (a unit beam of
    :func:`levtrap.beams.single_beam`). In the units of
    :func:`levtrap.vswf.em_field`, the power through a plane is
    4 k^2 integral Re(E x H*) . dA, and the limit a -> infinity is the
    beam's power, ``power``, which is used for it: an overfilled aperture's
    focus has Airy rings, whose power converges only slowly with a.
    ``power`` is the power before truncation, 1 W for a unit beam of
    :func:`levtrap.beams.single_beam` (scaled by its far field, #157), not
    the truncated expansion's ``beam.power``: a hard aperture's Airy tail
    reaches orders past Nmax (at NA 0.15 and Nmax 100 the expansion holds
    0.96 W), and taking P(infinity) from it put the 1 - e^-2 level inside
    the first dark ring, k NA w 3.2 in place of 5.05 (#234). The flux is
    integrated out to k r = ``reach`` x Nmax (0.8: as far as the expansion holds the
    field): phi on ``nphi`` midpoints (the x-polarised flux has only low harmonics in
    phi), rho by the midpoint rule on ``nr`` rings, then linear
    interpolation of the cumulative power."""
    from .special import combined_index, rtpv2xyzv
    from .vswf import em_field

    k = abs(beam.k_medium)
    a, b = beam.a[:, 0], beam.b[:, 0]
    nz = np.nonzero(np.abs(a) + np.abs(b))[0]
    n, m = combined_index(nz + 1)
    target = fraction * power
    rmax = reach * beam.Nmax / k  # the expansion holds the field out to k r ~ Nmax
    # one pass over the whole range: the 1 - e^-2 level of an overfilled lens's focus lies near the
    # plateau of its first dark ring, where a coarse first guess can land on the wrong side
    rho = (np.arange(nr) + 0.5) * rmax / nr
    phi = (np.arange(nphi) + 0.5) * 2 * math.pi / nphi
    R_, P_ = np.meshgrid(rho, phi, indexing="ij")
    rr, pp = R_.ravel(), P_.ravel()
    tt = np.full_like(rr, math.pi / 2)
    E, H = em_field(k * rr, tt, pp, beam.basis, n, m, a[nz], b[nz], calc_h=True)
    Ex = np.stack(rtpv2xyzv(E[:, 0], E[:, 1], E[:, 2], tt, pp), -1)
    Hx = np.stack(rtpv2xyzv(H[:, 0], H[:, 1], H[:, 2], tt, pp), -1)
    Sz = np.real(np.cross(Ex, Hx.conj()))[:, 2].reshape(R_.shape)
    ring = 4 * k**2 * Sz.mean(axis=1) * 2 * math.pi * rho * (rmax / nr)
    cum = np.concatenate([[0.0], np.cumsum(ring)])
    edges = np.arange(nr + 1) * rmax / nr
    i = int(np.searchsorted(cum, target))
    if i == 0 or i > nr:
        raise ValueError("the encircled power does not reach the fraction where the expansion holds the field")
    w = float(edges[i - 1] + (target - cum[i - 1]) / (cum[i] - cum[i - 1]) * (edges[i] - edges[i - 1]))
    return w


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


# What this page says about the physics, each claim with the test that holds it (#111), in groups by
# what levtrap is checked against. docs/validation/README.md and the site's /validation/ page both show
# them (:func:`report`); the links are relative to docs/validation/. tests/test_literature.py checks that
# every linked file exists and every `test_...` named is in one of its claim's linked files.
CHECK_GROUPS = [
    {
        "id": "codes",
        "title": "Against other codes",
        "intro": "The same quantity computed by a code written apart from levtrap's, or by the program a part of "
                 "levtrap was ported from.",
        "checks": [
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
             "and its forces to 1e-10 ([`test_ott_dark_trap.py`](../../tests/test_ott_dark_trap.py)). The same holds "
             "for the dark trap as its authors built it in OTT, from their own scripts: beam coefficients to 1e-12, "
             "forces to 1e-10 ([`test_ott_dark_trap_author.py`](../../tests/test_ott_dark_trap_author.py), "
             "`test_beam_coefficients`, `test_forces`)."),
            ("An independent Mie code",
             "The Mie efficiencies and coefficients match Bohren and Huffman's BHMIE, written apart from levtrap's "
             "T-matrix, to 1e-6 for eight sizes and indices, absorbing ones included "
             "([`test_tmatrix_mie.py`](../../tests/test_tmatrix_mie.py), `test_mie_efficiencies_vs_bohren_huffman`)."),
            ("The focus of an objective",
             "levtrap's filled objective matches an independent Richards-Wolf integral. The test holds the focal "
             "intensity to 1e-6 of the peak and the curvature ratios to 1e-6 "
             "([`test_focus_richards_wolf.py`](../../tests/test_focus_richards_wolf.py), "
             "`test_the_filled_objective_is_the_richards_wolf_focus`); [`focus.md`](focus.md) reports 3e-8 at "
             "fillings 0.7 and 1.25. With spherical aberration in the pupil it matches to 2e-5 "
             "(`test_an_aberrated_objective_is_the_richards_wolf_focus_with_that_pupil_phase`)."),
            ("A real lens",
             "The ray trace of the Thorlabs 354330-C asphere gives the back focal length of Thorlabs' Zemax "
             "prescription to 1e-6 mm, and the beam it projects onto OTT's multipoles gives the forces of OTT's own "
             "point matching to 1e-4 ([`test_lens.py`](../../tests/test_lens.py), "
             "`test_index_calibration_reproduces_zemax_back_focus`, `test_projection_matches_ott_point_matching`)."),
            ("Special functions",
             "The spherical Bessel and Hankel functions match SciPy's to 1e-10 and the spherical harmonics to 1e-12 "
             "([`test_special.py`](../../tests/test_special.py), `test_sbessel_vs_scipy`, `test_spharm_vs_scipy`)."),
        ],
    },
    {
        "id": "theory",
        "title": "Against closed-form theory",
        "intro": "Limits where the answer is known on paper: levtrap's general computation must reach it.",
        "checks": [
            ("Energy conservation",
             "Q_ext = Q_sca + Q_abs to 1e-10. For an absorbing sphere, Q_abs matches a volume integral of the "
             "internal field to 0.2 % ([`test_tmatrix_mie.py`](../../tests/test_tmatrix_mie.py), "
             "`test_energy_conservation`). A lossless sphere absorbs none of a focused beam "
             "([`test_analytic.py`](../../tests/test_analytic.py), `test_beam_power_balance_lossless_and_absorbing`). "
             "A parabolic mirror sends on all the power it reflects, to 1e-6 "
             "([`test_mirror.py`](../../tests/test_mirror.py), `test_energy_is_conserved`)."),
            ("The dipole limit",
             "The force on a 20 nm sphere matches the point-dipole force to 3 % "
             "([`test_analytic.py`](../../tests/test_analytic.py), `test_small_sphere_dipole_limit`). Its radiation "
             "pattern is a dipole's sin² pattern to 2e-3 of the peak, and the power a lens of any NA collects is the "
             "closed form to 2e-3 ([`test_pattern.py`](../../tests/test_pattern.py), `test_dipole_sin2_pattern`, "
             "`test_dipole_collection_closed_form`). The section on where the models part shows where they part as "
             "the sphere grows ([`test_literature.py`](../../tests/test_literature.py))."),
            ("Scattering per multipole",
             "For a plane wave, the scattered power levtrap splits by multipole is Mie theory's a_n and b_n terms, "
             "to 1e-8 ([`test_multipoles.py`](../../tests/test_multipoles.py), "
             "`test_plane_wave_split_matches_the_mie_multipoles`). The pattern integrates to the scattered power "
             "to 1e-3 ([`test_pattern.py`](../../tests/test_pattern.py), `test_integral_is_P_sca`)."),
            ("Photon recoil",
             "A small sphere in a plane wave takes the photon picture's recoil, 1/5, 2/5 and 7/5 of the scattering "
             "rate along the three axes, to 2e-4; the heating from the position information equals the photon "
             "picture's to 1e-4 ([`test_recoil_information.py`](../../tests/test_recoil_information.py), "
             "`test_plane_wave_dipole_gives_one_fifth_two_fifths_seven_fifths`, "
             "`test_heating_from_information_matches_the_photon_picture_in_a_plane_wave`)."),
            ("Gas damping",
             "In rarefied gas the damping is Epstein's, to 1e-4; in dense gas it is Stokes' drag, to 1e-5 "
             "([`test_rates.py`](../../tests/test_rates.py), `test_free_molecular_limit`, `test_continuum_limit`)."),
            ("The motion's spectrum",
             "Each peak of the displacement spectrum holds k_B T / m Ω², equipartition, to 1e-3 "
             "([`test_spectrum.py`](../../tests/test_spectrum.py), `test_the_lorentzian_integrates_to_equipartition`)."),
            ("Paul traps",
             "The exact secular frequency (the Mathieu exponent β) matches an independent adaptive integration of "
             "the Mathieu equation to 1e-9, and a direct simulation of the particle's motion in the RF field to 1 %. "
             "At small q it tends to the pseudopotential, and the first stability region ends at q = 0.908 "
             "([`test_paul.py`](../../tests/test_paul.py), `test_beta_matches_independent_monodromy`, "
             "`test_direct_integration_reproduces_secular_frequency`, `test_small_q_exact_matches_pseudopotential`, "
             "`test_a_zero_stability_boundary`). In a hybrid trap the Floquet solution is the Mathieu one to 1e-9, "
             "and an optical and a Paul trap's stiffnesses add to 1 % "
             "([`test_hybrid.py`](../../tests/test_hybrid.py), `test_floquet_beta_is_mathieu_beta_in_the_first_region`, "
             "`test_stiffnesses_add`)."),
            ("Stability with a curl",
             "A trap whose force has a curl grows at the rate of the closed form, to 1e-3, and is held once the gas "
             "damps faster ([`test_dynamics.py`](../../tests/test_dynamics.py), "
             "`test_a_curl_with_equal_stiffness_grows_at_a_w0_over_2k_minus_gamma_over_2`)."),
            ("Cavity cooling",
             "At a node of the cavity, the coupling of the motion is the coherent-scattering formula to 1e-3; red "
             "detuning cools and blue detuning heats ([`test_cavity.py`](../../tests/test_cavity.py), "
             "`test_node_coupling_is_the_formula`, `test_red_detuning_cools`, `test_blue_detuning_heats`)."),
        ],
    },
    {
        "id": "paper",
        "title": "Reproducing a paper",
        "intro": "A whole paper's figures, recomputed with levtrap.",
        "checks": [
            ("The dark trap of arXiv:2607.09896",
             "With the authors' beam, levtrap gives the paper's stable window (289–307 nm against ≈ 289–307.5 nm), "
             "its frequencies at 298 nm (15.8 kHz axial against ≈ 16 kHz), the scattered power per multipole within "
             "10 %, Γ/Ω_z (0.026 against 0.025) and the depths ([`README.md`](../paper/README.md), every figure "
             "and its audit in [`CHECKLIST.md`](../paper/CHECKLIST.md); "
             "[`test_ott_dark_trap_author.py`](../../tests/test_ott_dark_trap_author.py), `test_the_paper_at_298_nm`)."),
        ],
    },
    {
        "id": "papers",
        "title": "Against theory papers",
        "intro": "Theory and simulation papers state every input, so the numbers they print test the physics itself "
                 "(#151). Each tolerance is half a unit in the paper's last printed digit, set before computing. "
                 "Where levtrap misses, the check says what it gives; its test is marked as expected to fail, and "
                 "still runs.",
        "checks": [
            ("Focused-beam force: Maia Neto and Nussenzveig 2000",
             "On the axis of a filled objective (water, polystyrene, 78°, γ² = 0.99; #147), the paper's own "
             "partial-wave expansion, coded from the paper, gives its printed numbers "
             "(`test_maia_neto_eqs_4_to_8_give_the_printed_maximum`). With a soft pupil levtrap's axial efficiency "
             "is that expansion to 1e-5 at every offset "
             "(`test_maia_neto_a_soft_pupil_is_the_papers_expansion`). With the paper's pupil, cut at 39 % of "
             "the Gaussian's peak, the largest backward efficiency is the printed 0.088 and 0.086 (±0.0005): "
             "levtrap gives 0.0883 and 0.0861, now that the pupil's field is projected onto the multipoles (#157) "
             "(`test_maia_neto_largest_backward_efficiency`). Where the maximum and the equilibrium lie agrees "
             "(`test_maia_neto_where_the_maximum_and_the_equilibrium_are`; "
             "[`maia_neto_2000.py`](../../examples/validation/maia_neto_2000.py), "
             "[`test_theory_papers.py`](../../tests/test_theory_papers.py))."),
            ("Silicon in a dark trap: Lepeshov et al. 2023",
             "Two beams at 1550 nm, NA 0.8, a silicon sphere (#148). levtrap holds it at the dark focus for "
             "193.6–213.8 nm, the paper for ≈ 196–215 nm, ±3 nm (`test_lepeshov_window_of_the_dark_focus`). "
             "The neighbouring-fringe trap partly disagrees: it holds along x and z up to 283 nm, the paper's "
             "284 nm (`test_lepeshov_neighbouring_fringe_ends_at_284_nm_along_x_and_z`), but levtrap loses it "
             "along y from 273 nm (`test_lepeshov_the_fringe_is_unstable_across_the_polarisation_from_273_nm`), "
             "which the paper's cylindrically symmetric model leaves out, so levtrap's fringe trap ends at 273 nm. "
             "The depth along x peaks at the paper's 209 and 250 nm (`test_lepeshov_deepest_trap_along_x`), but "
             "that reading was chosen after seeing levtrap's depth per axis, and the paper does not say which it "
             "reports; levtrap's reported depth, along y, peaks at 205.5 and 244.5 nm. #148 stays open until "
             "the paper's definition is known. The detection efficiency along z is the paper's 0.42 for silica "
             "(`test_lepeshov_detection_efficiency_silica`), but 0.351 for silicon against 0.41 "
             "(`test_lepeshov_detection_efficiency_silicon`). An electric and a magnetic dipole, computed apart "
             "from levtrap's T-matrix and pattern code (in levtrap's own beam), give 0.350 and 0.421: levtrap's values "
             "(`test_lepeshov_silicon_eta_z_is_the_two_dipole_model`). Without the dipole the field's gradient "
             "induces at the dark node they would give 0.418, near the paper's number ("
             "[`lepeshov_2023.py`](../../examples/validation/lepeshov_2023.py), "
             "[`test_theory_papers.py`](../../tests/test_theory_papers.py))."),
            ("Recoil beyond the dipole: Maurer et al. 2022",
             "A silica sphere of any size at the focus of an overfilled lens (#149). Of the 60 detection "
             "efficiencies Fig. 4 prints, levtrap gives 47 to the printed digit, and all but one up to R/λ0 = 1 "
             "(`test_maurer_fig4_detection_efficiency`). At NA 0.75 and R/λ0 = 2.24 and 2.33, on the "
             "Fabry–Pérot extrema, 6 miss by up to 0.024. They do not change with the beam's order, so they are "
             "not the pupil's convergence (#157): on these extrema η moves by about 0.01 per 0.001 in R/λ0, and "
             "at R/λ0 = 2.242, inside the printed 2.24, four of the five misses there agree. At NA 0.1, four forward ones miss by up to 0.01 and two of order 1e-5 by up "
             "to 0.7 of a unit; a seventh, printed 2e-3 among neighbours near 1e-5, looks misprinted "
             "(levtrap: 2e-5). The recoil's "
             "minimum at R/λ0 = 2.24 and maximum at 2.33 are levtrap's, ±0.01, along all "
             "three axes (`test_maurer_fig3_extrema_of_the_recoil`; "
             "[`maurer_2022.py`](../../examples/validation/maurer_2022.py), "
             "[`test_theory_papers.py`](../../tests/test_theory_papers.py))."),
            ("Cavity cooling: Gonzalez-Ballestero et al. 2019",
             "For the paper's 50 nm silica sphere (#150), levtrap's gas damping is its 2π × 1.1 kHz per mbar "
             "(1.096; `test_gonzalez_ballestero_gas_damping`), and its photon recoil with the paper's inputs "
             "gives Table II's 0.09, 0.15 and 1.89 kHz (`test_gonzalez_ballestero_photon_recoil`). A qualitative "
             "check only, on levtrap's own cavity setup and not the paper's case: at a node of the cavity the "
             "coupling along the tweezer vanishes and at an antinode the transverse one does, as the paper "
             "describes (`test_gonzalez_ballestero_node_and_antinode`). The couplings' values are not "
             "tested: the paper's tweezer is elliptical, and levtrap's foci are round "
             "([`gonzalez_ballestero_2019.py`](../../examples/validation/gonzalez_ballestero_2019.py), "
             "[`test_theory_papers.py`](../../tests/test_theory_papers.py))."),
        ],
    },
]

# Every claim, in the order the page shows them.
CHECKS = [check for group in CHECK_GROUPS for check in group["checks"]]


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


REFERENCES_INTRO = (
    "The references are [`references.json`](references.json) (C3, issue #15; how they were chosen and read: "
    "[`references.md`](references.md)). Only *verified* entries, whose numbers were read from the paper with "
    "their page, figure or table (or, where the paper leaves out an input, from the authors' code, which the "
    "entry's provenance names), are compared. A disagreement is not fixed by loosening a tolerance: it gets "
    "an issue, and its test is marked `xfail` with the issue number."
)
#: The check groups the page lists after the exact checks, with the theory papers that partly agree (#281).
PARTLY_GROUPS = ("papers",)
REPLICATION_INTRO = (
    "Most experiments do not state the power at the focus, and no simulation predicts absolute frequencies without it. "
    "Such an experiment is compared as experimental groups compare their own: the power is calibrated on one transverse "
    "frequency and the others are predictions, with the lens as the entry gives it and nothing else fitted; the "
    "tolerance (±5 %) is set before running (#281). An experiment that states every input is compared as it is."
)
#: What each outcome of #282 means, as the page says it.
CAUSE_OUTCOMES = {
    "a": "outcome (a), a levtrap bug, fixed with a test",
    "b": "outcome (b), a missing physical effect, added and validated",
    "c": "outcome (c), an input the paper does not give",
    "c-part": "outcome (c) for part of it, an input the paper does not give; the rest is open",
    "paper": "outcome (d), the paper's side, shown by a calculation apart from levtrap",
    "open": "no cause found yet",
}
CAUSES_INTRO = (
    "What has been found for each difference, with levtrap's experiments and with the theory papers that partly "
    "agree (#282). Each test's prediction was written before it ran; the notes hold them."
)
DIFFERENCES_INTRO = (
    "Each with its reason and the issue that tracks it (#282: the cause is looked for, a tolerance is never widened)."
)
#: One pattern across the tweezer experiments (#270), said on this page and in the app's Checks panel;
#: tests/test_literature.py::test_the_axial_frequency_is_too_stiff_in_every_tweezer_experiment holds its numbers.
AXIAL_PATTERN = (
    "In all three tweezer experiments the axial frequency comes out too stiff against the transverse ones, "
    "with the lens each comparison uses: f_z/f_y is 12 % high for Jain et al. (#61), and f_y/f_z is 7 % low "
    "for Zheng et al. (#70) and 3 % low for Tebbenjohanns et al. (#270, within its ±5 %). Three of three points "
    "at the optics model rather than one paper's missing input; the candidates are the real lens (an asphere "
    "does not obey the sine condition of levtrap's ideal objective, and may be aberrated) and a beam that uses "
    "less than the lens's stated NA. For Tebbenjohanns et al. the ideal filled objective goes the other way: "
    "its axial frequency is too soft, f_y/f_z 15 % or more high at every filling."
)
MIE_VS_DIPOLE_INTRO = (
    "The default tweezer (1064 nm, 200 mW, NA 0.8, silica, in vacuum) at growing radius: the stiffness along "
    "each eigen-axis at the Mie equilibrium in the dipole approximation, over the Mie stiffness (the same "
    "central difference on the same cut). Small spheres agree to a fraction of a percent; the two part by "
    "a few percent at k a ≈ 0.6 and by tens of percent at k a ≈ 1.2, where the dipole approximation also "
    "misplaces the axial equilibrium. At 400 nm Mie theory finds no stable trap at NA 0.8."
)
PSEUDO_VS_EXACT_INTRO = (
    "A ring Paul trap (z0 = r0/√2, so |q_z| = 2 q_r) at growing q: the secular frequency along z "
    "from the pseudopotential, (Ω/2)·|q|/√2, and from the Mathieu characteristic exponent, β Ω/2. "
    "They part as q²; above |q| = 0.4 solve() uses the exact one and warns; beyond 0.908 there is no "
    "stable solution."
)


THEORY_INTRO = ("Theory papers state every input, so they test the physics directly ([`theory.md`](theory.md) gives "
                "the method, issue #151). Numbers a paper prints are compared by a test; a figure is digitised into "
                "[`digitised/`](digitised/README.md) and [`run.py`](../../examples/validation/run.py) compares it "
                "point by point. Each tolerance is set before computing.")

#: A theory entry's status in references.json, in words.
THEORY_STATUS = {"pass": "agrees", "partly": "partly agrees", "fail": "disagrees", "not read": "not read"}


def _num(v: Any) -> Any:
    """A number for the JSON, unrounded so each page rounds it once; None and the rest as they are."""
    if isinstance(v, bool) or v is None or not isinstance(v, (int, float, np.floating)):
        return v
    return float(v)


def _paper_url(citation: dict) -> str | None:
    """The paper's DOI link, else its arXiv page; none for a placeholder."""
    doi, arxiv = citation.get("doi") or "", citation.get("arxiv") or ""
    if re.match(r"10\.\d+/", doi):
        return f"https://doi.org/{doi}"
    if re.match(r"\d{4}\.\d{4,5}", arxiv):
        return f"https://arxiv.org/abs/{arxiv}"
    return None


def report() -> dict:
    """Everything the validation pages show, as data: the checks in their groups, every paper with its
    status, every comparison, and the two model cross-checks. :func:`readme` renders it as
    docs/validation/README.md; ``app/src/validation/report.json`` is the same, for the site's page."""
    refs = load_references()
    compared = {e["id"]: compare_reference(e) for e in refs["verified"]}
    replicated = {e["id"]: replicate(e) for e in refs["verified"]}
    papers = []
    for e in refs["verified"] + refs["wanted"]:
        rows = compared.get(e["id"])
        known = e.get("known_disagreement")
        verdict = classify(e, rows, replicated[e["id"]]) if rows is not None else None
        rep = replicated.get(e["id"])
        papers.append({
            "id": e["id"],
            "citation": short_citation(e),
            "url": _paper_url(e["citation"]),
            "tested": rows is not None,
            "agrees": None if rows is None else all(r["ok"] for r in rows),
            "issue": known["issue"] if known else None,
            "status": reference_status(e, rows),
            # how an experimentalist would compare it (#281): agrees, agrees after calibrating the unstated power, differs
            "classification": verdict and verdict["kind"],
            "calibrated_on": verdict and verdict["calibrated_on"],
            "reason": verdict and verdict["reason"],
            "unstated": (e.get("replication") or {}).get("unstated"),
            "cause": e.get("cause"),
            "replication": None if rep is None else [
                {"quantity": r["quantity"], "unit": r["unit"], "paper": _num(r["reference"]), "levtrap": _num(r["computed"]),
                 "ratio": _num(r["ratio"]), "tolerance": _num(r["tolerance_rel"]), "calibrated": r["calibrated"], "agrees": bool(r["ok"])}
                for r in rep],
        })
    comparisons = []
    for e in refs["verified"]:
        known = e.get("known_disagreement")
        for c in compared[e["id"]]:
            comparisons.append({
                "reference": e["id"], "issue": known["issue"] if known else None, "quantity": c["quantity"],
                "unit": "" if c["unit"] == "1" else c["unit"], "paper": _num(c["reference"]), "levtrap": _num(c["computed"]),
                "ratio": _num(c["ratio"]), "tolerance": _num(c["tolerance_rel"]), "agrees": bool(c["ok"]), "model": c["model"],
            })
    mie = []
    for row in mie_vs_dipole():
        q = row["dipole_over_mie"] if row["stable"] else {}
        mie.append({"radius": _num(row["radius"]), "ka": _num(row["size_parameter"]), "stable": bool(row["stable"]),
                    **{axis: _num(q.get(axis)) for axis in "xyz"}})
    paul = []
    for row in pseudo_vs_exact():
        p, x = row["pseudo"].get("z"), row["exact"].get("z")
        paul.append({"q_r": _num(row["q_radial"]), "q_z": _num(row["q_z"]), "pseudo": _num(p), "exact": _num(x),
                     "ratio": None if (p is None or x is None) else _num(x / p), "model": row["model"]})
    return {
        "groups": [{"id": g["id"], "title": g["title"], "intro": g["intro"],
                    "checks": [{"title": t, "text": text} for t, text in g["checks"]]} for g in CHECK_GROUPS],
        "references_intro": REFERENCES_INTRO,
        "replication_intro": REPLICATION_INTRO,
        "differences_intro": DIFFERENCES_INTRO,
        "causes_intro": CAUSES_INTRO,
        "cause_outcomes": CAUSE_OUTCOMES,
        "axial_pattern": AXIAL_PATTERN,
        "papers": papers,
        "comparisons": comparisons,
        "theory_intro": THEORY_INTRO,
        "theory": theory_rows(refs),
        "mie_vs_dipole_intro": MIE_VS_DIPOLE_INTRO,
        "mie_vs_dipole": mie,
        "pseudo_vs_exact_intro": PSEUDO_VS_EXACT_INTRO,
        "pseudo_vs_exact": paul,
    }


def readme(data: dict | None = None) -> str:
    """docs/validation/README.md, rendered from :func:`report` (computed now unless given)."""
    data = report() if data is None else data
    lines = [
        "# Validation",
        "",
        "Generated by `python3 -m levtrap.validation` (`src/levtrap/validation.py`); do not edit.",
        "`tests/test_literature.py` runs the same comparisons, and checks this file lists every reference.",
        "The site shows the same at <https://macroscopicquantumoptics.github.io/levtrap/validation/>.",
        "",
        "What levtrap is checked against, with the test or document behind each claim. `pytest -q` runs",
        "the tests; CI runs them on every push.",
        "",
    ]
    def group(g: dict) -> list[str]:
        return [f"## {g['title']}", "", g["intro"], ""] + [f"- **{c['title']}.** {c['text']}" for c in g["checks"]] + [""]

    # the exact checks first; the printed numbers of the theory papers that only partly agree go with them, below (#281)
    for g in data["groups"]:
        if g["id"] not in PARTLY_GROUPS:
            lines += group(g)
    theory = data["theory"]
    lines += theory_section(data, [t for t in theory if t["status"] == "agrees"], "Theory and simulation papers that agree",
                            data["theory_intro"])
    experiments = [p for p in data["papers"] if p["tested"]]
    lines += ["## Experiments reproduced", "", data["references_intro"], "", data["replication_intro"], "",
              "| Paper | Entry | How |", "|---|---|---|"]
    for p in experiments:
        if p["classification"] == "differs":
            continue
        how = p["classification"] + (f" on {p['calibrated_on']} (not stated: {p['unstated']})" if p["calibrated_on"] else "")
        lines.append(f"| {p['citation']} | {p['id']} | {how} |")
    lines.append("")
    replicated = [p for p in experiments if p["replication"]]
    if replicated:
        lines += ["The power calibrated on one frequency, the others predicted:", "",
                  "| Entry | Quantity | Paper | levtrap | Ratio | Tolerance | Agrees |", "|---|---|---|---|---|---|---|"]
        for p in replicated:
            for r in p["replication"]:
                agrees = "calibrated" if r["calibrated"] else _fmt(r["agrees"])
                lines.append(f"| {p['id']} | {r['quantity']} | {_fmt(r['paper'])} Hz | {_fmt(r['levtrap'])} Hz | {_fmt(r['ratio'])} "
                             f"| ±{_fmt(100 * r['tolerance'], 2)} % | {agrees} |")
        lines.append("")
    lines += theory_section(data, [t for t in theory if t["status"] == "partly agrees"], "Theory and simulation papers that partly agree")
    for g in data["groups"]:
        if g["id"] in PARTLY_GROUPS:
            lines += group(g)
    lines += ["## Open differences", "", data["differences_intro"], ""]
    for p in experiments:
        if p["classification"] == "differs":
            lines.append(f"- **{p['citation']}** ({p['id']}): {p['reason']}.")
    for t in theory:
        if t["status"] not in ("agrees", "partly agrees", "not read"):
            lines.append(f"- **{t['paper']}** ({t['id']}): {t['status']} (issue #{t['issue']}).")
    lines += ["", data["axial_pattern"], ""]
    causes = [(p["citation"], p["id"], p["cause"]) for p in experiments if p.get("cause")] + [
        (t["paper"], t["id"], t["cause"]) for t in theory if t.get("cause")]
    if causes:
        lines += ["### What has been found", "", data["causes_intro"], ""]
        for paper, ident, c in causes:
            notes = ", ".join(f"[{n.rsplit('/', 1)[-1]}](../../{n})" for n in c["diagnostics"])
            lines.append(f"- **{paper}** ({ident}): **{data['cause_outcomes'][c['outcome']]}.** {c['text']}"
                         + (f" Notes: {notes}." if notes else ""))
        lines.append("")
    lines += ["## Not compared yet", "", "| Paper | Entry | Status |", "|---|---|---|"]
    for p in data["papers"]:
        if not p["tested"]:
            lines.append(f"| {p['citation']} | {p['id']} | {p['status']} |")
    for t in theory:
        if t["status"] == "not read":
            lines.append(f"| {t['paper']} | {t['id']} | not read (issue #{t['issue']}) |")
    lines.append("")
    if data["comparisons"]:
        lines += ["## Every comparison", "", "Each experiment's numbers as its paper states them, nothing calibrated; the status "
                  "is the entry's at its own tolerances.", "",
                  "| Paper | Entry | Status |", "|---|---|---|"]
        lines += [f"| {p['citation']} | {p['id']} | {p['status']} |" for p in experiments]
        lines += ["", "| Reference | Quantity | Paper | levtrap | Ratio | Tolerance | Agrees | Model |", "|---|---|---|---|---|---|---|---|"]
        for c in data["comparisons"]:
            name = f"{c['reference']} (#{c['issue']})" if c["issue"] else c["reference"]
            unit = f" {c['unit']}" if c["unit"] else ""
            lines.append(f"| {name} | {c['quantity']} | {_fmt(c['paper'])}{unit} | {_fmt(c['levtrap'])}{unit} "
                         f"| {_fmt(c['ratio'])} | ±{_fmt(100 * c['tolerance'], 2)} % | {_fmt(c['agrees'])} | {c['model']} |")
        lines.append("")
    lines += ["## Mie theory against the dipole approximation", "", data["mie_vs_dipole_intro"], "",
              "| Radius | k a | x | y | z |", "|---|---|---|---|---|"]
    for row in data["mie_vs_dipole"]:
        if not row["stable"]:
            lines.append(f"| {_fmt(row['radius'] * 1e9)} nm | {_fmt(row['ka'])} | no stable trap (Mie) | | |")
            continue
        lines.append(f"| {_fmt(row['radius'] * 1e9)} nm | {_fmt(row['ka'])} | {_fmt(row['x'])} | {_fmt(row['y'])} | {_fmt(row['z'])} |")
    lines += ["", "## Pseudopotential against the exact Mathieu solution", "", data["pseudo_vs_exact_intro"], "",
              "| q_r | q_z | Pseudopotential f_z | Exact f_z | Exact / pseudo | Model used |", "|---|---|---|---|---|---|"]
    hz = lambda v: "—" if v is None else f"{_fmt(v)} Hz"
    for row in data["pseudo_vs_exact"]:
        lines.append(f"| {_fmt(row['q_r'])} | {_fmt(row['q_z'])} | {hz(row['pseudo'])} | {hz(row['exact'])} "
                     f"| {_fmt(row['ratio'], 4)} | {row['model']} |")
    lines.append("")
    return "\n".join(lines)


def theory_scripts(entry: dict) -> list[str]:
    """What runs a theory entry's comparisons (#151): its ``script``, one string or a list of them.
    A test file holds the numbers a paper prints; ``examples/validation/run.py <id>`` its digitised
    curves; an entry checked both ways names both, the test first."""
    script = entry["script"]
    return [script] if isinstance(script, str) else list(script)


def theory_rows(refs: dict) -> list[dict]:
    """The theory and simulation papers (#151) as the report's rows: each entry's status, tolerance and
    scripts. ``script`` joins the scripts with " and " and ``script_path`` is the first's file, for a page
    that links one; ``scripts`` lists each with its file. ``digitised`` is the digitised curves' own
    result in words (run.py --record's ``digitised_status``), where the entry also has printed numbers."""
    rows = []
    for e in refs.get("theory", []):
        scripts = theory_scripts(e)
        digitised = e.get("digitised_status")
        rows.append({
            "id": e["id"], "paper": e.get("short") or short_citation(e), "url": _paper_url(e["citation"]),
            "issue": e["issue"], "compares": e["compares"], "tolerance": e["tolerance"],
            "script": " and ".join(scripts), "script_path": scripts[0].split(" ")[0],
            "scripts": [{"script": c, "path": c.split(" ")[0]} for c in scripts],
            "status": THEORY_STATUS[e["status"]], "digitised": None if digitised is None else THEORY_STATUS[digitised],
            "why": e["why"],
            "cause": e.get("cause"),
        })
    return rows


def theory_section(data: dict, rows: list[dict] | None = None, title: str = "Theory and simulation papers",
                   intro: str | None = None) -> list[str]:
    """A README table of theory and simulation papers, from :func:`report`'s ``theory`` (or ``rows`` of it), under
    ``title``. The page lists those that agree before the experiments and those that partly agree after (#281)."""
    rows = data["theory"] if rows is None else rows
    if not rows:
        return []
    lines = [f"## {title}", ""] + ([intro, ""] if intro else []) + [
             "| Paper | Compares | Tolerance | Script | Status |", "|---|---|---|---|---|"]
    for t in rows:
        links = "; ".join(f"[`{c['script']}`](../../{c['path']})" for c in t["scripts"])
        status = t["status"] if t["digitised"] is None else f"{t['status']}; digitised curves: {t['digitised']}"
        lines.append(f"| <a id=\"theory-{t['id']}\"></a>{t['paper']} (#{t['issue']}) | {t['compares']} | {t['tolerance']} | {links} | **{status}**: {t['why']} |")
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


REPORT = ROOT / "app" / "src" / "validation" / "report.json"


def write_readme(path: pathlib.Path = README, json_path: pathlib.Path = REPORT) -> None:
    """Write docs/validation/README.md and the site's report.json from one :func:`report`."""
    data = report()
    pathlib.Path(path).write_text(readme(data))
    pathlib.Path(json_path).parent.mkdir(parents=True, exist_ok=True)
    pathlib.Path(json_path).write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    write_readme()
    print(f"wrote {README.relative_to(ROOT)} and {REPORT.relative_to(ROOT)}")
