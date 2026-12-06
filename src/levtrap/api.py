"""What the engine runs besides :func:`levtrap.solve.solve_json` (the one
entry point for a Result): the checks that the wheel works in Pyodide
(``scripts/pyodide_check.mjs``) and the material table.

* :func:`benchmark`: OTT's ``testExamples.m`` axial equilibrium, timed;
* :func:`field3d`: the light's intensity (and force arrows) in a volume
  around the focus of one beam, or one coherent group, along +z, for a
  request ``{"setup": …, "options": {"scan": …, "multipoles": …}}``;
* :func:`materials`: the material table at a wavelength.

Each returns JSON text with plain lists and floats only. All inputs and
outputs are SI.
"""

from __future__ import annotations

import json
import math
import time

import numpy as np

from .beams import coherent_beam
from .bsc import Bsc, BscPmGauss
from .derived import C
from .force import forcetorque
from .materials import MATERIALS, get_material
from .particle import particle_tmatrix, resolve_particle
from .tmatrix import TmatrixMie
from .traps import axial_equilibrium

__all__ = ["materials", "benchmark", "field3d"]

DEFAULT_SCAN = dict(z_range=3e-6, x_range=1.5e-6)  # field3d's box [m], unless the request's options.scan says


def _prepare(req: dict | str) -> tuple[dict, dict]:
    """``{"setup": …, "options": …}`` -> (parsed setup, options) for :func:`field3d`.

    The setup is checked as :func:`levtrap.solve.solve` checks it, and then
    for what the volume needs: its intensity is assembled from azimuthal
    orders about z, so the light must be one beam, or one coherent group,
    along +z focused at the origin, and no Paul trap.
    """
    from .optics import coherent_groups, is_simple
    from .setup import parse
    from .solve import UnsupportedSetup, check_supported
    if isinstance(req, str):
        req = json.loads(req)
    if not isinstance(req, dict) or "setup" not in req:
        raise ValueError('the request must be {"setup": …, "options": …}')
    s = parse(req["setup"])
    check_supported(s)
    if any(f["kind"] == "paul" for f in s["trap"]["fields"]):
        raise UnsupportedSetup("the field volume is for light alone; remove the Paul trap")
    beams = [f for f in s["trap"]["fields"] if f["kind"] == "beam"]
    if not is_simple(beams):
        raise UnsupportedSetup("the field volume is for beams along +z focused at the origin")
    if len(coherent_groups(beams)) != 1:
        raise UnsupportedSetup("the field volume is for one beam, or beams coherent with each other")
    if any(b["focus"]["kind"] != "lens" for b in beams):
        raise UnsupportedSetup("the field volume is for beams focused by a lens")
    resolve_particle(s)
    return s, dict(req.get("options") or {})


def _wavelength(s: dict) -> float:
    return float(next(f for f in s["trap"]["fields"] if f["kind"] == "beam")["wavelength"])


def _finite(x):
    if isinstance(x, (list, tuple)):
        return [_finite(v) for v in x]
    if isinstance(x, dict):
        return {k: _finite(v) for k, v in x.items()}
    if isinstance(x, (np.floating, float)):
        return float(x) if np.isfinite(x) else None
    if isinstance(x, np.integer):
        return int(x)
    if isinstance(x, np.ndarray):
        return _finite(x.tolist())
    return x


def _bilinear(F: np.ndarray, rho_g: np.ndarray, z_g: np.ndarray, rho: np.ndarray, z: np.ndarray):
    """Bilinear interpolation of F[irho, iz, ...] on a regular grid."""
    fr = np.clip((rho - rho_g[0]) / (rho_g[1] - rho_g[0]), 0, rho_g.size - 1.000001)
    fz = np.clip((z - z_g[0]) / (z_g[1] - z_g[0]), 0, z_g.size - 1.000001)
    i0 = fr.astype(int)
    k0 = fz.astype(int)
    tr = (fr - i0)[..., None]
    tz = (fz - k0)[..., None]
    return ((1 - tr) * (1 - tz) * F[i0, k0] + tr * (1 - tz) * F[i0 + 1, k0]
            + (1 - tr) * tz * F[i0, k0 + 1] + tr * tz * F[i0 + 1, k0 + 1])


