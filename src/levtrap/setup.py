"""Setup files: parse, validate and migrate (``docs/ARCHITECTURE.md`` §4).

A *setup* is everything the engine needs: a particle, an environment and a
trap made of fields.  It is plain JSON, SI units throughout (charge in
elementary charges).  :func:`parse` returns a normalised copy with every
default filled in, so ``parse(parse(x)) == parse(x)`` and the result
survives a JSON round trip unchanged.

Unknown keys are kept in place and listed by :func:`unknown_keys`; they are
never dropped, so a file written by a newer version is not damaged by an
older one.
"""

from __future__ import annotations

import copy
import json
import math
from typing import Any, Callable

from .fields.rods import MAX_ROD_RATIO
from .materials import MATERIALS

__all__ = ["VERSION", "SetupError", "parse", "unknown_keys", "size_warnings", "loads", "dumps", "DEFAULT_SETUP"]

VERSION = 1

GASES = ("N2", "He", "air", "H2")
POLARISATIONS = ("x", "y", "circular+", "circular-")
#: Zernike terms ``focus.aberration`` may name (#83; :data:`levtrap.bsc.ZERNIKE`), and their limit in waves rms.
ABERRATIONS = ("spherical", "astigmatism_0", "astigmatism_45", "coma_x", "coma_y")
ABERRATION_MAX = 1.0

#: Lab axes a Paul trap's own axis can point along (``axis``; z when not given).
PAUL_AXES = ("x", "y", "z")

#: The size parameter ka = 2π n_medium a / λ (a the radius, λ a beam's vacuum wavelength) up to which
#: levtrap is checked (#122): the Mie coefficients against Bohren & Huffman's BHMIE up to ka = 12
#: (tests/test_tmatrix_mie.py), and OTT's axial-equilibrium benchmark at ka = 3π ≈ 9.4
#: (tests/test_examples.py). Above it a solve still runs and warns (:func:`size_warnings`).
KA_TESTED = 12.0
#: Above this ka a setup is refused: the T-matrix order (ka + 3 ka^⅓, OTT's ka2nmax) makes a solve take
#: minutes in the browser (timings in docs/ARCHITECTURE.md, "Limits").
KA_MAX = 40.0
#: The most fields a trap may have (#122); the largest preset has four beams, and every beam adds a solve.
MAX_FIELDS = 12

#: Real lenses a beam can be focused by (``focus.kind = "asphere"``, :mod:`levtrap.lens`).
LENSES = ("354330-C",)


class SetupError(ValueError):
    """An invalid setup.  ``path`` names the offending key, e.g. ``trap.fields[0].power``."""

    def __init__(self, path: str, message: str):
        self.path = path
        self.message = message
        super().__init__(f"{path}: {message}" if path else message)


# ---------------------------------------------------------------------------
# small validators
# ---------------------------------------------------------------------------


def _obj(v: Any, path: str) -> dict:
    if not isinstance(v, dict):
        raise SetupError(path, "must be an object")
    return v


def _num(v: Any, path: str, *, min: float | None = None, exclusive_min: float | None = None,
         max: float | None = None) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        raise SetupError(path, "must be a finite number")
    if min is not None and v < min:
        raise SetupError(path, f"must be at least {min:g}")
    if exclusive_min is not None and v <= exclusive_min:
        raise SetupError(path, f"must be greater than {exclusive_min:g}")
    if max is not None and v > max:
        raise SetupError(path, f"must be at most {max:g}")
    return float(v)


def _vec3(v: Any, path: str, *, nonzero: bool = False) -> list[float]:
    if not isinstance(v, (list, tuple)) or len(v) != 3:
        raise SetupError(path, "must be a list of three numbers")
    out = [_num(c, f"{path}[{i}]") for i, c in enumerate(v)]
    if nonzero and not any(out):
        raise SetupError(path, "must not be the zero vector")
    return out


def _choice(v: Any, path: str, options) -> Any:
    if v not in options:
        raise SetupError(path, "must be one of " + ", ".join(repr(o) for o in options))
    return v


