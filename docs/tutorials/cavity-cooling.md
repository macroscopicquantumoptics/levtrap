# Cooling with a cavity

This tutorial adds an optical cavity across a tweezer and reads how far it cools
the particle's motion. The particle scatters tweezer light into the cavity; a
cavity tuned below the laser (red-detuned) takes energy out of the motion, as in
Delić *et al.*, "Cooling of a levitated nanoparticle to the motional quantum
ground state", Science 367, 892 (2020).

**The result.** With the app's default tweezer and cavity, the motion along the
cavity's axis reaches about 0.4 phonons at 10⁻⁴ Pa: near the ground state.

## In the app

1. Open the default tweezer: <https://macroscopicquantumoptics.github.io/levtrap/?preset=tweezer>.
2. Click **Add field → Cavity**. The cavity's inspector opens; its defaults are
   the cavity of Delić *et al.*: length 10.7 mm, finesse 73 000 (linewidth
   κ/2π = 192 kHz), mode waist 41.1 µm, detuning −315 kHz, the particle at a node.
3. Wait for the verdict: **Stable trap.**
4. Click **More** at the right end of the strip. Three rows are the cavity's:
   **Cavity coupling g/2π**, **Cavity cooling rate** and **Occupation with the
   cavity**, each for x, y, z.
5. Read the **y** values. The beam is polarised along x, so the app puts the
   cavity along y, where the particle scatters the most light, and the cavity
   cools the motion along y.
6. Click **Cavity cooling rate** to see the formula and the sideband rates A₋
   (phonons out) and A₊ (phonons in).

Expect, along y: g/2π ≈ 144 kHz, cooling ≈ 7.8×10⁵ /s, occupation ≈ 0.42. The x
and z motions do not couple to the cavity at this position.

## In Python

```bash
python examples/tutorial_cavity_cooling.py
```

```
stable True; cavity linewidth kappa/2pi = 192 kHz
 mode  f [kHz]  g/2pi [kHz]  cooling [1/s]  occupation  (cavity alone)
  x     227.5        0.0       3.77e-54     4.23e+07   (0.0588)
  y     176.8      143.6       7.79e+05        0.422   (0.127)
  z      96.8        0.0       2.09e-05      2.1e+08   (0.465)

 detuning [kHz]  f_y [kHz]  cooling_y [1/s]  occupation_y
      -100       305.4       1.97e+05      1.10
      -200       323.3       5.09e+05      0.34
      -285       168.7       1.02e+06      0.35
      -315       176.8       7.79e+05      0.42
      -400       199.3       3.86e+05      0.68
      -600       232.2       1.04e+05      1.94
      +315       310.2       -1.5e+06      heats

Delic et al. 2020 (paper in brackets)
  400 mW, as quoted: f = 469, 354, 150 kHz (305, 275, 80); gas heating/2pi 11.9 kHz (16.1); recoil/2pi 6.0 kHz (4.3 measured, 6 calculated); n_x 0.53 (0.43); cavity alone 0.056 (0.025)
  206 mW, f_x matched: f = 305, 254, 108 kHz (305, 275, 80); gas heating/2pi 18.4 kHz (16.1); recoil/2pi 4.8 kHz (4.3 measured, 6 calculated); n_x 0.23 (0.43); cavity alone 0.024 (0.025)
```

## Reading the numbers

* **Occupation** is the mean number of phonons the motion keeps once the
  cavity's cooling balances the heating by the gas and the photon recoil:
  n = (Γ_heat + A₊) / (A₋ − A₊ + γ_gas). Below 1 is near the ground state.
* **(cavity alone)** is A₊ / (A₋ − A₊): the limit with no gas and no recoil.
  The gap between the two is the heating; lower the pressure to close it.
* **Detuning.** Negative (laser below the cavity) cools; positive heats, and the
  app's verdict then says so. The best detuning is near Δ ≈ −Ω, the motion's own
  frequency.
