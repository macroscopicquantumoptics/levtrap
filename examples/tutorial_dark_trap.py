"""Tutorial: the dark trap of Illetschek et al., arXiv:2607.09896 (docs/tutorials/dark-trap.md).

    pip install -e .
    python examples/tutorial_dark_trap.py

A WS2 sphere held just past the dark focus of a bottle beam: an LG00 of NA
0.311 minus an LG10 of NA 0.5703, OTT powers 1 : 2.082, 0.8 W in all, both
circularly polarised, at 1550 nm in vacuum. This is the authors' beam, from
their own OTT code (#108). It prints the paper's headline numbers at
R = 298 nm and a short radius sweep (Fig. 2).
"""

import math

from levtrap.derived import recoil_ratio
from levtrap.solve import solve

WAVELENGTH = 1.55e-6
POWER = 0.8                       # W, the coherent sum of both beams
SPLIT = (1.0, 2.082)              # the authors' OTT powers before the sum
NA = (0.311, 0.5703)


def dark_trap(radius):
    p1, p2 = (POWER * s / sum(SPLIT) for s in SPLIT)
    beam = dict(kind="beam", wavelength=WAVELENGTH, polarisation="circular+")
    return {
        "version": 1,
        # Table I of the paper: WS2 at 1550 nm
        "particle": {"radius": radius, "material": "WS2", "n": 3.79, "k": 2.83e-10, "density": 7500.0},
        "environment": {"medium_index": 1.0, "temperature": 300.0},
        "trap": {"fields": [
            dict(beam, id="b1", power=p1, focus={"kind": "lens", "NA": NA[0]},
                 mode={"type": "lg", "indices": [0, 0]}),
            dict(beam, id="b2", coherent_with="b1", power=p2, focus={"kind": "lens", "NA": NA[1]},
                 mode={"type": "lg", "indices": [1, 0]}, phase=math.pi),   # opposite phase: a dark focus
        ]},
    }


def headline(r):
    """z_eq / lambda, Omega_z / 2pi [Hz], and Gamma / Omega_z three ways.

    ratio_paper and ratio_physical use the paper's formula, omega P_sca / (5 m c^2 Omega^2): the
    scattered photons of a dipole. ratio_app is what the app shows (Photon recoil under More): the
    recoil from the position information of the light (levtrap.rates, #95), which adds the photons
    taken out of the beam and their cross term; app_parts splits it.
    """
    f_z = next(m["frequency"] for m in r["modes"] if m["name"] == "z")
    mass, Omega = r["particle"]["mass"], 2 * math.pi * f_z
    # the paper's P_sca sums ED, MD, EQ, MQ with no factor 4 (docs/paper/CHECKLIST.md, A4)
    paper_P = sum(r["optical"]["P_sca_multipoles"][k] for k in ("ED", "MD", "EQ", "MQ")) / 4
    z = next(m for m in r["rates"]["modes"] if m["name"] == "z")   # phonons/s
    return dict(z_eq=r["equilibrium"][2] / WAVELENGTH, f_z=f_z,
                ratio_paper=recoil_ratio(paper_P, WAVELENGTH, mass, Omega),
                ratio_physical=recoil_ratio(r["optical"]["P_sca"], WAVELENGTH, mass, Omega),
                ratio_app=z["recoil_heating"] / Omega,
                app_parts={k: z[f"recoil_{k}"] / Omega for k in ("scattered", "incident", "cross")})


def spirals_below(r):
    """The pressure [mbar] below which the curl of the force makes the particle spiral out; None if it does not."""
    d = r.get("dynamics")
    return d["pressure_threshold"] / 100 if d and d.get("unstable") else None


if __name__ == "__main__":
    r = solve(dark_trap(298e-9))
    h = headline(r)
    p = h["app_parts"]
    print(f"R = 298 nm: the force holds it: {r['stable']}; it spirals out below {spirals_below(r):.1f} mbar")
    print(f"  z_eq / lambda   = {h['z_eq']:.3f}    (paper, Fig. 2a: 0.047)")
    print(f"  Omega_z / 2pi   = {h['f_z'] / 1e3:.1f} kHz (paper, Fig. 2b: about 16 kHz)")
    print(f"  Gamma / Omega_z = {h['ratio_paper']:.4f}   (paper, Fig. 3: 0.025; physically {h['ratio_physical']:.3f})")
    print(f"  in the app      = {h['ratio_app']:.3f}    (scattered {p['scattered']:.3f}, beam {p['incident']:.3f}, cross {p['cross']:.3f})")
    print("\n R [nm]  held  spirals below [mbar]  z_eq/lambda  f_x [kHz]  f_z [kHz]  depth [kT]")
    for nm in (289, 292, 295, 298, 300, 304, 307):
        r = solve(dark_trap(nm * 1e-9))
        if not r["stable"]:
            print(f" {nm:5d}   no")
            continue
        f = {m["name"]: m["frequency"] / 1e3 for m in r["modes"]}
        below = spirals_below(r)
        spiral = f"{below:8.3g}" if below is not None else "       -"
        print(f" {nm:5d}   yes   {spiral}              {r['equilibrium'][2] / WAVELENGTH:.3f}        {f['x']:5.1f}      {f['z']:5.1f}     {r['depth']['kT']:.0f}")
