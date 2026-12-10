"""NumPy versions of the few SciPy routines the engine needs.

The engine runs in the browser under Pyodide, where SciPy is a 16 MB
download and NumPy 3 MB (#112). It used SciPy for half-integer order
Bessel functions, sparse matrices, a root finder and two Mathieu values;
this module replaces them with NumPy and the standard library:

* :func:`bessel_half`: J and Y of order n + 1/2 (n = -1 .. nmax) for real
  or complex arguments, the cylindrical functions behind the spherical
  Bessel and Hankel functions. Y by upward recurrence; J by upward
  recurrence where the order is below |z| and, above it, from the ratio
  J_{n+1/2}/J_{n-1/2} (a continued fraction, run downward) and the
  Wronskian with Y.
* :func:`factorial2_odd`: (2n+1)!! as a float.
* :class:`SparseMatrix`: a small coordinate-format sparse matrix with the
  operations the T-matrix, translation and rotation code uses. Treat one
  as immutable: it caches its conjugate and transpose.
* :func:`brentq`: Brent's root finder, the algorithm of SciPy's brentq.
* :func:`mathieu_a`, :func:`mathieu_b`: Mathieu characteristic values as
  eigenvalues of the standard tridiagonal matrices.
* :func:`gauss_legendre`: Gauss-Legendre nodes and weights (NumPy's
  ``leggauss``) by Newton's method, cached: ``leggauss`` solves a dense
  eigenproblem, about a second for the 440 nodes a pupil's projection uses.

``tests/test_numeric.py`` checks each against SciPy over the ranges the
engine uses. SciPy stays a test dependency only.
"""

from __future__ import annotations

import functools
import math

import numpy as np

__all__ = [
    "bessel_half",
    "factorial2_odd",
    "SparseMatrix",
    "as_sparse",
    "eye",
    "diags",
    "bmat",
    "block_diag",
    "brentq",
    "mathieu_a",
    "mathieu_b",
    "gauss_legendre",
]


# ---------------------------------------------------------------------------
# Bessel functions of half-integer order
# ---------------------------------------------------------------------------

# Y_{n+1/2} beyond this is treated as overflowed for the Wronskian step; J
# then continues as a product of ratios.
_BIG = 1e300


def _ratio_start(nmax: int) -> int:
    """Order at which the downward ratio recurrence starts (ratio set to 0).

    The ratio is only used for orders at or above |z|, so it has to start
    far enough past the turning point that the start error has decayed by
    order nmax + 1; the turning region is ~ n^(1/3) wide.
    """
    return nmax + 2 + 24 + int(6 * (nmax + 2) ** (1 / 3))


def _ratios(z, nmax: int, start: int):
    """r[:, n + 1] = J_{n+1/2}(z) / J_{n-1/2}(z) for n = 0 .. nmax + 1.

    The continued fraction r_n = 1 / ((2n+1)/z - r_{n+1}), run downward
    from r_start = 0 (Miller's algorithm in ratio form). Downward is the
    stable direction for J above the turning point n ~ |z|, and for
    complex z also below it (there J is the solution that decreases with n).
    """
    r = np.zeros((z.size, nmax + 3), dtype=z.dtype)
    rn = np.zeros(z.size, dtype=z.dtype)
    inv = 1 / z
    for n in range(start, -1, -1):
        rn = 1 / ((2 * n + 1) * inv - rn)
        if n + 1 <= nmax + 2:
            r[:, n + 1] = rn
    return r


def _y_upward(Y, inv):
    """Fill Y[:, 2:] by upward recurrence; an overflowed value stays (-inf, as SciPy), not inf - inf."""
    for k in range(1, Y.shape[1] - 1):
        nxt = (2 * k - 1) * inv * Y[:, k] - Y[:, k - 1]
        Y[:, k + 1] = np.where(np.isfinite(Y[:, k]), nxt, Y[:, k])


