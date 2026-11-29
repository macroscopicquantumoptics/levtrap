"""#112: the NumPy replacements in levtrap._numeric against SciPy.

The engine no longer imports SciPy (Pyodide would download 16 MB for it);
SciPy stays a test dependency so these tests can check each replacement
over the ranges the engine uses. Tolerances are relative and stated per test.
"""

import math

import numpy as np
import pytest
from scipy import optimize, sparse
from scipy import special as sp

from levtrap import _numeric as nm
from levtrap.special import sbesselh1, sbesselh2, sbesselj


def _rel_err(got, ref, floor=1e-280):
    """Largest relative error, over entries where the reference is finite and not near underflow."""
    got, ref = np.asarray(got), np.asarray(ref)
    ok = np.isfinite(ref) & (np.abs(ref) > floor)
    assert np.all(np.isfinite(got[ok]))
    return float(np.max(np.abs(got[ok] - ref[ok]) / np.abs(ref[ok]))) if ok.any() else 0.0


def _errors(z, nmax=200):
    """Errors of bessel_half(nmax, z) against SciPy's jv, yv, as three numbers per function.

    * ``mono``: relative error where the order exceeds |z| (J falls and |Y|
      grows with the order; no zeros there);
    * ``osc``: error relative to the size of the oscillation, sqrt(|J|^2 +
      |Y|^2), where the order is below |z| (near a zero of J or Y the value
      itself has no relative accuracy, in SciPy either);
    * ``away``: relative error where the value is at least 0.1 of that size.
    """
    z = np.asarray(z)
    J, Y = nm.bessel_half(nmax, z)
    nu = np.arange(-1, nmax + 1)[None, :] + 0.5
    zz = z[:, None]
    Jr, Yr = sp.jv(nu, zz), sp.yv(nu, zz)
    mono = (nu > np.abs(zz)) & np.ones(Jr.shape, dtype=bool)
    scale = np.hypot(np.abs(Jr), np.abs(Yr))
    out = {}
    for name, got, ref in (("J", J, Jr), ("Y", Y, Yr)):
        ok = np.isfinite(ref) & (np.abs(ref) > 1e-280)
        assert np.all(np.isfinite(got[ok]))
        with np.errstate(all="ignore"):
            rel = np.abs(got - ref) / np.abs(ref)
            osc = np.abs(got - ref) / scale
        out[name] = dict(mono=float(np.max(rel[ok & mono], initial=0)),
                         osc=float(np.max(osc[ok & ~mono], initial=0)),
                         away=float(np.max(rel[ok & ~mono & (np.abs(ref) > 0.1 * scale)], initial=0)))
        # where SciPy overflows (Y at high order) or underflows (J), ours does too
        over = ~np.isfinite(ref)
        assert np.all(~np.isfinite(got[over]) | (np.abs(got[over]) > 1e300))
        assert np.all(np.abs(got[np.abs(ref) < 1e-300]) < 1e-290)
    return out


# arguments k r of the engine: tiny (the small-particle limit) to a few hundred;
# also past the half-integer orders themselves (z = n + 1/2, the turning point)
REAL_Z = np.concatenate([[1e-12, 1e-8, 1e-5, 1e-3, 0.01, 0.1], np.linspace(0.2, 30, 149),
                         np.geomspace(30, 300, 40), [0.5 + 1e-9, 99.5, 100.0, 100.5, 150.5]])


def test_bessel_half_real_matches_scipy():
    """J_{n+1/2}, Y_{n+1/2}, n = -1..200, real z = 1e-12..300.

    Reached: 2.4e-13 (mono), 2.0e-13 (osc), 1.5e-12 (away); asserted 1e-12, 1e-12, 1e-11.
    """
    e = _errors(REAL_Z)
    for f in "JY":
        assert e[f]["mono"] < 1e-12, (f, e)
        assert e[f]["osc"] < 1e-12, (f, e)
        assert e[f]["away"] < 1e-11, (f, e)


def test_bessel_half_large_real_argument():
    """z = 300..3000: errors 2.5e-12 (osc), 1.8e-11 (away), that last one SciPy's own.

    (mpmath at z = 2774.7, order 197.5: ours is off by 5e-15, SciPy's jv by 1.8e-11.)
    """
    e = _errors(np.geomspace(300, 3000, 30))
    for f in "JY":
        assert e[f]["osc"] < 1e-11, (f, e)
        assert e[f]["away"] < 5e-11, (f, e)


