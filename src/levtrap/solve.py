"""``solve(setup) -> result``: the one entry point of the engine.

See ``docs/ARCHITECTURE.md`` §4 (Setup) and §6 (Result).  Everything is SI.

The setup becomes a list of fields (:mod:`levtrap.fields`) and the generic
solver (:mod:`levtrap.solver`) finds the equilibrium, modes and depth of
their summed force.  Computed: any number of beams in any direction with
any focus position (:mod:`levtrap.optics`: incoherent beams add their
forces, coherent groups interfere), a Paul trap, and gravity with either.
A Paul trap with beams (B3) adds its force to theirs; see :func:`_hybrid_paul`.
"""

from __future__ import annotations

import json
import math
import time
from dataclasses import dataclass, replace
from typing import Any, Callable, Iterable

import numpy as np

from . import __version__
from .materials import MATERIALS, get_material
from .particle import particle_at, particle_tmatrix, resolve_particle
from .rates import liquid_block, rates_block
from .thermal import liquid_heating, thermal_block
from .setup import SetupError, parse, size_warnings, unknown_keys

__all__ = ["solve", "solve_json", "check_supported", "scan_box", "resolve_particle", "UnsupportedSetup",
           "RESULT_VERSION", "WANTS", "pattern_result"]

RESULT_VERSION = 1
WANTS = ("curves", "dipole", "pattern", "field", "lens")
SCAN_RANGES = (1.5e-6, 1.5e-6, 3e-6)  # half-widths [m] searched for the equilibrium (x, y, z)
SCAN_POINTS = 61


class UnsupportedSetup(NotImplementedError):
    """The setup is valid but this version of the engine cannot compute it yet."""


def check_supported(s: dict) -> None:
    """Raise :class:`UnsupportedSetup` unless this engine computes the parsed setup."""
    fields = s["trap"]["fields"]
    others = sorted({f["kind"] for f in fields if f["kind"] not in ("beam", "gravity", "paul", "cavity")})
    if others:
        raise UnsupportedSetup(f"{', '.join(others)} fields are not computed yet")
    beams = [f for f in fields if f["kind"] == "beam"]
    pauls = [f for f in fields if f["kind"] == "paul"]
    if len(pauls) > 1:
        raise UnsupportedSetup("more than one Paul trap is not computed yet")
    if sum(f["kind"] == "cavity" for f in fields) > 1:
        raise UnsupportedSetup("more than one cavity is not computed yet")
    if not beams and not pauls:
        raise UnsupportedSetup("a setup without a beam or a Paul trap does not trap")
    if s["environment"].get("liquid") is not None:
        # the liquid's drag and its overdamped motion are computed for light alone (#144)
        if pauls:
            raise UnsupportedSetup("a Paul trap in a liquid is not computed")
        if any(f["kind"] == "cavity" for f in fields):
            raise UnsupportedSetup("a cavity in a liquid is not computed")
    for i, b in enumerate(beams):
        optic = {"asphere": "an asphere", "parabolic_mirror": "a parabolic mirror"}.get(b["focus"]["kind"])
        if optic:
            if s["environment"]["medium_index"] != 1:
                raise UnsupportedSetup(f"a beam focused by {optic} is computed in vacuum or a gas (medium index 1)")
            if b["mode"]["type"] != "lg" or list(b["mode"]["indices"]) != [0, 0]:
                raise UnsupportedSetup(f"{optic} is computed for a Gaussian beam (mode LG 0 0)")
    if pauls:
        return
    wl = {b["wavelength"] for b in beams}
    if len(wl) > 1 and s["particle"]["material"] is None:
        # one n, k given by hand cannot hold at two wavelengths
        raise UnsupportedSetup("beams of different wavelengths need a particle material "
                               "(a hand-given n and k hold at one wavelength)")


def scan_box(beams: list[dict]) -> tuple[np.ndarray, np.ndarray]:
    """Centre and half-widths [m] of the region searched for the equilibrium:
    around the mean of the foci, 3 um along each beam's axis and 1.5 um across
    it, plus the spread of the foci."""
    pos = np.array([b["position"] for b in beams], dtype=float)
    centre = pos.mean(axis=0)
    ranges = np.array(SCAN_RANGES[:2] + (SCAN_RANGES[0],), dtype=float)
    for b in beams:
        d = np.abs(np.asarray(b["direction"], dtype=float))
        d = d / np.linalg.norm(d)
        ranges = np.maximum(ranges, SCAN_RANGES[0] + (SCAN_RANGES[2] - SCAN_RANGES[0]) * d)
    ranges = ranges + np.abs(pos - centre).max(axis=0)
    return centre, ranges


#: How far the fallback search and the depth lines reach (#121): this many Rayleigh ranges along a
#: beam focused by a lens, and this many waists across it, beyond the particle's radius.
REACH_RAYLEIGH = 4.0
REACH_WAISTS = 3.0


def optics_reach(beams: list[dict], n_medium: float, radius: float) -> np.ndarray:
    """Half-widths [m] the search may reach to, from the optics (#121): for
    each beam focused by a lens, :data:`REACH_RAYLEIGH` Rayleigh ranges along
    it and :data:`REACH_WAISTS` waists across it, plus the particle's radius,
    combined per lab axis as :func:`scan_box` combines its box, plus the
    spread of the foci. The paraxial waist and Rayleigh range of a focus of
    convergence angle θ are w₀ = λ / (π n tan θ) and z_R = π n w₀² / λ. A
    mirror or a real lens focuses tightly; it adds nothing to the box."""
    from .beams import beam_angle, mode_order

    pos = np.array([b["position"] for b in beams], dtype=float)
    reach = np.zeros(3)
    for b in beams:
        if b["focus"]["kind"] != "lens":
            continue
        wl = float(b["wavelength"])
        tan = math.tan(beam_angle(b["focus"], wl, n_medium, mode_order(b["mode"])))
        w0 = wl / (math.pi * n_medium * tan)
        z_r = math.pi * n_medium * w0**2 / wl
        across, along = REACH_WAISTS * w0 + radius, REACH_RAYLEIGH * z_r + radius
        d = np.abs(np.asarray(b["direction"], dtype=float))
        d = d / np.linalg.norm(d)
        reach = np.maximum(reach, across + (along - across) * d)
    return reach + np.abs(pos - pos.mean(axis=0)).max(axis=0)