def _real_j(J, Y, z, inv, nmax):
    """J for real z: upward below the turning point, Wronskian with Y above it."""
    ncol = nmax + 2
    need = (np.arange(-1, nmax + 1)[None, :] + 0.5) >= z[:, None]
    if not need.all():
        for k in range(1, ncol - 1):
            J[:, k + 1] = (2 * k - 1) * inv * J[:, k] - J[:, k - 1]
    rows = np.nonzero(need.any(axis=1))[0]
    if rows.size == 0:
        return
    zr, invr = z[rows], inv[rows]
    r = _ratios(zr, nmax, _ratio_start(nmax))
    Yr = Y[rows]
    # Ynext[:, k] = Y_{k+1/2}, one order past each column (the last by the recurrence)
    Ynext = np.empty_like(Yr)
    Ynext[:, :-1] = Yr[:, 1:]
    last = (2 * nmax + 1) * invr * Yr[:, -1] - Yr[:, -2]
    Ynext[:, -1] = np.where(np.isfinite(Yr[:, -1]), last, Yr[:, -1])
    # column k holds order k - 1/2: J_{k-1/2} = 2 / (pi z (r_k Y_{k-1/2} - Y_{k+1/2}))
    Jw = (2 / np.pi) * invr[:, None] / (r[:, 1:ncol + 1] * Yr - Ynext)
    # where Y has overflowed (or nearly), continue J as a product of ratios
    bad = ~(np.isfinite(Ynext) & (np.abs(Ynext) < _BIG))
    need_r = need[rows]
    Jr = J[rows]
    for k in range(ncol):
        val = Jw[:, k] if k == 0 else np.where(bad[:, k], Jr[:, k - 1] * r[:, k], Jw[:, k])
        Jr[:, k] = np.where(need_r[:, k], val, Jr[:, k])
    J[rows] = Jr


def _complex_jy(J, Y, z, s, nmax):
    """J and Y for complex z.

    J by Miller's algorithm: the downward ratios from past max(nmax, |z|),
    anchored on whichever of J_{-1/2} = s cos z and J_{1/2} = s sin z is
    larger. Y from the Hankel function that grows with the order, which
    upward recurrence follows stably: H1 = J + iY when Im z >= 0, H2 = J - iY
    when Im z < 0, from its closed form s e^{+-iz}.
    """
    ncol = nmax + 2
    zmax = int(np.ceil(np.max(np.abs(z))))
    r = _ratios(z, nmax, _ratio_start(max(nmax, zmax)))
    use_m = np.abs(J[:, 0]) >= np.abs(J[:, 1])
    prev = np.where(use_m, J[:, 0] * r[:, 1], J[:, 1])  # J_{1/2}, from the larger anchor
    for k in range(2, ncol):
        prev = prev * r[:, k]
        J[:, k] = prev
    up = z.imag >= 0
    sign = np.where(up, 1j, -1j)
    e = np.exp(sign * z)
    H = np.empty_like(J)
    H[:, 0] = s * e  # H_{-1/2}
    H[:, 1] = -sign * s * e  # H_{1/2}
    _y_upward(H, 1 / z)
    Y[:] = (H - J) / sign[:, None]