def _intensity_volume(beam: Bsc, x_range: float, z_range: float, nxy: int = 64, nz: int = 96):
    """|E|^2 on an (nxy, nxy, nz) grid, assembled from azimuthal orders.

    Every VSWF term carries exp(i m phi), and its spherical field components
    depend on (r, theta) only, so E(rho, phi, z) = sum_m E_m(rho, z) exp(i m phi).
    Each E_m is evaluated on a fine (rho, z) grid and interpolated, which is
    much cheaper than evaluating every voxel (accurate to the interpolation,
    sufficient for visualisation).  Returns ``(I, x, y, z)`` with I in W/m^2
    for ``beam.power`` in watts.
    """
    from .special import combined_index as _ci, sbesselh1, sbesselh2, sbesselj, spharm, xyz2rtp
    x = np.linspace(-x_range, x_range, nxy)
    z = np.linspace(-z_range, z_range, nz)
    rho_g = np.linspace(0, x_range * math.sqrt(2) * 1.001, int(nxy * 1.25))
    z_g = np.linspace(-z_range, z_range, int(nz * 1.25))
    R2, Z2 = np.meshgrid(rho_g, z_g, indexing="ij")
    r, t, _ = xyz2rtp(R2.ravel(), 0 * R2.ravel(), Z2.ravel())
    kr = np.maximum(r * beam.k_medium, 1e-15)
    a, b = beam.a[:, 0], beam.b[:, 0]
    idx = np.nonzero(np.abs(a) + np.abs(b))[0]
    n_all, m_all = _ci(idx + 1)
    ms = np.unique(m_all)
    col = {int(m): i for i, m in enumerate(ms)}
    # E_m(r, theta) at phi = 0, spherical components, all m in one pass
    # (same expressions as levtrap.vswf.em_field)
    Em = np.zeros((kr.size, ms.size, 3), dtype=complex)
    func = {"incoming": sbesselh2, "outgoing": sbesselh1, "regular": sbesselj}[beam.basis]
    scale = 0.5 if beam.basis in ("incoming", "outgoing") else 1.0
    fall = func(np.arange(0, int(n_all.max()) + 1), kr) * scale
    for nn in np.unique(n_all):
        nn = int(nn)
        sel = n_all == nn
        mm = m_all[sel]
        Nn = 1 / math.sqrt(nn * (nn + 1))
        Y, Yt, Yp = spharm(nn, mm, t, np.zeros_like(t))
        hn = fall[:, nn][:, None]
        dhn = (fall[:, nn - 1] - nn / kr * fall[:, nn])[:, None]
        p_, q_ = a[idx][sel][None, :], b[idx][sel][None, :]
        cols = [col[int(m)] for m in mm]
        Em[:, cols, 0] += Nn * nn * (nn + 1) / kr[:, None] * hn * Y * q_
        Em[:, cols, 1] += Nn * (hn * Yp * p_ + dhn * Yt * q_)
        Em[:, cols, 2] += Nn * (-hn * Yt * p_ + dhn * Yp * q_)
    Em = Em.reshape(R2.shape + (ms.size, 3))
    X, Y3, Z = np.meshgrid(x, x, z, indexing="ij")
    rho = np.hypot(X, Y3)
    phi = np.arctan2(Y3, X)
    E = np.zeros(X.shape + (3,), dtype=complex)
    for i, m in enumerate(ms):
        E += _bilinear(Em[:, :, i, :], rho_g, z_g, rho, Z) * np.exp(1j * m * phi)[..., None]
    I = 4 * beam.k_medium**2 * np.sum(np.abs(E) ** 2, axis=-1)
    return I, x, x, z


