"""An optical cavity driven by coherent scattering (#120).

The particle scatters the light of a beam (the tweezer) into the standing-wave
mode of a cavity; the cavity field acts back on the particle. In the dipole
model (the particle's polarisability ``alpha``), with the fields written as
E(r, t) = Re[E(r) exp(-i w t)]:

* the cavity mode is ``E_c f(r) eps a``, with ``a`` its amplitude (|a|^2
  photons), ``E_c = sqrt(2 hbar w / (eps V))`` the field of one photon and
  ``V = pi w_c^2 L / 4`` the mode volume; the mode function is
  ``f = exp(-rho^2 / w_c^2) cos(k s + phase)``, ``s`` along the cavity axis
  from its ``position`` and ``rho`` the distance from the axis (the waist's
  curvature and Gouy phase are left out: the particle sits well within the
  cavity's Rayleigh range);
* the polarisation ``eps`` is the beam's field at ``position`` projected
  across the cavity axis: the mode the particle scatters into;
* the particle's energy -Re(alpha)/4 |E_beam + E_cav|^2 couples the two:
  ``H = -hbar Delta_eff a^dag a + G a + G^* a^dag`` with
  ``G(r) = -Re(alpha)/4 E_c f(r) (E_beam^*(r) . eps)`` and
  ``Delta_eff = Delta + Re(alpha) E_c^2 f^2 / (4 hbar)`` (the particle's
  dispersive shift of the resonance); ``Delta = w_laser - w_cavity``;
* the cavity follows the particle (adiabatically, its linewidth kappa much
  faster than the motion): ``a = (-i G^*/hbar) / (kappa/2 - i Delta_eff)``,
  and the force is ``F = -2 Re[a grad G] + Re(alpha)/4 E_c^2 |a|^2 grad f^2``.

The motion's coupling to the cavity, the sideband rates and the cooling are
in :func:`cooling`.
"""

from __future__ import annotations

import math

import numpy as np

from . import ModelInfo, _positions

C = 299792458.0
EPS0 = 8.8541878128e-12
HBAR = 1.054571817e-34


def ott_to_si(k_medium: float, n_medium: float) -> float:
    """The factor from a beam's field in OTT units (the beam's coefficients scaled to watts) to
    V/m: the dipole force in :mod:`levtrap.dipole`, 16 pi k^2 a^3 Re(alpha' E . grad E^*) n / c,
    is the SI force 1/2 Re(alpha E . grad E^*) with alpha = 4 pi eps0 n^2 a^3 alpha'."""
    return 2 * k_medium * math.sqrt(2 / (C * EPS0 * n_medium))


