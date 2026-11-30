"""#112: the NumPy replacements in levtrap._numeric against SciPy.

The engine no longer imports SciPy (Pyodide would download 16 MB for it);
SciPy stays a test dependency so these tests can check each replacement
over the ranges the engine uses. Tolerances are relative and stated per test.
"""

import math
import warnings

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


# J_{n+1/2}(z), Y_{n+1/2}(z) for z = 300..3000 from mpmath (mp.dps = 40, besselj
# and bessely), rounded to 17 digits. Fixed values, not SciPy: SciPy's own jv is
# off by up to 1.8e-11 here (z = 2774.7, order 197.5), and that would change
# with the SciPy version.
LARGE_Z_MPMATH = [  # (z, n, J, Y)
    (300.0, -1, -1.0179003578507764e-3, -4.6054639144753106e-2),
    (300.0, 0, -4.6054639144753106e-2, 1.0179003578507764e-3),
    (300.0, 1, 8.6438489403493275e-4, 4.6058032145945942e-2),
    (300.0, 37, -3.3728598761049574e-2, -3.1642056036759501e-2),
    (300.0, 99, -3.7914710717360342e-2, 2.8493108006052633e-2),
    (300.0, 150, 3.1260068834736412e-2, 3.8417107405882069e-2),
    (300.0, 197, 5.2290469826046787e-2, 9.2098009081802511e-3),
    (300.0, 200, -3.7996607433917823e-2, -3.7536132716159016e-2),
    (517.25, -1, -1.5512148019885073e-2, 3.1466664542410687e-2),
    (517.25, 0, 3.1466664542410687e-2, 1.5512148019885073e-2),
    (517.25, 1, 1.5572982557424775e-2, -3.1436674889399792e-2),
    (517.25, 37, 3.4063255969085117e-2, 8.5859795610297531e-3),
    (517.25, 99, 2.0947124172162896e-2, -2.8555537677852739e-2),
    (517.25, 150, 3.1126167916846357e-2, 1.7821234793390088e-2),
    (517.25, 197, 2.9545114828108073e-2, -2.1418639796025952e-2),
    (517.25, 200, -1.9330822214753088e-2, 3.1007797715283778e-2),
    (1000.0, -1, 1.4189569370927294e-2, 2.0863266605093828e-2),
    (1000.0, 0, 2.0863266605093828e-2, -1.4189569370927294e-2),
    (1000.0, 1, -1.41687061043222e-2, -2.0877456174464755e-2),
    (1000.0, 37, 2.6659834260706719e-3, -2.509901034410455e-2),
    (1000.0, 99, 2.3712092523299691e-2, -8.8051857678860831e-3),
    (1000.0, 150, 6.1876037600548356e-3, 2.4610320455285187e-2),
    (1000.0, 197, 3.05886684356719e-3, -2.529929896483934e-2),
    (1000.0, 200, 1.9142172157097585e-2, 1.6834258226929872e-2),
    (1731.9, -1, -1.2179569012192816e-2, -1.4806846415486315e-2),
    (1731.9, 0, -1.4806846415486315e-2, 1.2179569012192816e-2),
    (1731.9, 1, 1.2171019531036002e-2, 1.4813878905244495e-2),
    (1731.9, 37, 5.3436303535828043e-3, 1.8415113339920917e-2),
    (1731.9, 99, 1.5839272253868143e-2, 1.0830982516312601e-2),
    (1731.9, 150, 1.7473390656993226e-2, -7.9787846109702464e-3),
    (1731.9, 197, 1.7636291643692955e-2, -7.6785068909936162e-3),
    (1731.9, 200, 1.2526019818575768e-3, 1.9196454740082055e-2),
    (2774.7, -1, -1.1837934797646971e-2, -9.4499012876191572e-3),
    (2774.7, 0, -9.4499012876191572e-3, 1.1837934797646971e-2),
    (2774.7, 1, 1.1834529059625701e-2, 9.4541676712994278e-3),
    (2774.7, 37, 9.091682243816729e-3, 1.2116088544676694e-2),
    (2774.7, 99, 1.1746134190797143e-2, -9.5714849387446082e-3),
    (2774.7, 150, -1.5143797987730918e-2, -6.6404880141651554e-4),
    (2774.7, 197, 2.2432738598783976e-3, 1.4999616169368795e-2),
    (2774.7, 200, -1.5133110302922786e-2, -1.013738035198213e-3),
    (3000.0, -1, -1.4213067416557385e-2, 3.1930088320561474e-3),
    (3000.0, 0, 3.1930088320561474e-3, 1.4213067416557385e-2),
    (3000.0, 1, 1.4214131752834737e-2, -3.188271142917295e-3),
    (3000.0, 37, 1.4566582828498613e-2, 1.9450738259061041e-4),
    (3000.0, 99, -2.0568335585004417e-3, -1.4425423268809854e-2),
    (3000.0, 150, -5.8532784824749684e-3, 1.3349653682765341e-2),
    (3000.0, 197, 1.4583134092680737e-2, -1.1941337616087061e-5),
    (3000.0, 200, -2.8734082715215182e-3, 1.4297749377392189e-2),
]