def bessel_half(nmax: int, z):
    """Cylindrical Bessel functions of half-integer order.

    Returns ``(J, Y)``, each of shape ``(len(z), nmax + 2)``, with
    ``J[:, n + 1] = J_{n+1/2}(z)`` and ``Y[:, n + 1] = Y_{n+1/2}(z)`` for
    n = -1 .. nmax: the same values as ``scipy.special.jv(n + 0.5, z)``
    and ``yv(n + 0.5, z)``. Real ``z`` (>= 0) gives real arrays; ``z`` may
    be complex (absorbing particles).

    Real z: Y grows with the order and is computed upward from the closed
    forms of Y_{-1/2} and Y_{1/2}; once it overflows it stays at -inf, as
    in SciPy. J is computed upward too while n + 1/2 < z, where that is
    stable. Above it J is the minimal solution, which upward recurrence
    loses, so J_{n-1/2} = 2 / (pi z (r_n Y_{n-1/2} - Y_{n+1/2})), from the
    Wronskian J_{n+1/2} Y_{n-1/2} - J_{n-1/2} Y_{n+1/2} = 2/(pi z), with
    r_n = J_{n+1/2}/J_{n-1/2} from a continued fraction run downward.
    Where Y is too large for that, J continues as J_{n-1/2} r_n.

    Complex z: see :func:`_complex_jy` (Miller's algorithm for J, the
    growing Hankel function for Y).
    """
    z = np.atleast_1d(np.asarray(z)).ravel()
    is_complex = np.iscomplexobj(z)
    dt = complex if is_complex else float
    z = z.astype(dt)
    nmax = max(int(nmax), 0)
    ncol = nmax + 2  # orders -1/2 .. nmax+1/2
    J = np.zeros((z.size, ncol), dtype=dt)
    Y = np.zeros((z.size, ncol), dtype=dt)
    if z.size == 0:
        return J, Y
    zero = z == 0
    zs = np.where(zero, 1.0, z)  # placeholder at z = 0, set below
    with np.errstate(all="ignore"):
        s = np.sqrt(2 / (np.pi * zs))
        sin, cos = np.sin(zs), np.cos(zs)
        # n = -1: J_{-1/2} = s cos z, Y_{-1/2} = s sin z; n = 0: J_{1/2} = s sin z, Y_{1/2} = -s cos z
        J[:, 0], J[:, 1] = s * cos, s * sin
        Y[:, 0], Y[:, 1] = s * sin, -s * cos
        inv = 1 / zs
        if is_complex:
            _complex_jy(J, Y, zs, s, nmax)
        else:
            _y_upward(Y, inv)
            _real_j(J, Y, zs, inv, nmax)
    if np.any(zero):
        # SciPy at z = 0: J_{-1/2} = inf, J_{n+1/2} = 0 (n >= 0), Y = -inf
        J[zero, 0] = np.inf
        J[zero, 1:] = 0
        Y[zero, :] = -np.inf
    return J, Y


def factorial2_odd(n: int) -> float:
    """(2n + 1)!! = 1 * 3 * ... * (2n + 1) as a float (inf when it overflows); 1 for n < 0."""
    if n < 0:
        return 1.0
    out = 1.0
    for k in range(3, 2 * n + 2, 2):
        out *= k
        if math.isinf(out):
            break
    return out


# ---------------------------------------------------------------------------
# Sparse matrices
# ---------------------------------------------------------------------------


