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
