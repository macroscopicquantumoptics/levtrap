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
    "at_focus",
    "compare_reference",
    "encircled_waist",
    "load_references",
    "mie_vs_dipole",
    "model_of",
    "pseudo_vs_exact",
    "quantity",
    "reference_status",
    "short_citation",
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
    * ``<quantity>/<quantity>``: a ratio, e.g. ``frequency.y/frequency.x``,
      which a paper that does not state the power at the focus can still
      test: frequency ratios depend on the shape of the focus only.
    """
    if "/" in name:
        top, _, bottom = name.partition("/")
        a, b = quantity(result, top), quantity(result, bottom)
        return None if a is None or not b else a / b
    head, _, tail = name.partition(".")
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


#: The entries of a Result's ``models`` each quantity is computed with: a
#: reheating rate is recoil plus gas, so it names both.
_MODELS_OF = {"recoil_localization": ("recoil_heating",), "detection_efficiency": ("pattern",), "focus": ("focus",),
              "stiffness": ("modes",), "recoil_ratio": ("recoil_heating",), "recoil_ratio_dipole": ("recoil_heating",), "cavity": ("cavity",),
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


def encircled_waist(beam, fraction: float = 1 - math.exp(-2), nr: int = 1200, nphi: int = 16) -> float:
    """The radius [m] of the circle in the focal plane (z = 0, perpendicular
    to the beam's axis z in its own frame) through which ``fraction`` of the
    beam's power passes: P(a) = integral over rho < a of Re(E x H*) . e_z
    (Maurer et al., App. B 1, Eq. (B14); 1 - e^-2, the Gaussian beam's
    1/e^2 radius, by default).

    ``beam`` is a regular :class:`levtrap.bsc.Bsc` (a unit beam of
    :func:`levtrap.beams.single_beam`). In the units of
    :func:`levtrap.vswf.em_field`, the power through a plane is
    4 k^2 integral Re(E x H*) . dA (the outgoing far field carries
    sum |a|^2 + |b|^2 = ``beam.power``), so the limit a -> infinity is the
    beam's power, which is used for it: an overfilled aperture's focus has
    Airy rings, whose power converges only slowly with a. The flux is
    integrated out to k r = 0.8 Nmax (as far as the expansion holds the
    field): phi on ``nphi`` midpoints (the x-polarised flux has only low harmonics in
    phi), rho by the midpoint rule on ``nr`` rings, then linear
    interpolation of the cumulative power."""
    from .special import combined_index, rtpv2xyzv
    from .vswf import em_field

    k = abs(beam.k_medium)
    a, b = beam.a[:, 0], beam.b[:, 0]
    nz = np.nonzero(np.abs(a) + np.abs(b))[0]
    n, m = combined_index(nz + 1)
    target = fraction * beam.power
    rmax = 0.8 * beam.Nmax / k  # the expansion holds the field out to k r ~ Nmax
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