def test_bessel_half_zero_argument():
    J, Y = nm.bessel_half(5, np.array([0.0, 1.0]))
    assert np.isinf(J[0, 0]) and np.all(J[0, 1:] == 0) and np.all(np.isneginf(Y[0]))
    np.testing.assert_allclose(J[1], sp.jv(np.arange(-1, 6) + 0.5, 1.0), rtol=1e-14)


def _complex_args():
    # absorbing particles: k_particle r with Im/Re from 1e-12 (Si, TMDs at
    # 1550 nm) to 1 (strongly absorbing custom materials); |z| up to 200
    out = []
    for x in [1e-6, 0.01, 0.3, 1.0, 3.7, 10.0, 25.0, 60.0, 120.0, 200.0]:
        for t in [0.0, 1e-12, 1e-6, 1e-3, 0.05, 0.3, 1.0]:
            if x * t < 600:  # beyond, J overflows
                out.append(x * (1 + 1j * t))
    out += [0.4 - 0.2j, 5.0 - 1.0j, 30.0 - 0.01j]  # Im z < 0 (the other Hankel function)
    return np.array(out, dtype=complex)


def test_bessel_half_complex_matches_scipy():
    """Complex z (absorbing particles), n = -1..200.

    Reached: 2.3e-13 (mono), 1.9e-13 (osc), 1.0e-12 (away); asserted 1e-12, 1e-12, 1e-11.
    """
    z = _complex_args()
    e = _errors(z)
    for f in "JY":
        assert e[f]["mono"] < 1e-12, (f, e)
        assert e[f]["osc"] < 1e-12, (f, e)
        assert e[f]["away"] < 1e-11, (f, e)
    # J + iY, J - iY: the Hankel functions. Where Im z is large, H1 (H2 for
    # Im z < 0) is e^{-|Im z|} times smaller than J and Y and J + iY loses
    # it to cancellation, in any method that forms it so; the engine takes
    # Hankel functions of the real medium argument only.
    z = z[np.abs(z.imag) <= 1e-3 * np.abs(z)]
    J, Y = nm.bessel_half(200, z)
    nu = np.arange(-1, 201)[None, :] + 0.5
    up = z.imag >= 0
    assert _rel_err((J + 1j * Y)[up], sp.hankel1(nu, z[up, None])) < 1e-12
    assert _rel_err((J - 1j * Y)[~up], sp.hankel2(nu, z[~up, None])) < 1e-12


def test_spherical_functions_match_scipy():
    """The engine's sbesselj/sbesselh1/sbesselh2 (and OTT's derivative form) against SciPy: 1e-11."""
    n = np.arange(0, 121)
    x = np.array([1e-9, 1e-4, 0.05, 0.7, 3.2, 17.0, 63.5, 250.0])
    J, dJ = sbesselj(n, x, derivative=True)
    Jr = sp.spherical_jn(n[None, :], x[:, None])
    Yr = sp.spherical_yn(n[None, :], x[:, None])
    keep = (n[None, :] > x[:, None]) | (np.abs(Jr) > 0.1 * np.hypot(Jr, Yr))
    assert _rel_err(J[keep], Jr[keep]) < 1e-11
    dref = sp.spherical_jn(n[None, :], x[:, None], derivative=True) + Jr / x[:, None]
    keep = (n[None, :] > x[:, None] + 1) | (np.abs(dref) > 0.1 * np.hypot(Jr, Yr))
    assert _rel_err(dJ[keep], dref[keep]) < 1e-11
    xs = x[2:]
    H1r = sp.hankel1(n[None, :] + 0.5, xs[:, None]) * np.sqrt(np.pi / (2 * xs[:, None]))
    assert _rel_err(sbesselh1(n, xs), H1r) < 1e-11
    assert _rel_err(sbesselh2(n, xs), np.conj(H1r)) < 1e-11
    # complex argument (Mie coefficients of an absorbing particle)
    zc = np.array([2.0 + 0.3j, 7.0 + 1e-11j, 40.0 + 2.0j])
    Jc = sbesselj(n[:60], zc)
    Jcr = sp.spherical_jn(n[None, :60], zc[:, None])
    keep = (n[None, :60] > np.abs(zc[:, None])) | (np.abs(Jcr) > 0.1 * np.hypot(np.abs(Jcr), np.abs(
        sp.spherical_yn(n[None, :60], zc[:, None]))))
    assert _rel_err(Jc[keep], Jcr[keep]) < 1e-11


