"""Radiation pattern: scattered far field, collection efficiency, position information.

Far field of VSWF coefficients
------------------------------
In OTT's convention an outgoing field with coefficients ``c = (a, b)`` in
the ``h_n^(1)/2`` basis (``vswf.em_field``, basis ``'outgoing'``) carries the
power ``sum |a|^2 + |b|^2``.  For kr -> inf, ``h_n^(1)(kr) -> (-i)^(n+1)
e^{ikr}/kr`` and ``h_{n-1} - n h_n / kr -> (-i)^n e^{ikr}/kr``, so the
transverse far-field amplitude

    F_theta = sum N_n [ (-i)^(n+1) Y_phi a_nm + (-i)^n Y_theta b_nm ]
    F_phi   = sum N_n [ -(-i)^(n+1) Y_theta a_nm + (-i)^n Y_phi b_nm ],
    N_n = 1/sqrt(n(n+1)),

(``Y_theta``, ``Y_phi`` as in :func:`levtrap.special.spharm`) satisfies
``integral |F|^2 dOmega = sum |a|^2 + |b|^2`` by orthonormality of the
vector spherical harmonics.  With beams scaled to watts (as in
:func:`levtrap.beams.coherent_beam`), ``|F|^2`` is the radiated power per solid
angle, dP/dOmega in W/sr.  Which coefficients go in:

* scattered light: ``2p, 2q`` (OTT's "scattered" coefficients p, q are half
  the outgoing amplitude; see :func:`levtrap.derived.power_balance`);
* total light leaving the focus (incident + scattered, what a forward
  detector sees): ``a + 2p, b + 2q`` (the outgoing half of the regular
  incident beam plus the scattered wave; the incoming half of the incident
  beam does not reach a detector at large r on the far side).

Position information
--------------------
Moving the particle by ``delta`` changes the scattered far field (the
incident field does not depend on the particle).  The information pattern
for axis ``j`` is ``|dF/d r_j|^2`` [W/(sr m^2)], the angular density of the
Fisher information carried by the scattered light per unit power: a detector
collecting a solid-angle region with ideal (shot-noise-limited, optimally
phased) detection reaches the fraction ``eta_j`` of the total information,
the per-axis detection-efficiency bound (Tebbenjohanns, Frimmer & Novotny,
Phys. Rev. A 100, 043821 (2019)).  ``dF/dr_j`` is a central difference: the
particle is scattered at ``+-h e_j`` (``Bsc.scatter(position=...)``), and its
outgoing coefficients are re-expanded about the reference point with the
same translation (singular-to-singular translation uses the regular
coefficients), so the derivative is taken in the engine's own position frame.

Frame
-----
Directions (theta, phi) are those of :meth:`levtrap.bsc.Bsc.em_field_xyz`:
theta from +z, phi from +x.  Positions (``Bsc.translate_xyz``,
``forcetorque(position=...)``) use the same frame: levtrap corrects OTT's
mismatch between the two (see ``tests/test_frames.py``).  In a Result the
frame is the lab's (#76): each field's incident beam is handed over about the
particle in the lab orientation
(:meth:`levtrap.fields.OpticalField.incident_at`), so for one beam along +z
the beam axis is z, and for beams in other directions their light is where
they send it.

Several fields
--------------
A coherent group of beams (any directions, any foci) is one incident beam,
summed as the force sums it (:mod:`levtrap.optics`); the scattered field is
linear in it, so its pattern and information come from that sum.  Fields that
do not interfere scatter independently: their intensities, collected powers
and Fisher information add (:func:`pattern_block` with a list of fields).
"""

from __future__ import annotations

import math

import numpy as np

from .bsc import Bsc
from .special import spharm

__all__ = [
    "far_field", "scattered_far_field", "total_far_field", "angular_distribution",
    "sphere_grid", "cone_grid", "integrate", "collection_efficiency", "direction_moments",
    "information_coefficients", "recoil_information", "pattern_block", "DIRECTIONS",
]