def _get(d: dict, key: str, path: str, default: Any = ...):
    if key in d and d[key] is not None:
        return d[key]
    if default is ...:
        raise SetupError(f"{path}.{key}" if path else key, "is required")
    return default


# ---------------------------------------------------------------------------
# sections
# ---------------------------------------------------------------------------


def _particle(p: dict, path: str) -> dict:
    out = dict(p)
    out["radius"] = _num(_get(p, "radius", path), f"{path}.radius", exclusive_min=0)
    material = p.get("material")
    if material is not None:
        _choice(material, f"{path}.material", tuple(MATERIALS))
    out["material"] = material
    # only a particle with a table carries the key: the rest stay as they were
    nk = _nk_table(p.get("nk"), f"{path}.nk")
    if nk is not None:
        out["nk"] = nk
    if p.get("nk_source") is not None and not isinstance(p["nk_source"], str):
        raise SetupError(f"{path}.nk_source", "must be text")
    for key, kw in (("n", dict(exclusive_min=0)), ("k", dict(min=0)), ("density", dict(exclusive_min=0))):
        if p.get(key) is not None:
            out[key] = _num(p[key], f"{path}.{key}", **kw)
        elif nk is not None and key in ("n", "k"):
            out[key] = None  # interpolated in the table at the beam's wavelength
        elif material is None:
            if key == "k":
                out[key] = 0.0
            else:
                raise SetupError(f"{path}.{key}", "is required when no material is given")
        else:
            out[key] = None  # taken from the material at the beam's wavelength
    out["charge"] = _num(p.get("charge", 0) or 0, f"{path}.charge")
    return out


#: at most this many rows in a particle's n, k table: it travels in every share link
NK_MAX_ROWS = 400


def _nk_table(rows: Any, path: str) -> list[list[float]] | None:
    """A particle's measured (or refractiveindex.info's) index: rows [wavelength [m], n, k], the
    wavelengths strictly increasing. None: no table."""
    if rows is None:
        return None
    if not isinstance(rows, list) or not rows:
        raise SetupError(path, "must be a list of [wavelength, n, k] rows")
    if len(rows) > NK_MAX_ROWS:
        raise SetupError(path, f"has {len(rows)} rows; at most {NK_MAX_ROWS}")
    out = []
    for i, row in enumerate(rows):
        if not isinstance(row, (list, tuple)) or len(row) != 3:
            raise SetupError(f"{path}[{i}]", "must be [wavelength, n, k]")
        wl = _num(row[0], f"{path}[{i}][0]", exclusive_min=0, max=1e-3)
        out.append([wl, _num(row[1], f"{path}[{i}][1]", exclusive_min=0), _num(row[2], f"{path}[{i}][2]", min=0)])
        if i and wl <= out[i - 1][0]:
            raise SetupError(f"{path}[{i}][0]", "the wavelengths must increase")
    return out


def nk_at(rows: list[list[float]], wavelength: float, path: str = "particle.nk") -> tuple[float, float]:
    """n and k at a wavelength, linear between a table's rows. A single row is that index alone, at its
    own wavelength; outside the table is an error, not an extrapolation."""
    lo, hi = rows[0][0], rows[-1][0]
    tol = 1e-12
    if not lo * (1 - 1e-9) - tol <= wavelength <= hi * (1 + 1e-9) + tol:
        span = f"{lo * 1e9:.4g} nm" if len(rows) == 1 else f"{lo * 1e9:.4g}-{hi * 1e9:.4g} nm"
        raise SetupError(path, f"has no index at {wavelength * 1e9:.4g} nm (it covers {span}); "
                               "add rows there, or give n and k")
    for (w0, n0, k0), (w1, n1, k1) in zip(rows, rows[1:], strict=False):
        if wavelength <= w1:
            t = min(max((wavelength - w0) / (w1 - w0), 0.0), 1.0)
            return n0 + t * (n1 - n0), k0 + t * (k1 - k0)
    return rows[-1][1], rows[-1][2]


