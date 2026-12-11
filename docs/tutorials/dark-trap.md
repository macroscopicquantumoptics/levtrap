# The dark trap of Illetschek et al.

This tutorial reproduces the headline result of P. Illetschek *et al.*, "Dark
optical trapping of resonant transition-metal dichalcogenide particles",
arXiv:2607.09896. levtrap is a companion to that paper. It computes the same trap
with the same beam, which we took from the authors' own code for the Optical
Tweezers Toolbox (OTT).

In the paper, a WS₂ sphere of radius 298 nm sits just past the focus of a bottle
beam. A bottle beam is a focused beam whose center is dark and is surrounded by a
bright shell of light. The sphere's axial trap frequency is about 16 kHz.
Photon recoil heats the sphere at a rate Γ that is only 0.025 of that frequency,
compared with about 0.18 for a silica sphere in an ordinary tweezer.

levtrap reproduces the trap and the paper's recoil number. The app also shows two
things the paper's numbers leave out: at the preset's pressure, the light's curl
makes the sphere spiral out, and its recoil model counts more photons than the
paper's formula. [What the app adds](#what-the-app-adds) explains both. With every
photon counted, the dark trap's recoil is about 3× that of the silica tweezer the
paper compares it with, not 7× below it: see
[Against a silica tweezer](#against-a-silica-tweezer).

## The setup

| | Value | Source |
|---|---|---|
| Particle | WS₂, n = 3.79 + 2.83×10⁻¹⁰ i, ρ = 7500 kg/m³ | Table I of the paper |
| Beam | an LG₀₀ beam of NA 0.311 minus an LG₁₀ beam of NA 0.5703 | the authors' code (`buildTrapBeam.m`, #108) |
| Power | 0.8 W in total, split 1 : 2.082 before the two beams are added | the authors' code |
| Wavelength, polarization | 1550 nm, both beams circularly polarized | the paper |
| Medium | vacuum | the paper |

The two Laguerre–Gauss (LG) beams are coherent and opposite in phase, so they
cancel at the focus and add up in a shell around it. A high-index sphere near its
magnetic quadrupole resonance is pushed towards low intensity. As a result, the
sphere settles just downstream of the dark focus.

## In the app

To be guided through these steps on the screen, open
<https://macroscopicquantumoptics.github.io/levtrap/?tour=dark-trap>, or pick the
tutorial under **Tutorials** at the top right of the app.

1. Open the preset at <https://macroscopicquantumoptics.github.io/levtrap/?preset=ws2-bottle>,
   or pick **WS₂ bottle beam (dark trap)** from the presets. The preset opens at
   R = 300 nm.
2. Click the particle and set **Radius** to 298 nm.
3. Read the strip at the bottom. The frequencies are 12.3 kHz across the beam and
   15.8 kHz along it. The verdict says the light holds the particle, **but at
   this pressure it spirals out**: the light also pushes it round in circles
   (the force's curl), and its motion across the beam grows at 10⁻⁶ mbar. It also says **it is a dark
   trap**: the particle sits where the light is a few % of its peak. The hint
   says it holds with gas above 12.2 mbar.
4. Click **More** to see the heating. **Photon recoil Γ/Ω** reads 0.277 across
   the beam and 0.494 along it. This is not the paper's 0.025: the app counts
   more photons (see below).
5. To redo Fig. 2, open the **Sweep** tab, choose **Particle · radius**, sweep
   it from 289 to 307 nm and plot the frequencies or the equilibrium.

## In Python

```bash
python examples/tutorial_dark_trap.py
```

```
R = 298 nm: the force holds it: True; it spirals out below 12.2 mbar
  z_eq / lambda   = 0.054    (paper, Fig. 2a: 0.047)
  Omega_z / 2pi   = 15.8 kHz (paper, Fig. 2b: about 16 kHz)
  Gamma / Omega_z = 0.0260   (paper, Fig. 3: 0.025; physically 0.104)
  in the app      = 0.494    (scattered 0.092, beam 0.286, cross 0.116)

Against the silica tweezer of Magrini et al. 2021 (measured Gamma / Omega_z = 0.18)
 trap                                  f_z [kHz]  formula  app
 WS2 dark trap, R = 298 nm                 15.8    0.104   0.494
 SiO2, R = 71.5 nm, NA 0.95, ideal lens   191.4    0.066   0.141
 SiO2, R = 71.5 nm, NA 0.95, filling 0.6  108.4    0.120   0.318

 R [nm]  held  spirals below [mbar]  z_eq/lambda  f_x [kHz]  f_z [kHz]  depth [kT]
   289   yes       6.79              0.201         28.7       12.1     8
   292   yes         11              0.076         20.8       18.6     524
   295   yes       15.8              0.056         15.9       17.5     798
   298   yes       12.2              0.054         12.3       15.8     680
   300   yes       4.99              0.059         10.4       14.5     476
   304   yes       26.8              0.086          7.1       11.5     116
   307   yes       84.4              0.147          5.5        7.3     6
```

"held" is the force check: the force pulls the sphere back along every axis.
"spirals below" is the pressure below which the curl of the force grows the
motion faster than the gas damps it. At every radius here, the sphere is held but
spirals out in vacuum.

The whole calculation is one call, `levtrap.solve.solve(setup)`, on the setup
defined in the script.

## Comparison with the paper

| Quantity at R = 298 nm | Paper | levtrap |
|---|---|---|
| z_eq / λ (Fig. 2a) | 0.047 | 0.054 |
| Ω_z / 2π (Fig. 2b) | ≈ 16 kHz | 15.8 kHz |
| Γ / Ω_z (Fig. 3, the headline) | 0.025 | 0.026 |
| Stable radii (Fig. 2a) | 289–307.5 nm | 289–307 nm |
| Axial depth at 300 nm (Fig. 2d) | ≈ 500 k_BT | 476 k_BT |

We read the paper's values from its figures, which limits their accuracy to
about 5–10 %. The full comparison, row by row, is in
[`docs/paper/CHECKLIST.md`](../paper/CHECKLIST.md), and
`tests/test_ott_dark_trap_author.py` pins the numbers at 298 nm.

## Conventions

The paper defines the scattered power as

$$P_\mathrm{sca} = P \sum \left(|p|^2 + |q|^2\right),$$

where $P$ is the beam power and $p$ and $q$ are the coefficients of the
scattered field, summed over the electric and magnetic dipole and quadrupole
terms (ED, MD, EQ and MQ). This definition has no factor 4, so the physical
scattered power, which levtrap reports, is four times larger. Thus, the paper's
Γ/Ω_z = 0.025 corresponds to 0.104 physically. The script prints both values.
The ratio between two particles, which is the point of the paper, is the same in
either convention.

The recoil heating rate relative to the trap frequency is given by:

$$\frac{\Gamma}{\Omega} = \frac{\omega P_\mathrm{sca}}{5 m c^2 \Omega^2},$$

where $\omega$ is the angular frequency of the light, $m$ is the particle's mass,
$c$ is the speed of light and $\Omega$ is the angular trap frequency. levtrap
computes it with `levtrap.derived.recoil_ratio`.

## What the app adds

### The curl of the force

The paper checks that the force pulls the sphere back. levtrap also checks
whether the motion grows. Circularly polarized light carries spin, and the force
it exerts has a curl: it pushes a displaced sphere round the beam axis. In vacuum
nothing damps that push, so the sphere spirals out of the trap, although the
force alone would hold it. Along x and y, the motion grows by a factor of e
every 0.5 ms at R = 298 nm. Gas damps it enough above 12.2 mbar. Help →
Conventions → Stability in the app describes the check, and
`levtrap.solve` returns it as `result["dynamics"]`.

### The recoil

The paper's formula counts only the photons the sphere scatters, as for a
dipole in a plane wave. The app computes the recoil from the position
information the light carries (`levtrap.rates`). That model holds for any field,
and it has three parts. Along z at R = 298 nm, in units of Ω_z:

| Part | Γ/Ω_z |
|---|---|
| Scattered photons | 0.092 |
| Photons taken out of the beam | 0.286 |
| Cross term between the two | 0.116 |
| Total, as the app shows | 0.494 |

The scattered part, 0.092, is close to the paper's formula in physical units,
0.104. The other two parts come from the field's gradient at the sphere, which
is steep next to a dark focus. The paper's formula leaves them out. Thus, the app
shows about 5× the recoil that the paper's formula gives.

## Against a silica tweezer

The paper's headline is that its dark trap heats "nearly an order of magnitude"
less than a silica sphere in an ordinary tweezer: 0.025 against 0.18. The 0.18
comes from Magrini *et al.*, Nature 595, 373 (2021): a silica sphere of radius
71.5 nm at 1064 nm, an objective of NA 0.95 and about 300 mW. They measured
Ω_z/2π = 104 kHz and a backaction rate Γ_ba/2π = 18.8 kHz, so Γ/Ω_z = 0.18.

That 0.18 is a measurement, so every photon counts in it. The paper's 0.025
counts only the scattered photons, and with a scattered power 4× too small (see
[Conventions](#conventions)). The two numbers measure different things.

levtrap computes both traps the same way. In an optical trap, Γ/Ω depends on
neither the power nor the density, only on the particle and the focus. An ideal
lens focuses more tightly than Magrini's objective: it gives Ω_z/2π = 191 kHz at
300 mW. Filling the objective to 0.6 gives 108 kHz, close to their 104 kHz. The
silica values below span those two lenses.

| Γ/Ω_z | WS₂ dark trap | Silica tweezer |
|---|---|---|
| Paper's formula, physical P_sca | 0.104 | 0.066–0.120 |
| All photons, as the app shows | 0.494 | 0.141–0.318 |
| Measured (Magrini *et al.*) | — | 0.18 |

The measured 0.18 falls inside levtrap's range for the silica tweezer. That range
is wide, a factor of 2.2, because the lens is uncertain: the full model is
consistent with the measurement, but does not predict it. The formula's range,
0.066–0.120, stays below the measurement. With every photon counted, the dark trap's
0.494 is 1.6–3.5× the silica tweezer's, and 2.7× the measured 0.18. With the
paper's formula applied to both traps, the two are about equal: 0.104 against
0.066–0.120. Thus, at R = 298 nm, levtrap does not reproduce the paper's claim
that the dark trap heats less than a silica tweezer. Across the beam the gap is larger: 0.277 for the dark
trap against 0.016 for the silica sphere with the ideal lens.

The comparison uses the same idealization for both traps: OTT's point-matched
focus for the dark trap, and an ideal or uniformly underfilled lens for the
tweezer.

## What is not checked yet

Three parts of the paper are still open. First, in Fig. S3 of the supplement,
WS₂ agrees but the other TMD materials differ by 2–6×. Then, some figure rows
(1a.1, 1b, Fig. 4, S4 and S5) were compared only with the beam levtrap used before
the authors shared theirs. Next, the MATLAB fixture for the authors' beam
(`scripts/ott/dark_trap_author.m`) has not been run, so the tests that compare
against it are skipped. Finally, the paper's comparisons with a silica sphere of
the same radius and of the same mass (Fig. 3) are not redone: the paper does not
give that tweezer's wavelength or NA.
