"""levtrap against P. Maurer, C. Gonzalez-Ballestero & O. Romero-Isart, "Quantum theory
of light interaction with a Lorenz-Mie particle: optical detection and three-dimensional
ground-state cooling", arXiv:2212.04838 (issue #149).

The recoil heating and the information radiation patterns of a silica sphere
of any size at the focus of one beam, beyond the point dipole.

The case (Table I, Sec. IV and App. B):

* eps = 2.07 (n = 1.4387), rho = 2200 kg/m^3, lambda0 = 1550 nm, P = 200 mW,
  vacuum;
* one x-polarised Gaussian along +z through an aplanatic lens overfilled by
  f0 = w0 / (f sin theta_NA) = 10 (Eq. 27): levtrap's filled objective with
  filling 10 (the same definition), NA 0.75 or 0.10;
* the sphere at the focus (Sec. IV: "the equilibrium position ... is assumed
  to be at the focus"), not at levtrap's equilibrium;
* the left (focusing) lens collects the light going back (-z), the right lens
  (NA_R = 0.75) the light going on (+z).

What the paper states, with the tolerance set before computing:

* Fig. 4 prints the detection efficiency eta_mu (the fraction of the
  information along mu a lens collects) for each axis, both lenses, five
  radii and two focusing NAs: 60 numbers, read off the figure's labels
  (:data:`FIG4`). Tolerance: half a unit in the last printed digit (+-0.005
  for 0.42, +-0.5e-5 for 4e-5).
* p. 9: the recoil localisation parameter Lambda_mu = Gamma_mu / r0_mu^2 has a
  local minimum at R / lambda0 = 2.24 and a maximum at 2.33 for NA = 0.75,
  along all three axes (the dashed lines of Fig. 3): +-0.01.

levtrap's information is that of the scattered light (levtrap.pattern), its
recoil the backaction of that information (levtrap.rates.information_heating):
Lambda = Gamma 2 m Omega / hbar does not depend on Omega.

Run: ``python examples/validation/maurer_2022.py``.
"""

from __future__ import annotations

import math

import numpy as np

from levtrap.beams import coherent_beam
from levtrap.particle import particle_tmatrix
from levtrap.pattern import pattern_block, recoil_information
from levtrap.rates import information_heating, information_tensors
from levtrap.setup import parse
from levtrap.solve import resolve_particle

HBAR = 1.054571817e-34
WAVELENGTH, POWER, EPS, DENSITY, FILLING = 1550e-9, 0.2, 2.07, 2200.0, 10.0
N_PARTICLE = math.sqrt(EPS)
NA_RIGHT = 0.75

RADII = (0.01, 0.50, 1.00, 2.24, 2.33)
#: Fig. 4: (NA_L, R / lambda0) -> {axis + lens: eta}, L the focusing lens (backward), R the other (forward)
FIG4 = {
    (0.75, 0.01): dict(xL=0.17, xR=0.09, yL=0.09, yR=0.09, zL=0.55, zR=2e-3),
    (0.75, 0.50): dict(xL=0.03, xR=0.50, yL=0.06, yR=0.51, zL=0.35, zR=0.07),
    (0.75, 1.00): dict(xL=0.04, xR=0.42, yL=0.07, yR=0.38, zL=0.27, zR=0.07),
    (0.75, 2.24): dict(xL=0.13, xR=0.32, yL=0.13, yR=0.33, zL=0.33, zR=0.09),
    (0.75, 2.33): dict(xL=0.65, xR=0.12, yL=0.62, yR=0.11, zL=0.91, zR=0.01),
    (0.10, 0.01): dict(xL=4e-5, xR=0.13, yL=2e-5, yR=0.09, zL=0.01, zR=5e-3),
    (0.10, 0.50): dict(xL=7e-6, xR=0.56, yL=7e-6, yR=0.59, zL=0.01, zR=0.09),
    (0.10, 1.00): dict(xL=2e-5, xR=0.41, yL=2e-5, yR=0.45, zL=0.01, zR=0.04),
    (0.10, 2.24): dict(xL=3e-5, xR=0.37, yL=2e-3, yR=0.44, zL=0.01, zR=0.03),
    (0.10, 2.33): dict(xL=4e-5, xR=0.52, yL=4e-5, yR=0.49, zL=0.02, zR=0.04),
}
#: Fig. 3, NA 0.75: a local minimum and a maximum of Lambda_mu along all three axes (p. 9)
LAMBDA_MINIMUM, LAMBDA_MAXIMUM, EXTREMUM_TOLERANCE = 2.24, 2.33, 0.01