def _environment(e: dict, path: str) -> dict:
    out = dict(e)
    out["pressure"] = _num(_get(e, "pressure", path, 1e-4), f"{path}.pressure", min=0)
    out["temperature"] = _num(_get(e, "temperature", path, 300.0), f"{path}.temperature", exclusive_min=0)
    out["gas"] = _choice(_get(e, "gas", path, "N2"), f"{path}.gas", GASES)
    # a liquid (#144): its drag replaces the gas's, and its index is the medium's unless one is given
    from .rates import LIQUIDS  # rates imports nothing of setup's; here to keep setup's imports light

    liquid = e.get("liquid")
    if liquid is not None:
        liquid = _choice(liquid, f"{path}.liquid", [*LIQUIDS, "other"])
    default_index = LIQUIDS[liquid]["index"] if liquid in LIQUIDS else 1.0
    out["medium_index"] = _num(_get(e, "medium_index", path, default_index), f"{path}.medium_index", min=1)
    if e.get("viscosity") is not None and liquid is None:
        raise SetupError(f"{path}.viscosity", "is for a liquid: set environment.liquid")
    if e.get("liquid_density") is not None and liquid is None:
        raise SetupError(f"{path}.liquid_density", "is for a liquid: set environment.liquid")
    if liquid == "other" and e.get("viscosity") is None:
        raise SetupError(f"{path}.viscosity", "is required for liquid \"other\"")
    if liquid is not None:
        # only a liquid's setup carries the keys: a gas's stays as it was before #144
        out["liquid"] = liquid
        out["viscosity"] = None if e.get("viscosity") is None else _num(e["viscosity"], f"{path}.viscosity", exclusive_min=0)
        # its density [kg/m^3], for the buoyancy under gravity; None: the liquid's own (1000 for "other")
        out["liquid_density"] = (None if e.get("liquid_density") is None
                                 else _num(e["liquid_density"], f"{path}.liquid_density", exclusive_min=0))
        if out["medium_index"] == 1:
            raise SetupError(f"{path}.medium_index", "a liquid's index is above 1")
    return out


def _vec2(v: Any, path: str, *, max_abs: float) -> list[float]:
    if not isinstance(v, (list, tuple)) or len(v) != 2:
        raise SetupError(path, "must be a list of two numbers")
    return [_num(c, f"{path}[{i}]", min=-max_abs, max=max_abs) for i, c in enumerate(v)]


def _asphere(f: dict, path: str) -> dict:
    """A real lens (ray traced, :func:`levtrap.lens.focused_beam`): the beam
    is collimated, ``beam_diameter`` [m] across (1/e^2 intensity) on the
    lens; ``tilt_deg`` [deg] about x and y, about the lens's centre;
    ``decentre`` [m] along x and y. The beam's ``position`` is where the
    untilted, centred lens focuses."""
    out = dict(f)
    extra = [k for k in ("NA", "waist", "angle_deg") if f.get(k) is not None]
    if extra:
        raise SetupError(f"{path}.{extra[0]}", "is set by the lens and the beam diameter for an asphere; remove it")
    out["lens"] = _choice(_get(f, "lens", path, LENSES[0]), f"{path}.lens", LENSES)
    out["beam_diameter"] = _num(_get(f, "beam_diameter", path), f"{path}.beam_diameter", exclusive_min=0, max=0.02)
    out["tilt_deg"] = _vec2(_get(f, "tilt_deg", path, [0.0, 0.0]), f"{path}.tilt_deg", max_abs=20)
    out["decentre"] = _vec2(_get(f, "decentre", path, [0.0, 0.0]), f"{path}.decentre", max_abs=2.5e-3)
    for key in ("NA", "waist", "angle_deg"):
        out.pop(key, None)
    return out


