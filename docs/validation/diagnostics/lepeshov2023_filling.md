# Lepeshov et al. 2023: does the unstated filling account for Fig. 3? (#233)

After the power (`lepeshov2023_power.md`: not the cause), the filling is the only
other input the paper does not state. Its Table I gives NA 0.8; it computes with OTT
(Gaussian beam, Mie), and the waist or filling is not given (#233, Hoang's reading
of the SI). The case uses levtrap's default, OTT's Gaussian of NA 0.8.

## What is compared

Only quantities that do not depend on the power, so the power cannot hide or mimic a
lens effect: **Omega_rho / Omega_z** from Fig. 3(b), for SiO2 at R = 150, 200, 300
and 400 nm, and for Si bright at R = 153, 159, 165, 354 and 372 nm (the radii both
curves of a pair were read at, within 1.5 nm: SiO2's 400 nm pair is 399.0 and 400.2; the first run
stopped there on a 1 nm check, before computing anything; levtrap is solved at the Omega_rho curve's R). The paper's ratio comes from its two
digitised curves.

**Tolerance, set now, before running:** ±6 % on each ratio, the two curves' 3 %
each, added.

**Lenses:** OTT's Gaussian of NA 0.6, 0.7 and 0.8 (the case's), and the ideal
objective of NA 0.8 filled to 0.5, 0.7, 1.0 and 2.0. Nothing is fitted: the question
is only whether **one** lens puts every ratio of both materials inside ±6 % at once.

## Prediction (written 2026-12-15, before running)

Between two counter-propagating beams, Omega_z is set by the fringes (k), and
Omega_rho by the waist (1/w0). So Omega_rho / Omega_z goes roughly as 1 / (k w0),
which rises with the effective NA.

At NA 0.8, levtrap's ratio is too high for both materials, by about the same factor:

- SiO2: 1.73 / 1.48 = 1.17 times the paper's;
- Si bright, away from resonances: Omega_rho 0.90-1.04 over Omega_z 0.79-0.885, about 1.13-1.2.

So the prediction is:

1. A wider focus lowers levtrap's ratio for **both** materials: a lower Gaussian NA, or a smaller filling.
2. One lens of about 0.8 / 1.17 = 0.68 effective NA (the Gaussian of NA 0.7, or a filling near 0.7) brings both into ±6 %.
3. NA 0.6 overshoots, and filling 1.0 and 2.0 make it worse.

If (2) holds, the likely cause is outcome (c): the paper's focus is wider than the
Gaussian of its stated NA. The case would then say so, and its lens would **not** be
changed to fit. If no single lens fits both materials, the lens is not the whole story.

## Result (run after the prediction above was committed)

`python examples/validation/lepeshov_filling.py`. Each cell is levtrap's
Omega_rho / Omega_z over the paper's; * is outside ±6 %.

| Lens | within ±6 % | SiO2 150 | 200 | 300 | 400 | Si bright 153 | 159 | 165 | 354 | 372 |
|---|---|---|---|---|---|---|---|---|---|---|
| Gaussian NA 0.6 | 2/9 | 0.890* | 0.893* | 0.910* | 0.992 | 0.842* | 0.843* | 0.845* | 0.968 | 0.201* |
| **Gaussian NA 0.7** | **7/9** | 1.021 | 1.022 | 1.030 | 1.066* | 0.965 | 0.966 | 0.967 | 1.010 | 1.432* |
| Gaussian NA 0.8 (the case) | 0/9 | 1.166* | 1.164* | 1.160* | 1.137* | 1.100* | 1.100* | 1.101* | 1.083* | 1.301* |
| objective NA 0.8, filling 0.5 | 0/9 | 0.712* | 0.717* | 0.742* | 0.867* | 0.674* | 0.676* | 0.678* | 0.261* | 0.365* |
| objective NA 0.8, filling 0.7 | 2/9 | 0.891* | 0.895* | 0.912* | 0.992 | 0.843* | 0.845* | 0.847* | 0.984 | 0.173* |
| **objective NA 0.8, filling 1.0** | **7/9** | 1.013 | 1.015 | 1.024 | 1.064* | 0.958 | 0.959 | 0.961 | 1.015 | 1.416* |
| objective NA 0.8, filling 2.0 | 3/9 | 1.109* | 1.109* | 1.110* | 1.117* | 1.048 | 1.049 | 1.051 | 1.066* | 1.224* |

Against the prediction:

1. **Holds.** A wider focus lowers levtrap's ratio for both materials together, by
   nearly the same factor at every R away from resonances.
2. **Holds at 7 of 9 points.** One lens, the Gaussian of NA 0.7 or the objective
   filled to 1.0 (two lenses with nearly the same focus), puts SiO2 at 150-300 nm and
   Si bright at 153-165 and 354 nm inside ±6 % at once (1.4-3.3 % off). Two points
   miss with every lens:
   - SiO2 at 400 nm, 1.064-1.066 at best;
   - Si at 372 nm, 1.42-1.43, next to a resonance where the ratio moves steeply with R.
3. **Half wrong.** NA 0.6, and filling 0.7, overshoot as predicted, and filling 2.0
   is worse than 1.0. But filling 1.0 is not worse than the case: it is as good as
   the Gaussian of NA 0.7. I had expected every filled objective to be stiffer than
   the case's Gaussian. In fact the objective filled to 1.0 has a wider focus than
   OTT's Gaussian of NA 0.8, and only filling 2.0 comes near it.

**Outcome (c), for the shape of the trap:** the paper's Omega_rho / Omega_z, for both
materials at once, fits a focus wider than OTT's Gaussian of its stated NA 0.8. The
Gaussian of NA 0.7 and an objective of NA 0.8 filled to 1.0 both have such a focus.
The paper does not state its waist, so this is an input it leaves out. The case's
lens is **not** changed to fit: the comparison stays at the stated NA 0.8, and the
README line for #233 should say this.

**What this does not explain.** A wider focus lowers the intensity, and with it both
materials' absolute frequencies. At NA 0.8, levtrap's SiO2 frequencies are 1.5-1.7
times the paper's and its Si frequencies 0.8-0.9. So no lens and power together can
fix both materials' absolute frequencies at once: SiO2 needs lower, Si higher. That
is the material ratio #233 already records: the paper's Si/SiO2 ratio of Omega^2 is
3.3-3.6 times a two-dipole estimate made apart from levtrap, which levtrap
reproduces. It stays open, along with SiO2's depth / k_z.