class SparseMatrix:
    """A small sparse matrix in coordinate format, entries sorted by row.

    Supports what the engine and its tests use of ``scipy.sparse``:
    ``@`` with a dense vector or matrix, ``+``, ``-``, scalar ``*`` and
    ``/``, ``abs``, ``power``, ``conj``, ``T``, ``sum``, ``diagonal``,
    slicing by two slices, ``toarray`` and ``np.asarray``. Products with
    dense arrays sum each row with ``np.add.reduceat``.
    """

    __array_priority__ = 20.0

    def __init__(self, data, row, col, shape, *, canonical: bool = False):
        self.shape = (int(shape[0]), int(shape[1]))
        data = np.asarray(data)
        row = np.asarray(row, dtype=np.int64).ravel()
        col = np.asarray(col, dtype=np.int64).ravel()
        data = data.ravel()
        if not canonical and data.size:
            key = row * self.shape[1] + col
            order = np.argsort(key, kind="stable")
            key, data, row, col = key[order], data[order], row[order], col[order]
            first = np.ones(key.size, dtype=bool)
            first[1:] = key[1:] != key[:-1]
            if not first.all():
                starts = np.nonzero(first)[0]
                data = np.add.reduceat(data, starts)
                row, col = row[starts], col[starts]
        self.data, self.row, self.col = data, row, col
        self._plan = None
        self._conj = self._T = None  # cached: Bsc.translate_rtp applies D.conj().T of a cached D

    # -- basic properties ------------------------------------------------
    ndim = 2

    @property
    def nnz(self) -> int:
        return int(self.data.size)

    @property
    def dtype(self):
        return self.data.dtype

    def _new(self, data, row=None, col=None, shape=None) -> "SparseMatrix":
        return SparseMatrix(data, self.row if row is None else row, self.col if col is None else col,
                            self.shape if shape is None else shape, canonical=row is None)

    def astype(self, dtype) -> "SparseMatrix":
        return self._new(self.data.astype(dtype))

    def copy(self) -> "SparseMatrix":
        return self._new(self.data.copy())

    # -- conversion ------------------------------------------------------
    def toarray(self) -> np.ndarray:
        out = np.zeros(self.shape, dtype=self.data.dtype if self.nnz else float)
        if self.nnz:
            out[self.row, self.col] = self.data
        return out

    def __array__(self, dtype=None, copy=None):
        a = self.toarray()
        return a if dtype is None else a.astype(dtype)

    def tocoo(self) -> "SparseMatrix":
        return self

    tocsr = tocoo

    # -- products ----------------------------------------------------------
    def _rows_plan(self):
        if self._plan is None:
            first = np.ones(self.row.size, dtype=bool)
            first[1:] = self.row[1:] != self.row[:-1]
            starts = np.nonzero(first)[0]
            self._plan = (self.row[starts], starts)
        return self._plan

    def __matmul__(self, x):
        if isinstance(x, SparseMatrix):
            return as_sparse(self @ x.toarray())
        x = np.asarray(x)
        if x.ndim == 1:
            return (self @ x[:, None])[:, 0]
        if x.shape[0] != self.shape[1]:
            raise ValueError(f"shape mismatch: {self.shape} @ {x.shape}")
        out = np.zeros((self.shape[0], x.shape[1]), dtype=np.result_type(self.data, x))
        if self.nnz:
            urows, starts = self._rows_plan()
            out[urows] = np.add.reduceat(self.data[:, None] * x[self.col], starts, axis=0)
        return out

    def __rmatmul__(self, x):
        x = np.asarray(x)
        return (self.T @ x.T).T

    # -- arithmetic --------------------------------------------------------
    def __mul__(self, s):
        if np.ndim(s) != 0:
            return NotImplemented
        return self._new(self.data * s)

    __rmul__ = __mul__

    def __truediv__(self, s):
        if np.ndim(s) != 0:
            return NotImplemented
        return self._new(self.data / s)

    def __neg__(self):
        return self._new(-self.data)

    def __add__(self, other):
        if isinstance(other, SparseMatrix):
            if other.shape != self.shape:
                raise ValueError("shape mismatch")
            return SparseMatrix(np.concatenate([self.data, other.data]), np.concatenate([self.row, other.row]),
                                np.concatenate([self.col, other.col]), self.shape)
        if np.ndim(other) == 0 and other == 0:
            return self.copy()
        return self.toarray() + np.asarray(other)

    __radd__ = __add__

    def __sub__(self, other):
        return self + (-other)

    def __rsub__(self, other):
        return (-self) + other

    def __abs__(self):
        return self._new(np.abs(self.data))

    def power(self, p) -> "SparseMatrix":
        return self._new(self.data ** p)

    def conj(self) -> "SparseMatrix":
        if self._conj is None:
            self._conj = self._new(np.conj(self.data))
        return self._conj

    conjugate = conj

    @property
    def real(self) -> "SparseMatrix":
        return self._new(self.data.real)

    @property
    def imag(self) -> "SparseMatrix":
        return self._new(self.data.imag)

    def transpose(self) -> "SparseMatrix":
        if self._T is None:
            self._T = self._transpose()
        return self._T

    def _transpose(self) -> "SparseMatrix":
        # entries are sorted by (row, col) without duplicates, so a stable sort
        # on the column alone gives the transpose's (row, col) order
        order = np.argsort(self.col, kind="stable")
        return SparseMatrix(self.data[order], self.col[order], self.row[order], self.shape[::-1], canonical=True)

    @property
    def T(self) -> "SparseMatrix":
        return self.transpose()

    def sum(self, axis=None):
        """Sum of all entries, or a 1-D array of row (axis=1) or column (axis=0) sums."""
        if axis is None:
            return self.data.sum()
        out = np.zeros(self.shape[1 - axis] if axis in (0, 1) else 0, dtype=self.data.dtype)
        if axis == 1:
            np.add.at(out, self.row, self.data)
        elif axis == 0:
            np.add.at(out, self.col, self.data)
        else:
            raise ValueError("axis must be None, 0 or 1")
        return out

    def diagonal(self) -> np.ndarray:
        out = np.zeros(min(self.shape), dtype=self.data.dtype)
        on = self.row == self.col
        out[self.row[on]] = self.data[on]
        return out

    def __getitem__(self, key):
        if not (isinstance(key, tuple) and len(key) == 2 and all(isinstance(k, slice) for k in key)):
            raise TypeError("SparseMatrix supports only [slice, slice] indexing")
        r0, r1, rs = key[0].indices(self.shape[0])
        c0, c1, cs = key[1].indices(self.shape[1])
        if rs != 1 or cs != 1:
            raise TypeError("SparseMatrix slices must have step 1")
        r1, c1 = max(r1, r0), max(c1, c0)
        if (r0, c0) == (0, 0) and (r1, c1) == self.shape:
            return self
        keep = (self.row >= r0) & (self.row < r1) & (self.col >= c0) & (self.col < c1)
        return SparseMatrix(self.data[keep], self.row[keep] - r0, self.col[keep] - c0, (r1 - r0, c1 - c0),
                            canonical=True)

    def __repr__(self) -> str:
        return f"<SparseMatrix {self.shape[0]}x{self.shape[1]}, {self.nnz} stored, {self.dtype}>"