def _parabolic_mirror(f: dict, path: str) -> dict:
    """A parabolic mirror (:mod:`levtrap.mirror`): the collimated beam,
    ``beam_diameter`` [m] across (1/e^2 intensity), is reflected to the focus
    by a paraboloid of ``focal_length`` [m] with its rim ``rim_radius`` [m]
    from the axis and a central hole of ``hole_radius`` [m]. A rim beyond
    twice the focal length is above the focal plane (a deep mirror). The
    beam's ``position`` is the focus; its ``direction`` points from the
    mirror's vertex through the focus."""
    out = dict(f)
    extra = [k for k in ("NA", "waist", "angle_deg") if f.get(k) is not None]
    if extra:
        raise SetupError(f"{path}.{extra[0]}", "is set by the mirror and the beam diameter; remove it")
    out["focal_length"] = _num(_get(f, "focal_length", path), f"{path}.focal_length", exclusive_min=0, max=0.1)
    out["rim_radius"] = _num(_get(f, "rim_radius", path), f"{path}.rim_radius", exclusive_min=0, max=0.1)
    out["hole_radius"] = _num(_get(f, "hole_radius", path, 0.0), f"{path}.hole_radius", min=0)
    if out["hole_radius"] >= out["rim_radius"]:
        raise SetupError(f"{path}.hole_radius", "must be smaller than the rim radius")
    out["beam_diameter"] = _num(_get(f, "beam_diameter", path), f"{path}.beam_diameter", exclusive_min=0, max=0.1)
    for key in ("NA", "waist", "angle_deg"):
        out.pop(key, None)
    return out


def _focus(f: dict, path: str) -> dict:
    out = dict(f)
    out["kind"] = _choice(_get(f, "kind", path, "lens"), f"{path}.kind", ("lens", "asphere", "parabolic_mirror"))
    if out["kind"] == "asphere":
        return _asphere(f, path)
    if out["kind"] == "parabolic_mirror":
        return _parabolic_mirror(f, path)
    given = [k for k in ("NA", "waist", "angle_deg") if f.get(k) is not None]
    if len(given) != 1:
        raise SetupError(path, "give exactly one of NA, waist or angle_deg")
    key = given[0]
    limits = dict(NA=dict(exclusive_min=0), waist=dict(exclusive_min=0),
                  angle_deg=dict(exclusive_min=0, max=90))[key]
    out[key] = _num(f[key], f"{path}.{key}", **limits)
    if f.get("filling") is not None:
        # an objective's back aperture filled by a Gaussian (issue #61): needs the aperture, i.e. the NA
        if key != "NA":
            raise SetupError(f"{path}.filling", "needs the objective's NA (the aperture it fills); remove it or give NA")
        out["filling"] = _num(f["filling"], f"{path}.filling", exclusive_min=0, max=10)
    if f.get("aberration") is not None:
        # a real objective's wavefront error (#83): Zernike terms, rms waves, over its pupil (rho = sin theta / NA)
        if out.get("filling") is None:
            raise SetupError(f"{path}.aberration", "needs a filled objective (NA and filling): the pupil it is measured over")
        ab = _obj(f["aberration"], f"{path}.aberration")
        unknown = [k for k in ab if k not in ABERRATIONS]
        if unknown:
            raise SetupError(f"{path}.aberration.{unknown[0]}", f"unknown term; known: {', '.join(ABERRATIONS)}")
        out["aberration"] = {k: _num(v, f"{path}.aberration.{k}", min=-ABERRATION_MAX, max=ABERRATION_MAX)
                             for k, v in ab.items()}
    if f.get("mapping") is not None:
        # how the paraxial beam meets the far field (#64): OTT's tan(theta) (default) or the textbook sine
        out["mapping"] = _choice(f["mapping"], f"{path}.mapping", ("ott", "sine"))
        if out.get("filling") is not None and out["mapping"] != "sine":
            raise SetupError(f"{path}.mapping", "a filled objective maps by the sine condition; remove mapping")
    return out


