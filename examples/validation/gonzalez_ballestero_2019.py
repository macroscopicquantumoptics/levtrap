"""levtrap against C. Gonzalez-Ballestero, P. Maurer, D. Windey, L. Novotny, R. Reimann &
O. Romero-Isart, "Theory for cavity cooling of levitated nanoparticles via coherent
scattering: master equation approach", Phys. Rev. A 100, 013805 (2019),
arXiv:1902.01282 (issue #150).

The case (Table I): a silica sphere, R = 50 nm (p. 11), eps = 2.07,
rho = 2200 kg/m^3, in a tweezer of P_t = 0.5 W at lambda0 = 1.55 um, waist
W_t = 1.08 um with the asymmetry A_x = 1.03, A_y = 0.89 (p. 11), giving the
frequencies Omega / 2 pi = 0.12, 0.14, 0.04 MHz (Eq. 92); gas at room
temperature (assumed 300 K).

What levtrap can test, with the tolerance set before computing (the printed digits):

* the gas damping, gamma = 2 pi x 1.1 kHz x p[mbar] (Eq. 93): +-0.05 kHz;
* the photon recoil, Gamma^(r) / 2 pi = 0.09, 0.15, 1.89 kHz (Table II):
  +-0.005 kHz. The paper's dissipator -Gamma [q, [q, mu]] (Eq. 79) heats at
  2 Gamma phonons/s, so levtrap's heating is twice its Gamma. The scattered
  power is the paper's: the dipole (Clausius-Mossotti) cross-section times
  the peak intensity of Eq. 14, 2 P_t / (pi W_t^2 A_x A_y);
* where the motion couples to the cavity (p. 12, Fig. 4a): at a node of the
  cavity (phi = pi/2) the coupling along the tweezer axis vanishes and the
  transverse one is largest; at an antinode (phi = 0) the opposite.

What levtrap cannot test: the couplings' and cooling rates' values (Figs. 4-11)
follow from the paper's elliptical paraxial tweezer, which levtrap has no
input for (its foci are round), and from its tweezer phase k0 z (Eq. 42),
which leaves out the Gouy phase that levtrap's focused field has.

Run: ``python examples/validation/gonzalez_ballestero_2019.py``.
"""

from __future__ import annotations

import math

import numpy as np

from levtrap import rates

EPS0 = 8.8541878128e-12
P_T, WAVELENGTH, W_T, A_X, A_Y = 0.5, 1.55e-6, 1.08e-6, 1.03, 0.89
RADIUS, EPS, DENSITY, TEMPERATURE = 50e-9, 2.07, 2200.0, 300.0
OMEGA = 2 * math.pi * np.array([0.12e6, 0.14e6, 0.04e6])  # Eq. 92

#: Eq. 93: gamma / 2 pi [kHz] per mbar
GAS_DAMPING_KHZ_PER_MBAR, GAS_TOLERANCE = 1.1, 0.05
#: Table II: Gamma^(r) / 2 pi [kHz], x y z
RECOIL_KHZ, RECOIL_TOLERANCE = (0.09, 0.15, 1.89), 0.005


def mass() -> float:
    return DENSITY * 4 / 3 * math.pi * RADIUS**3


def gas_damping_khz_per_mbar() -> float:
    g = rates.gas_properties("air", TEMPERATURE)
    gamma = rates.gas_damping(100.0, RADIUS, mass(), g["viscosity"], g["mass"], TEMPERATURE)
    return gamma / (2 * math.pi) / 1e3


def scattered_power() -> float:
    """The paper's dipole: Clausius-Mossotti polarisability, peak intensity of Eq. 14."""
    k = 2 * math.pi / WAVELENGTH
    alpha = 4 * math.pi * EPS0 * RADIUS**3 * (EPS - 1) / (EPS + 2)
    intensity = 2 * P_T / (math.pi * W_T**2 * A_X * A_Y)
    return k**4 * alpha**2 / (6 * math.pi * EPS0**2) * intensity


def recoil_khz() -> list[float]:
    """The paper's Gamma^(r) / 2 pi [kHz] from levtrap's photon-recoil heating (half of it, Eq. 79)."""
    second = rates.dipole_second_moment("x")
    out = []
    for j, axis in enumerate(np.eye(3)):
        heating = rates.recoil_heating(scattered_power(), WAVELENGTH, mass(), float(OMEGA[j]), axis, second)["total"]
        out.append(heating / 2 / (2 * math.pi) / 1e3)
    return out


def main() -> None:
    print("Gonzalez-Ballestero et al., PRA 100, 013805 (2019)")
    print(f"  gas damping: levtrap {gas_damping_khz_per_mbar():.3f} kHz/mbar, paper {GAS_DAMPING_KHZ_PER_MBAR}")
    print("  recoil Gamma^(r)/2pi [kHz]: levtrap " + ", ".join(f"{v:.3f}" for v in recoil_khz())
          + f"; paper {', '.join(map(str, RECOIL_KHZ))}")


if __name__ == "__main__":
    main()