def solve(setup: dict | str, want: Iterable[str] = (), start=None, spread=None) -> dict:
    """Compute the result of a setup.

    Parameters
    ----------
    setup : dict or JSON text, see :mod:`levtrap.setup`.
    start : a lab position [m] to follow the equilibrium from (continuation,
        as a sweep does): the search starts there, and the result's
        ``followed`` block says whether the trap stayed (``jumped`` false) or
        the followed equilibrium vanished and the trap was searched afresh.
        A Paul trap alone ignores it.
    spread : None, True or a dict of inputs and their ranges: adds
        ``result["spread"]``, each headline output's range as each uncertain
        input moves alone and which moves it most (:mod:`levtrap.spread`,
        #159). Two more solves per input.
    want : extra blocks to compute, from :data:`WANTS`.  ``"curves"`` adds the
        force along each eigen-axis of the trap through the equilibrium
        (:func:`_curves`); ``"dipole"`` adds to each curve the same force with
        the light in the dipole approximation (implies ``"curves"``);
        ``"pattern"`` adds the radiation pattern at the equilibrium
        (:func:`pattern_result`).

    Returns
    -------
    dict (``json.dumps``-able):

    * ``stable`` — a restoring force along all three axes (static: the
        symmetric part of the stiffness matrix; see ``dynamics`` for the curl).
    * ``dynamics`` — for a stable trap with light, its linear stability with
        the curl of the force and the gas damping (:func:`_dynamics`, #101):
        ``growth_rate`` [1/s] per mode, ``unstable``, ``damping_needed`` and
        ``gas_damping`` [1/s], ``pressure_threshold`` [Pa] (dynamically
        unstable below it), ``curl`` (K's antisymmetric part per block, N/m;
        0 within the finite-difference error of K), ``curl_ratio``, the full
        ``K`` [N/m] (with that noise dropped) and ``notes``. ``None`` when not
        stable, and for a Paul trap alone (no curl).
    * ``equilibrium`` — [x, y, z] in m, or ``None``.
    * ``modes`` — the three eigen-modes of the stiffness matrix: ``name``
        (the lab axis each is closest to), ``axis`` (unit vector),
        ``frequency`` [Hz], ``stiffness`` [N/m], ``depth`` [J] along that axis
        and ``depth_lower_bound`` (the barrier lies past the end of the line,
        where the potential still rises: the true depth along it is higher).
        ``frequency`` is ``None`` where the stiffness is not positive.
    * ``depth`` — the lowest barrier over the three axes and the two
        diagonals between the axes of the two lowest, as ``J``, ``K`` and
        ``kT`` (at the environment temperature); ``lower_bound`` (as a mode's),
        ``along`` (a mode's name, or "between z and x") and ``axis`` (unit
        vector) say where (#121). Zero, with ``along`` and ``axis`` None,
        when not stable. A way out in another direction can be lower still.
    * ``particle`` — resolved ``n``, ``k``, ``density`` and ``mass`` [kg].
    * ``optical`` — scattered and absorbed power [W] at the equilibrium, and
        the plane-wave Mie efficiencies.
    * ``paul`` — for a Paul trap: Mathieu ``a`` and ``q`` per axis, the
        ``secular`` frequencies [Hz] (``pseudopotential`` and ``exact``),
        ``stable`` (every axis in the first stability region, or, with no RF
        along it, a > 0) and the
        ``micromotion`` amplitude [m] per axis at the equilibrium.  ``optical``
        and ``rates`` are ``None`` for a trap without light.
    * ``rates`` — gas damping [1/s], and per mode the gas, recoil and total
        reheating [phonons/s], Q, coherence time [s], coherent oscillations and
        the pressure [Pa] where recoil equals gas heating (:mod:`levtrap.rates`).
    * ``coherent`` — for each coherent pair of beams (only when there is
        one): its ``fields``, the ``dark_split`` (fraction of the pair's power
        in the second beam that darkens the first beam's focus) and the
        ``residual`` brightness there (:func:`_coherent_pairs`, #79).
    * ``models``, ``warnings`` — what was used and what to be careful about.
    """
    if spread is not None and spread is not False:
        from .spread import spread as spread_table

        result = solve(setup, want, start)
        result["spread"] = spread_table(setup, spread, base=result)
        return result
    t0 = time.perf_counter()
    want = check_wants(want)
    s, given, warnings = read_setup(setup, want)
    p = s["particle"]
    mass = _mass(p)
    if _paul_alone(s):
        # a beam without power exerts no force: this is the Paul trap alone
        paul_setup = next(f for f in s["trap"]["fields"] if f["kind"] == "paul")
        return _solve_paul(s, paul_setup, _gravity(s, mass), mass, p, warnings, want, t0)
    light = build_fields(s, given, mass)
    if light.cavity is None:
        trap, centre, ranges = locate_trap(light, mass, start)
    else:
        # the cavity's static spring holds only when the cavity follows the motion (kappa >> Omega): the
        # trap is searched without the cavity, and the cavity's force and its spring at each motion's own
        # frequency are added at it (#130)
        rest = replace(light, fields=[f for f in light.fields if f is not light.cavity])
        trap, centre, ranges = locate_trap(rest, mass, start)
        cavity_trap(trap, light, rest.fields, mass, ranges)
    warnings += trap.warnings + no_trap_warnings(trap, light.beams)
    modes = mode_list(trap)
    stable, paul_block, paul_model = trap.stable, None, None
    if light.paul is not None:
        stable, paul_block, paul_model = _hybrid_paul(light.paul, light.fields, trap, modes, mass,
                                                      float(s["environment"]["temperature"]), warnings)
    at = trap.equilibrium if trap.equilibrium is not None else centre
    optics = optics_at(s, light, at)
    result = _result_core(s, stable, trap, modes, mass, optics, paul_model, warnings, light.beams)
    if paul_block is not None:
        result["paul"] = paul_block
    pairs = _coherent_pairs(s, light.unit_beam)
    if pairs:
        result["coherent"] = pairs
    if start is not None:
        result["followed"] = dict(start=[float(v) for v in start], jumped=bool(trap.jumped))
    if trap.equilibrium is not None:
        result["breakdown"] = breakdown(s, light.fields, light.optical, light.paul, trap.equilibrium, modes, trap)
    liquid = s["environment"].get("liquid") is not None
    if liquid:
        # in a liquid the drag is Stokes's and the motion overdamped: no gas heating, recoil occupation or
        # Γ/Ω, but the stiffness, corner frequency and position variance a tweezer is read by (#144)
        result["rates"] = None
        result["liquid"], rate_models = liquid_block(s, modes=modes, mass=mass)
        result["liquid"]["heating"] = liquid_heating(optics["P_abs"], float(s["particle"]["radius"]),
                                                     s["environment"]["liquid"])
        if stable:
            warnings.append(liquid_note(result["liquid"]))
    else:
        result["rates"], rate_models = rates_at(s, modes, mass, optics, light.beams)
        result["thermal"], thermal_model = particle_thermal(s, optics["P_abs"])
        rate_models = rate_models + [thermal_model]
        warnings += thermal_warnings(result["thermal"])
    result["models"] += rate_models
    if light.optical and trap.equilibrium is not None:
        result["light"] = light_at_particle(light.optical, trap.equilibrium, ranges)
        if not liquid:
            result["recoil_ratio"] = recoil_ratios(result, modes, mass)
    if light.cavity is not None:
        cavity_block(result, s, light.cavity, trap.equilibrium, modes, mass, (trap.cavity or {}).get("static"))
    result["dynamics"] = _dynamics(s, trap, modes, mass, hybrid=light.paul is not None) if stable else None
    warnings += spiral_warnings(modes, result["dynamics"], liquid)
    optional_blocks(result, s, light, trap, modes, at, ranges, want)
    result["time"] = time.perf_counter() - t0
    return result


# ---------------------------------------------------------------------------
# the steps of solve(), in order
# ---------------------------------------------------------------------------


def check_wants(want: Iterable[str]) -> tuple[str, ...]:
    """The extra blocks asked for, checked against :data:`WANTS`."""
    want = tuple(want)
    bad = [w for w in want if w not in WANTS]
    if bad:
        raise SetupError("want", f"unknown block {bad[0]!r}; choose from {', '.join(WANTS)}")
    return want


def read_setup(setup: dict | str, want: tuple[str, ...] = ()) -> tuple[dict, dict, list[str]]:
    """Parse and check a setup and resolve its particle.

    Returns the parsed setup (its particle's n, k and density filled in at
    the first beam's wavelength), the particle as given (other wavelengths
    need it) and the warnings so far (unknown keys). Raises
    :class:`SetupError` for an invalid setup and :class:`UnsupportedSetup`
    for one this engine does not compute, including a ``want`` it cannot
    give for this setup.
    """
    raw = json.loads(setup) if isinstance(setup, str) else setup
    s = parse(raw)
    warnings = [f"{path}: unknown key, ignored" for path in unknown_keys(raw)] + size_warnings(s)
    env = s["environment"]
    if env["medium_index"] != 1 and env.get("liquid") is None:
        warnings.append("The medium index is above 1 but no liquid is set: the damping and heating are a dilute "
                        "gas's. Set environment.liquid (\"water\") for a liquid's drag (#144).")
    for i, f in enumerate(s["trap"]["fields"]):
        if f["kind"] == "paul" and f.get("rod_radius") is not None and f["geometry_factors"]["radial"] != 1:
            warnings.append(f"trap.fields[{i}].geometry_factors.radial: ignored, since rod_radius is set: "
                            "the radial factor is worked out from the rods")
    check_supported(s)
    given = dict(s["particle"])  # before the material fills n, k
    resolve_particle(s)
    if "pattern" in want and not _paul_alone(s) and any(
            f["kind"] == "beam" and f["focus"]["kind"] in ("asphere", "parabolic_mirror") for f in s["trap"]["fields"]):
        raise UnsupportedSetup("the radiation pattern is not computed yet for a beam focused by an asphere "
                               "or a parabolic mirror")
    return s, given, warnings


def _mass(p: dict) -> float:
    from .derived import sphere_mass
    return sphere_mass(float(p["radius"]), float(p["density"]))


def _paul_alone(s: dict) -> bool:
    """A Paul trap and no beam with power (a beam without power exerts no force)."""
    fields = s["trap"]["fields"]
    return any(f["kind"] == "paul" for f in fields) and not any(
        f["kind"] == "beam" and float(f["power"]) > 0 for f in fields)


def _gravity(s: dict, mass: float) -> list:
    """The gravity fields. In a liquid gravity pulls on the buoyant mass, m (1 - rho_liquid / rho_particle):
    the liquid the sphere displaces pushes it up (Archimedes); a sphere lighter than the liquid rises."""
    from .fields import GravityField
    from .rates import liquid_density

    env = s["environment"]
    if env.get("liquid") is not None:
        rho = liquid_density(env["liquid"], float(env["temperature"]), env.get("liquid_density"))
        mass = mass * (1 - rho / float(s["particle"]["density"]))
    return [GravityField(mass, f["g"]) for f in s["trap"]["fields"] if f["kind"] == "gravity"]


@dataclass
class Light:
    """The fields of a setup with light (:func:`build_fields`).

    ``beams`` are the setup's beam fields (an asphere's ``position`` moved to
    its best focus), ``optical`` one :class:`levtrap.fields.OpticalField` per
    coherent group, ``paul`` the Paul trap's field or ``None``, ``fields``
    all of them with gravity, ``lensed`` and ``mirrored`` the beams focused
    by a real lens or a mirror (by ``id`` of the beam's dict), and
    ``unit_beam(spec, n_medium)`` a beam's unit-power beam in its own frame.
    """

    beams: list[dict]
    optical: list
    paul: Any
    fields: list
    lensed: dict
    mirrored: dict
    unit_beam: Callable
    #: the medium's index and the particle's radius [m], for how far the search reaches (#121)
    n_medium: float = 1.0
    radius: float = 0.0
    given: dict | None = None
    #: the cavity's field (:class:`levtrap.fields.cavity.CavityField`), or None (#120)
    cavity: Any = None