def _mode(m: dict, path: str) -> dict:
    out = dict(m)
    out["type"] = _choice(_get(m, "type", path, "lg"), f"{path}.type", ("lg", "hg"))
    idx = _get(m, "indices", path, [0, 0])
    if (not isinstance(idx, (list, tuple)) or len(idx) != 2
            or any(isinstance(i, bool) or not isinstance(i, int) for i in idx)):
        raise SetupError(f"{path}.indices", "must be two integers")
    if idx[0] < 0 or (out["type"] == "hg" and idx[1] < 0):
        raise SetupError(f"{path}.indices", "mode indices must not be negative (LG azimuthal index may be)")
    out["indices"] = [int(idx[0]), int(idx[1])]
    return out


def _polarisation(p: Any, path: str):
    if isinstance(p, str):
        return _choice(p, path, POLARISATIONS)
    # Jones vector as [[re, im], [re, im]] in the beam's own (x, y) frame
    if (isinstance(p, (list, tuple)) and len(p) == 2
            and all(isinstance(c, (list, tuple)) and len(c) == 2 for c in p)):
        out = [[_num(c[0], f"{path}[{i}][0]"), _num(c[1], f"{path}[{i}][1]")] for i, c in enumerate(p)]
        if not any(v for c in out for v in c):
            raise SetupError(path, "must not be zero")
        return out
    raise SetupError(path, "must be 'x', 'y', 'circular+', 'circular-' or [[re, im], [re, im]]")


def _beam(f: dict, path: str) -> dict:
    out = dict(f)
    out["wavelength"] = _num(_get(f, "wavelength", path), f"{path}.wavelength", exclusive_min=0)
    out["power"] = _num(_get(f, "power", path), f"{path}.power", min=0)
    out["focus"] = _focus(_obj(_get(f, "focus", path), f"{path}.focus"), f"{path}.focus")
    out["mode"] = _mode(_obj(_get(f, "mode", path, {}), f"{path}.mode"), f"{path}.mode")
    out["polarisation"] = _polarisation(_get(f, "polarisation", path, "x"), f"{path}.polarisation")
    out["direction"] = _vec3(_get(f, "direction", path, [0, 0, 1]), f"{path}.direction", nonzero=True)
    out["position"] = _vec3(_get(f, "position", path, [0, 0, 0]), f"{path}.position")
    out["phase"] = _num(_get(f, "phase", path, 0.0), f"{path}.phase")
    cw = f.get("coherent_with")
    if cw is not None and not isinstance(cw, str):
        raise SetupError(f"{path}.coherent_with", "must be the id of another beam, or null")
    out["coherent_with"] = cw
    return out


def _paul(f: dict, path: str) -> dict:
    out = dict(f)
    out["geometry"] = _choice(_get(f, "geometry", path), f"{path}.geometry", ("linear", "ring"))
    # the lab axis the trap's own axis (z0, the end caps) points along; z for files without it
    out["axis"] = _choice(_get(f, "axis", path, "z"), f"{path}.axis", PAUL_AXES)
    out["rf_voltage"] = _num(_get(f, "rf_voltage", path), f"{path}.rf_voltage", min=0)
    out["rf_frequency"] = _num(_get(f, "rf_frequency", path), f"{path}.rf_frequency", exclusive_min=0)
    out["dc_voltage"] = _num(_get(f, "dc_voltage", path, 0.0), f"{path}.dc_voltage")
    out["endcap_voltage"] = _num(_get(f, "endcap_voltage", path, 0.0), f"{path}.endcap_voltage")
    out["r0"] = _num(_get(f, "r0", path), f"{path}.r0", exclusive_min=0)
    out["z0"] = _num(_get(f, "z0", path), f"{path}.z0", exclusive_min=0)
    # the rods' radius (m, a linear trap only): their radial geometry factor is computed from it
    # (levtrap.fields.rods) and replaces geometry_factors.radial; None: the factor as given
    rod = _get(f, "rod_radius", path, None)
    if rod is not None:
        if out["geometry"] != "linear":
            raise SetupError(f"{path}.rod_radius", "is for a linear trap (four rods); a ring trap has none")
        rod = _num(rod, f"{path}.rod_radius", exclusive_min=0)
        if rod > MAX_ROD_RATIO * out["r0"]:
            raise SetupError(f"{path}.rod_radius", f"must be at most {MAX_ROD_RATIO:g} r0: larger rods all but touch")
    out["rod_radius"] = rod
    gf = _obj(_get(f, "geometry_factors", path, {}), f"{path}.geometry_factors")
    out["geometry_factors"] = {
        **gf,
        "radial": _num(gf.get("radial", 1.0), f"{path}.geometry_factors.radial", exclusive_min=0),
        "axial": _num(gf.get("axial", 1.0), f"{path}.geometry_factors.axial", exclusive_min=0),
    }
    return out


