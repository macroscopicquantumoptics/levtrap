# Lepeshov et al. 2023: is the power the cause of Fig. 3's misses? (#233)

The paper states the power three ways: Table I "P = 50 mW, laser power per beam";
SM Sec. S1 "total power P = 100 mW"; Fig. 3(c) P_las = 0.05 W; Fig. S5 2.7 W (SiO2).
The case uses 50 mW per beam. The test (Hoang, #233): run Fig. 3 at 50 and at
100 mW per beam and see whether the misses split cleanly by panel.

## Prediction (written 2026-12-15, before running at 100 mW)

The power enters as a single factor in every Fig. 3 panel, with nothing else moving:
the depth goes as P, each Omega as sqrt(P), and Gamma (per hbar Omega, the paper's
convention) as P / Omega, so as sqrt(P). Going from 50 to 100 mW per beam
therefore multiplies levtrap's depths by 2 and its frequencies and recoil rates by
sqrt(2) = 1.414 at every R, and the ratio of each curve to the paper by the same.

From the ratios at 50 mW (docs/validation/README.md):

- **Si frequencies**, 0.8-0.9 of the paper away from resonances: at 100 mW,
  1.13-1.27. Worse, and outside 3 % both ways: no power in {50, 100} fixes them.
- **SiO2 Omega_rho x1.73 and Omega_z x1.48** (levtrap higher): at 100 mW, x2.45
  and x2.09, worse. No power can fix both, because Omega_rho / Omega_z does not
  depend on the power, and levtrap's is 1.73 / 1.48 = 1.17 times the paper's.
- **SiO2 depth x10.6-25:** at 100 mW, x21-50. depth / k_z does not depend on the
  power either (#233: 4.8x too small in the paper for its own Omega_z).
- **Si depth at 209 nm dark** agrees at 50 mW (+0.5 %): at 100 mW it is x2.
- **Recoil** rates move by sqrt(2) and stay out.

So the misses will **not** split by panel between 50 and 100 mW: one power
cannot fix a power-independent ratio. Expected outcome: the power is not the
cause of Fig. 3's misses; 50 mW per beam stays (it gives the one Si depth that
agrees). The next suspect is the unstated filling (the waist), which does change
Omega_rho / Omega_z and depth / k_z.

## Result (run after the prediction above was committed)

`python examples/validation/lepeshov_power.py`, every Fig. 3 curve, each curve's own
tolerance (unchanged). The range is levtrap / paper over the curve's points; the
count is the points within tolerance.

| Curve | 50 mW per beam | | 100 mW per beam | |
|---|---|---|---|---|
| SiO2 depth | 0.000-25.2 | 0/12 | 0.000-50.4 | 0/12 |
| SiO2 Omega_rho | 1.727-1.756 | 0/13 | 2.443-2.483 | 0/13 |
| SiO2 Omega_z | 1.481-1.509 | 0/11 | 2.095-2.134 | 0/11 |
| SiO2 Gamma_x | 0.304-0.429 | 0/12 | 0.430-0.607 | 0/12 |
| SiO2 Gamma_z | 0.512-0.834 | 0/9 | 0.725-1.179 | 0/9 |
| Si bright depth (x) | 0.630-1.161 | 2/15 | 1.260-2.322 | 0/15 |
| Si bright Omega_rho | 0.896-1.041 | 10/29 | 1.267-1.472 | 0/29 |
| Si bright Omega_z | 0.792-0.885 | 0/19 | 1.120-1.252 | 0/19 |
| Si bright Gamma_x | 0.055-1.554 | 0/12 | 0.078-2.197 | 0/12 |
| Si bright Gamma_z | 0.353-5.812 | 0/20 | 0.499-8.219 | 0/20 |
| Si dark depth (x) | 1.005-1.630 | 1/3 | 2.010-3.260 | 0/3 |
| Si dark Omega_rho | 0.043-1.609 | 7/18 | 0.061-2.275 | 1/18 |
| Si dark Omega_z | 0.273-1.511 | 1/13 | 0.386-2.136 | 1/13 |
| Si dark Gamma_x | 0.028-1.140 | 0/7 | 0.039-1.612 | 1/7 |
| Si dark Gamma_z | 0.020-0.321 | 0/11 | 0.028-0.454 | 0/11 |
| **points that agree** | | **21 of 214** | | **3 of 214** |

As predicted, every ratio moves by sqrt(2) = 1.414 (frequencies, recoil) or 2
(depths) and nothing else changes: the misses do not split by panel between the two
powers. 50 mW per beam agrees with 21 points, 100 mW with 3 (single points where a
curve crosses 1 on the way, near a band edge). No single power fixes SiO2 either:
its Omega_rho is 1.17x its Omega_z's miss at every R, and a ratio of two
frequencies does not depend on the power; a power low enough for its frequencies
(about 17-23 mW) would take its recoil, already 0.30-0.83, further down.

**Outcome:** the power is not the cause of Fig. 3's misses (it is an input the
paper states inconsistently, but neither of its values accounts for them). The case
keeps 50 mW per beam, Table I's value. Next, as #233 says: the filling, the only
other unstated input, which does move Omega_rho / Omega_z and depth / k_z.