def as_sparse(x, dtype=None) -> SparseMatrix:
    """A :class:`SparseMatrix` from one, from a SciPy sparse matrix or from a dense 2-D array."""
    if isinstance(x, SparseMatrix):
        out = x
    elif hasattr(x, "tocoo"):  # a scipy.sparse matrix (tests build some)
        c = x.tocoo()
        out = SparseMatrix(np.asarray(c.data), np.asarray(c.row), np.asarray(c.col), c.shape)
    else:
        a = np.asarray(x)
        if a.ndim != 2:
            raise ValueError("need a 2-D array")
        r, c = np.nonzero(a)
        out = SparseMatrix(a[r, c], r, c, a.shape, canonical=True)
    return out if dtype is None else out.astype(dtype)


def eye(n: int, m: int | None = None, dtype=complex) -> SparseMatrix:
    """Identity (``n x m``, ones on the main diagonal)."""
    m = n if m is None else m
    k = np.arange(min(n, m))
    return SparseMatrix(np.ones(k.size, dtype=dtype), k, k, (n, m), canonical=True)


def diags(v) -> SparseMatrix:
    """Square matrix with ``v`` on the main diagonal."""
    v = np.asarray(v).ravel()
    k = np.arange(v.size)
    return SparseMatrix(v, k, k, (v.size, v.size), canonical=True)


def bmat(blocks) -> SparseMatrix:
    """Assemble a matrix from a 2-D list of SparseMatrix blocks (all present)."""
    heights = [b[0].shape[0] for b in blocks]
    widths = [b.shape[1] for b in blocks[0]]
    r_off = np.concatenate([[0], np.cumsum(heights)])
    c_off = np.concatenate([[0], np.cumsum(widths)])
    data, rows, cols = [], [], []
    for i, line in enumerate(blocks):
        for j, b in enumerate(line):
            b = as_sparse(b)
            if b.shape != (heights[i], widths[j]):
                raise ValueError("block shapes do not line up")
            data.append(b.data)
            rows.append(b.row + r_off[i])
            cols.append(b.col + c_off[j])
    return SparseMatrix(np.concatenate(data), np.concatenate(rows), np.concatenate(cols),
                        (int(r_off[-1]), int(c_off[-1])))