def _gravity(f: dict, path: str) -> dict:
    out = dict(f)
    out["g"] = _vec3(_get(f, "g", path, [0.0, -9.81, 0.0]), f"{path}.g")
    return out


def _cavity(f: dict, path: str) -> dict:
    """An optical cavity driven by the light a beam scatters off the particle (coherent
    scattering, #120). Its standing-wave mode runs along ``direction`` through ``position``;
    ``phase`` places the particle on it (pi/2, the default: a node at ``position``)."""
    out = dict(f)
    drive = _get(f, "driven_by", path)
    if not isinstance(drive, str) or not drive:
        raise SetupError(f"{path}.driven_by", "must be the id of a beam")
    out["driven_by"] = drive
    out["direction"] = _vec3(_get(f, "direction", path, [1, 0, 0]), f"{path}.direction", nonzero=True)
    out["position"] = _vec3(_get(f, "position", path, [0, 0, 0]), f"{path}.position")
    out["length"] = _num(_get(f, "length", path), f"{path}.length", exclusive_min=0)
    out["waist"] = _num(_get(f, "waist", path), f"{path}.waist", exclusive_min=0)
    finesse, linewidth = f.get("finesse"), f.get("linewidth")
    if (finesse is None) == (linewidth is None):
        raise SetupError(f"{path}.finesse", "give the cavity's finesse or its linewidth (one of the two)")
    out["finesse"] = None if finesse is None else _num(finesse, f"{path}.finesse", min=1)
    out["linewidth"] = None if linewidth is None else _num(linewidth, f"{path}.linewidth", exclusive_min=0)
    out["detuning"] = _num(_get(f, "detuning", path), f"{path}.detuning")
    out["phase"] = _num(_get(f, "phase", path, math.pi / 2), f"{path}.phase")
    return out


_FIELDS: dict[str, Callable[[dict, str], dict]] = {"beam": _beam, "paul": _paul, "gravity": _gravity,
                                                   "cavity": _cavity}


# ---------------------------------------------------------------------------
# migrations: one function per version step, MIGRATIONS[n] takes n -> n + 1
# ---------------------------------------------------------------------------

MIGRATIONS: dict[int, Callable[[dict], dict]] = {}


def _migrate(setup: dict) -> dict:
    version = setup.get("version", VERSION)
    if isinstance(version, bool) or not isinstance(version, int) or version < 1:
        raise SetupError("version", "must be a positive integer")
    if version > VERSION:
        raise SetupError("version", f"this file is version {version}; this levtrap reads up to {VERSION}")
    while version < VERSION:
        setup = MIGRATIONS[version](setup)
        version += 1
    return setup


# ---------------------------------------------------------------------------
# public
# ---------------------------------------------------------------------------


def parse(setup: dict | str) -> dict:
    """Validate ``setup`` and return a normalised deep copy at the current version.

    Raises :class:`SetupError` naming the offending key.
    """
    if isinstance(setup, str):
        try:
            setup = json.loads(setup)
        except json.JSONDecodeError as exc:
            raise SetupError("", f"not valid JSON ({exc.msg}, line {exc.lineno})") from None
    s = _migrate(copy.deepcopy(_obj(setup, "setup")))
    s["version"] = VERSION
    s["particle"] = _particle(_obj(_get(s, "particle", ""), "particle"), "particle")
    s["environment"] = _environment(_obj(s.get("environment") or {}, "environment"), "environment")
    trap = dict(_obj(_get(s, "trap", ""), "trap"))
    trap["fields"] = _fields(_get(trap, "fields", "trap"))
    for i, f in enumerate(trap["fields"]):
        _check_in_setup(f, f"trap.fields[{i}]", trap["fields"], s)
    s["trap"] = trap
    _check_size(s)
    return s


