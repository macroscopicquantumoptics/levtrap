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
