# %% [markdown]
# # Cooling a tweezer's motion with a cavity
#
# Coherent scattering, after Delić et al., Science 367, 892 (2020): the
# tweezer's light scattered by the particle drives a cavity across it, and
# the cavity, detuned below the laser, takes energy out of the motion. The
# tutorial's text is in [docs/tutorials/cavity-cooling.md](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/tutorials/cavity-cooling.md).

# %%
import copy

from levtrap.setup import DEFAULT_SETUP
from levtrap.solve import solve

CAVITY = {
    "kind": "cavity", "driven_by": "beam1",
    "direction": [0, 1, 0],          # across the beam and its polarisation (x)
    "position": [0, 0, 0],
    "length": 1.07e-2, "waist": 41.1e-6, "finesse": 73000,
    "detuning": -315e3,              # Hz, (laser - cavity) / 2pi: negative cools
    "phase": 1.5708,                 # pi/2: the particle at a node
}


def tweezer_with_cavity(**cavity):
    s = copy.deepcopy(DEFAULT_SETUP)
    s["trap"]["fields"].append(dict(CAVITY, **cavity))
    return s


r = solve(tweezer_with_cavity())
c = r["cavity"]
print(f"held: {r['stable']}; cavity linewidth kappa/2pi = {c['linewidth'] / 1e3:.0f} kHz")
for m in c["modes"]:
    occ = "heats" if m["occupation"] is None else f"{m['occupation']:.3g}"
    print(f"  {m['name']}: f = {m['frequency'] / 1e3:6.1f} kHz, cooling {m['cooling_rate']:.3g} /s, occupation {occ}")

# %% [markdown]
# ## Against the detuning
#
# Cooling is strongest near a detuning of minus the mode's frequency; a
# positive detuning heats.

# %%
print(" detuning [kHz]  f_y [kHz]  cooling_y [1/s]  occupation_y")
for d in (-100e3, -285e3, -400e3, +315e3):
    y = solve(tweezer_with_cavity(detuning=d))["cavity"]["modes"][1]
    occ = "heats" if y["occupation"] is None else f"{y['occupation']:.2f}"
    print(f"   {d / 1e3:+7.0f}      {y['frequency'] / 1e3:6.1f}     {y['cooling_rate']:10.3g}      {occ}")