def build_fields(s: dict, given: dict, mass: float) -> Light:
    """The fields of a parsed, resolved setup with light: the optical fields
    (beams through a lens, a real lens (E1) or a mirror; each wavelength with
    the particle's own T-matrix), the Paul trap's and gravity's."""
    from .beams import single_beam
    from .optics import optical_fields

    nm = float(s["environment"]["medium_index"])
    # a beam focused by a real lens (E1): its field is about the lens's best focus P*, which a tilt or a
    # decentre moves away from the beam's position (the focus of the aligned lens)
    lensed = _place_aspheres(s)
    mirrored = _mirrors(s)

    def unit_beam(b, n_medium):
        if id(b) in lensed:
            return lensed[id(b)]["beam"]
        if id(b) in mirrored:
            return mirrored[id(b)]["beam"]
        return single_beam(b, n_medium)

    optical = optical_fields(s, unit_beam, lambda wl: particle_tmatrix(particle_at(given, wl), wl, nm)[0])
    paul_setup = next((f for f in s["trap"]["fields"] if f["kind"] == "paul"), None)
    paul = None
    if paul_setup is not None:
        from .fields.paul import E_CHARGE, PaulField
        paul = PaulField(paul_setup, float(s["particle"]["charge"]) * E_CHARGE, mass)
    beams = [f for f in s["trap"]["fields"] if f["kind"] == "beam"]
    cavity = _cavity(s, beams, optical)
    fields = optical + ([paul] if paul else []) + ([cavity] if cavity else []) + _gravity(s, mass)
    return Light(beams, optical, paul, fields, lensed, mirrored, unit_beam, nm, float(s["particle"]["radius"]),
                 given, cavity)


def _cavity(s: dict, beams: list[dict], optical: list):
    """The cavity's field (#120), driven by the optical field of the coherent group its beam is in."""
    spec = next((f for f in s["trap"]["fields"] if f["kind"] == "cavity"), None)
    if spec is None:
        return None
    from .fields.cavity import CavityField
    from .optics import coherent_groups
    i = next(j for j, b in enumerate(beams) if b.get("id") == spec["driven_by"])
    group = next(g for g, members in enumerate(coherent_groups(beams)) if i in members)
    return CavityField(spec, optical[group], float(s["particle"]["radius"]), float(beams[i]["wavelength"]))


def locate_trap(light: Light, mass: float, start=None):
    """Search the equilibrium around the beams' foci (:func:`scan_box`), from
    ``start`` when given; the fallback search reaches as far as the optics
    (:func:`optics_reach`, #121). With a Paul trap whose search found no stable trap
    there, the electrodes' scale (mm) is scanned for a seed too. Returns
    ``(trap, centre, ranges)``: the :class:`levtrap.solver.Trap`, and the
    centre and half-widths [m] of the box it was found in."""
    from .solver import _seed, find_trap

    centre, ranges = scan_box(light.beams)
    reach = optics_reach(light.beams, light.n_medium, light.radius)
    trap = find_trap(light.fields, mass, centre=centre, ranges=ranges, points=SCAN_POINTS, start=start, reach=reach)
    if light.paul is not None and not trap.stable:
        # Two scales: the optical focus (um) was searched first. Now scan the
        # electrodes (mm) for a seed, and search a box of the optical size
        # around it (Newton steps are limited to the optical scale).
        box = np.asarray(light.paul.extent, dtype=float)
        seed = _seed(light.fields, np.zeros(3), box, SCAN_POINTS)
        if seed is not None:
            fine = np.maximum(ranges, 2 * box / (SCAN_POINTS - 1))
            wide = find_trap(light.fields, mass, centre=seed, ranges=fine, points=SCAN_POINTS)
            if wide.stable or trap.equilibrium is None:
                trap, centre, ranges = wide, seed, fine
    return trap, centre, ranges


def no_trap_warnings(trap, beams: list[dict]) -> list[str]:
    """Why there is no stable trap, if there is none."""
    if trap.equilibrium is None:
        along_z = all(b["direction"][0] == 0 and b["direction"][1] == 0 for b in beams)
        return ["No stable trap: the force along the beam axis (z) never restores the particle."
                if along_z else
                "No stable trap: nowhere in the searched region does the force vanish and pull the "
                "particle back."]
    if not trap.stable:
        by_cavity = (getattr(trap, "cavity", None) or {}).get("loose", [])
        loose = [m["name"] for m in trap.modes if m["stiffness"] <= 0 and m["name"] not in by_cavity]
        out = ["No stable trap: the particle is pushed away along " + ", ".join(loose) + "."] if loose else []
        if by_cavity:
            out.append("No stable trap: the cavity's spring pushes the particle away along "
                       + ", ".join(by_cavity) + ".")
        return out
    return []


def cavity_trap(trap, light: Light, rest: list, mass: float, ranges) -> None:
    """Add the cavity to a trap searched without it (#130), in place.

    The cavity's static force is its response to a particle at rest: it moves
    the equilibrium (Newton steps with the stiffness of the other fields). Its
    spring on a motion at angular frequency W is S(W) M, M = Re(c c^H)/hbar
    (:meth:`levtrap.fields.cavity.CavityField.spring_tensor`), and its static
    force holds S(0) M; so the stiffness at W is K(W) = K_static - S(0) M +
    S(W) M, K_static that of every field's static force. Each mode's
    frequency solves m W^2 = k(W), its stiffness along its own axis of K(W),
    by fixed-point iteration from the stiffness without the cavity's retarded
    spring. With kappa >> W, S(W) = S(0) and this is the static trap. The
    depth is taken with the other fields: the cavity's force is not static
    over a swing. ``trap.cavity`` keeps which modes the cavity's spring alone
    makes loose, the static frequencies and the cavity's extra spring.
    """
    from .solver import AXIS_NAMES, _clean_axis, _lab_aligned, _line_depth, _scale, _trap_depth, _widest, stiffness

    if trap.equilibrium is None or trap.K_full is None:
        return
    cav = light.cavity
    every = light.fields
    L = _scale(rest)
    h = L / 200
    # the equilibrium with the cavity's static force: Newton with the other fields' stiffness
    r = np.asarray(trap.equilibrium, dtype=float)
    K_rest = trap.K_full
    for _ in range(30):
        F = sum(f.force(r[None, :])[0] for f in every)
        step = np.linalg.solve(K_rest, F)
        r = r + np.clip(step, -L / 4, L / 4)
        if np.linalg.norm(step) < L * 1e-7:
            break
    K_all, _ = stiffness(every, r, h)
    K2, _ = stiffness(every, r, 2 * h)
    c, d_eff = cav.gradient(r)
    M = cav.spring_tensor(c)

    def S(W):
        return cav._spring(W, 1.0, d_eff)

    sym = 0.5 * (K_all + K_all.T)
    K_inst = sym - S(0.0) * M  # without the cavity's retarded spring: the start of the iteration
    ev, evec = np.linalg.eigh(K_inst)
    evec = _lab_aligned(ev, evec)
    axes = [_clean_axis(evec[:, i]) for i in range(3)]
    W = [math.sqrt(max(float(a @ K_inst @ a), 0.0) / mass) for a in axes]
    k = [0.0, 0.0, 0.0]
    for _ in range(200):
        moved = 0.0
        for i in range(3):
            evW, vecW = np.linalg.eigh(K_inst + S(W[i]) * M)
            j = int(np.argmax(np.abs(vecW.T @ axes[i])))
            axes[i] = _clean_axis(vecW[:, j] * np.sign(vecW[:, j] @ axes[i] or 1.0))
            k[i] = float(evW[j])
            new = math.sqrt(k[i] / mass) if k[i] > 0 else 0.0
            moved = max(moved, abs(new - W[i]) / max(new, W[i], 1e-30))
            W[i] = 0.5 * (W[i] + new) if new > 0 else 0.0
        if moved < 1e-12:
            break
    dom = [int(np.argmax(np.abs(a))) for a in axes]
    order = sorted(range(3), key=lambda i: dom[i]) if len(set(dom)) == 3 else list(range(3))
    reach = optics_reach(light.beams, light.n_medium, light.radius)
    limit_box = _widest(ranges, reach)
    old = {m["name"]: m for m in trap.modes}
    rest_depth = trap.depth
    modes, extra, static, loose = [], {}, {}, []
    K_full = K_all - S(0.0) * M
    for i in order:
        a, ki = axes[i], k[i]
        name = AXIS_NAMES[dom[i]] if len(set(dom)) == 3 else f"mode{len(modes) + 1}"
        # the depth is the other fields', which the search has taken already along about the same axis
        found = old.get(name)
        if ki <= 0:
            depth, bounded = 0.0, False
        elif found is not None and abs(float(np.dot(found["axis"], a))) > 0.99:
            depth, bounded = found["depth"], found["bounded"]
        else:
            depth, lower = _line_depth(rest, r, a, float(np.linalg.norm(a * ranges)), SCAN_POINTS,
                                       float(np.linalg.norm(a * limit_box)))
            bounded = not lower
        modes.append(dict(name=name, axis=a, stiffness=ki,
                          frequency=float(math.sqrt(ki / mass) / (2 * math.pi)) if ki > 0 else None,
                          depth=float(depth), bounded=bounded))
        m_e = float(a @ M @ a)
        extra[name] = (S(math.sqrt(ki / mass) if ki > 0 else 0.0) - S(0.0)) * m_e
        k_static = float(a @ sym @ a)
        static[name] = float(math.sqrt(k_static / mass) / (2 * math.pi)) if k_static > 0 else None
        k_rest = float(a @ (0.5 * (K_rest + K_rest.T)) @ a)
        if ki <= 0 < k_rest:
            loose.append(name)
        K_full = K_full + S(math.sqrt(ki / mass) if ki > 0 else 0.0) * m_e * np.outer(a, a)
    trap.equilibrium = r
    trap.K_full = K_full
    trap.K = 0.5 * (K_full + K_full.T)
    trap.K_error = np.abs(K_all - K2) / 3
    trap.modes = modes
    trap.stable = all(m["stiffness"] > 0 for m in modes)
    # the search's depth, with the other fields: the cavity's force is not static over a swing
    if not trap.stable:
        trap.depth = None
    else:
        trap.depth = rest_depth if rest_depth is not None else _trap_depth(rest, r, modes, ranges, SCAN_POINTS,
                                                                            limit_box)
    trap.cavity = dict(loose=loose, static=static, extra=extra)