def block_diag(blocks) -> SparseMatrix:
    """Block-diagonal matrix of dense 2-D blocks."""
    data, rows, cols = [], [], []
    r = c = 0
    for b in blocks:
        b = np.asarray(b)
        h, w = b.shape
        rr, cc = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
        data.append(b.ravel())
        rows.append(rr.ravel() + r)
        cols.append(cc.ravel() + c)
        r, c = r + h, c + w
    if not data:
        return SparseMatrix(np.zeros(0), [], [], (0, 0), canonical=True)
    return SparseMatrix(np.concatenate(data), np.concatenate(rows), np.concatenate(cols), (r, c), canonical=True)


# ---------------------------------------------------------------------------
# Brent's root finder
# ---------------------------------------------------------------------------

_EPS = float(np.finfo(float).eps)  # a Python float, so the iteration stays in Python floats


def brentq(f, a: float, b: float, xtol: float = 2e-12, rtol: float = 4 * _EPS, maxiter: int = 100) -> float:
    """Root of ``f`` in [a, b], where f(a) and f(b) differ in sign.

    Brent's method with inverse quadratic interpolation, step for step the
    algorithm of SciPy's ``brentq`` (scipy/optimize/Zeros/brentq.c), with
    the same defaults. Stops when the bracket is within
    ``xtol + rtol*|x|``; raises RuntimeError after ``maxiter`` steps.

    Translated from SciPy's brentq.c: Copyright (c) 2001-2002 Enthought,
    Inc. 2003, SciPy Developers; BSD-3-Clause, notice in LICENSE.md.
    """
    xpre, xcur = float(a), float(b)
    xblk = fblk = spre = scur = 0.0
    fpre, fcur = float(f(xpre)), float(f(xcur))
    if fpre * fcur > 0:
        raise ValueError("f(a) and f(b) must have different signs")
    if fpre == 0:
        return xpre
    if fcur == 0:
        return xcur
    for _ in range(maxiter):
        if fpre != 0 and fcur != 0 and (math.copysign(1, fpre) != math.copysign(1, fcur)):
            xblk, fblk = xpre, fpre
            spre = scur = xcur - xpre
        if abs(fblk) < abs(fcur):
            xpre, xcur, xblk = xcur, xblk, xcur
            fpre, fcur, fblk = fcur, fblk, fcur
        delta = (xtol + rtol * abs(xcur)) / 2
        sbis = (xblk - xcur) / 2
        if fcur == 0 or abs(sbis) < delta:
            return xcur
        if abs(spre) > delta and abs(fcur) < abs(fpre):
            if xpre == xblk:
                stry = -fcur * (xcur - xpre) / (fcur - fpre)  # secant
            else:
                dpre = (fpre - fcur) / (xpre - xcur)
                dblk = (fblk - fcur) / (xblk - xcur)
                den = dblk * dpre * (fblk - fpre)
                # brentq.c divides by zero here, gets inf or NaN and so bisects; bisect directly
                stry = -fcur * (fblk * dblk - fpre * dpre) / den if den != 0 else math.inf  # inverse quadratic
            if 2 * abs(stry) < min(abs(spre), 3 * abs(sbis) - delta):
                spre, scur = scur, stry
            else:
                spre = scur = sbis
        else:
            spre = scur = sbis
        xpre, fpre = xcur, fcur
        xcur += scur if abs(scur) > delta else (delta if sbis > 0 else -delta)
        fcur = float(f(xcur))
    raise RuntimeError(f"brentq did not converge in {maxiter} iterations")


# ---------------------------------------------------------------------------
# Mathieu characteristic values
# ---------------------------------------------------------------------------


