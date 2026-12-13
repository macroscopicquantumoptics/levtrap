"""A beam field of a setup as an OTT beam: its convergence angle, its
polarisation and its unit-power beam in its own frame (propagating along +z,
focus at the origin). :mod:`levtrap.optics` places these beams in the lab.

All SI. Internally the OTT conventions are used (see :mod:`levtrap.derived`
for the conversions): a beam's coefficients are scaled so that
``beam.power`` is its power in watts.
"""

from __future__ import annotations

import math

import numpy as np

from .bsc import Bsc, BscPmGauss
from .special import paraxial_beam_waist

__all__ = ["polarisation", "mode_order", "beam_angle", "single_beam", "coherent_beam"]

_BEAM_CACHE: dict = {}


def polarisation(p) -> tuple[complex, complex]:
    """The Jones vector of a setup's ``polarisation`` ("x", "y", "circular+",
    "circular-", or [[re, im], [re, im]]), in the beam's own frame."""
    if isinstance(p, str):
        return {"x": (1, 0), "y": (0, 1), "circular+": (1, 1j), "circular-": (1, -1j),
                "circular": (1, 1j)}[p]
    return complex(p[0][0], p[0][1]), complex(p[1][0], p[1][1])


def mode_order(mode: dict) -> int:
    """The paraxial order of a beam's mode: 2p + |l| for LG p l, m + n for HG m n."""
    m = [int(v) for v in mode["indices"]]
    return (2 * m[0] + abs(m[1])) if mode["type"] == "lg" else (m[0] + m[1])


def beam_angle(focus: dict, wavelength: float, n_medium: float, order: int) -> float:
    """Convergence angle [rad] from the focus block (NA, angle_deg or waist).

    For a waist W (1/e^2 field radius of the paraxial LG/HG mode at focus)
    OTT's far-field mapping (the default) gives tan(angle) = lambda_m w_p / (pi W)
    with w_p = ``paraxial_beam_waist(order)`` (BscPmGauss.m). With
    ``mapping: "sine"`` (#64) it is sin(angle) = lambda_m w_p / (pi W): a
    Gaussian's angular spectrum goes with k sin(theta), so this is the
    textbook relation; below lambda_m w_p / pi there is no angle.
    """
    if focus.get("waist"):
        lam_m = wavelength / n_medium
        s = lam_m * paraxial_beam_waist(order) / (math.pi * float(focus["waist"]))
        if focus.get("mapping") == "sine":
            if s >= 1:
                raise ValueError(f"a waist of {float(focus['waist']):.3g} m is below the diffraction limit "
                                 f"{lam_m * paraxial_beam_waist(order) / math.pi:.3g} m")
            return math.asin(s)
        return math.atan(s)
    if focus.get("angle_deg"):
        return math.radians(float(focus["angle_deg"]))
    na = float(focus["NA"])
    if na >= n_medium:
        raise ValueError(f"NA ({na}) must be smaller than the medium index ({n_medium})")
    return math.asin(na / n_medium)


def single_beam(b: dict, n_medium: float) -> Bsc:
    """Unit-power beam for one beam field (focused by a lens) of a parsed
    setup, in its own frame. Beams are cached: a sweep builds the same beam
    for every value of something else."""
    wavelength = float(b["wavelength"])
    btype = b["mode"]["type"]
    mode = tuple(int(v) for v in b["mode"]["indices"])
    angle = beam_angle(b["focus"], wavelength, n_medium, mode_order(b["mode"]))
    pol = polarisation(b["polarisation"])
    filling = b["focus"].get("filling")
    mapping = b["focus"].get("mapping", "ott")
    aberration = {k: float(v) for k, v in (b["focus"].get("aberration") or {}).items() if float(v)}
    key = (btype, mode, round(angle, 12), pol, wavelength, n_medium, filling, mapping, tuple(sorted(aberration.items())))
    beam = _BEAM_CACHE.get(key)
    if beam is None:
        if len(_BEAM_CACHE) > 32:
            _BEAM_CACHE.clear()
        if filling:
            # an aplanatic objective (sine condition, rho = f sin theta) of aperture sin(theta_max) = NA / n,
            # its back aperture filled by the beam: 1/e^2 radius = filling x aperture radius (issue #61);
            # the power is what passes the aperture
            beam = BscPmGauss(btype, mode, polarisation=pol, angle=angle, index_medium=n_medium,
                              wavelength0=wavelength, power=1.0, angular_scaling="sintheta",
                              apodisation="aplanatic", width_sin=float(filling) * math.sin(angle),
                              truncation_angle=angle, aberration=aberration or None)
        elif mapping == "sine":
            # the Gaussian of this NA as its angular spectrum has it (#64): the paraxial beam mapped by
            # sin(theta), weighted by sqrt(cos theta) as an aplanatic lens does, so it fades to 0 at 90 degrees;
            # at small NA its waist is the textbook lambda / (pi NA)
            beam = BscPmGauss(btype, mode, polarisation=pol, angle=angle, index_medium=n_medium,
                              wavelength0=wavelength, power=1.0, angular_scaling="sintheta",
                              apodisation="aplanatic")
        else:
            # OTT's BscPmGauss: the paraxial beam mapped by tan(theta) (the default; OTT-based papers use it)
            beam = BscPmGauss(btype, mode, polarisation=pol, angle=angle, index_medium=n_medium,
                              wavelength0=wavelength, power=1.0)
        _BEAM_CACHE[key] = beam
    return beam


def coherent_beam(s: dict) -> Bsc:
    """The beams of a parsed setup added coherently in the lab orientation
    about the origin, scaled to watts: the field one coherent group of beams
    traps with (:func:`levtrap.optics.optical_fields`). The beams' ``power``
    entries, as their unit beams carry them, add up to the power of the
    superposition (beams of different shape are not orthogonal, so the sum
    carries interference; a hard-edged pupil keeps its far-field power, #232). For scripts
    and tests that look at the beam itself; :func:`levtrap.solve.solve` is
    the way to the trap."""
    from .optics import _group_beam, coherent_groups

    nm = float(s["environment"]["medium_index"])
    beams = [f for f in s["trap"]["fields"] if f["kind"] == "beam"]
    if len(coherent_groups(beams)) != 1:
        raise ValueError("coherent_beam needs one coherent group of beams")
    return _group_beam(beams, [single_beam(b, nm) for b in beams], np.zeros(3), 0)