def mode_list(trap) -> list[dict]:
    """The trap's modes as the Result has them."""
    return [dict(name=m["name"], axis=[float(v) for v in m["axis"]], frequency=m["frequency"],
                 stiffness=m["stiffness"], depth=m["depth"], depth_lower_bound=not m["bounded"])
            for m in trap.modes]


def optics_at(s: dict, light: Light, at) -> dict:
    """What the light does to the particle at ``at`` (the equilibrium, or the
    searched centre): per optical field its scattering (``parts``), the
    scattered and absorbed power and their split per multipole, and the
    plane-wave Mie efficiencies at the first beam's wavelength (``eff``)."""
    from .derived import mie_efficiencies

    p = s["particle"]
    n_p = complex(float(p["n"]), float(p["k"] or 0.0))
    eff = mie_efficiencies(float(p["radius"]), light.beams[0]["wavelength"], n_p,
                           float(s["environment"]["medium_index"]))
    wavelengths = list(dict.fromkeys(float(b["wavelength"]) for b in light.beams))
    if len(wavelengths) > 1 and light.given is not None:
        # beams of several wavelengths (#121): the particle and its Mie efficiencies at each
        eff["by_wavelength"] = [_mie_at(light.given, wl, float(p["radius"]), float(s["environment"]["medium_index"]))
                                for wl in wavelengths]
    parts = [f.scattering(at) for f in light.optical]
    # the scattered power per multipole for these beams at the equilibrium (#80): the fields
    # are incoherent with each other, so their splits add
    split = {k: sum(x["P_sca_multipoles"][k] for x in parts) for k in parts[0]["P_sca_multipoles"]}
    return dict(eff=eff, parts=parts, P_sca=sum(x["P_sca"] for x in parts), P_abs=sum(x["P_abs"] for x in parts),
                split=split, power=sum(float(b["power"]) for b in light.beams),
                Nmax=dict(beam=max(f.beam.Nmax for f in light.optical), particle=light.optical[0].T.Nmax[0]))


def depth_block(trap, modes: list[dict], stable: bool, temperature: float) -> dict:
    """The Result's ``depth`` (#121): the trap's lowest barrier
    (:attr:`levtrap.solver.Trap.depth`: over the mode axes and the diagonals
    between the two lowest) in J, K and k_BT, whether it is a lower bound,
    and the line it is along; zero, with ``along`` None, when not stable."""
    from .derived import KB

    d = trap.depth if stable else None
    if stable and d is None:  # stable by another verdict than the light's (a hybrid trap): the axes' lowest
        m = min(modes, key=lambda m: m["depth"])
        d = dict(J=m["depth"], lower_bound=m.get("depth_lower_bound", False), axis=m["axis"], along=m["name"])
    U = d["J"] if d else 0.0
    return dict(J=U, K=U / KB, kT=U / (KB * temperature), lower_bound=bool(d and d["lower_bound"]),
                along=d["along"] if d else None, axis=[float(v) for v in d["axis"]] if d else None)


def _mie_at(given: dict, wavelength: float, radius: float, n_medium: float) -> dict:
    """The particle's n and k and its plane-wave Mie efficiencies at one wavelength."""
    from .derived import mie_efficiencies

    q = particle_at(given, wavelength)
    eff = mie_efficiencies(radius, wavelength, complex(float(q["n"]), float(q["k"] or 0.0)), n_medium)
    return dict(wavelength=wavelength, n=float(q["n"]), k=float(q["k"] or 0.0), Qext=eff["Qext"], Qsca=eff["Qsca"],
                Qabs=eff["Qabs"], size_parameter=eff["x"], Qsca_multipoles=eff["Qsca_multipoles"])


#: The note next to the frequencies when a beam is focused by the ideal lens (#121).
#: It names what the lens offers (its focus model "filled objective", with its aberration), not setup keys (#130):
#: in a setup those are ``focus.filling`` and ``focus.aberration``.
IDEAL_LENS_NOTE = ("an ideal lens (a Gaussian of the NA) gives the stiffest focus: measured frequencies are often "
                   "lower; the lens as a filled objective, with its aberration, comes closer")


def optical_notes(eff: dict, wavelength: float) -> list[str]:
    """With beams of several wavelengths, which one the particle's n and k and
    the efficiencies are given at (the rest are in ``by_wavelength``)."""
    if "by_wavelength" not in eff:
        return []
    return [f"particle n, k and the Mie efficiencies are at {wavelength * 1e9:.0f} nm, the first beam's; "
            f"by_wavelength has them at each beam's wavelength"]


def ideal_lens_notes(beams: list[dict]) -> list[str]:
    """:data:`IDEAL_LENS_NOTE` when a beam with power is focused by the ideal lens
    (a lens whose back aperture filling is not given)."""
    ideal = any(b["focus"]["kind"] == "lens" and b["focus"].get("filling") is None and float(b["power"]) > 0
                for b in beams)
    return [IDEAL_LENS_NOTE] if ideal else []


def _result_core(s: dict, stable: bool, trap, modes: list[dict], mass: float, optics: dict, paul_model,
                 warnings: list[str], beams: list[dict]) -> dict[str, Any]:
    """The Result's blocks every setup with light has: verdict, equilibrium,
    modes, depth, particle, optical, models and warnings."""
    p = s["particle"]
    temp = float(s["environment"]["temperature"])
    r_eq, eff = trap.equilibrium, optics["eff"]
    wl = float(beams[0]["wavelength"])
    return dict(
        version=RESULT_VERSION,
        engine=__version__,
        stable=stable,
        equilibrium=None if r_eq is None else [float(v) for v in r_eq],
        modes=modes,
        depth=depth_block(trap, modes, stable, temp),
        particle=dict(n=p["n"], k=p["k"], density=p["density"], mass=mass, charge=p["charge"], wavelength=wl),
        optical=dict(P_sca=optics["P_sca"], P_abs=optics["P_abs"], power=optics["power"],
                     Qext=eff["Qext"], Qsca=eff["Qsca"], Qabs=eff["Qabs"],
                     size_parameter=eff["x"],
                     # plane-wave Q_sca per multipole (Mie), and the beams' own split of P_sca (#80)
                     Qsca_multipoles=eff["Qsca_multipoles"], P_sca_multipoles=optics["split"],
                     Nmax=optics["Nmax"], wavelength=wl,
                     **({"by_wavelength": eff["by_wavelength"]} if "by_wavelength" in eff else {})),
        models=[dict(quantity="modes", **paul_model.as_dict()) if paul_model else
                dict(quantity="modes", model="mie", validity="ok", notes=ideal_lens_notes(beams)),
                dict(quantity="optical", model="mie", validity="ok", notes=optical_notes(eff, wl))],
        warnings=warnings,
    )


def particle_thermal(s: dict, P_abs: float) -> tuple[dict, dict]:
    """The ``thermal`` block (#160): the particle's temperature from the light it absorbs."""
    p = s["particle"]
    material = p.get("material")
    # the material's k is only an upper bound, and it is the k used (not one typed over it)
    bound = False
    if material and "upper bound" in MATERIALS[material].source:
        m = get_material(material, float(p.get("wavelength") or _first_wavelength(s)))
        bound = m["valid"] and math.isclose(float(p["k"]), m["k"], rel_tol=1e-9)
    return thermal_block(P_abs, float(s["particle"]["radius"]), s["environment"], material, bound)


def _first_wavelength(s: dict) -> float:
    return float(next(f for f in s["trap"]["fields"] if f["kind"] == "beam")["wavelength"])


def thermal_warnings(th: dict) -> list[str]:
    """A warning in words when the particle gets hot enough to melt or decompose (#160)."""
    lim = th.get("limit")
    if not lim or lim["below_pressure"] is None:
        return []
    T, lt = th["temperature"], lim["temperature"]
    if lim["exceeds"]:
        head = (f"the absorbed light heats the particle to at least {T:.0f} K at this pressure: "
                f"above {lt:.0f} K, where it {lim['what']}")
    else:
        head = (f"below about {_pressure_words(lim['below_pressure'])} the absorbed light heats the particle "
                f"past {lt:.0f} K, where it {lim['what']} (at least {T:.0f} K at this pressure)")
    tail = f" ({lim['source']}); see thermal"
    if "k_over_10" in th:
        tail += f"; k is only an upper bound, and with k / 10 it reaches {th['k_over_10']:.0f} K"
    return [head + tail]