def tolerance(printed: float) -> float:
    """Half a unit in the last printed digit: 0.42 -> 0.005, 4e-5 -> 0.5e-5, 2e-3 -> 0.5e-3."""
    if printed >= 0.01:
        return 0.005
    return 0.5 * 10 ** math.floor(math.log10(printed))


def case(r_over_lambda: float, na: float):
    """(beam about the focus, T-matrix, radius) for the sphere at the focus of the lens."""
    radius = r_over_lambda * WAVELENGTH
    s = dict(version=1, particle=dict(radius=radius, n=N_PARTICLE, k=0.0, density=DENSITY),
             environment=dict(medium_index=1.0),
             trap=dict(fields=[dict(kind="beam", id="lens", wavelength=WAVELENGTH, power=POWER, polarisation="x",
                                    focus=dict(kind="lens", NA=na, filling=FILLING))]))
    s = parse(s)
    resolve_particle(s)
    T, _ = particle_tmatrix(s["particle"], WAVELENGTH, 1.0)
    return coherent_beam(s), T, radius


def efficiencies(r_over_lambda: float, na_left: float) -> dict:
    """eta for each axis at the focusing lens (L, backward) and the other lens (R, NA 0.75, forward)."""
    beam, T, _ = case(r_over_lambda, na_left)
    # the information needs the beam to the particle's order + 2 only (the derivative couples n to n +- 1);
    # the rest of the beam (to order 100) only adds the total-field pattern, unused here
    beam = beam.set_Nmax(int(max(T.Nmax)) + 2)
    out = {}
    for lens, na, side in (("L", na_left, "backward"), ("R", NA_RIGHT, "forward")):
        pb = pattern_block(beam, T, n_medium=1.0, trap_NA=na, trap_axis=(0, 0, 1))
        for axis in "xyz":
            out[axis + lens] = float(pb["at_trap_NA"][side]["information"][axis])
    return out


def localisation(r_over_lambda: float, na: float = 0.75) -> list[float]:
    """Lambda_mu / 2 pi [kHz/pm^2] for mu = x, y, z."""
    beam, T, radius = case(r_over_lambda, na)
    mass = DENSITY * 4 / 3 * math.pi * radius**3
    info = recoil_information(beam, T)
    tensors = information_tensors([{"k": info["k"], **{"info_" + k: info[k] for k in ("scattered", "incident", "cross")}}])
    omega = 2 * math.pi * 1e5  # any: Lambda does not depend on it
    out = []
    for axis in np.eye(3):
        gamma = information_heating(mass, omega, axis, tensors)["total"]
        out.append(gamma * 2 * mass * omega / HBAR / (2 * math.pi) / 1e3 * 1e-24)
    return out


def main() -> None:
    print("Maurer, Gonzalez-Ballestero & Romero-Isart, arXiv:2212.04838: Fig. 4's detection efficiencies")
    for (na, r), printed in FIG4.items():
        got = efficiencies(r, na)
        cells = []
        for key, p in printed.items():
            ok = abs(got[key] - p) <= tolerance(p)
            cells.append(f"{key} {got[key]:.3g}/{p:g}{'' if ok else ' *'}")
        print(f"  NA_L {na}, R/lambda0 {r}: " + ", ".join(cells))
    print("  (* outside half a unit in the last printed digit)")
    print("Fig. 3, NA 0.75: Lambda / 2 pi [kHz/pm^2] around the extrema at 2.24 and 2.33")
    for r in (2.23, 2.24, 2.25, 2.32, 2.33, 2.34):
        print(f"  R/lambda0 {r}: " + ", ".join(f"{a} {v:.1f}" for a, v in zip("xyz", localisation(r), strict=True)))


if __name__ == "__main__":
    main()
