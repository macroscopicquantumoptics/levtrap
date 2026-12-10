"""The particle of a setup: its n, k and density from its material at a
wavelength, and its T-matrix (a Mie sphere, :func:`levtrap.tmatrix.TmatrixMie`)."""

from __future__ import annotations

from .materials import get_material, range_text
from .setup import SetupError, nk_at
from .tmatrix import TmatrixMie

__all__ = ["particle_at", "resolve_particle", "particle_tmatrix"]


def particle_at(given: dict, wavelength: float) -> dict:
    """The particle (as given in the setup) with n, k and density at a
    wavelength: what is not given is taken from its material there."""
    p = dict(given)
    if p.get("nk") is not None and (p["n"] is None or p["k"] is None):
        n, k = nk_at(p["nk"], wavelength)
        p["n"] = n if p["n"] is None else p["n"]
        p["k"] = k if p["k"] is None else p["k"]
    if p["material"] is not None and (p["n"] is None or p["k"] is None or p["density"] is None):
        m = get_material(p["material"], wavelength)
        if not m["valid"] and p["n"] is None:
            raise SetupError("particle.material", f"no refractive-index data for {p['material']} at "
                                                  f"{wavelength * 1e9:.0f} nm (it has {range_text(p['material'])}); "
                                                  "give n and k")
        for key in ("n", "k", "density"):
            if p[key] is None:
                p[key] = m[key]
    return p


def resolve_particle(s: dict) -> dict:
    """Fill the particle's missing n, k and density from its material at the
    first beam's wavelength (in place); returns the particle. Without a beam
    only the density is needed and taken from the material."""
    p = s["particle"]
    beam = next((f for f in s["trap"]["fields"] if f["kind"] == "beam"), None)
    if beam is None:
        if p["density"] is None:
            p["density"] = get_material(p["material"], 1.064e-6)["density"]
        return p
    p.update(particle_at(p, beam["wavelength"]))
    return p


def _multipole_fn(mp: dict | None):
    if not mp:
        return None
    labels = {(1, "E"): "ED", (1, "M"): "MD", (2, "E"): "EQ", (2, "M"): "MQ"}
    if all(mp.get(k, True) for k in ("ED", "MD", "EQ", "MQ", "higher")):
        return None
    return lambda n, kind: bool(mp.get(labels.get((n, kind), "higher"), True))


def particle_tmatrix(particle: dict, wavelength: float, n_medium: float, multipoles: dict | None = None):
    """The T-matrix of a particle with n and k known (``particle_at``) at a
    wavelength, and its complex index: ``(T, n_p)``. ``multipoles`` switches
    multipoles off for teaching ({"ED": False, …}; the paper example uses it)."""
    n_p = complex(float(particle["n"]), float(particle.get("k") or 0.0))
    T = TmatrixMie(float(particle["radius"]), index_medium=n_medium, index_particle=n_p,
                   wavelength0=wavelength, multipoles=_multipole_fn(multipoles))
    return T, n_p
