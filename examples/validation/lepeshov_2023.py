"""levtrap against S. Lepeshov, N. Meyer, P. Maurer, O. Romero-Isart & R. Quidant,
"Levitated optomechanics with meta-atoms", Phys. Rev. Lett. 130, 233601 (2023),
arXiv:2211.08235 (issue #148).

A silicon sphere between two counter-propagating x-polarised focused beams:
with the relative phase pi the focus is dark, and a Mie-resonant sphere is
held there.

The case (Table I unless marked):

* lambda = 1550 nm, P = 50 mW per beam, NA = 0.8, vacuum;
* Si: n = 3.48 + 5.3038e-11 i, rho = 2330 kg/m^3; SiO2: n = 1.46 + 5e-9 i,
  rho = 2200 kg/m^3;
* two x-polarised beams along +z and -z with relative phase pi (dark focus)
  or 0 (bright focus) (Fig. 1, p. 2);
* the beams were computed with OTT (p. 2), "in the paraxial approximation":
  *assumed* OTT's BscPmGauss of NA 0.8, levtrap's default focus (mapping
  "ott"). The stability window does not depend on this choice: the other
  focus models give the same edges to 1.3 nm (lepeshov_2023.py --models).

What the paper states, with the tolerance set before computing:

* p. 2: the sphere is held at the dark focus for R = (196, 215) nm, "≈":
  +-3 nm on each edge. levtrap's edges are where the stiffness at the focus
  changes sign.
* p. 2: for R = (216, 284) nm it is held at the neighbouring bright fringe:
  +-3 nm on the upper end. The paper treats the focus as cylindrically
  symmetric (p. 2) and shows the radial force along x (Fig. 2b): levtrap's
  end is where the fringe trap loses stability along x or z. levtrap also
  finds it unstable along y (across the polarisation) from 273 nm, which a
  cylindrically symmetric model cannot show.
* p. 3 and Fig. 3a: the deepest trap is at R ≈ 209 nm (dark) and ≈ 250 nm
  (bright): +-3 nm. The paper does not say along which direction its depth
  is taken; levtrap's depth along x (the paper's radial direction) peaks at
  208.5 and 250 nm, its smallest depth over the three axes (along y, the
  depth levtrap reports) at 205.5 and 244.5 nm.
* p. 4: at NA 0.8 the detection efficiency along z is 0.41 for Si (dark,
  R = 209 nm) and 0.42 for SiO2 (bright, R = 209 nm): +-0.005. levtrap gives
  0.421 for SiO2 and 0.351 for Si.

Run: ``python examples/validation/lepeshov_2023.py``.
"""

from __future__ import annotations

import math
import sys

import numpy as np

from levtrap.solve import _mass, build_fields, read_setup, solve
from levtrap.solver import stiffness, total_force

KB = 1.380649e-23
WAVELENGTH, POWER, NA = 1550e-9, 0.05, 0.8
SI = dict(n=3.48, k=5.3038e-11, density=2330.0)
SIO2 = dict(n=1.46, k=5e-9, density=2200.0)
DARK, BRIGHT = math.pi, 0.0

#: the paper's numbers [m] and their tolerance (p. 2-4)
WINDOW = (196e-9, 215e-9)
FRINGE_END = 284e-9
DEEPEST = {"dark": 209e-9, "bright": 250e-9}
RADIUS_TOLERANCE = 3e-9
ETA_Z = {"Si": 0.41, "SiO2": 0.42}
ETA_TOLERANCE = 0.005

#: the focus models of levtrap tried for the window (only the first is the paper's)
FOCUS_MODELS = {
    "OTT's Gaussian of NA 0.8 (assumed)": dict(kind="lens", NA=NA),
    "textbook Gaussian of NA 0.8": dict(kind="lens", NA=NA, mapping="sine"),
    "waist lambda / (pi NA), OTT": dict(kind="lens", waist=WAVELENGTH / (math.pi * NA)),
    "filled objective, filling 1": dict(kind="lens", NA=NA, filling=1.0),
}


