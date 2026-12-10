"""A focus whose pupil has an edge: its beam is projected, not point matched (#157).

A filled objective cuts its Gaussian off at the aperture while the beam is
still bright there (at 39 % of its peak for Maia Neto & Nussenzveig's
objective, #147). Point matching fits that discontinuous far field with a
finite set of multipoles in least squares, and the cut's error reaches every
coefficient: the force on a sphere moved by 4e-4 (in Q) from Nmax 100 to 240.
Projection by quadrature over the aperture gives each coefficient exactly,
whatever Nmax, and the beam is scaled by the far field's power, not by its
truncated sum. These tests hold the force and the low-order coefficients to
Nmax-independence, and the shortcuts (the azimuthal orders of an on-axis
beam, the quadrature's nodes) to the full computation.
"""

import math

import numpy as np
import pytest

from levtrap._numeric import gauss_legendre
from levtrap.bsc import BscPmGauss
from levtrap.force import forcetorque
from levtrap.particle import particle_tmatrix

N1, N2 = 1.33, 1.57  # water, polystyrene (Maia Neto & Nussenzveig, EPL 50, 702 (2000))
THETA0 = math.radians(78.0)
WAVELENGTH = 1064e-9
K = 2 * math.pi * N1 / WAVELENGTH


def objective(nmax=None, filling=1 / (math.sqrt(0.99) * math.sin(THETA0)), **kw):
    """Their filled objective: the 1/e^2 radius about the aperture's, cut at 78 degrees."""
    kw = dict(polarisation=(1, 1j), angle=THETA0, index_medium=N1, wavelength0=WAVELENGTH, power=1.0,
              angular_scaling="sintheta", apodisation="aplanatic", width_sin=filling * math.sin(THETA0),
              truncation_angle=THETA0, Nmax=nmax) | kw
    return BscPmGauss("lg", (0, 0), **kw)


def dense(x):
    return x.toarray() if hasattr(x, "toarray") else np.asarray(x)


@pytest.fixture(scope="module")
def sphere():
    beta = 18.8
    T, _ = particle_tmatrix(dict(radius=beta / K, n=N2, k=0.0), WAVELENGTH, N1)
    return T, beta / K


def axial(beam, T, z):
    return float(np.real(np.asarray(forcetorque(beam, T, position=np.array([[0.0], [0.0], [z]]))[0])).ravel()[2])


def test_the_force_does_not_depend_on_nmax(sphere):
    """At the paper's largest backward force (q / a = 1.125, beta = 18.8). Point matching gave
    -0.088699, -0.088625 and -0.088385 at Nmax 100, 160 and 240."""
    T, a = sphere
    f = [axial(objective(n), T, 1.125 * a) for n in (60, 100, 160)]
    assert f[0] == pytest.approx(-0.088335, abs=5e-6)  # the paper's Eqs. 4-8 give -0.088335
    assert max(f) - min(f) < 1e-9


def test_the_low_orders_do_not_depend_on_nmax():
    small, large = objective(40), objective(120).set_Nmax(40)
    assert np.max(np.abs(dense(small.a) - dense(large.a))) < 1e-12
    assert np.max(np.abs(dense(small.b) - dense(large.b))) < 1e-12


def test_the_power_is_the_far_fields():
    """The edge puts power into every order: the beam's own sum stays below the power given and
    approaches it as Nmax grows, the rest going as 1 / Nmax (it is not rescaled to it)."""
    p = [objective(n).power for n in (40, 80, 160)]
    assert p[0] < p[1] < p[2] < 1.0
    assert (1 - p[1]) / (1 - p[0]) == pytest.approx(0.5, abs=0.02)
    assert (1 - p[2]) / (1 - p[1]) == pytest.approx(0.5, abs=0.02)
    # a soft pupil (Gaussian at 1e-4 of its peak at the edge) keeps it all
    assert objective(100, filling=0.3).power == pytest.approx(1.0, abs=1e-9)


@pytest.mark.parametrize("mode, pol", [((0, 0), (1, 0)), ((0, 0), (1, 1j)), ((1, 2), (1, 0)), ((0, -3), (1, -1j))])
def test_an_on_axis_beam_keeps_only_its_azimuthal_orders(mode, pol):
    """Without a sideways offset only m = l +- 1 is projected: the same as projecting every m
    (forced here by an offset too small to matter)."""
    kw = dict(polarisation=pol, angle=THETA0, index_medium=N1, wavelength0=WAVELENGTH, power=1.0,
              angular_scaling="sintheta", apodisation="aplanatic", width_sin=math.sin(THETA0),
              truncation_angle=THETA0, Nmax=30)
    quick = BscPmGauss("lg", mode, **kw)
    full = BscPmGauss("lg", mode, offset=[1e-30, 0, 0], **kw)
    assert np.max(np.abs(dense(quick.a) - dense(full.a))) < 1e-14
    assert np.max(np.abs(dense(quick.b) - dense(full.b))) < 1e-14


@pytest.mark.parametrize("n", [1, 2, 7, 40, 440])
def test_gauss_legendre(n):
    """NumPy's nodes and weights, and exact for x^(2n-2) (at n = 440 to 1.5e-13; NumPy's own
    weights reach 2e-11 there)."""
    x, w = gauss_legendre(n)
    X, W = np.polynomial.legendre.leggauss(n)
    np.testing.assert_allclose(x, X, rtol=0, atol=1e-15)
    np.testing.assert_allclose(w, W, rtol=0, atol=1e-13)
    for d in (0, 2 * n - 2):
        assert np.sum(w * x**d) == pytest.approx(2 / (d + 1), rel=5e-13)
