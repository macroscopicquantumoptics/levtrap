"""levtrap against P. A. Maia Neto & H. M. Nussenzveig, "Theory of optical tweezers",
Europhys. Lett. 50, 702 (2000), arXiv:physics/9909064 (issue #147).

The axial force on a polystyrene sphere in water on the axis of a filled
high-NA objective, from the paper's partial-wave (Mie-Debye) expansion.

The case, every input from the paper (p. 2 unless marked):

* n1 = 1.33 (water), n2 = 1.57 (polystyrene), no absorption;
* theta0 = 78 deg, the objective's half-angle; gamma^2 = 0.99, gamma = f / w0
  the focal length over the beam's waist at the aperture (Eq. 1 gives the
  transmitted fraction A = 0.85 from these). The beam before the objective is
  exp(-rho^2 / w0^2) with rho = f sin(theta) (Eq. 2), so w0 is the 1/e^2
  intensity radius and levtrap's filling, the 1/e^2 radius over the aperture
  radius f sin(theta0), is 1 / (gamma sin(theta0)) = 1.0275;
* the sine condition, sqrt(cos theta) (Eq. 2): levtrap's filled objective;
* circular polarisation (the axial force does not depend on it);
* the size parameters beta = k a = 18.8 and 28.4 (k in the medium). The
  efficiency Q = F c / (n1 P) depends only on beta, n2 / n1, gamma and theta0,
  so the wavelength is free (assumed 1064 nm here);
* P is the power through the aperture (the 4 gamma^2 / A of Eq. 4), levtrap's
  power for a filled objective.

What the paper prints (p. 2): the largest backward efficiency Q_m = 0.088 at
beta = 18.8 and 0.086 at beta = 28.4; it lies beyond q / a = 1.01; the
equilibrium q_eq / a is below the geometrical-optics 0.217 at beta = 18.8 and
above it at beta = 28.4 (p. 3).

Tolerance, set before computing: half a unit in the last printed digit,
+-0.0005 on Q_m.

The paper's own expansion, Eqs. (4)-(8), is coded here too (:func:`paper_Q`),
from the paper alone, with Bohren & Huffman's Mie coefficients: it gives
Q_m = 0.0883 and 0.0861, the printed values. With a soft pupil (gamma^2 = 5,
the Gaussian at 1 % of its peak at the edge) levtrap agrees with it to 1e-6.
With the paper's pupil, cut off at 78 deg while still at 39 % of its peak,
levtrap's beam is off by up to 4e-4 away from the focus, and Q_m misses by
7e-4 (see the test file, tests/test_theory_papers.py).

Run: ``python examples/validation/maia_neto_2000.py``.
"""

from __future__ import annotations

import math

import numpy as np

from levtrap.beams import coherent_beam
from levtrap.force import forcetorque
from levtrap.particle import particle_tmatrix
from levtrap.setup import parse
from levtrap.solve import resolve_particle

N1, N2 = 1.33, 1.57
THETA0 = math.radians(78.0)
GAMMA2 = 0.99
WAVELENGTH = 1064e-9  # free: Q depends on beta only
K = 2 * math.pi * N1 / WAVELENGTH

#: beta -> the paper's printed Q_m (p. 2)
PRINTED_QM = {18.8: 0.088, 28.4: 0.086}
QM_TOLERANCE = 0.0005
#: geometrical optics' equilibrium (p. 3); the Mie one is below it at 18.8 and above it at 28.4
GO_EQUILIBRIUM = 0.217
#: Q_m lies beyond the geometrical-optics position q / a = 1.01 (p. 2)
GO_QM_POSITION = 1.01


def filling(gamma2: float = GAMMA2) -> float:
    """levtrap's filling: the beam's 1/e^2 radius w0 over the aperture radius f sin(theta0)."""
    return 1 / (math.sqrt(gamma2) * math.sin(THETA0))


