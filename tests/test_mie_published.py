"""Mie scattering against published exact values (#145).

Sources:

* W. J. Wiscombe, "Mie scattering calculations: advances in technique and
  fast, vector-speed computer codes", NCAR/TN-140+STR (1979; rev. 1996),
  the MIEV0 test cases (numbered as there). Wiscombe writes the index
  m = n - ik; levtrap writes n + ik, so the test conjugates it.
* C. F. Bohren & D. R. Huffman, "Absorption and Scattering of Light by Small
  Particles" (Wiley, 1983), Appendix A: BHMIE's example, a sphere of radius
  0.525 um and index 1.55 at 0.6328 um.

Tolerance: the digits the source prints (6 decimals for MIEV0, 5 for BHMIE),
set before computing. Case 14's Q_ext first missed by 1.2e-6; an independent
40-digit evaluation (mpmath) gave 2.3363210, Wiscombe's value: levtrap had cut
the series too early, and now takes Wiscombe's number of terms. Q_ext, Q_sca come from levtrap.derived.mie_efficiencies;
g = <cos theta> and the amplitudes S1, S2 are built here from its a_n, b_n
(Bohren & Huffman eqs. 4.74, 4.77), so they test the coefficients themselves.
levtrap needs size parameters up to about 40; the cases run to x = 1000.
"""

import math

import numpy as np
import pytest

from levtrap.derived import mie_efficiencies

#: (case, m as Wiscombe writes it (n - ik), x, Q_ext, Q_sca, g); None where the source gives none
MIEV0 = [
    (5, 0.75, 0.099, None, 0.000007, 0.001448),
    (6, 0.75, 0.101, None, 0.000008, 0.001507),
    (7, 0.75, 10.0, None, 2.232265, 0.896473),
    (8, 0.75, 1000.0, None, 1.997908, 0.844944),
    (9, 1.33 - 1e-5j, 1.0, None, 0.093923, 0.184517),
    (10, 1.33 - 1e-5j, 100.0, None, 2.096594, 0.868959),
    (12, 1.5 - 1j, 0.055, 0.101491, 0.000011, 0.000491),
    (13, 1.5 - 1j, 0.056, 0.103347, 0.000012, 0.000509),
    (14, 1.5 - 1j, 1.0, 2.336321, 0.663454, 0.192136),
    (15, 1.5 - 1j, 100.0, 2.097502, 1.283697, 0.850252),
    (17, 10 - 10j, 1.0, None, 2.049405, -0.110664),
    (18, 10 - 10j, 100.0, None, 1.836785, 0.556215),  # j_n(m x) overflows: the log-derivative path
]

#: MIEV0 case 14 (m = 1.5 - i, x = 1): S1, S2 at 0, 30, ..., 180 degrees
CASE14_S = [
    (0.584080 + 0.190515j, 0.584080 + 0.190515j),
    (0.565702 + 0.187200j, 0.500161 + 0.145611j),
    (0.517525 + 0.178443j, 0.287964 + 0.041054j),
    (0.456340 + 0.167167j, 0.036229 - 0.061827j),
    (0.400212 + 0.156643j, -0.174875 - 0.122959j),
    (0.362157 + 0.149391j, -0.305682 - 0.143846j),
    (0.348844 + 0.146829j, -0.348844 - 0.146829j),
]


def efficiencies(m: complex, x: float) -> dict:
    """levtrap's Mie result for Wiscombe's (m, x): a sphere of radius x in a medium where k = 1."""
    m = complex(m)
    return mie_efficiencies(x, 2 * math.pi, complex(m.real, -m.imag))


def asymmetry(a, b, x: float, qsca: float) -> float:
    """g = <cos theta> (Bohren & Huffman eq. 4.80)."""
    n = np.arange(1, len(a) + 1)
    t1 = np.sum(n[:-1] * (n[:-1] + 2) / (n[:-1] + 1) * np.real(a[:-1] * np.conj(a[1:]) + b[:-1] * np.conj(b[1:])))
    t2 = np.sum((2 * n + 1) / (n * (n + 1)) * np.real(a * np.conj(b)))
    return float(4 / (x**2 * qsca) * (t1 + t2))


def amplitudes(a, b, theta: float):
    """S1, S2 at angle theta (Bohren & Huffman eqs. 4.74 and 4.46-4.47 for pi_n, tau_n)."""
    mu = math.cos(theta)
    n_max = len(a)
    pi = np.zeros(n_max + 1)
    tau = np.zeros(n_max + 1)
    pi[1] = 1.0
    for n in range(1, n_max + 1):
        if n >= 2:
            pi[n] = ((2 * n - 1) * mu * pi[n - 1] - n * pi[n - 2]) / (n - 1)
        tau[n] = n * mu * pi[n] - (n + 1) * pi[n - 1]
    n = np.arange(1, n_max + 1)
    f = (2 * n + 1) / (n * (n + 1))
    return complex(np.sum(f * (a * pi[1:] + b * tau[1:]))), complex(np.sum(f * (a * tau[1:] + b * pi[1:])))


@pytest.mark.parametrize("case, m, x, qext, qsca, g", MIEV0, ids=[f"MIEV0 case {c[0]}" for c in MIEV0])
def test_wiscombe_miev0(case, m, x, qext, qsca, g):
    r = efficiencies(m, x)
    if qext is not None:
        assert r["Qext"] == pytest.approx(qext, abs=1e-6)
    assert r["Qsca"] == pytest.approx(qsca, abs=1e-6)
    assert asymmetry(r["a_n"], r["b_n"], x, r["Qsca"]) == pytest.approx(g, abs=1e-6)


def test_wiscombe_amplitudes():
    r = efficiencies(1.5 - 1j, 1.0)
    for i, (s1, s2) in enumerate(CASE14_S):
        # levtrap (and Bohren & Huffman) take exp(-i w t) and n + ik, Wiscombe exp(+i w t) and n - ik:
        # his amplitudes are the complex conjugates of these
        got1, got2 = amplitudes(r["a_n"], r["b_n"], math.radians(30 * i))
        assert got1.conjugate() == pytest.approx(s1, abs=1e-6), f"S1 at {30 * i} degrees"
        assert got2.conjugate() == pytest.approx(s2, abs=1e-6), f"S2 at {30 * i} degrees"


def test_bohren_huffman_bhmie():
    """BHMIE's example (Bohren & Huffman, Appendix A): Q_ext = Q_sca = 3.10543, g = 0.63314."""
    r = mie_efficiencies(0.525e-6, 0.6328e-6, 1.55 + 0j)
    assert r["Qext"] == pytest.approx(3.10543, abs=1e-5)
    assert r["Qsca"] == pytest.approx(3.10543, abs=1e-5)
    assert asymmetry(r["a_n"], r["b_n"], r["x"], r["Qsca"]) == pytest.approx(0.63314, abs=1e-5)


@pytest.mark.parametrize("m, x", [(1.45 + 0j, 0.6), (3.79 + 2.8e-10j, 2.3), (1.5 + 1j, 5.0), (3.48 + 0j, 40.0)])
def test_multipoles_add_up_and_absorption_is_not_negative(m, x):
    """The multipole split (ED, MD, EQ, MQ, EO, MO, higher) sums to Q_sca; Q_abs >= 0 to rounding."""
    r = mie_efficiencies(x, 2 * math.pi, m)
    assert sum(r["Qsca_multipoles"].values()) == pytest.approx(r["Qsca"], rel=1e-12)
    assert r["Qabs"] >= -1e-12 * r["Qext"]
