"""levtrap in the limits where exact formulas hold (#146).

* The dipole limit of the optical force: a sphere much smaller than the
  wavelength in a weakly focused Gaussian beam feels F = (alpha'/4) grad |E|^2
  (Novotny & Hecht, Principles of Nano-Optics, ch. 14), so in a paraxial
  Gaussian of waist w0 and power P, with |E0|^2 = 4P/(pi w0^2 c eps0),
  k_x = alpha' |E0|^2 / w0^2 and k_z = alpha' |E0|^2 / (2 z_R^2).
* The Mathieu stability boundary at a != 0 (Abramowitz & Stegun, Table 20.1;
  the a = 0 edge, q = 0.908, is in test_paul.py), and the engine's verdict and
  exact secular frequency on both sides of it.
* Gas damping: its free-molecular (Epstein) and continuum (Stokes) limits are
  in test_rates.py (test_free_molecular_limit, test_continuum_limit), and
  Jain et al.'s Eq. 7 in test_gas_damping_is_jain_2016_eq_7_in_ultrahigh_vacuum.

Each tolerance is written beside its check, with where it comes from.
"""

import math
import sys
from pathlib import Path

import numpy as np
import pytest

from levtrap._numeric import mathieu_a, mathieu_b
from levtrap.solve import solve

C, EPS0 = 299_792_458.0, 8.8541878128e-12

sys.path.insert(0, str(Path(__file__).parent))
from test_paul import F_RF, V_for_q, ring, setup  # noqa: E402


# -- the dipole limit ------------------------------------------------------------

def _dipole_ratio(w0: float, radius: float = 10e-9, n_p: float = 1.45, wavelength: float = 1064e-9,
                  power: float = 0.2) -> tuple[float, dict]:
    """levtrap's stiffness over the paraxial dipole formula, per axis, for a waist w0."""
    s = dict(version=1, particle=dict(radius=radius, n=n_p, density=2200),
             environment=dict(pressure=1e-4, medium_index=1.0),
             trap=dict(fields=[dict(kind="beam", wavelength=wavelength, power=power,
                                    focus=dict(kind="lens", waist=w0), polarisation="x")]))
    k = {m["name"]: m["stiffness"] for m in solve(s)["modes"]}
    alpha = 4 * math.pi * EPS0 * radius**3 * (n_p**2 - 1) / (n_p**2 + 2)
    e2 = 4 * power / (math.pi * w0**2 * C * EPS0)
    z_r = math.pi * w0**2 / wavelength
    paraxial = dict(x=alpha * e2 / w0**2, y=alpha * e2 / w0**2, z=alpha * e2 / (2 * z_r**2))
    theta = wavelength / (math.pi * w0)
    return theta, {a: k[a] / paraxial[a] for a in "xyz"}


@pytest.fixture(scope="module")
def dipole_ratios():
    return [_dipole_ratio(w0) for w0 in (2e-6, 2.5e-6, 3e-6)]


def test_dipole_limit_of_the_stiffness(dipole_ratios):
    """A 10 nm silica sphere (ka = 0.06) in beams of divergence 0.11-0.17 rad. levtrap's beam is the
    exact (non-paraxial) field, which departs from the paraxial Gaussian as theta^2: at theta = 0.11
    its stiffness is 8 % (x) and 14 % (z) below the formula. Extrapolated to theta -> 0 (a fit in
    theta^2 and theta^4 through the three beams) it must be the formula: tolerance 1 %, from the spread
    of that extrapolation (a fit through five beams, 0.10-0.23 rad, moves it by 0.3 %)."""
    th = np.array([t for t, _ in dipole_ratios])
    A = np.vstack([np.ones(3), th**2, th**4]).T
    for axis in "xyz":
        r = np.array([ratios[axis] for _, ratios in dipole_ratios])
        r0 = np.linalg.solve(A, r)[0]
        assert r0 == pytest.approx(1.0, abs=0.01), f"{axis}: {r0:.4f}"
        assert np.all(np.diff(r) > 0), f"{axis}: closer to the formula as the beam gets more paraxial"


# -- the Mathieu stability boundary ----------------------------------------------

#: Abramowitz & Stegun Table 20.1: (q, a_0(q), b_1(q)), the edges of the first stability region
TABLE_20_1 = [(1.0, -0.45513860, -0.11024882), (5.0, -5.80004602, -5.79008060), (10.0, -13.93697996, -13.93655248)]


@pytest.mark.parametrize("q, a0, b1", TABLE_20_1)
def test_characteristic_values_are_tabulated(q, a0, b1):
    """Tolerance: the table's 8 decimals."""
    assert mathieu_a(0, q) == pytest.approx(a0, abs=1e-8)
    assert mathieu_b(1, q) == pytest.approx(b1, abs=1e-8)


def _ring_at(q_z: float, a_z: float):
    """A ring trap with radial |q| = q_z / 2 and the DC voltage giving a_z (a is linear in it)."""
    per_volt = solve(setup(ring(V_for_q(q_z / 2), U=1.0)))["paul"]["a"]["z"]
    return solve(setup(ring(V_for_q(q_z / 2), U=a_z / per_volt)))


@pytest.mark.parametrize("q_z", [0.3, 0.6])
def test_verdict_across_the_lower_edge(q_z):
    """Along z the region's lower edge is a_z = a_0(q_z); the radial axes (q = -q_z/2, a = -a_z/2) stay
    well inside. 2 % of |a_0| on either side flips the verdict; inside, the exact secular frequency
    is beta Omega_RF / 2 with beta -> 0 at the edge, so it is below the pseudopotential's."""
    a0 = mathieu_a(0, q_z)
    inside = _ring_at(q_z, a0 + 0.02 * abs(a0))
    outside = _ring_at(q_z, a0 - 0.02 * abs(a0))
    assert inside["stable"] and inside["paul"]["stable"]
    assert not outside["stable"]
    assert outside["paul"]["secular"]["exact"]["z"] is None
    assert any("Mathieu stability region" in w for w in outside["warnings"])
    exact = inside["paul"]["secular"]["exact"]["z"]
    pseudo = inside["paul"]["secular"]["pseudopotential"]["z"]
    assert 0 < exact < pseudo


def test_across_the_upper_edge():
    """The upper edge a_z = b_1(q_z) at q_z = 0.3: beta -> 1, so z's exact secular frequency nears
    Omega_RF / 2 just inside and has none just outside. (There a_x = -a_z/2 is far below the radial
    axes' own region, so the trap as a whole holds on neither side: only z is checked.)"""
    q_z = 0.3
    b1 = mathieu_b(1, q_z)
    inside = _ring_at(q_z, b1 - 0.01 * abs(b1))["paul"]["secular"]["exact"]["z"]
    outside = _ring_at(q_z, b1 + 0.01 * abs(b1))["paul"]["secular"]["exact"]["z"]
    assert outside is None
    # 1 % inside the edge beta is 0.93 (beta -> 1 as the square root of the distance): within 10 % of 1
    assert inside == pytest.approx(F_RF / 2, rel=0.1)