def _b64_u8(v: np.ndarray) -> str:
    import base64
    vmax = float(v.max()) or 1.0
    u8 = np.clip(np.round(v / vmax * 255), 0, 255).astype(np.uint8)
    # x fastest, then y, then z (WebGL 3D texture order)
    return base64.b64encode(np.ascontiguousarray(u8.transpose(2, 1, 0)).tobytes()).decode()


def field3d(req_json: str, opts_json: str = "{}") -> str:
    """Intensity and |grad I| volumes (and optional force arrows) for the 3D view.

    opts: {"nxy": 64, "nz": 96, "forces": false, "force_n": [7, 11], "z_eq": float|null}
    Volumes are returned as base64 uint8 (normalised to their maxima, given
    in W/m^2 and W/m^3), x fastest.
    """
    s, options = _prepare(req_json)
    opts = json.loads(opts_json)
    t0 = time.perf_counter()
    scan = {**DEFAULT_SCAN, **options.get("scan", {})}
    beam = coherent_beam(s)
    xr, zr = float(scan["x_range"]), float(scan["z_range"])
    nxy, nzz = int(opts.get("nxy", 64)), int(opts.get("nz", 96))
    I, x, y, z = _intensity_volume(beam, xr, zr, nxy, nzz)
    gx, gy, gz = np.gradient(I, x, y, z)
    G = np.sqrt(gx**2 + gy**2 + gz**2)
    out = dict(dims=[nxy, nxy, nzz], bounds=dict(x=xr, y=xr, z=zr), I=_b64_u8(I), Imax=float(I.max()),
               G=_b64_u8(G), Gmax=float(G.max()), radius=float(s["particle"]["radius"]),
               z_eq=opts.get("z_eq"), wavelength=_wavelength(s))
    if opts.get("forces"):
        nm = float(s["environment"]["medium_index"])
        T, _ = particle_tmatrix(s["particle"], _wavelength(s), nm, options.get("multipoles"))
        nf, nzf = opts.get("force_n", [7, 11])
        fx_ = np.linspace(-xr * 0.85, xr * 0.85, int(nf))
        fz_ = np.linspace(-zr * 0.85, zr * 0.85, int(nzf))
        FX, FY = np.meshgrid(fx_, fx_, indexing="ij")
        lat = np.vstack([FX.ravel(), FY.ravel(), 0 * FX.ravel()])
        pos, vec = [], []
        for zz in fz_:
            bz = beam.translate_z(zz) if zz != 0 else beam
            f = forcetorque(bz, T, position=lat)[0] * nm / C
            for i in range(lat.shape[1]):
                pos.append([lat[0, i], lat[1, i], zz])
                vec.append(f[:, i].tolist())
        out["forces"] = dict(pos=pos, vec=vec)
    out["time"] = time.perf_counter() - t0
    return json.dumps(_finite(out))


def materials(wavelength) -> str:
    wl = float(wavelength)
    return json.dumps(_finite({k: get_material(k, wl) for k in MATERIALS}))


def benchmark() -> str:
    """OTT testExamples.m axial-equilibrium benchmark (timed)."""
    t0 = time.perf_counter()
    n_medium, n_particle, wl = 1.34, 1.59, 1064e-9
    radius = 1.5 * wl / n_medium
    beam = BscPmGauss(angle_deg=50, polarisation=(1, 0), index_medium=n_medium, wavelength0=wl, power=1.0)
    T = TmatrixMie(radius, index_medium=n_medium, index_particle=n_particle, wavelength0=wl)
    z, kz = axial_equilibrium(T, beam)
    b2, _ = beam.translate_z(z).rotate_y(math.pi / 2)
    x, kx = axial_equilibrium(T, b2)
    return json.dumps(dict(z=z, kz=kz, x=x, kx=kx, time=time.perf_counter() - t0,
                           expected=dict(z=4.023474767793779e-07, kz=-6.258368435930368e04,
                                         x=0.0, kx=-2.450214062064871e05)))