DIRECTIONS = {"forward": (0.0, 0.0, 1.0), "backward": (0.0, 0.0, -1.0),
              "side_x": (1.0, 0.0, 0.0), "side_y": (0.0, 1.0, 0.0)}
_AXES = {"x": (1.0, 0.0, 0.0), "y": (0.0, 1.0, 0.0), "z": (0.0, 0.0, 1.0)}


# ---------------------------------------------------------------------------
# far field
# ---------------------------------------------------------------------------


def far_field(a, b, theta, phi):
    """Far-field amplitude (F_theta, F_phi) of outgoing coefficients.

    ``a``, ``b`` have shape ``(Ntot,)`` or ``(Ntot, ncol)`` in the OTT
    ``h/2`` outgoing basis; returns two arrays of shape ``(npts,)`` or
    ``(npts, ncol)`` with ``integral |F|^2 dOmega = sum |a|^2 + |b|^2``.
    """
    a = np.asarray(a, dtype=complex)
    b = np.asarray(b, dtype=complex)
    squeeze = a.ndim == 1
    if squeeze:
        a, b = a[:, None], b[:, None]
    theta = np.atleast_1d(np.asarray(theta, dtype=float)).ravel()
    phi = np.atleast_1d(np.asarray(phi, dtype=float)).ravel()
    nmax = math.isqrt(a.shape[0] + 1) - 1
    Ft = np.zeros((theta.size, a.shape[1]), dtype=complex)
    Fp = np.zeros_like(Ft)
    for n in range(1, nmax + 1):
        sl = slice(n * n - 1, n * n + 2 * n)
        an, bn = a[sl], b[sl]
        if not (np.any(an) or np.any(bn)):
            continue
        _, Yt, Yp = spharm(n, np.arange(-n, n + 1), theta, phi)
        Nn = 1 / math.sqrt(n * (n + 1))
        ca, cb = Nn * (-1j) ** (n + 1), Nn * (-1j) ** n
        Ft += ca * (Yp @ an) + cb * (Yt @ bn)
        Fp += -ca * (Yt @ an) + cb * (Yp @ bn)
    if squeeze:
        return Ft[:, 0], Fp[:, 0]
    return Ft, Fp


def _outgoing_scattered(sbeam: Bsc) -> tuple[np.ndarray, np.ndarray]:
    if sbeam.type != "scattered":
        raise ValueError(f"expected a scattered beam, got type {sbeam.type!r}")
    if sbeam.Nbeams != 1:
        raise ValueError("expected a single beam (merge coherent beams first)")
    return 2 * sbeam.a[:, 0], 2 * sbeam.b[:, 0]


def scattered_far_field(sbeam: Bsc, theta, phi):
    """(F_theta, F_phi) of the scattered light; |F|^2 in beam-power units per sr."""
    return far_field(*_outgoing_scattered(sbeam), theta, phi)


def total_far_field(ibeam: Bsc, sbeam: Bsc, theta, phi):
    """(F_theta, F_phi) of incident + scattered light leaving the focus.

    ``ibeam`` must be expanded about the same point as ``sbeam`` (the
    incident beam returned by ``Bsc.scatter``).
    """
    n = max(ibeam.Nmax, sbeam.Nmax)
    i, s = ibeam.set_Nmax(n), sbeam.set_Nmax(n)
    a, b = _outgoing_scattered(s)
    return far_field(i.a[:, 0] + a, i.b[:, 0] + b, theta, phi)


def _intensity(Ft, Fp):
    return np.abs(Ft) ** 2 + np.abs(Fp) ** 2


def angular_distribution(sbeam: Bsc, theta, phi) -> np.ndarray:
    """dP_sca/dOmega of a scattered beam at directions (theta, phi).

    In the units of the beam power per steradian (W/sr for a beam scaled
    to watts).  This is the function to use for direction-resolved recoil.
    """
    Ft, Fp = scattered_far_field(sbeam, theta, phi)
    return _intensity(Ft, Fp)