class CavityField:
    """The cavity's force on the particle, driven by one optical field (a beam or its coherent group).

    ``spec`` is the parsed cavity field, ``optical`` the
    :class:`levtrap.fields.OpticalField` that drives it, ``radius`` the
    particle's radius [m].
    """

    kind = "cavity"

    def __init__(self, spec: dict, optical, radius: float, wavelength: float):
        from ..dipole import dipole_polarisability

        self.spec = spec
        self.optical = optical
        nm = optical.n_medium
        self.n_medium = nm
        self.wavelength = float(wavelength)
        self.k = 2 * math.pi * nm / self.wavelength
        self.omega = 2 * math.pi * C / self.wavelength
        m_rel = complex(optical.T.k_particle / optical.T.k_medium)
        eps = EPS0 * nm**2
        self.alpha = 4 * math.pi * eps * radius**3 * dipole_polarisability(radius, self.k, m_rel)
        self.axis = np.asarray(spec["direction"], dtype=float) / np.linalg.norm(spec["direction"])
        self.centre = np.asarray(spec["position"], dtype=float)
        self.phase = float(spec["phase"])
        self.waist = float(spec["waist"])
        self.length = float(spec["length"])
        self.volume = math.pi * self.waist**2 * self.length / 4
        self.E_c = math.sqrt(2 * HBAR * self.omega / (eps * self.volume))
        self.fsr = C / (2 * nm * self.length)
        if spec.get("linewidth") is not None:
            self.kappa = 2 * math.pi * float(spec["linewidth"])
            self.finesse = 2 * math.pi * self.fsr / self.kappa
        else:
            self.finesse = float(spec["finesse"])
            self.kappa = 2 * math.pi * self.fsr / self.finesse
        self.delta = 2 * math.pi * float(spec["detuning"])
        self.si = ott_to_si(float(optical.beam.k_medium), nm)
        self.length_scale = self.wavelength / nm  # the standing wave's scale, as a beam's
        self.h = self.length_scale * 1e-3
        E = self.beam_field(self.centre[None, :])[0]
        across = E - (self.axis @ E) * self.axis
        norm = float(np.linalg.norm(across))
        self.drive_field = norm  # |E_beam| across the cavity axis at its centre [V/m]
        self.pol = across / norm if norm > 0 else np.zeros(3, complex)

    # -- the fields ---------------------------------------------------------
    def beam_field(self, r) -> np.ndarray:
        """The driving beam's field at lab points (N, 3) [V/m], in the lab frame."""
        opt = self.optical
        own = opt._own(r)
        E = opt._beam_for(own).em_field_xyz(own)
        return (E @ opt.R.T) * self.si

    def mode(self, r) -> tuple[np.ndarray, np.ndarray]:
        """The mode function f (N,) and its gradient (N, 3) [1/m] at lab points (N, 3)."""
        d = _positions(r) - self.centre
        s = d @ self.axis
        across = d - s[:, None] * self.axis
        env = np.exp(-np.sum(across**2, axis=1) / self.waist**2)
        c, sn = np.cos(self.k * s + self.phase), np.sin(self.k * s + self.phase)
        f = env * c
        grad = f[:, None] * (-2 / self.waist**2) * across - (env * self.k * sn)[:, None] * self.axis
        return f, grad

    def coupling(self, r) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        """G (N,) [J] and grad G (N, 3) [J/m], and f, grad f, at lab points (N, 3)."""
        r = _positions(r)
        n = len(r)
        steps = np.concatenate([np.zeros((1, 3)), np.eye(3) * self.h, -np.eye(3) * self.h])
        pts = (r[None, :, :] + steps[:, None, :]).reshape(-1, 3)
        proj = (np.conj(self.beam_field(pts)) @ self.pol).reshape(7, n)
        dproj = ((proj[1:4] - proj[4:7]) / (2 * self.h)).T
        f, gf = self.mode(r)
        pre = -self.alpha.real / 4 * self.E_c
        G = pre * f * proj[0]
        dG = pre * (gf * proj[0][:, None] + f[:, None] * dproj)
        return G, dG, f, gf

    def amplitude(self, G, f) -> np.ndarray:
        """The cavity's steady amplitude a (sqrt of photons) for couplings G and mode functions f."""
        d_eff = self.delta + self.alpha.real * self.E_c**2 * f**2 / (4 * HBAR)
        return (-1j * np.conj(G) / HBAR) / (self.kappa / 2 - 1j * d_eff)

    def force(self, r) -> np.ndarray:
        G, dG, f, gf = self.coupling(r)
        a = self.amplitude(G, f)
        F = -2 * np.real(a[:, None] * dG)
        F += (self.alpha.real / 4 * self.E_c**2 * np.abs(a) ** 2 * 2 * f)[:, None] * gf
        return F

    def dipole_force(self, r, radius: float) -> np.ndarray:
        return self.force(r)

    def model(self) -> ModelInfo:
        return ModelInfo("dipole")

    # -- the motion ---------------------------------------------------------
    def _spring(self, W: float, c2: float, d_eff: float) -> float:
        """The cavity's spring [N/m] on motion at angular frequency W, for |coupling gradient|^2 / hbar
        ``c2`` [J/m^2/s]: c2 [(D - W)/((D - W)^2 + k^2/4) + (D + W)/((D + W)^2 + k^2/4)]; at W = 0 it is
        the static spring of the solver's force, 2 c2 D / (D^2 + k^2/4)."""
        k2 = self.kappa**2 / 4
        return c2 * ((d_eff - W) / ((d_eff - W) ** 2 + k2) + (d_eff + W) / ((d_eff + W) ** 2 + k2))

    def gradient(self, r) -> tuple[np.ndarray, float]:
        """At a lab point r: the complex 3-vector c [J/m] the motion couples to the cavity's
        fluctuations with, a displacement x giving x . c (the coupling's gradient and the
        dispersive shift's, c = grad G - Re(alpha)/4 E_c^2 grad(f^2) a^*), and the effective
        detuning Delta_eff [1/s] there."""
        r = np.asarray(r, dtype=float)[None, :]
        G, dG, f, gf = self.coupling(r)
        a = self.amplitude(G, f)[0]
        d_eff = float(self.delta + self.alpha.real * self.E_c**2 * f[0] ** 2 / (4 * HBAR))
        c = dG[0] - self.alpha.real / 4 * self.E_c**2 * 2 * f[0] * gf[0] * np.conj(a)
        return c, d_eff

    def spring_tensor(self, c: np.ndarray) -> np.ndarray:
        """M = Re(c c^H) / hbar [N/m per (1/s)]: the cavity's spring on motion at angular frequency W
        is S(W) M, with S = :meth:`_spring` at unit c2 (#130)."""
        return np.real(np.outer(c, np.conj(c))) / HBAR

    def cooling(self, r, modes: list[dict], mass: float, rates: dict | None,
                static: dict | None = None) -> dict:
        """The cavity's block at the equilibrium ``r``: its parameters, the photons in it and, per
        mode, the coupling of the motion to the cavity and the cooling it gives (#120).

        A displacement x along a mode's axis e changes the coupling by x (e . grad G) and the
        dispersive shift by x (e . grad f^2): the motion couples to the cavity's fluctuations with
        ``hbar g = x_zpf |e . c|`` (:meth:`gradient`), ``x_zpf = sqrt(hbar / (2 m Omega))``, Omega
        the mode's frequency (which holds the cavity's spring at Omega itself, #130). The cavity
        scatters phonons out at ``A- = g^2 kappa / ((Delta + Omega)^2 + kappa^2/4)`` and in at
        ``A+`` (Delta - Omega); the cooling rate is ``A- - A+``, the occupation it alone could
        reach ``A+ / (A- - A+)``, and with the gas and the recoil (``rates``) the occupation is
        ``(reheating + A+) / (A- - A+ + gas damping)``. ``static`` [Hz] by mode name: the
        frequency the cavity's static (adiabatic) spring would give; ``frequency_shift`` is the
        mode's frequency less it.
        """
        c, d_eff = self.gradient(r)
        G, _, f, _ = self.coupling(np.asarray(r, dtype=float)[None, :])
        a = self.amplitude(G, f)[0]
        k2 = self.kappa**2 / 4
        gas = None if rates is None else rates.get("gas_damping")
        rate_modes = {m["name"]: m for m in (rates or {}).get("modes", [])}
        out_modes = []
        for m in modes:
            e = np.asarray(m["axis"], dtype=float)
            freq = m.get("frequency")
            if not freq:
                out_modes.append(dict(name=m["name"], axis=[float(v) for v in e], coupling=None,
                                      anti_stokes=None, stokes=None, cooling_rate=None, occupation_min=None,
                                      occupation=None, frequency=None, frequency_shift=None))
                continue
            W = 2 * math.pi * float(freq)
            x_zpf = math.sqrt(HBAR / (2 * mass * W))
            g = abs(c @ e) * x_zpf / HBAR
            minus = g**2 * self.kappa / ((d_eff + W) ** 2 + k2)
            plus = g**2 * self.kappa / ((d_eff - W) ** 2 + k2)
            cool = minus - plus
            heat = rate_modes.get(m["name"], {}).get("reheating")
            damp = cool + (gas or 0.0)
            occ = None if heat is None or damp <= 0 else (heat + plus) / damp
            f_static = (static or {}).get(m["name"])
            out_modes.append(dict(
                name=m["name"], axis=[float(v) for v in e], coupling=g / (2 * math.pi),
                anti_stokes=minus, stokes=plus, cooling_rate=cool,
                occupation_min=plus / cool if cool > 0 else None, occupation=occ,
                frequency=float(freq), frequency_shift=None if f_static is None else float(freq) - f_static))
        return dict(
            driven_by=self.spec["driven_by"], linewidth=self.kappa / (2 * math.pi), finesse=self.finesse,
            fsr=self.fsr, mode_volume=self.volume, field_per_photon=self.E_c,
            detuning=self.delta / (2 * math.pi), dispersive_shift=(d_eff - self.delta) / (2 * math.pi),
            drive_field=self.drive_field, drive=float(abs(G[0])) / HBAR / (2 * math.pi),
            photons=float(abs(a) ** 2), modes=out_modes)