def setup(radius: float, material: dict = SI, phase: float = DARK, focus: dict | None = None) -> dict:
    common = dict(kind="beam", wavelength=WAVELENGTH, power=POWER, polarisation="x",
                  focus=focus or dict(kind="lens", NA=NA), position=[0, 0, 0])
    return dict(version=1, particle=dict(radius=radius, **material), environment=dict(medium_index=1.0, pressure=1e-9),
                trap=dict(fields=[dict(common, id="left", direction=[0, 0, 1]),
                                  dict(common, id="right", direction=[0, 0, -1], phase=phase, coherent_with="left")]))


def _fields(radius: float, material: dict = SI, phase: float = DARK, focus: dict | None = None):
    s, given, _ = read_setup(setup(radius, material, phase, focus))
    return build_fields(s, given, _mass(s["particle"])).fields


def focus_stiffness(radius: float, phase: float = DARK, focus: dict | None = None) -> np.ndarray:
    """k_x, k_y, k_z [N/m] at the focus (an equilibrium by symmetry)."""
    return np.diag(stiffness(_fields(radius, SI, phase, focus), np.zeros(3), 2e-9)[0])


def held_at_dark_focus(radius: float, focus: dict | None = None) -> bool:
    return bool(np.all(focus_stiffness(radius, DARK, focus) > 0))


def fringe_stiffness(radius: float) -> tuple[float, np.ndarray]:
    """The bright fringe next to the dark focus on the -z side: (z0, (k_x, k_y, k_z)) there."""
    fields = _fields(radius)

    def fz(z):
        return total_force(fields, np.array([[0.0, 0.0, z]]))[0][2]

    lo, hi = -0.6e-6, -0.3e-6
    flo = fz(lo)
    for _ in range(30):
        mid = (lo + hi) / 2
        if np.sign(fz(mid)) == np.sign(flo):
            lo = mid
        else:
            hi = mid
    z0 = (lo + hi) / 2
    return z0, np.diag(stiffness(fields, np.array([0.0, 0.0, z0]), 2e-9)[0])


def depths(radius: float, phase: float) -> dict:
    """levtrap's depth [K] along each axis of the trap at the focus, and its smallest (the reported depth)."""
    r = solve(setup(radius, SI, phase), start=[0, 0, 0])
    out = {m["name"]: m["depth"] / KB for m in r["modes"]}
    out["reported"] = r["depth"]["K"]
    out["equilibrium"] = r["equilibrium"]
    return out


def eta_z(material: dict, phase: float, radius: float = 209e-9) -> float:
    """The fraction of the z information a cone of NA 0.8 collects (either side: the trap is symmetric)."""
    r = solve(setup(radius, material, phase), want=("pattern",), start=[0, 0, 0])
    return float(r["pattern"]["at_trap_NA"]["backward"]["information"]["z"])


