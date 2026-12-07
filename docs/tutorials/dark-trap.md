# The dark trap of Illetschek et al.

This tutorial reproduces the headline result of P. Illetschek *et al.*, "Dark
optical trapping of resonant transition-metal dichalcogenide particles",
arXiv:2607.09896. levtrap is a companion to that paper: it computes the same
trap with the same beam, from the authors' own OTT code.

**The result.** A WS₂ sphere of radius 298 nm sits just past the focus of a
bottle beam, where the light is dark. Its axial frequency is about 16 kHz, and
photon recoil heats it at only Γ/Ω_z = 0.025 of that frequency. A silica sphere
in an ordinary tweezer has about 0.18.

## The setup

| | Value | From |
|---|---|---|
| Particle | WS₂, n = 3.79 + 2.83×10⁻¹⁰ i, ρ = 7500 kg/m³ | the paper's Table I |
| Beam | an LG₀₀ of NA 0.311 minus an LG₁₀ of NA 0.5703, opposite in phase | the authors' code (`buildTrapBeam.m`, #108) |
| Power | 0.8 W in all, split 1 : 2.082 before the coherent sum | the authors' code |
| Wavelength, polarisation | 1550 nm, both circular (+) | the paper |
| Medium | vacuum | the paper |

The two beams interfere. Subtracting the LG₁₀ from the LG₀₀ empties the focus
and leaves a bright shell around it: the bottle. A high-index sphere near its
magnetic quadrupole resonance is pushed towards the dark, so it sits just
downstream of the focus.

## In the app

1. Open the preset: <https://macroscopicquantumoptics.github.io/levtrap/?preset=ws2-bottle>,
   or pick **WS₂ bottle beam (dark trap)** from the presets. It opens at R = 300 nm.
2. Click the particle and set **Radius** to 298 nm.
3. Read the strip: the verdict says the trap is stable, the frequencies are about
   12 kHz across and 16 kHz along the beam.
4. Click **More** for the heating. The recoil there is the physical one, 4× the
   paper's convention (see below).
5. To redo Fig. 2, open the **Sweep** tab, choose **Particle · radius**, sweep it from 289 to 307 nm,
   and plot the frequencies or the equilibrium.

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
in the script.

## Against the paper

| Quantity at R = 298 nm | Paper | levtrap |
|---|---|---|
| z_eq / λ (Fig. 2a) | 0.047 | 0.054 |
| Ω_z / 2π (Fig. 2b) | ≈ 16 kHz | 15.8 kHz |
| Γ / Ω_z (Fig. 3, the headline) | 0.025 | 0.026 |
| Stable radii (Fig. 2a) | 289–307.5 nm | 289–307 nm |
| Axial depth at 300 nm (Fig. 2d) | ≈ 500 k_BT | 476 k_BT |

Paper values are read from the figures, to about 5–10 %. The full comparison,
row by row, is in [`docs/paper/CHECKLIST.md`](../paper/CHECKLIST.md);
`tests/test_ott_dark_trap_author.py` pins the 298 nm numbers.

## Two conventions to know

* **Scattered power.** The paper's P_sca is P Σ(|p|² + |q|²) over the ED, MD,
  EQ and MQ terms, with no factor 4. The physical scattered power, which levtrap
  reports, is four times that. So the paper's Γ/Ω_z = 0.025 is 0.104 physically.
  The script prints both; the ratio *between* particles, which is the paper's
  point, is the same in either convention.
* **Γ/Ω.** Γ = ω P_sca / (5 m c² Ω) is the recoil heating rate in the paper's
  form, so Γ/Ω = ω P_sca / (5 m c² Ω²) (`levtrap.derived.recoil_ratio`).

## What is not checked yet

* The supplement's Fig. S3 (the other TMDs): WS₂ agrees, the others differ by
  2–6×. Open.
* Some figure rows (1a.1, 1b, Fig. 4, S4, S5) were compared only with the beam
  levtrap assumed before the authors shared theirs.
* The MATLAB fixture for the authors' beam (`scripts/ott/dark_trap_author.m`)
  has not been run, so those comparisons skip.