def test_bessel_half_large_real_argument():
    """z = 300..3000 against mpmath: errors 5.1e-15 (osc), 2.9e-14 (away); asserted 1e-13, 2e-13."""
    zs = sorted({z for z, *_ in LARGE_Z_MPMATH})
    J, Y = nm.bessel_half(200, np.array(zs))
    osc = away = 0.0
    for z, n, j, y in LARGE_Z_MPMATH:
        scale = math.hypot(j, y)
        for got, ref in ((J[zs.index(z), n + 1], j), (Y[zs.index(z), n + 1], y)):
            osc = max(osc, abs(got - ref) / scale)
            if abs(ref) > 0.1 * scale:
                away = max(away, abs(got - ref) / abs(ref))
    assert osc < 1e-13 and away < 2e-13, (osc, away)


def test_bessel_half_zero_argument():
    J, Y = nm.bessel_half(5, np.array([0.0, 1.0]))
    assert np.isinf(J[0, 0]) and np.all(J[0, 1:] == 0) and np.all(np.isneginf(Y[0]))
    np.testing.assert_allclose(J[1], sp.jv(np.arange(-1, 6) + 0.5, 1.0), rtol=1e-14)


def _complex_args():
    # absorbing particles: k_particle r with Im/Re from 1e-12 (Si, TMDs at
    # 1550 nm) through 1 (strongly absorbing custom materials) to 100 (metals:
    # gold at 1064 nm has n = 0.26 + 6.97i, Im/Re 27; the particle's k has no
    # upper bound), and purely imaginary; |z| up to 200
    out = []
    for x in [1e-6, 0.01, 0.3, 1.0, 3.7, 10.0, 25.0, 60.0, 120.0, 200.0]:
        for t in [0.0, 1e-12, 1e-6, 1e-3, 0.05, 0.3, 1.0, 3.0, 10.0, 30.0, 100.0]:
            if x * t < 600:  # beyond, J overflows
                out.append(x * (1 + 1j * t))
        out.append(1j * x)
    out += [0.4 - 0.2j, 5.0 - 1.0j, 30.0 - 0.01j, 0.5 - 20j, 2.0 - 60j]  # Im z < 0 (the other Hankel function)
    return np.array(out, dtype=complex)