def _mathieu_eig(kind: str, m: int, q: float) -> float:
    """Characteristic value from the tridiagonal matrix of the Fourier recurrence.

    The Fourier coefficients of a periodic Mathieu solution satisfy a
    three-term recurrence; truncated, it is a symmetric tridiagonal matrix
    whose eigenvalues, in increasing order, are the characteristic values
    of one family (Abramowitz & Stegun 20.2.7-20.2.11; DLMF 28.6):
      a_{2r}:   diagonal (2k)^2, k = 0, 1, ...; off-diagonal sqrt(2) q, then q
      a_{2r+1}: diagonal (2k+1)^2 with 1 + q first; off-diagonal q
      b_{2r+1}: diagonal (2k+1)^2 with 1 - q first; off-diagonal q
      b_{2r+2}: diagonal (2k+2)^2; off-diagonal q
    The size is the wanted index r plus a margin. For large q the low
    solutions are narrow peaks of width ~q^(-1/4) in the angle, so their
    Fourier coefficients spread over ~q^(1/4) terms; past r + 30 + 6 q^(1/4)
    they are below double precision. Against a matrix twice as large the
    values agree to 3e-15 relative for r <= 4 and q up to 1e9 (sizes 30 to
    1100).
    """
    r = m // 2 if kind != "b_even" else (m - 2) // 2
    size = r + 30 + int(6 * abs(q) ** 0.25)
    k = np.arange(size, dtype=float)
    off = np.full(size - 1, float(q))
    if kind == "a_even":
        d = (2 * k) ** 2
        off[0] = math.sqrt(2) * q
    elif kind == "a_odd":
        d = (2 * k + 1) ** 2
        d[0] += q
    elif kind == "b_odd":
        d = (2 * k + 1) ** 2
        d[0] -= q
    else:  # b_even
        d = (2 * k + 2) ** 2
    A = np.diag(d) + np.diag(off, 1) + np.diag(off, -1)
    return float(np.linalg.eigvalsh(A)[r])


def mathieu_a(m: int, q: float) -> float:
    """Characteristic value a_m(q) of the even Mathieu function ce_m (as ``scipy.special.mathieu_a``)."""
    m, q = int(m), float(q)
    if m < 0:
        raise ValueError("m must be >= 0")
    if m % 2 == 0:
        return _mathieu_eig("a_even", m, abs(q))  # a_{2r}(-q) = a_{2r}(q)
    # a_{2r+1}(-q) = b_{2r+1}(q)
    return _mathieu_eig("a_odd" if q >= 0 else "b_odd", m, abs(q))


def mathieu_b(m: int, q: float) -> float:
    """Characteristic value b_m(q) of the odd Mathieu function se_m (as ``scipy.special.mathieu_b``)."""
    m, q = int(m), float(q)
    if m < 1:
        raise ValueError("m must be >= 1")
    if m % 2 == 0:
        return _mathieu_eig("b_even", m, abs(q))  # b_{2r+2}(-q) = b_{2r+2}(q)
    return _mathieu_eig("b_odd" if q >= 0 else "a_odd", m, abs(q))


# ---------------------------------------------------------------------------
# Gauss-Legendre quadrature
# ---------------------------------------------------------------------------

@functools.lru_cache(maxsize=16)
def _gauss_legendre(n: int) -> tuple[np.ndarray, np.ndarray]:
    i = np.arange(1, n + 1)
    x = np.cos(np.pi * (i - 0.25) / (n + 0.5))  # Tricomi's start, close to each root
    for _ in range(100):
        p0, p1 = np.ones_like(x), x.copy()
        for k in range(2, n + 1):
            p0, p1 = p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k
        dp = n * (x * p1 - p0) / (x * x - 1)
        dx = p1 / dp
        x = x - dx
        if np.max(np.abs(dx)) < 1e-15:
            break
    p0, p1 = np.ones_like(x), x.copy()
    for k in range(2, n + 1):
        p0, p1 = p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k
    dp = n * (x * p1 - p0) / (x * x - 1)
    w = 2 / ((1 - x * x) * dp * dp)
    x, w = x[::-1].copy(), w[::-1].copy()  # ascending, as leggauss
    x.flags.writeable = w.flags.writeable = False
    return x, w


def gauss_legendre(n: int) -> tuple[np.ndarray, np.ndarray]:
    """Nodes (ascending) and weights of n-point Gauss-Legendre quadrature on [-1, 1], as
    ``numpy.polynomial.legendre.leggauss`` (read-only arrays, cached)."""
    return _gauss_legendre(int(n))
