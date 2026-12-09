# Cooling with a cavity

This tutorial adds an optical cavity across a tweezer and shows how far the
cavity cools the particle's motion. The particle scatters tweezer light into the
cavity, a process called coherent scattering. When the cavity resonance lies
above the laser frequency (red detuning), the scattered light carries energy away
from the motion, as in Delić *et al.*, "Cooling of a levitated nanoparticle to
the motional quantum ground state", Science 367, 892 (2020).

With the app's default tweezer and cavity, the motion along the cavity axis
reaches about 0.4 phonons at 10⁻⁴ Pa. A phonon is one quantum of the particle's
motion, so an occupation below one means the particle is close to its quantum
ground state.

## In the app

To be guided through these steps on the screen, open
<https://macroscopicquantumoptics.github.io/levtrap/?tour=cavity>, or pick the
tutorial under **Tutorials** in the window that opens on your first visit (or **≡ → Start from a preset**), or under **Help (?) → Tutorials**.

1. Open the default tweezer at <https://macroscopicquantumoptics.github.io/levtrap/?preset=tweezer>.
2. Click **Add field → Cavity**. The cavity's inspector opens with the cavity of
   Delić *et al.* as its default: length 10.7 mm, finesse 73 000 (linewidth
   κ/2π = 192 kHz), mode waist 41.1 µm, detuning −315 kHz, and the particle at a
   node of the cavity's standing wave.
3. Wait until the verdict says **Stable trap.**
4. Click **More** at the right end of the strip. Three of the rows belong to the
   cavity: **Cavity coupling g/2π**, **Cavity cooling rate** and **Occupation
   with the cavity**, each given for x, y and z.
5. Read the **y** values. The beam is polarized along x, and a particle
   scatters most light at right angles to its polarization. Thus, the app places
   the cavity along y, and the cavity cools the motion along y.
6. Click **Cavity cooling rate** to see its formula and the two sideband rates:
   A₋, the rate at which phonons are removed, and A₊, the rate at which they are
   added.

Along y you should see g/2π ≈ 144 kHz, a cooling rate of about 7.8×10⁵ /s and an
occupation of about 0.42. The motion along x and z does not couple to the cavity
at this position.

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

The occupation is the mean number of phonons left once the cavity's cooling
balances the heating by the gas and by photon recoil. It is given by:

$$\bar{n} = \frac{\Gamma_\mathrm{heat} + A_+}{A_- - A_+ + \gamma_\mathrm{gas}},$$

where $\Gamma_\mathrm{heat}$ is the heating rate from the gas and the recoil in
phonons per second, $A_-$ and $A_+$ are the sideband rates and
$\gamma_\mathrm{gas}$ is the gas damping rate. The value in brackets, labeled
"cavity alone", is $A_+/(A_- - A_+)$. It is the limit the cavity would reach
with no gas and no recoil, and lowering the pressure moves the occupation
towards it.

The sign of the detuning decides whether the cavity cools or heats. A laser
below the cavity resonance (negative detuning in levtrap) cools the motion, while
a laser above it heats the motion, and the app's verdict then says so. The
cooling is strongest near Δ ≈ −Ω, where Ω is the angular frequency of the
motion. However, the cavity also pushes on the particle like a spring, so the
frequency itself depends on the detuning. In the sweep, f_y moves from 169 to
323 kHz. As a result, the best detuning is not simply −177 kHz.

Two conditions set the coupling g. First, the particle must sit at a node of the
cavity's standing wave (phase π/2). Then, the cavity axis must be perpendicular
to the beam's polarization. If either condition fails, g drops towards zero.

## Comparison with the paper

The script `examples/tutorial_cavity_cooling.py` also runs the experiment
itself, with the inputs stated in Delić *et al.* and their supplementary material
(SM). The particle is a silica sphere of diameter 143 ± 4 nm and mass 2.83 fg
(SM), which gives a density of 1848 kg/m³. The app's silica uses 2200 kg/m³. The
tweezer has a wavelength of 1064 nm and an NA of 0.8 (SM), and its polarization
is perpendicular to the cavity axis, which runs along x. The particle sits within
4 nm of a node (SM, Fig. S5).

The cavity has a length of about 1.07 cm, a finesse of about 73 000 and
κ/2π = 193 ± 4 kHz. The paper does not state the cavity's mode waist. We use
41.1 µm, the app's default, which comes from Delić *et al.*, PRL 122, 123602
(2019). The laser is 315 kHz below the cavity resonance. The paper writes this as
Δ/2π = 315 kHz, which is `detuning` = −315 kHz in levtrap, since levtrap defines
Δ as the laser frequency minus the cavity frequency. The pressure is about
10⁻⁶ mbar (10⁻⁴ Pa), which we take as N₂.

The paper quotes 400 mW in the focus. However, levtrap's ideal NA 0.8 lens is
stiffer than a real objective (issue #61), so 400 mW gives f_x = 469 kHz
instead of the measured 305 kHz. In the last column we therefore set the power to
206 mW, which gives f_x = 305 kHz, and compare the rest:

| | Delić *et al.* 2020 | levtrap, 400 mW | levtrap, 206 mW (f_x matched) |
|---|---|---|---|
| Ω_x, Ω_y, Ω_z / 2π | 305, 275, 80 kHz | 469, 354, 150 kHz | 305, 254, 108 kHz |
| κ/2π | 193 ± 4 kHz | 192 kHz | 192 kHz |
| Gas heating Γ_gas/2π (x) | 16.1 ± 1.2 kHz (SM) | 11.9 kHz | 18.4 kHz |
| Recoil heating Γ_rec/2π (x) | 4.3 ± 1 kHz inferred, 6 kHz calculated (SM) | 6.0 kHz | 4.8 kHz |
| Cavity-limited occupation | (κ/4Ω_x)² ≈ 0.025 | 0.056 | 0.024 |
| Final occupation n_x | 0.43 ± 0.03 | 0.53 | 0.23 |

The paper values come from the main text unless marked SM. The heating rates are
in phonons per second divided by 2π, as the paper gives them.

Once the frequency matches, levtrap agrees with the paper on the recoil heating,
on the cavity-limited occupation and, within the uncertainty of "about
10⁻⁶ mbar", on the gas heating. However, levtrap's final occupation is about half
the measured one. levtrap's cooling depends on the coupling g, which the paper
does not quote, and on the cavity waist, which comes from another paper. The
paper's own model (its Fig. 2B) also includes pressure drifts during the
measurement. In the SM, a worst-case analysis that integrates over both the x
and the y peaks gives n_x = 0.91 ± 0.04. We have not yet explained the gap, so
levtrap's occupation should be read as a best case.

## Limits of the model

The model is in [`src/levtrap/fields/cavity.py`](../../src/levtrap/fields/cavity.py),
and every cavity number in the app is marked *approximate*, with the reason.

First, the particle couples to the cavity through its polarizability, which
treats it as a point dipole. This holds for ka ≲ 0.5, where k is the wave
number and a the radius. The default sphere has ka = 0.59, so its numbers are
approximate. Then, the default linewidth κ/2π = 192 kHz is below the trap
frequencies, so the cavity responds more slowly than the particle moves.
levtrap evaluates the cavity's spring and the sideband rates at each mode's own
frequency. The equilibrium includes the cavity's static force, but the depth
comes from the other fields alone.
Finally, when the cavity's spring pushes the particle out, the verdict says so
and suggests a smaller particle, a lower finesse or another detuning.
