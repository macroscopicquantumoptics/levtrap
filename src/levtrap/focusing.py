"""Beams focused by a real optic, for :func:`levtrap.solve.solve`: a ray-traced
asphere (:mod:`levtrap.lens`, ``focus.kind = "asphere"``) and a parabolic
mirror (:mod:`levtrap.mirror`, ``focus.kind = "parabolic_mirror"``). Each
gives the beam about its focus and the numbers the Result reports for it.
Both are cached: a sweep traces the same optic for every value of something else.
"""

from __future__ import annotations

import json
import math

import numpy as np

from .beams import polarisation

__all__ = ["asphere_focus", "lens_detail", "mirror_focus"]

_LENS_BEAMS: dict = {}


def _lens_beam(lens_req: dict, wl: float):
    from .lens import THORLABS_354330, focused_beam
    key = json.dumps(dict(lens_req, wl=wl), sort_keys=True)
    lr = _LENS_BEAMS.get(key)
    if lr is None:
        if len(_LENS_BEAMS) > 24:
            _LENS_BEAMS.clear()
        lr = focused_beam(THORLABS_354330, wl * 1e6, float(lens_req.get("diameter_mm", 2.5)),
                          float(lens_req.get("tilt_x_deg", 0.0)), float(lens_req.get("tilt_y_deg", 0.0)),
                          (float(lens_req.get("decenter_x_mm", 0.0)), float(lens_req.get("decenter_y_mm", 0.0))),
                          lens_req.get("pivot", "centre"), polarisation(lens_req.get("polarisation", "x")),
                          nmax=int(lens_req.get("nmax", 30)), n_rays=int(lens_req.get("n_rays", 81)))
        _LENS_BEAMS[key] = lr
    return lr


def asphere_focus(b: dict) -> dict:
    """A beam field focused by a real lens (``focus.kind = "asphere"``):
    its unit-power beam about the best focus P* of the lens as set (tilted,
    decentred), where P* is relative to the best focus of the same lens
    untilted and centred (the beam's ``position``), and what the lens does.

    Returns ``beam`` (a :class:`Bsc` in the beam's own frame, about P*, for 1 W
    on the lens: its power is the fraction transmitted), ``offset`` [m] (P*
    in the beam's own frame) and ``info`` (the ``lenses`` block of a Result
    for this beam, before the lab-frame entries are added).
    """
    focus = b["focus"]
    wl = float(b["wavelength"])
    lens_req = dict(diameter_mm=float(focus["beam_diameter"]) * 1e3, tilt_x_deg=float(focus["tilt_deg"][0]),
                    tilt_y_deg=float(focus["tilt_deg"][1]), decenter_x_mm=float(focus["decentre"][0]) * 1e3,
                    decenter_y_mm=float(focus["decentre"][1]) * 1e3, pivot="centre",
                    polarisation=b["polarisation"])
    ref_req = dict(lens_req, tilt_x_deg=0.0, tilt_y_deg=0.0, decenter_x_mm=0.0, decenter_y_mm=0.0)
    lr, lr0 = _lens_beam(lens_req, wl), _lens_beam(ref_req, wl)
    offset = (np.asarray(lr.focus_mm) - np.asarray(lr0.focus_mm)) * 1e-3
    info = dict(lens=focus["lens"], transmitted=float(lr.transmitted), clipping_loss=float(1 - lr.transmitted),
                rms_waves=float(lr.rms_waves), rms_waves_untilted=float(lr0.rms_waves), n_glass=float(lr.n_glass),
                back_focal_length=float(lr0.focus_mm[2] - 3.214106073867) * 1e-3,
                pointing_mrad=[float(lr.centroid_dir[0] * 1e3), float(lr.centroid_dir[1] * 1e3)])
    return dict(beam=lr.beam * math.sqrt(lr.transmitted), offset=offset, info=info, lens=lr, aligned_focus_mm=np.asarray(lr0.focus_mm),
                wavelength=wl, beam_diameter=float(focus["beam_diameter"]))