def eta_z_two_dipoles(material: dict, phase: float, radius: float = 209e-9, parts: str = "both") -> float:
    """eta_z computed apart from levtrap's T-matrix and pattern code: the sphere as an electric and a
    magnetic dipole, p = a1 E and m = b1 Z H (a1, b1 from maia_neto_2000.mie_ab, Bohren & Huffman's
    code), driven by levtrap's beam field (checked against OTT), Z H from the curl of E. Moving the sphere
    by dz changes the far field F(n) = (n x p) x n - n x m by

        dF/dz = F(a1 dE/dz, b1 Z dH/dz) - i k n_z F(p, m):

    the dipoles the field's gradient induces, and the phase of the moved scatterer. ``parts`` keeps
    "both" (the physics), or only "induced" or "phase", to show what each contributes. The fraction of
    integral |dF/dz|^2 inside the backward cone of NA 0.8 is eta_z. Quadrupoles are left out (at
    R = 209 nm Si they scatter 3e-4 of the magnetic dipole's power)."""
    import maia_neto_2000 as MN
    from levtrap.beams import coherent_beam
    from levtrap.setup import parse
    from levtrap.solve import resolve_particle

    k = 2 * math.pi / WAVELENGTH
    h = WAVELENGTH / 4000
    s = parse(setup(radius, material, phase))
    resolve_particle(s)
    beam = coherent_beam(s)

    def field(r):
        return beam.em_field_xyz(np.atleast_2d(r))[0]

    def zh(r):  # Z H = curl E / (i k) for exp(-i w t), the convention levtrap's beams use
        J = np.zeros((3, 3), complex)
        for j in range(3):
            d = np.zeros(3)
            d[j] = h
            J[:, j] = (field(r + d) - field(r - d)) / (2 * h)
        return np.array([J[2, 1] - J[1, 2], J[0, 2] - J[2, 0], J[1, 0] - J[0, 1]]) / (1j * k)

    a, b = MN.mie_ab(complex(material["n"], material["k"]), k * radius, 2)
    o, ez = np.zeros(3), np.array([0.0, 0.0, h])
    E0, H0 = field(o), zh(o)
    dE, dH = (field(ez) - field(-ez)) / (2 * h), (zh(ez) - zh(-ez)) / (2 * h)
    ct, wt = np.polynomial.legendre.leggauss(200)
    phi = np.linspace(0, 2 * np.pi, 200, endpoint=False)
    CT, PH = np.meshgrid(ct, phi, indexing="ij")
    W = np.outer(wt, np.full(phi.size, 2 * np.pi / phi.size))
    st = np.sqrt(1 - CT**2)
    n = np.stack([st * np.cos(PH), st * np.sin(PH), CT], -1)

    def far(p, m):
        return np.cross(np.cross(n, p), n) - np.cross(n, m)

    induced = far(a[0] * dE, b[0] * dH)
    moved = -1j * k * n[..., 2:3] * far(a[0] * E0, b[0] * H0)
    dF = {"both": induced + moved, "induced": induced, "phase": moved}[parts]
    info = np.sum(np.abs(dF) ** 2, -1) * W
    return float(np.sum(info[CT < -math.sqrt(1 - NA**2)]) / np.sum(info))


def _edge(f, lo: float, hi: float, steps: int = 12) -> float:
    flo = f(lo)
    for _ in range(steps):
        mid = (lo + hi) / 2
        if f(mid) == flo:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def main(models: bool = False) -> None:
    print("Lepeshov et al., PRL 130, 233601 (2023): Si between two beams, NA 0.8, 1550 nm")
    for name, focus in (FOCUS_MODELS.items() if models else list(FOCUS_MODELS.items())[:1]):
        lo = _edge(lambda R: held_at_dark_focus(R, focus), 185e-9, 205e-9)
        hi = _edge(lambda R: held_at_dark_focus(R, focus), 205e-9, 225e-9)
        print(f"  {name}: held at the dark focus for {lo * 1e9:.1f}-{hi * 1e9:.1f} nm (paper 196-215 +- 3)")
    end = _edge(lambda R: bool(np.all(fringe_stiffness(R)[1][[0, 2]] > 0)), 276e-9, 290e-9, steps=6)
    print(f"  the neighbouring fringe holds it along x and z up to {end * 1e9:.1f} nm (paper 284 +- 3)")
    for label, phase, rng in (("dark", DARK, range(203, 216)), ("bright", BRIGHT, range(242, 258))):
        rows = [(R, depths(R * 1e-9, phase)) for R in rng]
        best_x = max(rows, key=lambda r: r[1]["x"])[0]
        best = max(rows, key=lambda r: r[1]["reported"])[0]
        print(f"  {label}: deepest along x at {best_x} nm, deepest overall at {best} nm "
              f"(paper {DEEPEST[label] * 1e9:.0f} +- 3)")
    print(f"  eta_z: Si dark {eta_z(SI, DARK):.3f} (paper 0.41), SiO2 bright {eta_z(SIO2, BRIGHT):.3f} (paper 0.42)")


if __name__ == "__main__":
    main(models="--models" in sys.argv)