# ---------------------------------------------------------------------------
# quadrature
# ---------------------------------------------------------------------------


def _min_nodes(nmax: int) -> tuple[int, int]:
    # |F|^2 is band limited to degree 2 Nmax (+2 from the vector harmonics):
    # Gauss-Legendre in cos(theta) with Nmax + 3 nodes and a uniform phi grid
    # with more than 2 Nmax + 2 points integrate it exactly.
    return nmax + 3, 2 * nmax + 4


def sphere_grid(ntheta: int, nphi: int):
    """Full-sphere grid: Gauss-Legendre nodes in cos(theta), uniform phi.

    Returns flat ``theta, phi, weight`` (``ntheta * nphi`` points, theta
    varying slowest, theta ascending); ``sum(weight) = 4 pi``.
    """
    x, w = np.polynomial.legendre.leggauss(int(ntheta))
    th = np.arccos(x[::-1])
    wt = w[::-1]
    ph = np.arange(int(nphi)) * 2 * np.pi / int(nphi)
    TH, PH = np.meshgrid(th, ph, indexing="ij")
    W = wt[:, None] * np.full(int(nphi), 2 * np.pi / int(nphi))[None, :]
    return TH.ravel(), PH.ravel(), W.ravel()


def _frame(direction):
    d = np.asarray(direction, dtype=float)
    d = d / np.linalg.norm(d)
    helper = np.array([1.0, 0.0, 0.0]) if abs(d[0]) < 0.9 else np.array([0.0, 1.0, 0.0])
    e1 = np.cross(helper, d)
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(d, e1)
    return e1, e2, d


def cone_grid(direction, half_angles, ntheta: int, nphi: int):
    """Quadrature over nested cones about ``direction``.

    ``half_angles`` ascending [rad].  Each annulus between successive half
    angles gets ``ntheta`` Gauss-Legendre nodes in cos(theta') and ``nphi``
    uniform azimuths.  Returns ``theta, phi, weight, ring`` (flat), where
    ``ring[i]`` is the index of the annulus of point i; the integral over the
    cone ``half_angles[k]`` is the weighted sum over ``ring <= k``.
    """
    half_angles = np.atleast_1d(np.asarray(half_angles, dtype=float))
    e1, e2, d = _frame(direction)
    x, w = np.polynomial.legendre.leggauss(int(ntheta))
    ph = np.arange(int(nphi)) * 2 * np.pi / int(nphi)
    edges = np.concatenate([[0.0], half_angles])
    TH, PH, W, RING = [], [], [], []
    for k in range(half_angles.size):
        c_hi, c_lo = math.cos(edges[k]), math.cos(edges[k + 1])
        ct = 0.5 * (c_hi - c_lo) * x + 0.5 * (c_hi + c_lo)
        wt = 0.5 * (c_hi - c_lo) * w
        st = np.sqrt(np.clip(1 - ct**2, 0, None))
        CT, PHl = np.meshgrid(ct, ph, indexing="ij")
        ST = np.meshgrid(st, ph, indexing="ij")[0]
        v = (ST[..., None] * (np.cos(PHl)[..., None] * e1 + np.sin(PHl)[..., None] * e2)
             + CT[..., None] * d)
        v = v.reshape(-1, 3)
        TH.append(np.arccos(np.clip(v[:, 2], -1, 1)))
        PH.append(np.arctan2(v[:, 1], v[:, 0]))
        W.append((wt[:, None] * np.full(ph.size, 2 * np.pi / ph.size)[None, :]).ravel())
        RING.append(np.full(v.shape[0], k))
    return np.concatenate(TH), np.concatenate(PH), np.concatenate(W), np.concatenate(RING)


def integrate(values, weight) -> np.ndarray:
    """Weighted sum over the first axis (quadrature of a grid pattern)."""
    return np.tensordot(np.asarray(weight), np.asarray(values), axes=(0, 0))