def _pressure_words(p: float) -> str:
    """A pressure in Pa as words with mbar, the unit labs quote: 1e-3 Pa -> '1e-05 mbar'."""
    return f"{p / 100:.1g} mbar"


def rates_at(s: dict, modes: list[dict], mass: float, optics: dict, beams: list[dict]):
    """The ``rates`` block and its models (:func:`levtrap.rates.rates_block`)."""
    eff = optics["eff"]
    return rates_block(s, modes=modes, mass=mass, P_sca=optics["P_sca"], P_abs=optics["P_abs"],
                       ed_fraction=_ed_fraction(eff),
                       scattering=_recoil_parts(beams, optics["parts"]))


def _ed_fraction(eff: dict) -> float | None:
    """The electric dipole's share of the plane-wave scattering; with beams of
    several wavelengths the smallest share, so the dipole recoil's validity
    holds at every wavelength (#121)."""
    shares = [e["Qsca_multipoles"]["ED"] / e["Qsca"] for e in eff.get("by_wavelength", [eff]) if e["Qsca"] > 0]
    return min(shares) if shares else None


#: below this fraction of the peak intensity the particle sits in a dark trap (#139)
DARK_FRACTION = 0.1
#: points per side of the planes scanned for the light's peak intensity
PEAK_POINTS = 41


def light_at_particle(optical, r_eq, ranges) -> dict:
    """Whether the particle sits in the dark or in the light (#139).

    ``intensity`` [W/m^2] is the light's at the equilibrium, ``peak`` the
    largest on the three lab planes through it over the searched box (as the
    ``field`` block, :data:`PEAK_POINTS` a side), ``fraction`` their ratio,
    and ``dark`` whether it is below :data:`DARK_FRACTION`: a dark trap holds
    the particle where the light is weak (a bottle beam, a node), a bright
    one at a maximum (a tweezer's focus).
    """
    r = np.asarray(r_eq, dtype=float)[None, :]
    intensity = 0.0
    for f in optical:
        E = f.beam.em_field_xyz(f._own(r))
        intensity += float(4 * f.beam.k_medium ** 2 * np.sum(np.abs(E) ** 2))
    peak = max(_field_block(optical, r_eq, ranges, PEAK_POINTS)["max"], intensity)
    fraction = intensity / peak if peak > 0 else None
    return dict(intensity=intensity, peak=peak, fraction=fraction,
                dark=bool(fraction is not None and fraction < DARK_FRACTION))


def recoil_ratios(result: dict, modes: list[dict], mass: float) -> dict:
    """The recoil heating rate over the trap frequency, Gamma/Omega, per mode, three ways (#139).

    ``paper`` and ``physical`` are the dipole formula omega P_sca / (5 m c^2 Omega^2)
    (:func:`levtrap.derived.recoil_ratio`, Jain et al. 2016) with two P_sca:
    the paper's convention of arXiv:2607.09896 (its ED, MD, EQ and MQ powers
    without the factor 4, a quarter of the physical) and the physical one.
    ``levtrap`` is the ``rates`` block's recoil (from the position information
    of the light, beyond the dipole, #95) over Omega: in a dark focus it can
    be far from the formula. None for a mode without a frequency. The
    wavelength is the first beam's.
    """
    from .derived import recoil_ratio

    wl = result["optical"]["wavelength"]
    split = result["optical"]["P_sca_multipoles"]
    paper_P = sum(split.get(k, 0.0) for k in ("ED", "MD", "EQ", "MQ")) / 4
    P = result["optical"]["P_sca"]
    rates = {m["name"]: m for m in (result.get("rates") or {}).get("modes", [])}
    out = []
    for m in modes:
        f = m.get("frequency")
        if not f:
            out.append(dict(name=m["name"], paper=None, physical=None, levtrap=None))
            continue
        Omega = 2 * math.pi * f
        heat = rates.get(m["name"], {}).get("recoil_heating")
        out.append(dict(name=m["name"], paper=recoil_ratio(paper_P, wl, mass, Omega),
                        physical=recoil_ratio(P, wl, mass, Omega),
                        levtrap=None if heat is None else float(heat) / Omega))
    return dict(modes=out, wavelength=wl)


def cavity_block(result: dict, s: dict, cavity, r_eq, modes: list[dict], mass: float,
                 static: dict | None = None) -> None:
    """Add the cavity's block (:meth:`levtrap.fields.cavity.CavityField.cooling`), its model and its
    warnings to ``result`` in place (#120). None without an equilibrium."""
    index = next(i for i, f in enumerate(s["trap"]["fields"]) if f["kind"] == "cavity")
    notes = ["dipole model: the particle's polarisability couples the beam to the cavity's mode",
             "linear response: the cavity's spring on each motion is taken at the motion's own frequency, "
             "and the sideband rates at the mode frequencies"]
    validity = "ok"
    ka = cavity.k * float(s["particle"]["radius"])
    if ka > 0.5:
        validity = "approximate"
        notes.append(f"the particle is not small next to the wavelength (ka = {ka:.2g}); "
                     "the dipole model is approximate")
    result["models"].append(dict(quantity="cavity", model="coherent scattering (dipole)", validity=validity,
                                 notes=notes))
    beam = next(f for f in s["trap"]["fields"] if f.get("id") == cavity.spec["driven_by"])
    along = abs(float(np.dot(cavity.axis, beam["direction"])) / float(np.linalg.norm(beam["direction"])))
    if along > 0.5:
        result["warnings"].append(f"trap.fields[{index}]: the cavity's axis is close to its beam's; the beam "
                                  "itself would drive the cavity, which levtrap does not model")
    if cavity.drive_field == 0:
        result["warnings"].append(f"trap.fields[{index}]: the beam has no field across the cavity's axis "
                                  "at its centre; it does not drive the cavity")
    if r_eq is None:
        result["cavity"] = None
        return
    block = cavity.cooling(r_eq, modes, mass, result.get("rates"), static)
    result["cavity"] = dict(field=index, **block)
    fast = [m["name"] for m in modes if m.get("frequency") and 2 * math.pi * m["frequency"] > cavity.kappa / 10]
    if fast:
        notes.append(f"the motion along {', '.join(fast)} is not slow next to the cavity's linewidth: the "
                     "cavity's spring is taken at the motion's own frequency, and the trap's depth without the "
                     "cavity")
    # a motion the cavity heats faster than the gas damps it: it has no steady occupation
    gas = (result.get("rates") or {}).get("gas_damping") or 0.0
    heated = [b["name"] for b in block["modes"] if b["cooling_rate"] is not None and b["cooling_rate"] + gas < 0]
    if heated:
        result["warnings"].append(f"trap.fields[{index}]: the cavity heats the motion along {', '.join(heated)} "
                                  "(a laser above the cavity's resonance, detuning > 0, heats)")


def liquid_note(block: dict) -> str:
    """The sentence that says the motion in a liquid is overdamped (#144)."""
    fc = [m["corner_frequency"] for m in block["modes"] if m["corner_frequency"]]
    q = max((m["quality"] for m in block["modes"] if m["quality"]), default=0.0)
    return (f"In {block['liquid'] if block['liquid'] != 'other' else 'the liquid'} the motion is overdamped "
            f"(Q = {q:.2g}): the trap frequencies are those without drag and are not seen; the particle relaxes "
            f"at the corner frequencies, {', '.join(_hz(f) for f in fc)}.")


def _hz(f: float) -> str:
    """6080.6 -> "6.08 kHz"."""
    return f"{f / 1e3:.3g} kHz" if f >= 1e3 else f"{f:.3g} Hz"


def spiral_warnings(modes: list[dict], dyn: dict | None, liquid: bool = False) -> list[str]:
    """A warning when the curl of the force grows the motion faster than the gas (or liquid) damps it (#101)."""
    if dyn is None or not dyn["unstable"]:
        return []
    growing = [m["name"] for m, g in zip(modes, dyn["growth_rate"], strict=True) if g > 0]
    if liquid:
        return [f"The particle spirals out: the curl of the force grows its motion along {', '.join(growing)} "
                f"at {max(dyn['growth_rate']):.3g} /s, faster than the liquid's drag damps it."]
    p_star = dyn["pressure_threshold"]
    return [f"The particle spirals out at this pressure: the curl of the force grows its motion "
            f"along {', '.join(growing)} at {max(dyn['growth_rate']):.3g} /s, faster than the gas "
            f"damps it; "
            + (f"the gas holds it above {p_star:.3g} Pa." if p_star is not None
               else "no gas pressure damps it enough.")]