def setup(beta: float, gamma2: float = GAMMA2) -> dict:
    return dict(version=1, particle=dict(radius=beta / K, n=N2, k=0.0, density=1050.0),
                environment=dict(medium_index=N1),
                trap=dict(fields=[dict(kind="beam", id="objective", wavelength=WAVELENGTH, power=1.0,
                                       polarisation="circular+",
                                       focus=dict(kind="lens", NA=N1 * math.sin(THETA0), filling=filling(gamma2)))]))


class Case:
    """levtrap's axial efficiency Q(q / a) for one beta: the sphere at q (in radii) past the focus."""

    def __init__(self, beta: float, gamma2: float = GAMMA2):
        s = parse(setup(beta, gamma2))
        resolve_particle(s)
        self.beta, self.a = beta, beta / K
        self.beam = coherent_beam(s)  # 1 W
        self.T, _ = particle_tmatrix(s["particle"], WAVELENGTH, N1)

    def Q(self, qa) -> np.ndarray:
        """Q = F_z c / (n1 P): levtrap's force for a 1 W beam is in units of n1 P / c."""
        qa = np.atleast_1d(np.asarray(qa, dtype=float))
        pos = np.vstack([0 * qa, 0 * qa, qa * self.a])
        f = np.real(np.asarray(forcetorque(self.beam, self.T, position=pos)[0])).reshape(3, -1)
        return f[2]

    def backward_maximum(self, lo: float = 0.9, hi: float = 1.3) -> tuple[float, float]:
        """(Q_m, q / a there): the largest backward efficiency, by golden section on [lo, hi]."""
        g = (math.sqrt(5) - 1) / 2
        a, b = lo, hi
        c, d = b - g * (b - a), a + g * (b - a)
        fc, fd = self.Q(c)[0], self.Q(d)[0]
        while b - a > 1e-4:
            if fc < fd:
                b, d, fd = d, c, fc
                c = b - g * (b - a)
                fc = self.Q(c)[0]
            else:
                a, c, fc = c, d, fd
                d = a + g * (b - a)
                fd = self.Q(d)[0]
        x = (a + b) / 2
        return -float(self.Q(x)[0]), x

    def equilibrium(self, lo: float = 0.0, hi: float = 0.6) -> float:
        """q_eq / a where Q crosses zero downwards (bisection)."""
        flo = self.Q(lo)[0]
        for _ in range(40):
            mid = (lo + hi) / 2
            if (self.Q(mid)[0] > 0) == (flo > 0):
                lo = mid
            else:
                hi = mid
        return (lo + hi) / 2


# --- the paper's expansion, Eqs. (4)-(8), independent of levtrap ----------------------------

def _riccati(n: int, x: complex):
    """psi_l(x), psi_l'(x), xi_l(x), xi_l'(x) for l = 1..n (upward recurrence of the spherical Bessel
    functions; x real here, and m x for psi), with xi = psi - i chi (Bohren & Huffman's convention)."""
    j = np.zeros(n + 2, dtype=complex)
    y = np.zeros(n + 2, dtype=complex)
    j[0], j[1] = np.sin(x) / x, np.sin(x) / x**2 - np.cos(x) / x
    y[0], y[1] = -np.cos(x) / x, -np.cos(x) / x**2 - np.sin(x) / x
    for l in range(1, n + 1):
        y[l + 1] = (2 * l + 1) / x * y[l] - y[l - 1]
    # j by Miller's downward recurrence: the upward one is unstable for l > x
    start = n + 30 + int(abs(x))
    jj = np.zeros(start + 2, dtype=complex)
    jj[start + 1], jj[start] = 0.0, 1e-30
    for l in range(start, 0, -1):
        jj[l - 1] = (2 * l + 1) / x * jj[l] - jj[l + 1]
    jj *= j[0] / jj[0]
    j = jj[: n + 2]
    l = np.arange(1, n + 1)
    psi, dpsi = x * j[1:n + 1], x * j[0:n] - l * j[1:n + 1]
    h = j + 1j * y
    xi, dxi = x * h[1:n + 1], x * h[0:n] - l * h[1:n + 1]
    return psi, dpsi, xi, dxi


