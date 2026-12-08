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
tutorial under **Help → Guided tours**.

1. Open the preset at <https://macroscopicquantumoptics.github.io/levtrap/?preset=ws2-bottle>,
   or pick **WS₂ bottle beam (dark trap)** from the presets. The preset opens at
   R = 300 nm.
2. Click the particle and set **Radius** to 298 nm.
3. Read the strip at the bottom. The verdict says the trap is stable, and the
   frequencies are about 12 kHz across the beam and 16 kHz along it.
4. Click **More** to see the heating. The recoil shown there is the physical
   one, which is 4× the paper's convention (see below).
5. To redo Fig. 2, open the **Sweep** tab, choose **Particle · radius**, sweep
   it from 289 to 307 nm and plot the frequencies or the equilibrium.

## In Python

```bash
python examples/tutorial_dark_trap.py
```

```
R = 298 nm: stable True
  z_eq / lambda   = 0.054    (paper, Fig. 2a: 0.047)
  Omega_z / 2pi   = 15.8 kHz (paper, Fig. 2b: about 16 kHz)
  Gamma / Omega_z = 0.0260   (paper, Fig. 3: 0.025; physically 0.104)

 R [nm]  stable  z_eq/lambda  f_x [kHz]  f_z [kHz]  depth [kT]
   289   yes     0.201         28.7       12.1     8
   292   yes     0.076         20.8       18.6     524
   295   yes     0.056         15.9       17.5     798
   298   yes     0.054         12.3       15.8     680
   300   yes     0.059         10.4       14.5     476
   304   yes     0.086          7.1       11.5     116
   307   yes     0.147          5.5        7.3     6
```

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

## What is not checked yet

Three parts of the paper are still open. First, in Fig. S3 of the supplement,
WS₂ agrees but the other TMD materials differ by 2–6×. Then, some figure rows
(1a.1, 1b, Fig. 4, S4 and S5) were compared only with the beam levtrap used before
the authors shared theirs. Finally, the MATLAB fixture for the authors' beam
(`scripts/ott/dark_trap_author.m`) has not been run, so the tests that compare
against it are skipped.