def optional_blocks(result: dict, s: dict, light: Light, trap, modes: list[dict], at, ranges, want) -> None:
    """Add the blocks asked for (``curves``, ``dipole``, ``field``, ``pattern``,
    ``lens``) and those of a mirror or a real lens, to ``result`` in place."""
    if "curves" in want or "dipole" in want:
        radius = float(s["particle"]["radius"])

        def dipole(line):
            return sum((f.dipole_force(line, radius) if f in light.optical else f.force(line)) for f in light.fields)

        result["curves"] = _curves(light.fields, at, ranges, SCAN_POINTS, modes, dipole if "dipole" in want else None)
    if "field" in want:
        result["field"] = _field_block(light.optical, at, ranges)
    if "pattern" in want:
        r_eq = trap.equilibrium
        result["pattern"] = pattern_result(s, r_eq if r_eq is not None else np.zeros(3), light.optical)
        result["models"].append(dict(quantity="pattern", model="mie", validity="ok", notes=[]))
        if r_eq is None:
            result["warnings"].append("Radiation pattern taken with the particle at the focus "
                                      "(there is no equilibrium).")
    if light.mirrored:
        result["mirrors"] = [dict(field=e["index"], **e["info"])
                             for e in sorted(light.mirrored.values(), key=lambda e: e["index"])]
        result["models"].append(dict(quantity="mirror", model="paraboloid far field", validity="ok",
                                     notes=["geometric optics on the mirror; far field projected on VSWFs"]))
    if light.lensed:
        result["lenses"] = _lens_block(s, light.lensed, modes, detail="lens" in want)
        result["models"].append(dict(quantity="lens", model="ray-trace", validity="ok",
                                     notes=["Thorlabs 354330-C, Zemax prescription; far field projected on VSWFs"]))


def _coherent_pairs(s: dict, unit_beam) -> list[dict]:
    """Per coherent pair of beams, the power split that darkens the focus (#79).

    ``fields`` are the pair's indices into ``trap.fields`` (in setup order);
    ``dark_split`` the fraction of the pair's total power in the second beam
    that nulls the field at the first beam's focus when the two are
    antiparallel there, and ``residual`` the |E|^2 left at that split over
    the two beams' intensities added (:func:`levtrap.optics.dark_split`).
    Groups of three or more beams have no single split and are left out.
    """
    from .optics import coherent_groups, dark_split

    nm = float(s["environment"]["medium_index"])
    fields = s["trap"]["fields"]
    index = [i for i, f in enumerate(fields) if f["kind"] == "beam"]
    beams = [fields[i] for i in index]
    out = []
    for group in coherent_groups(beams):
        if len(group) != 2:
            continue
        specs = [beams[i] for i in group]
        d = dark_split(specs, [unit_beam(b, nm) for b in specs])
        out.append(dict(fields=[index[i] for i in group],
                        dark_split=None if d is None else d["split"],
                        residual=None if d is None else d["residual"]))
    return out


def _recoil_parts(beams: list[dict], parts: list[dict]) -> list[dict] | None:
    """Per optical field, its Mie scattered pattern at the equilibrium, the
    position information its scattered light carries (#95) and the beams whose
    photons it scatters (direction, power weight), for
    :func:`levtrap.rates.rates_block` (#78). ``None`` (the dipole fallback)
    when a field has no pattern (it scatters nothing)."""
    from .optics import coherent_groups
    groups = coherent_groups(beams)
    if len(groups) != len(parts) or any("second" not in p for p in parts):
        return None
    out = []
    for group, p in zip(groups, parts, strict=True):
        w = np.array([max(float(beams[i]["power"]), 0.0) for i in group])
        w = w / w.sum() if w.sum() > 0 else np.full(len(group), 1 / len(group))
        info = {k: p[k] for k in ("k", "info_scattered", "info_incident", "info_cross") if k in p}
        out.append(dict(P_sca=p["P_sca"], mean=p["mean"], second=p["second"], **info,
                        beams=[(beams[i]["direction"], float(wi)) for i, wi in zip(group, w, strict=True)]))
    return out


def _mirrors(s: dict) -> dict:
    """For each beam focused by a parabolic mirror: the mirror's beam (about
    the focus, the beam's position) and its numbers, by ``id`` of the beam's dict."""
    from .focusing import mirror_focus
    out = {}
    for i, f in enumerate(s["trap"]["fields"]):
        if f["kind"] == "beam" and f["focus"]["kind"] == "parabolic_mirror":
            out[id(f)] = dict(mirror_focus(f), index=i)
    return out


def _place_aspheres(s: dict) -> dict:
    """For each beam focused by a real lens: move its ``position`` to the lens's
    best focus (in place, on the parsed copy) and keep the lens's beam and
    numbers, by ``id`` of the beam's dict."""
    from .focusing import asphere_focus
    from .optics import beam_rotation
    out = {}
    for i, f in enumerate(s["trap"]["fields"]):
        if f["kind"] != "beam" or f["focus"]["kind"] != "asphere":
            continue
        a = asphere_focus(f)
        R = beam_rotation(f["direction"])
        shift = R @ a["offset"]
        f["position"] = [float(v) for v in np.asarray(f["position"], dtype=float) + shift]
        out[id(f)] = dict(a, index=i, shift=shift, direction=np.asarray(f["direction"], dtype=float))
    return out


def _lens_block(s: dict, lensed: dict, modes: list[dict], detail: bool = False) -> list[dict]:
    """The ``lenses`` block: per beam focused by a real lens, where the focus
    went, the light lost on the lens, and how far the trap's axis tilts; with
    ``detail`` (``want=["lens"]``) also its traced ``rays`` and ``wavefront``
    (:func:`levtrap.focusing.lens_detail`)."""
    from .focusing import lens_detail
    from .optics import beam_rotation
    out = []
    for entry in sorted(lensed.values(), key=lambda e: e["index"]):
        d = entry["direction"] / np.linalg.norm(entry["direction"])
        # the trap axis: the mode most nearly along the beam
        axial = max(modes, key=lambda m: abs(float(np.dot(m["axis"], d))), default=None)
        tilt = None if axial is None else float(np.arccos(min(1.0, abs(float(np.dot(axial["axis"], d))))) * 1e3)
        out.append(dict(field=entry["index"], focus_shift=[float(v) for v in entry["shift"]],
                        trap_axis_tilt_mrad=tilt, **entry["info"]))
        if detail:
            f = s["trap"]["fields"][entry["index"]]
            # the beam's position was moved to the lens's focus: the aligned focus is where it was
            aligned = np.asarray(f["position"], dtype=float) - entry["shift"]
            out[-1].update(lens_detail(entry, beam_rotation(entry["direction"]), aligned))
    return out


FIELD_POINTS = 81


def _field_block(optical, centre, ranges, points: int | None = None) -> dict:
    """The ``field`` block: the light's intensity [W/m^2] on the three lab
    planes through ``centre`` (the equilibrium, or the searched centre),
    over the box the force curves cover.

    ``planes`` maps "xz", "yz" and "xy" to ``{u, v, I}``: ``u`` and ``v``
    [m] are the coordinates along the plane's first and second lab axes
    (absolute, not from the centre), and ``I[j][i]`` is the intensity at
    ``(u[i], v[j])``. Beams that do not interfere add their intensities; a
    coherent group is one field. ``I = 4 k^2 sum |E|^2`` with each beam
    scaled to watts, as :func:`levtrap.api.field3d` (a volume, for the Pyodide check).
    """
    points = points or FIELD_POINTS
    centre = np.asarray(centre, dtype=float)
    axes = {"xz": (0, 2), "yz": (1, 2), "xy": (0, 1)}
    out: dict[str, Any] = dict(centre=[float(v) for v in centre], planes={})
    peak = 0.0
    for name, (a, b) in axes.items():
        u = centre[a] + np.linspace(-ranges[a], ranges[a], points)
        v = centre[b] + np.linspace(-ranges[b], ranges[b], points)
        U, V = np.meshgrid(u, v)  # rows: v
        pts = np.tile(centre, (U.size, 1))
        pts[:, a], pts[:, b] = U.ravel(), V.ravel()
        I = np.zeros(U.size)
        for f in optical:
            E = f.beam.em_field_xyz(f._own(pts))
            I += 4 * f.beam.k_medium ** 2 * np.sum(np.abs(E) ** 2, axis=1)
        I = I.reshape(U.shape)
        peak = max(peak, float(I.max()))
        out["planes"][name] = dict(u=u.tolist(), v=v.tolist(), I=I.tolist())
    out["max"] = peak
    return out


def _curves(fields, centre, ranges, points, modes=(), dipole=None) -> dict:
    """The ``curves`` block: force cuts through ``centre`` along each eigen-axis
    of the trap (along x, y and z when there are no modes, or two share a name).

    Each cut is keyed by its mode's name and holds ``axis`` (unit vector),
    ``position`` [m] (the coordinate along the axis, ``centre . axis + s``) and
    ``force`` [N] (along the axis); with ``dipole`` (a function of lab
    positions (N, 3) -> forces (N, 3)) also ``dipole`` [N], the same force
    with the light in the dipole approximation. The range along an axis is
    that of the lab axis it is closest to.
    """
    from .fields import total_force
    names = [m["name"] for m in modes]
    if len(modes) == 3 and len(set(names)) == 3:
        axes = [(m["name"], np.asarray(m["axis"], dtype=float)) for m in modes]
    else:
        axes = [(name, np.eye(3)[j]) for j, name in enumerate("xyz")]
    centre = np.asarray(centre, dtype=float)
    out = {}
    for name, u in axes:
        u = u / np.linalg.norm(u)
        j = int(np.argmax(np.abs(u)))
        ss = np.linspace(-ranges[j], ranges[j], points)
        line = centre + ss[:, None] * u
        entry = dict(axis=[float(v) for v in u], position=(float(centre @ u) + ss).tolist(),
                     force=(total_force(fields, line) @ u).tolist())
        if dipole is not None:
            entry["dipole"] = (np.asarray(dipole(line)) @ u).tolist()
        out[name] = entry
    return out


