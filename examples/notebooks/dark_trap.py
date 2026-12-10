# %% [markdown]
# # The dark trap of Illetschek et al.
#
# A WS₂ sphere held just past the dark focus of a bottle beam (arXiv:2607.09896):
# an LG₀₀ of NA 0.311 minus an LG₁₀ of NA 0.5703, OTT powers 1 : 2.082,
# 0.8 W in all, circularly polarised, at 1550 nm in vacuum. The tutorial's text
# is in [docs/tutorials/dark-trap.md](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/tutorials/dark-trap.md).

# %%
import math

from levtrap.solve import solve

WAVELENGTH = 1.55e-6
POWER = 0.8                 # W, both beams
SPLIT = (1.0, 2.082)        # the authors' OTT powers
NA = (0.311, 0.5703)


def dark_trap(radius):
    p1, p2 = (POWER * s / sum(SPLIT) for s in SPLIT)
    beam = dict(kind="beam", wavelength=WAVELENGTH, polarisation="circular+")
    return {
        "version": 1,
        "particle": {"radius": radius, "material": "WS2", "n": 3.79, "k": 2.83e-10, "density": 7500.0},
        "environment": {"medium_index": 1.0, "temperature": 300.0},
        "trap": {"fields": [
            dict(beam, id="b1", power=p1, focus={"kind": "lens", "NA": NA[0]}, mode={"type": "lg", "indices": [0, 0]}),
            dict(beam, id="b2", coherent_with="b1", power=p2, focus={"kind": "lens", "NA": NA[1]},
                 mode={"type": "lg", "indices": [1, 0]}, phase=math.pi),   # opposite phase: a dark focus
        ]},
    }


r = solve(dark_trap(298e-9))
f_z = next(m["frequency"] for m in r["modes"] if m["name"] == "z")
print(f"held: {r['stable']}; z_eq / lambda = {r['equilibrium'][2] / WAVELENGTH:.3f} (paper: 0.047)")
print(f"f_z = {f_z / 1e3:.1f} kHz (paper: about 16 kHz)")

# %% [markdown]
# ## The trapping window (Fig. 2)
#
# Only a narrow range of radii is held: the dark focus needs the sphere's
# scattering to push it back towards the dark spot.

# %%
print(" R [nm]  held  z_eq/lambda  f_z [kHz]  depth [kT]")
for nm in (289, 295, 298, 304, 307):
    r = solve(dark_trap(nm * 1e-9))
    if not r["stable"]:
        print(f" {nm:5d}   no")
        continue
    f = {m["name"]: m["frequency"] / 1e3 for m in r["modes"]}
    print(f" {nm:5d}   yes   {r['equilibrium'][2] / WAVELENGTH:.3f}        {f['z']:5.1f}     {r['depth']['kT']:.0f}")
