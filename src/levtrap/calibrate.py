"""Anchor a prediction to a measurement (#143).

An ideal lens is the stiffest focus there is: real objectives give 20-50 %
lower frequencies at the same power (#61). Two tools close the gap:

* :func:`calibrate_power` scales every beam's power by one factor until one
  mode's frequency is the measured one, and predicts the rest from there.
  The power is then a fitted number, not the one at the focus.
* :func:`objective_range` solves the setup again over a typical real
  objective, its pupil filled 0.7-1.0 and 0-0.1 waves rms of primary
  spherical aberration, and gives the range of each frequency and of the
  frequency ratios, which the power does not set.
"""

from __future__ import annotations

import copy
import math
from typing import Iterable

from .solve import solve

__all__ = ["calibrate_power", "objective_range", "FILLINGS", "SPHERICAL"]

#: pupil fillings of a typical objective (the beam's 1/e^2 radius over the pupil's)
FILLINGS = (0.7, 0.85, 1.0)
#: primary spherical aberration of a typical objective, waves rms over the pupil
SPHERICAL = (0.0, 0.05, 0.1)


def _beams(s: dict) -> list[dict]:
    return [f for f in s["trap"]["fields"] if f["kind"] == "beam"]


def _frequency(result: dict, axis: str) -> float | None:
    mode = next((m for m in result["modes"] if m["name"] == axis), None)
    return mode["frequency"] if mode and result["stable"] else None


def calibrate_power(setup: dict, axis: str, frequency: float, *, want: Iterable[str] = (),
                    rtol: float = 1e-4, max_steps: int = 8) -> dict:
    """Scale the beams' power so the mode along ``axis`` has ``frequency`` [Hz].

    The optical stiffness is proportional to the power, so the frequency to
    its square root: the first step multiplies the power by (f_measured /
    f)^2, and with only light it is exact. Gravity, a cavity's spring or a
    Paul trap change how the frequency follows the power; later steps are
    secant steps in ln f against ln P. Each search starts from the last
    equilibrium. Every beam is scaled by
    the same factor, so their ratios stay.

    Returns ``setup`` (with the fitted powers), ``factor`` (over the powers
    given), ``powers`` [W], ``result`` (the solve at the fitted powers),
    ``steps`` and ``converged``. Raises ``ValueError`` without a beam, or
    when the trap is lost on the way.
    """
    if frequency <= 0:
        raise ValueError("the measured frequency must be positive")
    s = copy.deepcopy(setup)
    beams = _beams(s)
    if not beams:
        raise ValueError("calibration scales a beam's power: this setup has no beam")
    given = [b["power"] for b in beams]
    factor, start, result = 1.0, None, None
    seen: list[tuple[float, float]] = []  # (ln factor, ln f)
    for step in range(1, max_steps + 1):
        for b, p in zip(beams, given, strict=True):
            b["power"] = p * factor
        result = solve(s, want, start=start)
        f = _frequency(result, axis)
        if f is None:
            raise ValueError(f"no stable trap with a frequency along {axis} at {factor:.4g} times the power")
        if abs(f / frequency - 1) <= rtol:
            return dict(setup=s, factor=factor, powers=[b["power"] for b in beams], result=result,
                        steps=step, converged=True)
        seen.append((math.log(factor), math.log(f)))
        # the slope of ln f against ln P: 1/2 for light alone; from the last two solves after that (a
        # cavity's spring, gravity or a Paul trap change it), kept within reason
        slope = 0.5
        if len(seen) >= 2 and seen[-1][0] != seen[-2][0]:
            slope = min(2.0, max(0.1, (seen[-1][1] - seen[-2][1]) / (seen[-1][0] - seen[-2][0])))
        factor *= math.exp((math.log(frequency) - seen[-1][1]) / slope)
        start = result["equilibrium"]
    return dict(setup=s, factor=factor, powers=[b["power"] for b in beams], result=result,
                steps=max_steps, converged=False)


def _objective(s: dict, filling: float, spherical: float) -> dict:
    """``s`` with every ideal lens given by its NA made a filled objective with this aberration."""
    out = copy.deepcopy(s)
    for b in _beams(out):
        focus = b["focus"]
        if focus.get("kind", "lens") == "lens" and focus.get("NA") is not None:
            focus.pop("mapping", None)
            focus["filling"] = filling
            ab = dict(focus.get("aberration") or {})
            ab["spherical"] = spherical
            focus["aberration"] = ab
    return out


def objective_range(setup: dict, *, fillings: Iterable[float] = FILLINGS,
                    spherical: Iterable[float] = SPHERICAL) -> dict:
    """The frequencies over a typical real objective, beside the ideal lens's.

    Each ideal lens given by its NA becomes an objective of that NA whose
    pupil the beam fills by each of ``fillings``, with each of ``spherical``
    waves rms of primary spherical aberration: a 3 x 3 grid, nine solves by default,
    so an extreme inside the ranges is more likely caught: the grid samples the
    midpoints of the edges and the centre, and one between grid points can still be missed. The power is the
    setup's as given: after :func:`calibrate_power`, pass the setup with the power
    typed, so the range says what the optics leave uncertain at that power.
    Returns ``ideal`` (frequency per mode name), ``corners`` (per objective:
    ``filling``, ``spherical``, ``stable``, ``frequencies``), and ``range``:
    per mode name and per ratio of two ("y/x", "z/x", "z/y"), the
    ``[low, high]`` over the stable corners (None where no corner is
    stable). The ratios do not depend on the power, so they say what the
    optics leave uncertain even after a calibration.
    """
    if not any(b["focus"].get("kind", "lens") == "lens" and b["focus"].get("NA") is not None for b in _beams(setup)):
        raise ValueError("the range is over an objective of the lens's NA: give an ideal lens by its NA")
    base = solve(setup)
    names = [m["name"] for m in base["modes"]]

    def freqs(r: dict) -> dict:
        return {m["name"]: (m["frequency"] if r["stable"] else None) for m in r["modes"]}

    corners = []
    for fill in fillings:
        for ab in spherical:
            r = solve(_objective(setup, fill, ab), start=base["equilibrium"])
            corners.append(dict(filling=fill, spherical=ab, stable=r["stable"], frequencies=freqs(r)))

    def span(values: list[float | None]) -> list[float] | None:
        vals = [v for v in values if v is not None]
        return [min(vals), max(vals)] if vals else None

    rng: dict[str, list[float] | None] = {n: span([c["frequencies"].get(n) for c in corners]) for n in names}
    for a, b in (("y", "x"), ("z", "x"), ("z", "y")):
        if a in names and b in names:
            rng[f"{a}/{b}"] = span([c["frequencies"][a] / c["frequencies"][b]
                                    if c["frequencies"].get(a) and c["frequencies"].get(b) else None
                                    for c in corners])
    return dict(ideal=freqs(base), corners=corners, range=rng)
