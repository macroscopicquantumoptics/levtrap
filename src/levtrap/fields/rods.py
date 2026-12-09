"""The radial geometry factor of a linear Paul trap built from four round rods.

Four parallel rods of radius ``a``, their surfaces ``r0`` from the trap's axis
(centres at ``r0 + a``), one pair at +V/2 and the other at -V/2. Near the axis
the potential is

    Phi = eta V (x^2 - y^2) / (2 r0^2) + higher multipoles,

so ``eta`` is the factor ``geometry_factors.radial`` of :mod:`levtrap.fields.paul`:
1 for ideal hyperbolic electrodes, less for thin rods. (One pair driven and the
other grounded is the same field plus the constant V/2.) It depends on
``a / r0`` alone; ``a / r0`` = 1.148 gives the hyperbolic trap's eta, about 1
(Denison, J. Vac. Sci. Technol. 8, 266 (1971)).

Computed by the charge simulation method: line charges on a circle inside each
rod, their strengths fitted so that each rod's surface is at its potential, the
2D Laplace problem solved to about 1e-12 for the ratios allowed here
(tests/test_paul_rods.py checks it against the thin-rod closed form, Denison's
hyperbolic-equivalent ratio, and its own convergence in the number of charges).
"""

from __future__ import annotations

import functools

import numpy as np

__all__ = ["MAX_ROD_RATIO", "rod_factor"]

#: Rods larger than this (a / r0) almost touch their neighbours (they touch at 1 + sqrt 2):
#: the setup refuses them.
MAX_ROD_RATIO = 2.0


@functools.lru_cache(maxsize=256)
def _factor(ratio: float, n: int) -> float:
    r0, a = 1.0, ratio
    R = r0 + a
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    s = t + np.pi / (2 * n)  # surface points between the sources' angles
    src, surface, value = [], [], []
    for cx, cy, v in ((R, 0, 0.5), (-R, 0, 0.5), (0, R, -0.5), (0, -R, -0.5)):
        src.append(np.c_[cx + 0.7 * a * np.cos(t), cy + 0.7 * a * np.sin(t)])
        surface.append(np.c_[cx + a * np.cos(s), cy + a * np.sin(s)])
        value.append(np.full(n, v))
    src, surface, value = np.vstack(src), np.vstack(surface), np.concatenate(value)

    def green(p: np.ndarray) -> np.ndarray:
        return -np.log(np.hypot(p[:, None, 0] - src[None, :, 0], p[:, None, 1] - src[None, :, 1]))

    A = np.hstack([green(surface), np.ones((len(surface), 1))])  # the strengths and a constant
    sol = np.linalg.lstsq(A, value, rcond=None)[0]
    lam = sol[:-1]
    # d^2 Phi / dx^2 at the axis, from each line charge's own closed form: -ln r has
    # d^2/dx^2 = -(y^2 - x^2) / r^4 measured from the charge
    dx, dy = -src[:, 0], -src[:, 1]
    r2 = dx * dx + dy * dy
    phi_xx = float(np.sum(lam * -(dy * dy - dx * dx) / r2**2))
    return phi_xx * r0**2  # ideal: Phi_xx = V / r0^2 with V = 1


def rod_factor(rod_radius: float, r0: float) -> float:
    """The radial geometry factor eta of four round rods of radius ``rod_radius``
    whose surfaces are ``r0`` from the axis (both in m)."""
    ratio = float(rod_radius) / float(r0)
    if not 0 < ratio <= MAX_ROD_RATIO:
        raise ValueError(f"rod radius / r0 = {ratio:g} is outside (0, {MAX_ROD_RATIO:g}]")
    # 96 charges a rod is converged to 1e-12 over the allowed range; the cache keys on the ratio
    return _factor(round(ratio, 12), 96)


def _converged(ratio: float) -> float:
    """The change of eta from 96 to 192 charges a rod (for the tests)."""
    return abs(_factor(ratio, 96) - _factor(ratio, 192))


if __name__ == "__main__":  # pragma: no cover
    for x in (0.1, 0.164, 0.5, 1.0, 1.148, 1.5, 2.0):
        print(f"a/r0 = {x:5.3f}: eta = {rod_factor(x, 1.0):.6f}  (converged to {_converged(x):.1e})")