* **The frequency moves with the detuning.** The cavity also pushes on the
  particle like a spring, so f_y changes from 169 to 323 kHz over the sweep.
  The cooling depends on that frequency, which is why the best detuning is not
  simply −177 kHz.
* **Two things decide the coupling.** The particle must sit at a node of the
  cavity's standing wave (phase π/2), and the cavity must run across the beam's
  polarisation. Put it at an antinode, or along the polarisation, and g drops
  towards zero.

## Against the paper

`examples/tutorial_cavity_cooling.py` also runs the experiment itself, with the
inputs of Delić *et al.* and their supplement (SM):

* a silica sphere of diameter 143 ± 4 nm and mass 2.83 fg (SM), so a density of
  1848 kg/m³ (the app's silica is 2200);
* 1064 nm, NA 0.8 (SM), polarised across the cavity; the cavity along x, the
  particle within 4 nm of a node (SM, Fig. S5);
* the cavity: L ≈ 1.07 cm, finesse ≈ 73 000, κ/2π = 193 ± 4 kHz; the mode
  waist, 41.1 µm, is not in this paper (it is the app's default, after Delić
  *et al.*, PRL 122, 123602 (2019));
* the laser 315 kHz below the cavity: the paper's Δ/2π = 315 kHz is levtrap's
  `detuning` = −315 kHz (levtrap's Δ is laser minus cavity);
* about 10⁻⁶ mbar (10⁻⁴ Pa) of gas, taken as N₂.

They quote 400 mW in the focus. levtrap's ideal NA 0.8 lens is stiffer than a
real objective (issue #61), so 400 mW gives f_x = 469 kHz instead of the
measured 305 kHz. The second column sets the power to 206 mW, which gives
305 kHz, and compares the rest:

| | Delić *et al.* 2020 | levtrap, 400 mW | levtrap, 206 mW (f_x matched) |
|---|---|---|---|
| Ω_x, Ω_y, Ω_z / 2π | 305, 275, 80 kHz | 469, 354, 150 kHz | 305, 254, 108 kHz |
| κ/2π | 193 ± 4 kHz | 192 kHz | 192 kHz |
| Gas heating Γ_gas/2π (x) | 16.1 ± 1.2 kHz (SM) | 11.9 kHz | 18.4 kHz |
| Recoil heating Γ_rec/2π (x) | 4.3 ± 1 kHz inferred, 6 kHz calculated (SM) | 6.0 kHz | 4.8 kHz |
| Cavity-limited occupation | (κ/4Ω_x)² ≈ 0.025 | 0.056 | 0.024 |
| Final occupation n_x | 0.43 ± 0.03 | 0.53 | 0.23 |

Paper values are from the main text unless marked SM. Heating rates are in
phonons per second over 2π, as the paper gives them.

**What agrees.** Once the frequency matches, the recoil heating, the gas heating
(within the uncertainty of "about 10⁻⁶ mbar") and the cavity-limited occupation
agree with the paper.

**What does not.** levtrap's final occupation is about half the measured one.
levtrap's cooling depends on the coupling g, which the paper does not quote, and
on the cavity waist, which comes from another paper. The paper's own model (its
Fig. 2B) includes pressure drifts during the measurement. A worst-case analysis
in the SM, which integrates over both the x and y peaks, gives n_x = 0.91 ± 0.04.
The gap is not yet explained; until it is, treat levtrap's occupation as a
best case.

## Limits of the model

The model is in [`src/levtrap/fields/cavity.py`](../../src/levtrap/fields/cavity.py);
every cavity number says it is *approximate* and why.

* **Dipole model.** The particle couples through its polarisability, which holds
  for ka ≲ 0.5. The default sphere has ka = 0.59, so the numbers are approximate.
* **A slow cavity.** The default κ/2π = 192 kHz is below the trap frequencies.
  levtrap takes the cavity's spring and the sideband rates at each motion's own
  frequency, but finds the equilibrium and the depth with the static force.
* **Open follow-ups** are in issue #130, e.g. when the cavity's spring pushes
  the particle out, the message may blame another field.