def _na_angles(NA, n_medium: float) -> np.ndarray:
    NA = np.atleast_1d(np.asarray(NA, dtype=float))
    if np.any(NA <= 0) or np.any(NA > n_medium * (1 + 1e-12)):
        raise ValueError(f"NA must lie in (0, {n_medium}] (the medium index)")
    return np.arcsin(np.clip(NA / n_medium, 0, 1))


def _cone_fractions(a, b, direction, half_angles, nmax: int) -> np.ndarray:
    """Power of each coefficient column inside each cone: (ncone, ncol)."""
    order = np.argsort(half_angles)
    nt, nph = _min_nodes(nmax)
    th, ph, w, ring = cone_grid(direction, half_angles[order], nt, nph)
    Ft, Fp = far_field(a, b, th, ph)
    I = _intensity(Ft, Fp)  # (npts, ncol)
    per_ring = np.zeros((half_angles.size, I.shape[1]))
    np.add.at(per_ring, ring, w[:, None] * I)
    cum = np.cumsum(per_ring, axis=0)
    out = np.empty_like(cum)
    out[order] = cum
    return out


def collection_efficiency(sbeam: Bsc, NA, direction=(0, 0, 1), n_medium: float = 1.0):
    """Fraction of the scattered power inside the cone(s) of numerical aperture
    ``NA`` (scalar or array) about ``direction`` (lab frame)."""
    a, b = _outgoing_scattered(sbeam)
    ang = _na_angles(NA, n_medium)
    cones = _cone_fractions(a[:, None], b[:, None], direction, ang, sbeam.Nmax)
    out = cones[:, 0] / (4 * sbeam.power)
    return float(out[0]) if np.ndim(NA) == 0 else out


def direction_moments(sbeam: Bsc, nmax_grid: int | None = None) -> dict:
    """Mean and second moment of the scattered photon direction n.

    ``mean`` = <n> and ``second`` = <n n^T> (3x3), both weighted by
    dP_sca/dOmega and normalised by P_sca (so trace(second) = 1).  The
    second moment is the ``scattered_moment`` of direction-resolved recoil
    heating; the mean is needed for its forward/backward cross term.
    """
    nt, nph = _min_nodes(sbeam.Nmax if nmax_grid is None else nmax_grid)
    th, ph, w = sphere_grid(nt + 1, nph + 2)
    I = angular_distribution(sbeam, th, ph) * w
    n = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], axis=1)
    P = I.sum()
    return dict(mean=(n.T @ I) / P, second=(n.T * I) @ n / P, P_sca=float(P))