def lens_detail(entry: dict, R: np.ndarray, position: np.ndarray, per_fan: int = 9) -> dict:
    """The traced rays and the wavefront error of a beam focused by a real lens
    (``asphere_focus``'s ``entry``), for ``want=["lens"]``.

    ``rays``: two fans (across x and across y, through the beam's centre),
    ``per_fan`` rays each within the beam's 1/e^2 diameter; each ray is a
    polyline [m, lab] from the incoming beam, to the front surface, to the back
    surface, to the plane of the best focus, with its ``weight`` (the input
    intensity, 1 on the axis). ``R`` and ``position`` place the beam's own
    frame (origin at the aligned lens's best focus) in the lab.

    ``wavefront``: the error W [waves] about the best focus on the input ray
    grid ``x``, ``y`` [m] (null where no ray passes), with ``weight`` (the
    input intensity); sqrt(sum weight W^2 / sum weight) is the lens's
    ``rms_waves``.
    """
    lr = entry["lens"]
    tr = lr.trace
    P0 = entry["aligned_focus_mm"]
    P = np.asarray(lr.focus_mm)

    def lab(v_mm):  # lens lab (mm, S1 vertex of the aligned lens at 0) -> lab (m)
        own = (np.asarray(v_mm, dtype=float) - P0) * 1e-3
        return (own @ R.T + position).tolist()

    w = entry["beam_diameter"] / 2 * 1e3  # mm
    n = tr.x.shape[0]
    mid = n // 2
    rays = []
    for fan, line in (("x", [(mid, j) for j in range(n)]), ("y", [(i, mid) for i in range(n)])):
        cand = [(i, j) for i, j in line if tr.valid[i, j] and np.hypot(tr.x[i, j], tr.y[i, j]) <= w]
        if not cand:
            continue
        pick = [cand[int(round(k))] for k in np.linspace(0, len(cand) - 1, min(per_fan, len(cand)))]
        for i, j in pick:
            start = np.array([tr.x[i, j], tr.y[i, j], -2 * w])
            q1, q2, u = tr.Q1[i, j], tr.Q[i, j], tr.U[i, j]
            end = q2 + u * (P[2] - q2[2]) / u[2]
            rays.append(dict(fan=fan, weight=float(tr.E_in[i, j] ** 2), points=[lab(start), lab(q1), lab(q2), lab(end)]))
    Wv = np.where(tr.valid, lr.W / (entry["wavelength"] * 1e3), np.nan)
    wf = dict(x=(tr.x[0, :] * 1e-3).tolist(), y=(tr.y[:, 0] * 1e-3).tolist(),
              W=[[None if not np.isfinite(v) else float(v) for v in row] for row in Wv],
              weight=(tr.E_in**2 * tr.valid).tolist())
    return dict(rays=rays, wavefront=wf)


_MIRROR_BEAMS: dict = {}


def mirror_focus(b: dict) -> dict:
    """A beam field focused by a parabolic mirror (``focus.kind =
    "parabolic_mirror"``, :mod:`levtrap.mirror`): its beam about the focus,
    for 1 W in the input beam (its power is the fraction reflected), and the
    ``mirrors`` block of a Result for it."""
    from .mirror import focused_beam
    focus = b["focus"]
    key = json.dumps(dict(focus=focus, wl=b["wavelength"], pol=b["polarisation"]), sort_keys=True)
    hit = _MIRROR_BEAMS.get(key)
    if hit is None:
        if len(_MIRROR_BEAMS) > 16:
            _MIRROR_BEAMS.clear()
        r = focused_beam(float(focus["focal_length"]), float(focus["rim_radius"]), float(focus["beam_diameter"]) / 2,
                         float(b["wavelength"]), hole_radius=float(focus["hole_radius"]),
                         polarisation=polarisation(b["polarisation"]))
        info = dict(reflected=float(r.reflected), clipping_loss=float(1 - r.reflected),
                    rim_angle_deg=math.degrees(r.alpha_rim), hole_angle_deg=math.degrees(r.alpha_hole),
                    deep=bool(r.alpha_rim > math.pi / 2), Nmax=int(r.beam.Nmax))
        hit = _MIRROR_BEAMS[key] = dict(beam=r.beam, info=info)
    return hit