def test_bessel_half_complex_matches_scipy():
    """Complex z (absorbing particles, metals included), n = -1..200.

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
    (lambda x: (x - 1e-3) ** 21, -1.0, 2.0),  # flat: brentq.c divides 0 by 0 here and bisects
])
def test_brentq_matches_scipy(f, a, b):
    """Same root as SciPy's brentq, bit for bit, after the same number of calls of f
    (the steps are SciPy's, so the iterates are too)."""
    calls = []

    def g(x):
        calls.append(x)
        return f(x)

    with warnings.catch_warnings():
        warnings.simplefilter("error")  # Python floats throughout: no NumPy warnings
        got = nm.brentq(g, a, b)
    ref, info = optimize.brentq(f, a, b, full_output=True)
    assert type(got) is float
    assert got == ref
    assert len(calls) == info.function_calls
    with pytest.raises(ValueError):
        nm.brentq(lambda x: x * x + 1, -1.0, 1.0)


def test_brentq_gives_up_as_scipy_does():
    """x^3 on [-1, 3] needs 122 steps: both raise at the default 100 and agree at 500."""
    with pytest.raises(RuntimeError):
        nm.brentq(lambda x: x**3, -1.0, 3.0)
    with pytest.raises(RuntimeError):
        optimize.brentq(lambda x: x**3, -1.0, 3.0)
    ref, info = optimize.brentq(lambda x: x**3, -1.0, 3.0, maxiter=500, full_output=True)
    assert nm.brentq(lambda x: x**3, -1.0, 3.0, maxiter=500) == ref
    assert info.iterations == 122


Q = np.concatenate([[0.0, 1e-6, 1e-3], np.linspace(0.01, 2.0, 40), [3.0, 5.0, 10.0, 30.0]])


@pytest.mark.parametrize("m", [0, 1, 2, 3, 5, 8])
def test_mathieu_matches_scipy(m):
    """a_m(q), b_m(q) for q in [-30, 30] against SciPy, to 1e-12 max(1, |value|)
    (values are O(1..100)). Reached: 3.3e-13 absolute, 8.3e-14 relative."""
    for q in np.concatenate([Q, -Q[1:]]):
        refs = [(nm.mathieu_a(m, q), sp.mathieu_a(m, q))]
        if m >= 1:
            refs.append((nm.mathieu_b(m, q), sp.mathieu_b(m, q)))
        for got, ref in refs:
            assert abs(got - ref) <= 1e-12 * max(1.0, abs(ref)), (m, q, got, ref)


@pytest.mark.parametrize("q", [1e6, 1e8])
def test_mathieu_large_q_asymptotics(q):
    """Large q (a low RF frequency) against the asymptotic series, DLMF 28.8.1:
    a_r(q) ~ b_{r+1}(q) ~ -2q + 2 s h - (s^2 + 1)/8 - (s^3 + 3 s)/(2^7 h)
    - (5 s^4 + 34 s^2 + 9)/(2^12 h^2), h = sqrt(q), s = 2r + 1. Reached 9e-15
    relative for r <= 4 (the next term is about 3e-15 at q = 1e6); asserted 1e-13.
    Not SciPy: it is wrong for a_2, a_4, a_5, a_7 and b_8 at q of several
    hundred and more."""
    h = math.sqrt(q)
    for r in range(5):
        s = 2 * r + 1
        asym = -2 * q + 2 * s * h - (s * s + 1) / 8 - (s**3 + 3 * s) / (2**7 * h) - (5 * s**4 + 34 * s * s + 9) / (2**12 * q)
        for got in (nm.mathieu_a(r, q), nm.mathieu_b(r + 1, q)):
            assert abs(got - asym) <= 1e-13 * abs(asym), (q, r, got, asym)
    for r in range(5):  # same values for negative q, by symmetry
        assert nm.mathieu_a(2 * r, -q) == nm.mathieu_a(2 * r, q)


def test_mathieu_matrix_stays_small(monkeypatch):
    """The truncated matrix grows as q^(1/4): q = 1e6 takes 219 terms (it was 4000
    with a sqrt(q) margin, and q = 1e8 would have needed 23 GB)."""
    sizes = []
    eigvalsh = np.linalg.eigvalsh
    monkeypatch.setattr(nm.np.linalg, "eigvalsh", lambda A: sizes.append(len(A)) or eigvalsh(A))
    nm.mathieu_a(0, 1e6)
    nm.mathieu_b(1, 1e8)
    assert sizes == [219, 630]


def test_paul_secular_at_large_q_skips_mathieu(monkeypatch):
    """A typed or swept low RF frequency (q of 1e8): the first-region check
    returns at once (the region is narrower than rounding past q ~ 100), and a
    blown-up RK4 (NaN) never reaches it."""
    from levtrap.fields import paul

    called = []
    monkeypatch.setattr(nm, "mathieu_a", lambda m, q: called.append(q) or 0.0)
    monkeypatch.setattr(nm, "mathieu_b", lambda m, q: called.append(q) or 0.0)
    assert paul.in_first_region(-2e8, 1e8) is False
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # the RK4 overflows
        assert paul.mathieu_beta(0.0, 1e8) is None
    assert called == []


def test_engine_imports_no_scipy():
    """#112: no file of the engine imports SciPy, even lazily inside a function
    that no solve reaches (lens.calibrate_index, say)."""
    import ast
    import pathlib

    import levtrap

    found = []
    for path in sorted(pathlib.Path(levtrap.__file__).parent.rglob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(), str(path))):
            if isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom):
                names = [node.module or ""]
            elif isinstance(node, ast.Call) and node.args and isinstance(node.args[0], ast.Constant):
                names = [str(node.args[0].value)] if getattr(node.func, "attr", getattr(node.func, "id", "")) in (
                    "import_module", "__import__") else []
            else:
                continue
            found += [f"{path.name}:{node.lineno} {n}" for n in names if n == "scipy" or n.startswith("scipy.")]
    assert found == []


def test_engine_runs_without_scipy():
    """#112: Pyodide loads no SciPy, so no engine module may import it (even lazily, in a solve).

    The solves reach every replacement: the Bessel functions (real and complex
    arguments), the sparse matrices, brentq (the rates of an absorbing
    particle with gas) and the Mathieu values (a stable Paul trap, so the
    first-region check runs; the test checks that it did).
    """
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
from levtrap import _numeric
calls = {"mathieu": 0, "brentq": 0}
def counted(name, f):
    def g(*args, **kwargs):
        calls[name] += 1
        return f(*args, **kwargs)
    return g
_numeric.mathieu_a = counted("mathieu", _numeric.mathieu_a)
_numeric.mathieu_b = counted("mathieu", _numeric.mathieu_b)
_numeric.brentq = counted("brentq", _numeric.brentq)
from levtrap.solve import solve_json
setups = json.loads(sys.argv[1])
for s in setups:
    out = json.loads(solve_json(json.dumps(s), '["curves"]'))
    assert out["ok"], out
assert not any(k == "scipy" or k.startswith("scipy.") for k in sys.modules)
assert calls["mathieu"] > 0 and calls["brentq"] > 0, calls
print("ok")
"""
    beam = {"kind": "beam", "id": "beam1", "wavelength": 1.064e-6, "power": 0.2, "focus": {"kind": "lens", "NA": 0.8}}
    # the paul-linear preset: q of about 0.6, inside the first stability region
    paul = {"kind": "paul", "geometry": "linear", "rf_voltage": 300, "rf_frequency": 5e3, "endcap_voltage": 5,
            "r0": 1e-3, "z0": 2e-3}
    setups = [
        {"version": 1, "particle": {"radius": 100e-9, "material": "SiO2", "charge": 30},
         "environment": {"pressure": 1e-4}, "trap": {"fields": [paul, {"kind": "gravity"}]}},
        {"version": 1, "particle": {"radius": 100e-9, "material": "SiO2", "charge": 30},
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