def recoil_information(ibeam: Bsc, T, step: float | None = None) -> dict:
    """Position information of the scattered light, split into the recoil's photon terms (#95).

    ``ibeam``: the incident beam (scaled to watts) expanded about the
    particle; ``T`` its T-matrix.  Moving the particle by ``delta`` changes
    the scattered far field ``F`` (sqrt(W/sr)) by ``delta . dF/dr``, and

        dF/dr_j = G_j - i k n_j F,

    where ``-i k n_j F`` is the shift of the outgoing wave's origin (the
    scattered photon leaving along n) and ``G_j`` is the far field the
    particle scatters from the incident field's derivative ``dE_inc/dr_j``
    at its own position (the photons taken from the beam).  The information
    matrix ``M_jk = integral Re(dF_j^* dF_k) dOmega`` [W/m^2] is the
    measurement backaction: the recoil's momentum diffusion is
    ``hbar^2 M / (hbar omega)`` (Tebbenjohanns, Frimmer & Novotny, PRA 100,
    043821 (2019)).  Its diagonal equals ``pattern_block``'s
    ``information_total``.  It splits exactly into

    * ``scattered``: ``k^2 integral n n^T |F|^2`` = k^2 P_sca <n n>;
    * ``incident``: ``integral Re(G_j^* G_k)``, the beam photons;
    * ``cross``: the rest, ``2 k Re integral (-i) G_j^* n_k F`` symmetrised,
      their interference.

    For a plane wave G_j = i k e_j F, giving k^2 P_sca times <n n>, e e^T and
    -(e <n>^T + <n> e^T): the plane-wave photon picture of
    :func:`levtrap.rates.recoil_heating`.  ``G`` is a central difference of
    the scattered coefficients for the particle at ``+-step`` along each
    axis (coefficients about the moved particle, so only the incident field
    changes); the incident beam is cut to the particle's order + 2 first
    (the derivative couples order n to n +- 1 only).  All integrals use the
    exact quadrature of :func:`direction_moments`.  Frame: that of
    ``ibeam``.

    Returns ``P_sca`` [W], ``mean``, ``second`` (as :func:`direction_moments`),
    ``k`` [1/m] and the 3x3 ``information``, ``scattered``, ``incident``,
    ``cross`` [W/m^2].
    """
    T = T.to_type("scattered") if T.type == "total" else T
    k = abs(ibeam.k_medium)
    h = (2 * np.pi / k) * 1e-4 if step is None else float(step)
    b = ibeam.set_Nmax(min(ibeam.Nmax, int(np.max(T.Nmax)) + 2))
    s0, _ = b.scatter(T)
    N = s0.Nmax
    A, B = [2 * s0.a[:, 0]], [2 * s0.b[:, 0]]
    for j in range(3):
        e = np.zeros(3)
        e[j] = h
        sp = b.scatter(T, position=e)[0].set_Nmax(N)
        sm = b.scatter(T, position=-e)[0].set_Nmax(N)
        A.append((sp.a[:, 0] - sm.a[:, 0]) / h)  # 2 (s+ - s-) / (2 h)
        B.append((sp.b[:, 0] - sm.b[:, 0]) / h)
    nt, nph = _min_nodes(N)
    th, ph, w = sphere_grid(nt + 1, nph + 2)
    Ft, Fp = far_field(np.stack(A, axis=1), np.stack(B, axis=1), th, ph)
    n = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], axis=1)
    F = np.stack([Ft[:, 0], Fp[:, 0]], axis=1)       # (npts, 2)
    G = np.stack([Ft[:, 1:], Fp[:, 1:]], axis=1)     # (npts, 2, 3)
    I = w * np.sum(np.abs(F) ** 2, axis=1)
    P = float(I.sum())
    sca = k**2 * (n.T * I) @ n
    inc = np.real(np.einsum("p,pcj,pck->jk", w, G.conj(), G))
    c = np.real(-1j * k * np.einsum("p,pcj,pc,pk->jk", w, G.conj(), F, n))
    cross = c + c.T
    mean = (n.T @ I) / P if P > 0 else np.zeros(3)
    second = (n.T * I) @ n / P if P > 0 else np.zeros((3, 3))
    return dict(P_sca=P, mean=mean, second=second, k=float(k), scattered=sca, incident=inc, cross=cross,
                information=sca + inc + cross)


# ---------------------------------------------------------------------------
# position information
# ---------------------------------------------------------------------------


def information_coefficients(ibeam: Bsc, T, axes=("x", "y", "z"), step: float | None = None):
    """Outgoing coefficients of dE_sca/dr_j for a particle at the origin of ``ibeam``.

    Central difference of the scattered field for the particle at ``+-step``
    along each axis, each re-expanded about the origin.  Returns
    ``(a, b)`` of shape ``(Ntot, len(axes))`` in 1/m times the beam's field
    units, so ``|far_field(a, b)|^2`` is in W/(sr m^2) for a beam in watts.
    """
    T = T.to_type("scattered") if T.type == "total" else T
    k = ibeam.k_medium
    h = (2 * np.pi / k) * 1e-3 if step is None else float(step)
    cols_a, cols_b = [], []
    nmax = None
    for ax in axes:
        e = np.asarray(_AXES[ax] if isinstance(ax, str) else ax, dtype=float)
        e = e / np.linalg.norm(e)
        out = []
        for s in (+1, -1):
            P = s * h * e
            sb, _ = ibeam.scatter(T, position=P)
            nmax = sb.Nmax + 2 if nmax is None else nmax
            c = Bsc(2 * sb.a, 2 * sb.b, basis="regular", type="incident", k_medium=k)
            # outgoing -> outgoing about the origin (|r| > h): regular coefficients
            out.append(c.translate_xyz(-P, Nmax=nmax))
        d = (out[0] - out[1]) / (2 * h)
        cols_a.append(d.a[:, 0])
        cols_b.append(d.b[:, 0])
    return np.stack(cols_a, axis=1), np.stack(cols_b, axis=1)