def _radial_factor(paul) -> dict:
    """The Paul trap's radial geometry factor in the result: its value and whether it was
    computed from the rods (``rod_radius``, levtrap.fields.rods) or given."""
    return dict(value=float(paul.radial_factor), source=paul.radial_source)


def _solve_paul(s, f, gravity, mass, p, warnings, want, t0) -> dict:
    """Paul trap (plus gravity): see :mod:`levtrap.fields.paul`."""
    from .fields.paul import E_CHARGE, PaulField
    from .solver import find_trap

    bad = [w for w in want if w not in ("curves", "dipole", "field")]
    if bad:
        raise UnsupportedSetup(f"{bad[0]} needs a beam; a Paul trap alone has no light")
    temp = float(s["environment"]["temperature"])
    paul = PaulField(f, float(p["charge"]) * E_CHARGE, mass)
    sec = paul.secular()
    model = paul.model()
    fields = [paul] + gravity
    ranges = tuple(float(v) for v in paul.extent)
    trap = find_trap(fields, mass, ranges=ranges, points=SCAN_POINTS)
    # the depth lines end at the electrodes (paul.extent), where the particle is lost: the pseudopotential
    # there is the depth, not a lower bound of it, though it still rises (#121)
    for m in trap.modes:
        m["bounded"] = True
    if trap.depth is not None:
        trap.depth["lower_bound"] = False
    warnings += trap.warnings + model.notes
    r_eq = trap.equilibrium
    unstable = [ax for ax, ok in sec["stable"].items() if not ok]
    warnings += _paul_warnings(trap, unstable)
    stable = bool(trap.stable and not unstable)
    modes = _paul_modes(trap, sec, model, mass)
    result: dict[str, Any] = dict(
        version=RESULT_VERSION,
        engine=__version__,
        stable=stable,
        equilibrium=None if r_eq is None else [float(v) for v in r_eq],
        modes=modes,
        depth=depth_block(trap, modes, stable, temp),
        particle=dict(n=p["n"], k=p["k"], density=p["density"], mass=mass, charge=p["charge"]),
        optical=None,
        paul=dict(a=sec["a"], q=sec["q"], stable=sec["all_stable"], radial_factor=_radial_factor(paul),
                  secular=dict(pseudopotential=sec["pseudopotential"], exact=sec["exact"]),
                  micromotion=paul.micromotion(r_eq) if r_eq is not None else None),
        rates=None,
        dynamics=None,  # the pseudopotential and gravity have no curl: nothing to spiral out (#101)
        models=[dict(quantity="modes", **model.as_dict())],
        warnings=warnings,
    )
    if "curves" in want or "dipole" in want:
        # no light: nothing to approximate, the curves have no dipole key
        result["curves"] = _curves(fields, r_eq if r_eq is not None else np.zeros(3), ranges, SCAN_POINTS, modes)
    result["time"] = time.perf_counter() - t0
    if "field" in want:
        result["field"] = None  # no light
    return result


def _paul_warnings(trap, unstable: list[str]) -> list[str]:
    """Why a Paul trap alone does not trap, if it does not."""
    if unstable:
        return ["No stable trap: outside the first Mathieu stability region along " + ", ".join(unstable) + "."]
    if trap.equilibrium is None:
        return ["No stable trap: the Paul trap does not confine the particle here."]
    if not trap.stable:
        loose = [m["name"] for m in trap.modes if m["stiffness"] <= 0]
        return ["No stable trap: the particle is pushed away along " + ", ".join(loose) + "."]
    return []


def _paul_modes(trap, sec: dict, model, mass: float) -> list[dict]:
    """A Paul trap's modes: along an electrode axis with the Mathieu model,
    the exact secular frequency instead of the pseudopotential's."""
    modes = []
    for m in trap.modes:
        freq, k = m["frequency"], m["stiffness"]
        aligned = max(abs(v) for v in m["axis"]) > 1 - 1e-9
        if model.name == "mathieu" and aligned and sec["exact"].get(m["name"]) is not None:
            freq = sec["exact"][m["name"]]
            k = mass * (2 * math.pi * freq) ** 2
        modes.append(dict(name=m["name"], axis=[float(v) for v in m["axis"]], frequency=freq,
                          stiffness=k, depth=m["depth"], depth_lower_bound=not m["bounded"]))
    return modes


def _dynamics(s: dict, trap, modes: list[dict], mass: float, hybrid: bool = False) -> dict | None:
    """The ``dynamics`` block (#101): linear stability with the full stiffness
    matrix, curl included, and the gas damping (:func:`levtrap.solver.dynamics`).

    The static verdict (``stable``) uses the symmetric part of K alone. A curl
    (K_xy = -K_yx = a, as the spin of circularly polarised light gives) pushes
    a displaced particle round the axis; with k_x = k_y = k = m omega_0^2 one
    circular motion grows at (a / k) omega_0 / 2 - gamma / 2, so in vacuum it
    spirals out (Svak et al., Nat. Commun. 9, 5453 (2018)).
    ``pressure_threshold`` [Pa]: below it the gas damps too little
    (:func:`levtrap.rates.damping_pressure`); ``None`` when no damping is
    needed or when no gas pressure gives enough.
    """
    from .rates import damping_pressure, gas_damping, gas_properties
    from .solver import curl, dynamics, without_noise

    if trap.K_full is None:
        return None
    # a curl within the finite-difference error of K is noise: it is dropped before the check
    K = without_noise(trap.K_full, trap.K_error)
    env = s["environment"]
    T, p, gas = float(env["temperature"]), float(env["pressure"]), env["gas"]
    radius = float(s["particle"]["radius"])
    liquid = env.get("liquid")
    if liquid is not None:
        # Stokes drag in the liquid (#144): no pressure changes it
        from .rates import liquid_viscosity
        gamma = 6 * math.pi * liquid_viscosity(liquid, T, env.get("viscosity")) * radius / mass
    else:
        g = gas_properties(gas, T)
        gamma = gas_damping(p, radius, mass, g["viscosity"], g["mass"], T)
    d = dynamics(K, mass, gamma, [m["axis"] for m in modes])
    need = d["damping_needed"]
    Ks = 0.5 * (K + K.T)
    notes = ["linear stability of m r'' = -K r - m gamma r', with the full stiffness matrix (curl included) "
             "and the gas damping, the same along every axis; a curl within the finite-difference error of K "
             "(from K at two steps) is dropped as noise"]
    if hybrid:
        notes.append("Paul trap: the RF enters as its time-averaged pseudopotential, which has no curl; the curl is "
                     "the light's, and the RF's parametric resonances are the Floquet check of the paul block")
    if liquid is not None:
        notes.append(f"the damping is the {liquid}'s Stokes drag")
    elif env["medium_index"] != 1:
        notes.append("medium index is not 1 but the gas damping assumes a dilute gas")
    return dict(
        growth_rate=d["growth_rate"],
        unstable=d["unstable"],
        damping_needed=need,
        gas_damping=gamma,
        pressure_threshold=damping_pressure(need, radius, mass, gas, T) if need > 0 and liquid is None else None,
        curl=curl(K),
        curl_ratio=float(np.linalg.norm(0.5 * (K - K.T)) / max(np.linalg.norm(Ks), 1e-300)),
        K=[[float(v) for v in row] for row in K],
        notes=notes,
    )