def size_parameter(s: dict) -> float:
    """The largest size parameter ka = 2π n_medium a / λ of the particle over the setup's beams
    (0 without a beam). The T-matrix is truncated at order ka + 3 ka^⅓, so a solve's cost grows with it."""
    n, a = s["environment"]["medium_index"], s["particle"]["radius"]
    return max((2 * math.pi * n * a / f["wavelength"] for f in s["trap"]["fields"] if f["kind"] == "beam"),
               default=0.0)


def _check_size(s: dict) -> None:
    ka = size_parameter(s)
    if ka > KA_MAX:
        raise SetupError("particle.radius", f"is too large for the light: its size parameter ka is about "
                                            f"{math.floor(ka + 0.5)}, and levtrap takes at most {KA_MAX:g} "
                                            "(beyond it a solve takes minutes)")


def size_warnings(s: dict) -> list[str]:
    """A warning when a parsed setup's particle is larger, next to the light, than levtrap is checked for."""
    ka = size_parameter(s)
    if ka <= KA_TESTED:
        return []
    return [f"particle.radius: the particle is large for the light (size parameter ka about {math.floor(ka + 0.5)}); "
            f"levtrap is checked up to ka = {KA_TESTED:g}, so treat the results with care"]


def _fields(fields: Any) -> list[dict]:
    """Each field of ``trap.fields`` checked on its own, and their ids unique."""
    if not isinstance(fields, list) or not fields:
        raise SetupError("trap.fields", "must be a non-empty list")
    if len(fields) > MAX_FIELDS:
        raise SetupError("trap.fields", f"has {len(fields)} fields; levtrap takes at most {MAX_FIELDS}")
    out, ids = [], set()
    for i, f in enumerate(fields):
        path = f"trap.fields[{i}]"
        f = _obj(f, path)
        kind = _choice(_get(f, "kind", path), f"{path}.kind", tuple(_FIELDS))
        f = _FIELDS[kind](f, path)
        fid = f.get("id")
        if fid is not None:
            if not isinstance(fid, str) or not fid:
                raise SetupError(f"{path}.id", "must be a non-empty string")
            if fid in ids:
                raise SetupError(f"{path}.id", f"is used twice ({fid!r})")
            ids.add(fid)
        out.append(f)
    return out


def _check_in_setup(f: dict, path: str, fields: list[dict], s: dict) -> None:
    """The checks of a field that need the rest of the setup: the beam it is
    coherent with, the medium its focus is in, the particle's charge."""
    if f["kind"] == "paul" and s["particle"]["charge"] == 0:
        raise SetupError("particle.charge", "a Paul trap needs a charged particle; set the charge "
                                            "(in elementary charges)")
    if f["kind"] == "beam":
        _check_beam_in_setup(f, path, fields, s["environment"]["medium_index"])
    if f["kind"] == "cavity":
        beam = next((g for g in fields if g.get("id") == f["driven_by"]), None)
        if beam is None or beam["kind"] != "beam":
            raise SetupError(f"{path}.driven_by", "must be the id of a beam")
        if f["waist"] >= f["length"]:
            raise SetupError(f"{path}.waist", "must be smaller than the cavity's length")