def test_factorial2_odd():
    for n in [-1, 0, 1, 2, 5, 20, 100, 149, 150, 151, 300]:
        ref = float(sp.factorial2(2 * n + 1, exact=False)) if n >= 0 else 1.0
        got = nm.factorial2_odd(n)
        if math.isinf(ref):
            assert math.isinf(got)
        else:
            assert got == pytest.approx(ref, rel=1e-13)


def _random_sparse(rng, shape, density, complex_=True):
    a = sparse.random(*shape, density=density, random_state=rng, format="coo")
    if complex_:
        a = a + 1j * sparse.random(*shape, density=density, random_state=rng, format="coo")
    return a.tocsr()


def test_sparse_matrix_matches_scipy():
    """SparseMatrix operations equal SciPy's to rounding (1e-14)."""
    rng = np.random.default_rng(3)
    S = _random_sparse(rng, (40, 30), 0.2)
    S2 = _random_sparse(rng, (40, 30), 0.2)
    M, M2 = nm.as_sparse(S), nm.as_sparse(S2)
    x = rng.normal(size=30) + 1j * rng.normal(size=30)
    X = rng.normal(size=(30, 4))
    np.testing.assert_allclose(M.toarray(), S.toarray(), rtol=0, atol=0)
    np.testing.assert_allclose(M @ x, S @ x, rtol=1e-14)
    np.testing.assert_allclose(M @ X, S @ X, rtol=1e-14)
    Y = rng.normal(size=(3, 40))
    np.testing.assert_allclose(Y @ M, Y @ S.toarray(), rtol=1e-14)
    np.testing.assert_allclose((M + M2).toarray(), (S + S2).toarray(), rtol=1e-15)
    np.testing.assert_allclose((M - 2.0 * M2).toarray(), (S - 2.0 * S2).toarray(), rtol=1e-15)
    np.testing.assert_allclose((M / 3).toarray(), (S / 3).toarray(), rtol=1e-15)
    np.testing.assert_allclose(M.T.toarray(), S.T.toarray())
    np.testing.assert_allclose(M.conj().toarray(), S.conj().toarray())
    np.testing.assert_allclose(abs(M).power(2).sum(), abs(S).power(2).sum(), rtol=1e-14)
    np.testing.assert_allclose(M.sum(axis=1), np.asarray(S.sum(axis=1)).ravel(), rtol=1e-14)
    np.testing.assert_allclose(M.sum(axis=0), np.asarray(S.sum(axis=0)).ravel(), rtol=1e-14)
    np.testing.assert_allclose(M.diagonal(), S.diagonal())
    np.testing.assert_allclose(M[5:20, 3:].toarray(), S[5:20, 3:].toarray())
    np.testing.assert_allclose(np.asarray(M), S.toarray())
    # duplicates are summed, as SciPy's COO -> CSR does
    D = nm.SparseMatrix([1.0, 2.0, 3.0], [0, 0, 1], [1, 1, 0], (2, 2))
    np.testing.assert_array_equal(D.toarray(), [[0, 3], [3, 0]])


def test_sparse_builders_match_scipy():
    rng = np.random.default_rng(4)
    blocks = [rng.normal(size=(k, k)) + 1j * rng.normal(size=(k, k)) for k in (3, 5, 7)]
    np.testing.assert_array_equal(nm.block_diag(blocks).toarray(), sparse.block_diag([sparse.coo_matrix(b) for b in blocks]).toarray())
    np.testing.assert_array_equal(nm.eye(4, 6).toarray(), sparse.eye(4, 6).toarray())
    v = rng.normal(size=6)
    np.testing.assert_array_equal(nm.diags(v).toarray(), sparse.diags(v).toarray())
    A, B = _random_sparse(rng, (4, 5), 0.5), _random_sparse(rng, (4, 3), 0.5)
    C, D = _random_sparse(rng, (2, 5), 0.5), _random_sparse(rng, (2, 3), 0.5)
    got = nm.bmat([[nm.as_sparse(A), nm.as_sparse(B)], [nm.as_sparse(C), nm.as_sparse(D)]])
    np.testing.assert_array_equal(got.toarray(), sparse.bmat([[A, B], [C, D]]).toarray())