def mie_ab(m: float, x: float, n: int) -> tuple[np.ndarray, np.ndarray]:
    """Bohren & Huffman's a_l, b_l (Eq. 4.53) for l = 1..n."""
    psi, dpsi, xi, dxi = _riccati(n, x)
    psim, dpsim, _, _ = _riccati(n, m * x)
    a = (m * psim * dpsi - psi * dpsim) / (m * psim * dxi - xi * dpsim)
    b = (psim * dpsi - m * psi * dpsim) / (psim * dxi - m * xi * dpsim)
    return a, b


def _pi_tau(mu: float, n: int) -> tuple[np.ndarray, np.ndarray]:
    pi = np.zeros(n + 1)
    tau = np.zeros(n + 1)
    pi[1] = 1.0
    for l in range(1, n + 1):
        if l >= 2:
            pi[l] = ((2 * l - 1) * mu * pi[l - 1] - l * pi[l - 2]) / (l - 1)
        tau[l] = l * mu * pi[l] - (l + 1) * pi[l - 1]
    return pi[1:], tau[1:]


def paper_Q(qa: float, beta: float, gamma2: float = GAMMA2, theta0: float = THETA0, nodes: int = 400) -> float:
    """Q = Q_e + Q_s, Eqs. (4)-(5), with G_l and G_l' of Eqs. (6)-(7) by Gauss-Legendre quadrature and
    d^l_11 = (p_l + t_l) / (2l + 1) of Eq. (8); in Bohren & Huffman's pi_l, tau_l this is
    (pi_l + tau_l) / (l (l + 1))."""
    n = int(beta + 4 * beta ** (1 / 3) + 10)
    a, b = mie_ab(N2 / N1, beta, n)
    delta = beta * qa
    l = np.arange(1, n + 1)
    x, w = np.polynomial.legendre.leggauss(nodes)
    th, w = theta0 * (x + 1) / 2, theta0 * w / 2
    G, Gp = np.zeros(n, complex), np.zeros(n, complex)
    for t, wt in zip(th, w, strict=True):
        p, tau = _pi_tau(math.cos(t), n)
        d = (p + tau) / (l * (l + 1))
        f = wt * math.sin(t) * math.sqrt(math.cos(t)) * math.exp(-gamma2 * math.sin(t) ** 2) * np.exp(1j * delta * math.cos(t))
        G += f * d
        Gp += f * math.cos(t) * d  # G' = -i dG/d delta
    A = 1 - math.exp(-2 * gamma2 * math.sin(theta0) ** 2)
    Qe = 4 * gamma2 / A * np.real(np.sum((2 * l + 1) * (a + b) * G * np.conj(Gp)))
    L = l[:-1]
    Qs = -8 * gamma2 / A * np.real(
        np.sum(L * (L + 2) / (L + 1) * (a[:-1] * np.conj(a[1:]) + b[:-1] * np.conj(b[1:])) * G[:-1] * np.conj(G[1:]))
        + np.sum((2 * l + 1) / (l * (l + 1)) * a * np.conj(b) * G * np.conj(G)))
    return float(Qe + Qs)


def main() -> None:
    print("Maia Neto & Nussenzveig, EPL 50, 702 (2000): the axial efficiency on the axis of a filled objective")
    print(f"levtrap filling = {filling():.4f}, A = {1 - math.exp(-2 * GAMMA2 * math.sin(THETA0) ** 2):.4f}")
    for beta, printed in PRINTED_QM.items():
        c = Case(beta)
        qm, at = c.backward_maximum()
        eq = c.equilibrium()
        print(f"beta = {beta}: Q_m levtrap {qm:.5f} at q/a = {at:.3f}, paper {printed} +- {QM_TOLERANCE} "
              f"-> {'agrees' if abs(qm - printed) <= QM_TOLERANCE else 'DISAGREES'}; q_eq/a = {eq:.3f}")
        for qa in (0.0, 0.5, 1.0):
            print(f"   q/a = {qa}: levtrap {c.Q(qa)[0]:+.6f}, the paper's Eqs. 4-8 {paper_Q(qa, beta):+.6f}")


if __name__ == "__main__":
    main()