def _check_beam_in_setup(f: dict, path: str, fields: list[dict], n_medium: float) -> None:
    if f["coherent_with"] is not None:
        other = next((g for g in fields if g.get("id") == f["coherent_with"]), None)
        if other is None or other is f or other["kind"] != "beam":
            raise SetupError(f"{path}.coherent_with", "must be the id of another beam")
        if other["wavelength"] != f["wavelength"]:
            raise SetupError(f"{path}.coherent_with", "coherent beams must share one wavelength")
    if f["focus"].get("NA") is not None and f["focus"]["NA"] >= n_medium:
        raise SetupError(f"{path}.focus.NA", f"must be smaller than the medium index ({n_medium:g})")
    if f["focus"].get("waist") is not None and f["focus"].get("mapping") == "sine":
        from .special import paraxial_beam_waist
        m = f["mode"]["indices"]
        order = 2 * m[0] + abs(m[1]) if f["mode"]["type"] == "lg" else m[0] + m[1]
        limit = f["wavelength"] / n_medium * paraxial_beam_waist(order) / math.pi
        if f["focus"]["waist"] <= limit:
            raise SetupError(f"{path}.focus.waist", f"must be larger than the diffraction limit ({limit:g} m) "
                                                    "with the sine mapping")


_KNOWN = {
    # made_with: the build that wrote a setup file (the app's, #161); kept, not used
    "": {"version", "made_with", "particle", "environment", "trap"},
    "particle": {"radius", "material", "n", "k", "density", "charge", "nk", "nk_source"},
    "environment": {"pressure", "temperature", "gas", "medium_index", "liquid", "viscosity", "liquid_density"},
    "trap": {"fields"},
    "beam": {"kind", "id", "wavelength", "power", "focus", "mode", "polarisation", "direction",
             "position", "phase", "coherent_with"},
    "focus": {"kind", "NA", "waist", "angle_deg", "filling", "mapping", "aberration", "lens", "beam_diameter", "tilt_deg", "decentre",
              "focal_length", "rim_radius", "hole_radius"},
    "mode": {"type", "indices"},
    "paul": {"kind", "id", "geometry", "axis", "rf_voltage", "rf_frequency", "dc_voltage", "endcap_voltage",
             "r0", "z0", "rod_radius", "geometry_factors"},
    "geometry_factors": {"radial", "axial"},
    "gravity": {"kind", "id", "g"},
    "cavity": {"kind", "id", "driven_by", "direction", "position", "length", "waist", "finesse", "linewidth",
               "detuning", "phase"},
}


def unknown_keys(setup: dict) -> list[str]:
    """Paths of keys this version does not understand (they are kept, not used)."""
    found: list[str] = []

    def scan(d: Any, table: str, path: str):
        if isinstance(d, dict):
            found.extend(f"{path}.{k}" if path else k for k in d if k not in _KNOWN[table])

    scan(setup, "", "")
    for sec in ("particle", "environment", "trap"):
        scan(setup.get(sec), sec, sec)
    trap = setup.get("trap")
    for i, f in enumerate(trap.get("fields", []) if isinstance(trap, dict) else []):
        if not isinstance(f, dict) or f.get("kind") not in _FIELDS:
            continue
        path = f"trap.fields[{i}]"
        scan(f, f["kind"], path)
        for sub in ("focus", "mode", "geometry_factors"):
            scan(f.get(sub), sub, f"{path}.{sub}")
    return found


def loads(text: str) -> dict:
    """Parse a setup file's text."""
    return parse(text)


def dumps(setup: dict, indent: int | None = 2) -> str:
    """Serialise a setup (validated first)."""
    return json.dumps(parse(setup), indent=indent)


#: The setup the app opens with: a silica nanosphere in a 1064 nm tweezer.
DEFAULT_SETUP: dict = {
    "version": VERSION,
    "particle": {"radius": 1e-7, "material": "SiO2"},
    "environment": {"pressure": 1e-4, "temperature": 300.0, "gas": "N2", "medium_index": 1.0},
    "trap": {"fields": [
        {"kind": "beam", "id": "beam1", "wavelength": 1.064e-6, "power": 0.2,
         "focus": {"kind": "lens", "NA": 0.8}, "mode": {"type": "lg", "indices": [0, 0]},
         "polarisation": "x"},
    ]},
}