@pytest.mark.parametrize("f, a, b", [
    (lambda x: x**3 - 2 * x - 5, 2.0, 3.0),
    (lambda x: math.cos(x) - x, 0.0, 1.0),
    (lambda x: math.exp(x) - 1e6, 0.0, 30.0),
    (lambda x: math.log(x) + 20, 1e-12, 1.0),
    (lambda x: math.tanh(50 * (x - 0.3)), -1.0, 1.0),
    (lambda x: x, -1.0, 1.0),
])
def test_brentq_matches_scipy(f, a, b):
    """Same root as SciPy's brentq to within its default tolerance (xtol 2e-12, rtol 4 eps)."""
    got, ref = nm.brentq(f, a, b), optimize.brentq(f, a, b)
    assert abs(got - ref) <= 2e-12 + 4 * np.finfo(float).eps * abs(ref)
    with pytest.raises(ValueError):
        nm.brentq(lambda x: x * x + 1, -1.0, 1.0)


Q = np.concatenate([[0.0, 1e-6, 1e-3], np.linspace(0.01, 2.0, 40), [3.0, 5.0, 10.0, 30.0]])


@pytest.mark.parametrize("m", [0, 1, 2, 3, 5, 8])
def test_mathieu_matches_scipy(m):
    """a_m(q), b_m(q) for q in [-30, 30]: agree with SciPy to 1e-12 (absolute, values are O(1..100))."""
    for q in np.concatenate([Q, -Q[1:]]):
        assert nm.mathieu_a(m, q) == pytest.approx(sp.mathieu_a(m, q), rel=1e-11, abs=1e-12)
        if m >= 1:
            assert nm.mathieu_b(m, q) == pytest.approx(sp.mathieu_b(m, q), rel=1e-11, abs=1e-12)


def test_engine_runs_without_scipy():
    """#112: Pyodide loads no SciPy, so no engine module may import it (even lazily, in a solve)."""
    import json
    import os
    import subprocess
    import sys

    code = """
import importlib, json, pkgutil, sys
class Block:
    def find_spec(self, name, path=None, target=None):
        if name == "scipy" or name.startswith("scipy."):
            raise ImportError("scipy is blocked")
sys.meta_path.insert(0, Block())
import levtrap
for m in pkgutil.walk_packages(levtrap.__path__, "levtrap."):
    importlib.import_module(m.name)
from levtrap.solve import solve_json
setups = json.loads(sys.argv[1])
for s in setups:
    out = json.loads(solve_json(json.dumps(s), '["curves"]'))
    assert out["ok"], out
assert not any(k == "scipy" or k.startswith("scipy.") for k in sys.modules)
print("ok")
"""
    beam = {"kind": "beam", "id": "beam1", "wavelength": 1.064e-6, "power": 0.2, "focus": {"kind": "lens", "NA": 0.8}}
    paul = {"kind": "paul", "geometry": "linear", "rf_voltage": 300, "rf_frequency": 5e3, "r0": 1e-3, "z0": 2e-3}
    setups = [
        {"version": 1, "particle": {"radius": 100e-9, "material": "SiO2", "charge": 300},
         "environment": {"pressure": 1e-4}, "trap": {"fields": [beam, paul, {"kind": "gravity"}]}},
        {"version": 1, "particle": {"radius": 300e-9, "material": "Si"},  # absorbing: complex Bessel arguments
         "environment": {"pressure": 1.0}, "trap": {"fields": [{**beam, "wavelength": 1.55e-6}]}},
    ]
    src = os.path.join(os.path.dirname(__file__), "..", "src")
    env = {**os.environ, "PYTHONPATH": src}
    out = subprocess.run([sys.executable, "-c", code, json.dumps(setups)], env=env, capture_output=True, text=True,
                         timeout=600, check=False)
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip().endswith("ok")