# ---------------------------------------------------------------------------
# Result block
# ---------------------------------------------------------------------------


def _na_ladder(n_medium: float) -> np.ndarray:
    na = np.round(np.arange(0.05, n_medium - 1e-9, 0.05), 2)
    return np.append(na, n_medium)


def _columns(ibeam: Bsc, T) -> tuple[np.ndarray, np.ndarray]:
    """Outgoing coefficients of one field's five far fields, about the particle.

    Columns: scattered (``2p, 2q``), total (incident ``a`` + scattered) and
    the information coefficients dE_sca/dx, dy, dz
    (:func:`information_coefficients`), padded to a common Nmax.
    """
    T = T.to_type("scattered") if T.type == "total" else T
    sbeam, ib = ibeam.scatter(T)
    n = max(ib.Nmax, sbeam.Nmax)
    ib, sbeam = ib.set_Nmax(n), sbeam.set_Nmax(n)
    ia, ibb = information_coefficients(ib, T)
    ninfo = math.isqrt(ia.shape[0] + 1) - 1
    N = max(n, ninfo)
    sa, sb_ = _pad(2 * sbeam.a, N), _pad(2 * sbeam.b, N)
    ta, tb = _pad(ib.a, N) + sa, _pad(ib.b, N) + sb_
    return np.hstack([sa, ta, _pad(ia, N)]), np.hstack([sb_, tb, _pad(ibb, N)])


def _pad(x, N):
    tot = N * N + 2 * N
    return np.vstack([x, np.zeros((tot - x.shape[0], x.shape[1]), dtype=complex)]) if x.shape[0] < tot else x


