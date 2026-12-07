"""Tutorial: cooling a tweezer's motion with a cavity, by coherent scattering
(docs/tutorials/cavity-cooling.md; after Delic et al., Science 367, 892 (2020)).

    pip install -e .
    python examples/tutorial_cavity_cooling.py

The app's default tweezer (a 100 nm silica sphere, 200 mW at 1064 nm, NA 0.8,
polarised along x, 1e-4 Pa of N2) with the cavity the app's Add field ->
Cavity puts across it: along y, the particle at a node, finesse 73 000,
detuning -315 kHz. It prints the numbers the app shows under More, then a
detuning sweep.
"""

import copy
import math

from levtrap.setup import DEFAULT_SETUP
from levtrap.solve import solve

CAVITY = {
    "kind": "cavity", "driven_by": "beam1",
    "direction": [0, 1, 0],          # across the beam and across its polarisation (x)
    "position": [0, 0, 0],
    "length": 1.07e-2, "waist": 41.1e-6, "finesse": 73000,
    "detuning": -315e3,              # Hz, (laser - cavity) / 2pi: negative cools
    "phase": 1.5708,                 # pi/2: the particle at a node of the cavity's standing wave
}


# Delic et al., Science 367, 892 (2020) and its supplement: a 143 nm silica sphere of mass 2.83 fg
# (so 1848 kg/m^3), NA 0.8, polarised across the cavity (y), the cavity along x, ~1e-6 mbar of N2.
# They quote 400 mW in the focus; with an ideal lens that gives f_x = 469 kHz, not their 305 kHz
# (levtrap's ideal lens is stiffer than a real objective, #61), so the power is set to 206 mW, which
# gives f_x = 305 kHz.
DELIC_RADIUS = 71.5e-9
DELIC = {
    "version": 1,
    "particle": {"radius": DELIC_RADIUS, "material": "SiO2", "density": 2.83e-18 / (4 / 3 * math.pi * DELIC_RADIUS**3)},
    "environment": {"pressure": 1e-4, "temperature": 300.0, "gas": "N2"},
    "trap": {"fields": [
        {"kind": "beam", "id": "beam1", "wavelength": 1.064e-6, "power": 0.206, "focus": {"kind": "lens", "NA": 0.8},
         "mode": {"type": "lg", "indices": [0, 0]}, "polarisation": "y"},
        dict(CAVITY, direction=[1, 0, 0]),   # their detuning: the laser 315 kHz below the cavity
    ]},
}


def delic(power=None):
    s = copy.deepcopy(DELIC)
    if power is not None:
        s["trap"]["fields"][0]["power"] = power
    return s


def tweezer_with_cavity(**cavity):
    s = copy.deepcopy(DEFAULT_SETUP)
    s["trap"]["fields"].append(dict(CAVITY, **cavity))
    return s


if __name__ == "__main__":
    r = solve(tweezer_with_cavity())
    c = r["cavity"]
    print(f"stable {r['stable']}; cavity linewidth kappa/2pi = {c['linewidth'] / 1e3:.0f} kHz")
    print(" mode  f [kHz]  g/2pi [kHz]  cooling [1/s]  occupation  (cavity alone)")
    for m in c["modes"]:
        occ = "-" if m["occupation"] is None else f"{m['occupation']:.3g}"
        print(f"  {m['name']}    {m['frequency'] / 1e3:6.1f}   {m['coupling'] / 1e3:8.1f}     {m['cooling_rate']:10.3g}"
              f"     {occ:>8}   ({m['occupation_min']:.3g})")
    print("\n detuning [kHz]  f_y [kHz]  cooling_y [1/s]  occupation_y")
    for d in (-100e3, -200e3, -285e3, -315e3, -400e3, -600e3, +315e3):
        y = solve(tweezer_with_cavity(detuning=d))["cavity"]["modes"][1]
        occ = "heats" if y["occupation"] is None else f"{y['occupation']:.2f}"
        print(f"   {d / 1e3:+7.0f}      {y['frequency'] / 1e3:6.1f}     {y['cooling_rate']:10.3g}      {occ}")

    print("\nDelic et al. 2020 (paper in brackets)")
    for label, power in (("400 mW, as quoted", 0.4), ("206 mW, f_x matched", None)):
        r = solve(delic(power))
        x = r["cavity"]["modes"][0]
        heat = {m["name"]: m for m in r["rates"]["modes"]}["x"]
        f = [m["frequency"] / 1e3 for m in r["modes"]]
        print(f"  {label}: f = {f[0]:.0f}, {f[1]:.0f}, {f[2]:.0f} kHz (305, 275, 80); "
              f"gas heating/2pi {heat['gas_heating'] / 2 / math.pi / 1e3:.1f} kHz (16.1); "
              f"recoil/2pi {heat['recoil_heating'] / 2 / math.pi / 1e3:.1f} kHz (4.3 measured, 6 calculated); "
              f"n_x {x['occupation']:.2f} (0.43); cavity alone {x['occupation_min']:.3f} (0.025)")
