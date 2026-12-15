"""Maurer et al. 2022, Fig. 2(b): levtrap's focal FWHM against the paper's w (#234).

    python examples/validation/maurer_fwhm.py

The full width at half maximum of the azimuthally averaged focal-plane |E|^2 of the
case's beam (overfilled lens, f0 = 10, 1550 nm, x-polarised) at each NA of the
digitised curve, against the paper's w; ±4 %, the curve's tolerance. The test was
written before computing (docs/validation/diagnostics/maurer2022_fwhm.md).
"""

from __future__ import annotations

import math
import pathlib
import sys

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from run import DIGITISED, read_points  # noqa: E402

from levtrap.beams import single_beam  # noqa: E402
from levtrap.special import combined_index, rtpv2xyzv  # noqa: E402
from levtrap.vswf import em_field  # noqa: E402

LAM = 1.55e-6
TOL = 0.04


def fwhm(NA: float, nr: int = 600, nphi: int = 16) -> float:
    beam = single_beam({"wavelength": LAM, "mode": {"type": "lg", "indices": [0, 0]}, "polarisation": "x",
                        "focus": {"kind": "lens", "NA": NA, "filling": 10}}, 1.0)
    k = abs(beam.k_medium)
    a, b = beam.a[:, 0], beam.b[:, 0]
    nz = np.nonzero(np.abs(a) + np.abs(b))[0]
    n, m = combined_index(nz + 1)
    rmax = 1.0 * LAM / NA  # past the first dark ring (0.61 lambda / NA)
    rho = np.linspace(0, rmax, nr)
    phi = (np.arange(nphi) + 0.5) * 2 * math.pi / nphi
    R_, P_ = np.meshgrid(rho, phi, indexing="ij")
    rr, pp = R_.ravel(), P_.ravel()
    tt = np.full_like(rr, math.pi / 2)
    rr = np.where(rr == 0, 1e-12, rr)
    E = em_field(k * rr, tt, pp, beam.basis, n, m, a[nz], b[nz])
    Ex = np.stack(rtpv2xyzv(E[:, 0], E[:, 1], E[:, 2], tt, pp), -1)
    I = (np.abs(Ex) ** 2).sum(axis=1).reshape(R_.shape).mean(axis=1)
    half = I[0] / 2
    i = int(np.argmax(I < half))
    r_half = rho[i - 1] + (half - I[i - 1]) / (I[i] - I[i - 1]) * (rho[i] - rho[i - 1])
    return 2 * r_half


def main() -> None:
    points = read_points(DIGITISED / "maurer2022" / "fig2b_waist.csv")
    ok = 0
    for NA, w in points:
        f = fwhm(NA) / LAM
        r = f / w
        ok += abs(r - 1) <= TOL
        print(f"NA {NA:<7} paper w/lambda {w:<6} levtrap FWHM/lambda {f:.4f}  FWHM x NA/lambda {f * NA:.4f}  "
              f"ratio {r:.4f} {'ok' if abs(r - 1) <= TOL else 'OUT'}", flush=True)
    print(f"{ok} of {len(points)} within ±{100 * TOL:g} %")


if __name__ == "__main__":
    main()