def pattern_block(ibeam, T=None, *, n_medium: float, trap_NA: float | None = None,
                  trap_axis=(0.0, 0.0, 1.0), ntheta: int = 36, nphi: int = 72, NA=None) -> dict:
    """The ``pattern`` block of a Result for a particle at the origin of ``ibeam``.

    ``ibeam`` is the incident beam (scaled to watts) expanded about the
    particle; ``T`` the particle's T-matrix.  All grids are flat lists over
    ``grid.theta``/``grid.phi`` with quadrature weights ``grid.weight`` [sr].

    Several fields that do not interfere (#76): pass ``ibeam`` as a list of
    ``(beam, T)`` pairs, each beam expanded about the particle in the lab
    orientation (a coherent group is one pair: its summed incident beam).
    Their light does not interfere, so the patterns (scattered, total and
    information) add, and so do the collected powers and the Fisher
    information each field's photons carry: the fractions are those of the
    sums. The information of a field of another wavelength is weighted by
    omega_ref / omega (the shot-noise Fisher information per watt goes as
    1 / hbar omega), so it is in the first field's units.  Coefficients of different wavelengths are only ever squared and
    added, never summed as amplitudes.

    ``trap_NA`` is the numerical aperture of the trapping lens and
    ``trap_axis`` the direction its beam travels (lab frame): ``at_trap_NA``
    gives what a cone of that NA collects looking back through the trapping
    lens (``backward``, about ``-trap_axis``) and opposite it (``forward``,
    about ``+trap_axis``).  For one beam along +z these are the lab's -z
    and +z.
    """
    parts = list(ibeam) if T is None else [(ibeam, T)]
    cols = [_columns(b, t) for b, t in parts]
    # the shot-noise Fisher information of a field goes as |dF/dr|^2 / (hbar omega): photons of a
    # shorter wavelength each carry more energy, so fewer of them reach the detector. Weight each
    # field's information columns by omega_ref / omega_i = k_ref / k_i (the first field's units),
    # so fields of different wavelengths add as information, not as power (#76)
    k_ref = abs(parts[0][0].k_medium)
    for (a, b), (beam, _) in zip(cols, parts, strict=True):
        s = math.sqrt(k_ref / abs(beam.k_medium))
        a[:, 2:5] *= s
        b[:, 2:5] *= s
    N = max(math.isqrt(a.shape[0] + 1) - 1 for a, _ in cols)
    # columns: per field, scattered, total, info x, y, z
    A = np.hstack([_pad(a, N) for a, _ in cols])
    B = np.hstack([_pad(b, N) for _, b in cols])
    nf = len(cols)

    def fold(x):
        """Sum the fields' intensities (last axis: nf blocks of 5 -> 5)."""
        return x.reshape(*x.shape[:-1], nf, 5).sum(axis=-2)

    nt, nph = _min_nodes(N)
    th, ph, w = sphere_grid(max(ntheta, nt), max(nphi, nph))
    Ft, Fp = far_field(A, B, th, ph)
    I = fold(_intensity(Ft, Fp))
    tot = integrate(I, w)
    P_sca, info_tot = tot[0], tot[2:]

    NA = _na_ladder(n_medium) if NA is None else np.atleast_1d(np.asarray(NA, dtype=float))
    ang = _na_angles(NA, n_medium)
    keep = [0, 2, 3, 4]
    keep_all = [5 * f + k for f in range(nf) for k in keep]

    def cones(d, angles):
        c = _cone_fractions(A[:, keep_all], B[:, keep_all], d, angles, N)
        return c.reshape(c.shape[0], nf, len(keep)).sum(axis=1)

    coll, info_eff = {}, {}
    for name, d in DIRECTIONS.items():
        c = cones(d, ang)
        coll[name] = (c[:, 0] / P_sca).tolist()
        info_eff[name] = {ax: (c[:, 1 + i] / info_tot[i]).tolist() for i, ax in enumerate("xyz")}

    mom_n = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], axis=1)
    Iw = I[:, 0] * w
    out = dict(
        frame="lab frame: theta from +z, phi from +x; directions of Bsc.em_field_xyz",
        grid=dict(theta=th.tolist(), phi=ph.tolist(), weight=w.tolist()),
        scattered=I[:, 0].tolist(),
        total=I[:, 1].tolist(),
        information={ax: I[:, 2 + i].tolist() for i, ax in enumerate("xyz")},
        P_sca=float(P_sca),
        P_total=float(tot[1]),
        information_total={ax: float(info_tot[i]) for i, ax in enumerate("xyz")},
        NA=NA.tolist(),
        directions={k: list(v) for k, v in DIRECTIONS.items()},
        collection=coll,
        information_efficiency=info_eff,
        moments=dict(mean=(mom_n.T @ Iw / P_sca).tolist(),
                     second=((mom_n.T * Iw) @ mom_n / P_sca).tolist()),
        units=dict(scattered="W/sr", total="W/sr", information="W/(sr m^2)",
                   information_total="W/m^2", collection="fraction of P_sca",
                   information_efficiency="fraction of the 4 pi information"),
    )
    if trap_NA is not None and 0 < trap_NA <= n_medium:
        tang = _na_angles(trap_NA, n_medium)
        axis = np.asarray(trap_axis, dtype=float)
        axis = axis / np.linalg.norm(axis)
        at = {}
        for name, d in (("forward", axis), ("backward", -axis)):
            c = cones(d, tang)[0]
            at[name] = dict(collection=float(c[0] / P_sca),
                            information={ax: float(c[1 + i] / info_tot[i]) for i, ax in enumerate("xyz")})
        out["trap_NA"] = float(trap_NA)
        out["trap_axis"] = [float(v) for v in axis]
        out["at_trap_NA"] = at
    return out
