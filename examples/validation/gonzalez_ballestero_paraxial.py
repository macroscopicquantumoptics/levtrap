"""Gonzalez-Ballestero et al. 2019: the paper's paraxial elliptical tweezer, apart from levtrap (#235).

    python examples/validation/gonzalez_ballestero_paraxial.py

The paper's own model in the dipole limit (R = 50 nm), coded from its inputs and
textbook dipole optics, not from levtrap's engine: the trap frequencies of its
elliptical paraxial Gaussian, the Gouy phase's slope at the focus, and the z recoil
with and without it. The test and tolerances were written before computing
(docs/validation/diagnostics/gonzalez_ballestero2019_paraxial.md).
"""

from __future__ import annotations

import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import gonzalez_ballestero_2019 as GB  # noqa: E402

C = 299792458.0
PAPER_KHZ = (119.8, 139.8, 39.9)  # Eq. 92 / Fig. 6(a), x y z
FREQ_TOL = 0.01
LEVTRAP_GOUY = 0.883  # levtrap's k_eff / k0 for its vector focus of this W_t (#235, part 2)
LEVTRAP_Z_RECOIL_RATIO = 0.642  # levtrap / Table II along z (#235)
LEVTRAP_OMEGA_Z_RATIO, LEVTRAP_E0SQ_RATIO = 1.19, 0.917  # levtrap / paper (#235)


def frequencies_khz() -> list[float]:
    alpha = 4 * math.pi * GB.EPS0 * GB.RADIUS**3 * (GB.EPS - 1) / (GB.EPS + 2)
    i0 = 2 * GB.P_T / (math.pi * GB.W_T**2 * GB.A_X * GB.A_Y)  # Eq. 14
    u0 = alpha * (2 * i0 / (C * GB.EPS0)) / 4  # U = -alpha |E|^2 / 4
    z_r = math.pi * GB.W_T**2 / GB.WAVELENGTH
    m = GB.mass()
    kx, ky, kz = 4 * u0 / (GB.A_X * GB.W_T) ** 2, 4 * u0 / (GB.A_Y * GB.W_T) ** 2, 2 * u0 / z_r**2
    return [math.sqrt(k / m) / (2 * math.pi) / 1e3 for k in (kx, ky, kz)]


def gouy_factor() -> float:
    k0 = 2 * math.pi / GB.WAVELENGTH
    z_r = math.pi * GB.W_T**2 / GB.WAVELENGTH
    return 1 - 1 / (k0 * z_r)


def main() -> None:
    print("Gonzalez-Ballestero et al. 2019: the paper's paraxial tweezer, apart from levtrap")
    for axis, ours, paper in zip("xyz", frequencies_khz(), PAPER_KHZ, strict=True):
        r = ours / paper
        print(f"  Omega_{axis}/2pi: paraxial model {ours:.2f} kHz, paper {paper} kHz, ratio {r:.4f} "
              f"{'ok' if abs(r - 1) <= FREQ_TOL else 'OUT'} (±1 %)")
    g = gouy_factor()
    print(f"  Gouy phase: k_eff/k0 = {g:.4f} (paraxial), levtrap's vector focus {LEVTRAP_GOUY}: "
          f"ratio {LEVTRAP_GOUY / g:.4f} {'ok' if abs(LEVTRAP_GOUY / g - 1) <= 0.02 else 'OUT'} (±2 %)")
    a_z, a_z_gouy = 2 / 5 + 1, 2 / 5 + g**2
    gouy_part = a_z_gouy / a_z
    rest = LEVTRAP_Z_RECOIL_RATIO / gouy_part
    expected_rest = LEVTRAP_E0SQ_RATIO / LEVTRAP_OMEGA_Z_RATIO
    print(f"  z recoil: Table II {GB.RECOIL_KHZ[2]} kHz; with the Gouy phase {GB.RECOIL_KHZ[2] * gouy_part:.3f} kHz "
          f"({gouy_part:.4f} of it)")
    print(f"  levtrap's z-recoil ratio {LEVTRAP_Z_RECOIL_RATIO} = Gouy {gouy_part:.4f} x the rest {rest:.4f}; "
          f"levtrap's E0^2 / Omega_z ratio gives {expected_rest:.4f}: "
          f"{'ok' if abs(rest / expected_rest - 1) <= 0.03 else 'OUT'} (±3 %)")


if __name__ == "__main__":
    main()