def _hybrid_paul(paul, fields, trap, modes, mass, temp, warnings):
    """A Paul trap with light: frequencies and stability (``docs/ARCHITECTURE.md`` §5, B3).

    The optical, gravity and DC forces are static, so near the equilibrium
    they add a static curvature to the Mathieu equation of each axis:
    a_eff = a + 4 k_static / (m Omega^2), with k_static the stiffness of
    everything but the RF pseudopotential. Stability is the Floquet
    criterion for (a_eff, q) in any band (light usually puts a_eff far above
    the first region; only narrow parametric resonances are then unstable),
    and the exact secular frequency is beta(a_eff, q) Omega / 2. With q = 0
    this is sqrt(k / m) (the optical trap alone); with no light it is the
    Paul trap's own result.

    Returns ``(stable, paul block, model)`` and updates ``modes`` in place.
    """
    from .fields.paul import floquet_beta
    from .derived import KB

    model = paul.model()
    warnings += [n for n in model.notes if n not in warnings]
    k_rf = mass * (paul.Omega / 2) ** 2 * paul.q ** 2 / 2  # pseudopotential stiffness of the RF, per axis
    a_eff, exact, ok = {}, {}, {}
    for i, ax in enumerate("xyz"):
        mode = next((m for m in modes if max(range(3), key=lambda j: abs(m["axis"][j])) == i), None)
        aligned = mode is not None and abs(mode["axis"][i]) > 1 - 1e-6
        if not aligned:  # eigen-axes turned away from the electrodes' axes: pseudopotential only
            continue
        k_static = mode["stiffness"] - k_rf[i]
        a_eff[ax] = float(4 * k_static / (mass * paul.Omega ** 2))
        beta = floquet_beta(a_eff[ax], float(paul.q[i]))
        ok[ax] = beta is not None
        exact[ax] = beta * paul.Omega / (4 * math.pi) if beta is not None else None
        if model.name == "mathieu" and exact[ax] is not None:
            mode["frequency"] = exact[ax]
            mode["stiffness"] = mass * (2 * math.pi * exact[ax]) ** 2
    unstable = [ax for ax, good in ok.items() if not good and abs(float(paul.q["xyz".index(ax)])) > 0]
    stable = bool(trap.stable and not unstable)
    if unstable:
        warnings.append("No stable trap: the RF drives a parametric resonance along "
                        + ", ".join(unstable) + ", even with the light's restoring force.")
    r_eq = trap.equilibrium
    sec = paul.secular()
    block = dict(a=sec["a"], q=sec["q"], stable=not unstable, a_effective=a_eff, radial_factor=_radial_factor(paul),
                 secular=dict(pseudopotential=sec["pseudopotential"], exact=sec["exact"], with_light=exact),
                 micromotion=paul.micromotion(r_eq) if r_eq is not None else None)
    # a focus away from the Paul trap's centre holds the particle where the RF field is not zero
    # (only along axes where the RF field acts: a linear trap has none along its own axis)
    if r_eq is not None and stable:
        for m in modes:
            i = max(range(3), key=lambda j: abs(m["axis"][j]))
            if paul.q[i] == 0:
                continue
            spread = math.sqrt(KB * temp / m["stiffness"]) if m["stiffness"] > 0 else math.inf
            off = abs(float(r_eq[i]))
            if off > spread:
                warnings.append(f"The particle sits {off * 1e9:.0f} nm from the Paul trap's centre along "
                                f"{'xyz'[i]}, more than its thermal spread ({spread * 1e9:.0f} nm): expect "
                                f"excess micromotion (amplitude {block['micromotion'][i] * 1e9:.2g} nm).")
                break
    return stable, block, model


def breakdown(s: dict, fields, optical, paul, r_eq, modes, trap) -> list[dict]:
    """Each field's share at the equilibrium: its force [N] and its stiffness
    [N/m] along each mode's axis, so one sees which field sets which frequency."""
    from .solver import _scale

    h = _scale(fields) / 200
    names, beams = [], [i for i, f in enumerate(s["trap"]["fields"]) if f["kind"] == "beam"]
    from .optics import coherent_groups
    groups = coherent_groups([s["trap"]["fields"][i] for i in beams])
    for f in fields:
        if f in optical:
            names.append(("beam", [beams[j] for j in groups[optical.index(f)]]))
        elif getattr(f, "kind", None) == "cavity":
            names.append(("cavity", [i for i, g in enumerate(s["trap"]["fields"]) if g["kind"] == "cavity"]))
        elif f is paul:
            names.append(("paul", [i for i, g in enumerate(s["trap"]["fields"]) if g["kind"] == "paul"]))
        else:
            names.append(("gravity", [i for i, g in enumerate(s["trap"]["fields"]) if g["kind"] == "gravity"]))
    out = []
    for f, (kind, idx) in zip(fields, names, strict=True):
        stiff = {}
        for m in modes:
            e = np.asarray(m["axis"], float)
            fp, fm = f.force(r_eq + h * e)[0], f.force(r_eq - h * e)[0]
            stiff[m["name"]] = float(-(fp - fm) @ e / (2 * h))
            if kind == "cavity" and trap is not None and trap.cavity:
                # the force holds the cavity's static spring; the modes its spring at their own frequency (#130)
                stiff[m["name"]] += float(trap.cavity["extra"].get(m["name"], 0.0))
        out.append(dict(kind=kind, fields=idx, force=[float(v) for v in f.force(r_eq)[0]], stiffness=stiff))
    return out


def pattern_result(s: dict, r, optical=None) -> dict:
    """``pattern`` block (see :func:`levtrap.pattern.pattern_block`) for the
    particle at r = [x, y, z] [m] in the beams of a parsed, resolved setup.

    One pattern per optical field (#76): a coherent group, with beams in any
    direction and through any focus, scatters its summed incident beam (the
    one the force uses, :func:`levtrap.optics.optical_fields`); fields that
    do not interfere add their patterns, collected powers and information.
    Each field's incident beam is taken about the particle in the lab
    orientation (:meth:`levtrap.fields.OpticalField.incident_at`), so the
    pattern is in the lab frame. ``optical`` are the setup's optical fields
    (built here from the beams if not given).

    "The trapping lens" is the one the first beam goes through: ``trap_axis``
    is the first beam's direction, and ``trap_NA`` the largest numerical
    aperture (``n_medium sin(convergence angle)``, at most ``n_medium``) among
    the beams that go the same way as the first (same direction, not merely
    the same axis; :func:`trap_lens`, #97). Beams that share one objective
    need it as wide as the widest of them, so the first beam's own NA would
    understate what the lens collects. ``trap_NA_fields`` are those beams
    (indices into ``trap.fields``) and ``trap_NA_field`` the one whose NA it
    is. ``at_trap_NA`` is what a cone of that NA collects looking back
    through the lens (``backward``, about minus the first beam's direction)
    and opposite it (``forward``). For one beam along +z these are the lab's
    -z and +z, as before.

    Without ``optical``, the fields are built here from ``s``, whose particle
    must be as given (not yet through :func:`resolve_particle`): a material's
    n and k are then taken at each field's own wavelength, as :func:`solve`
    does; a resolved particle would carry the first beam's n to every field.
    """
    from .beams import single_beam
    from .optics import optical_fields
    from .pattern import pattern_block

    nm = float(s["environment"]["medium_index"])
    if optical is None:
        optical = optical_fields(s, single_beam, lambda wl: particle_tmatrix(particle_at(s["particle"], wl), wl, nm)[0])
    r = np.asarray(r, dtype=float)
    parts = [(f.incident_at(r), f.T) for f in optical]
    lens = trap_lens(s)
    out = pattern_block(parts, n_medium=nm, trap_NA=lens["NA"], trap_axis=lens["axis"])
    if "trap_NA" in out:
        out["trap_NA_fields"] = lens["fields"]
        out["trap_NA_field"] = lens["field"]
    return out


def beam_NA(b: dict, n_medium: float) -> float:
    """Numerical aperture of a beam's focusing optic: ``n_medium sin(convergence
    angle)``, from its focus block (NA, angle or waist). It is at most
    ``n_medium`` by construction: an NA at or above ``n_medium`` is refused,
    the setup allows angles up to 90 degrees, and a waist gives an angle
    below 90."""
    from .beams import beam_angle, mode_order

    angle = beam_angle(b["focus"], float(b["wavelength"]), n_medium, mode_order(b["mode"]))
    return n_medium * math.sin(angle)


def trap_lens(s: dict) -> dict:
    """The trapping lens of a parsed setup (#97): the lens the first beam goes
    through. Beams going the same way as the first (unit directions equal, so
    not a beam along -z when the first goes +z) share it, and it must be as
    wide as the widest of them: its NA is the largest of their NAs
    (:func:`beam_NA`), at most ``n_medium``.

    Returns ``NA``, ``axis`` (the first beam's direction, unit), ``fields``
    (indices into ``trap.fields`` of the beams going that way, the first beam
    first) and ``field`` (the index of the beam whose NA it is; the first such
    beam on a tie)."""
    nm = float(s["environment"]["medium_index"])
    fields = s["trap"]["fields"]
    idx = [i for i, f in enumerate(fields) if f["kind"] == "beam"]
    axis = np.asarray(fields[idx[0]]["direction"], dtype=float)
    axis = axis / np.linalg.norm(axis)

    def same_way(f):
        d = np.asarray(f["direction"], dtype=float)
        return float(d @ axis) / np.linalg.norm(d) > 1 - 1e-9

    group = [i for i in idx if same_way(fields[i])]
    nas = [beam_NA(fields[i], nm) for i in group]
    k = int(np.argmax(nas))
    return dict(NA=nas[k], axis=[float(v) for v in axis], fields=group, field=group[k])


def solve_json(setup_json: str, want_json: str = "[]", start_json: str = "null", spread_json: str = "null") -> str:
    """JSON wrapper for the web worker: ``{"ok": true, "result": …}`` or
    ``{"ok": false, "error": …, "kind": "setup" | "unsupported" | "internal", "path": …}``.
    ``start_json``: null, or a lab position [m] to follow (see :func:`solve`);
    ``spread_json``: null, true or the inputs to vary (:mod:`levtrap.spread`)."""
    try:
        return json.dumps(dict(ok=True, result=solve(setup_json, json.loads(want_json), json.loads(start_json),
                                                     json.loads(spread_json))))
    except SetupError as exc:
        return json.dumps(dict(ok=False, kind="setup", path=exc.path, error=exc.message))
    except UnsupportedSetup as exc:
        return json.dumps(dict(ok=False, kind="unsupported", error=str(exc)))
    except ValueError as exc:
        if not str(exc).startswith("spread"):
            return json.dumps(dict(ok=False, kind="internal", error=f"{type(exc).__name__}: {exc}"))
        return json.dumps(dict(ok=False, kind="setup", path=str(exc).split(":")[0], error=str(exc)))
    except Exception as exc:  # report to the UI rather than crash the worker
        return json.dumps(dict(ok=False, kind="internal", error=f"{type(exc).__name__}: {exc}"))
