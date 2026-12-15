# Gonzalez-Ballestero et al. 2019: the paper's own tweezer, calculated apart from levtrap (#235)

levtrap cannot build the paper's tweezer. It is a paraxial elliptical Gaussian
(Eq. 10 ff.): W_{x,y}(z) = A_{x,y} W(z), W(z) = W_t sqrt(1 + (z/z_R)^2),
z_R = pi W_t^2 / lambda0, with W_t = 1.08 um, A_x = 1.03 and A_y = 0.89 (text,
p. 11). The Gouy phase is dropped near the focus, and P_t = 0.5 W at
lambda0 = 1.55 um. levtrap's engine holds only exact (vector, non-paraxial) foci.

So this calculation is done apart from levtrap's engine (option 1 of #235). It is the
paper's own model in the dipole limit, a sphere of R = 50 nm (k R = 0.2), coded
from the inputs above and from textbook dipole optics:

- the potential U = -alpha |E|^2 / 4, with alpha = 4 pi eps0 R^3 (eps - 1)/(eps + 2)
  (eps = 2.07) and |E|^2 = 2 I / (c eps0);
- the paper's peak intensity, Eq. 14: I0 = 2 P_t / (pi W_t^2 A_x A_y);
- the trap frequencies from the curvature at the focus:
  - transverse: m Omega_x^2 = 4 U0 / (A_x W_t)^2, and likewise along y;
  - axial: m Omega_z^2 = 2 U0 / z_R^2.

It tests two things. First, whether the paper's printed numbers follow from its
model as described. Second, what dropping the Gouy phase changes, apart from
levtrap.

## The test (written 2026-12-15, before computing anything compared)

1. **Frequencies** against Eq. 92 / Fig. 6(a): Omega'/2pi = 119.8, 139.8 and
   39.9 kHz (#235). Tolerance ±1 %. The paper says its W_t, A_x and A_y were chosen to
   give the measured frequencies, so its model should reproduce them closely; 1 %
   allows for the three-digit inputs.
   **Prediction:** all three agree within 1 %.
2. **The Gouy phase.** With it, the phase along the axis is k0 z - arctan(z / z_R),
   whose slope at the focus is k_eff = k0 - 1/z_R. This is an analytic number from the
   inputs, computed while setting up the test: z_R = 2.364 um, k_eff / k0 = 0.896.
   - **Prediction:** it is close to levtrap's 0.883, which comes from its vector
     focus of the same W_t in both the z coupling and the z recoil (#235, part 2).
     Within 2 %: the paraxial model's Gouy phase accounts for most of levtrap's
     factor, and the rest is the non-paraxial focus.
3. **The z recoil** (Table II, 1.89 kHz), with the incident-photon kick scaled by
   (k_eff/k0)^2, from the paper's A_z = 7/5 = 2/5 (scattered) + 1 (incident). Only the
   incident part is scaled: 2/5 + 0.896^2 = 1.202, so 0.859 of the paper's
   value (1.62 kHz).
   - **Prediction:** this gives the part of levtrap's 0.642 z-recoil ratio that is the
     Gouy phase. The remaining factor, 0.642 / 0.859 = 0.75, should be what levtrap's
     own frequencies and peak intensity give. That is (1/1.19) from Omega_z (a rate
     in phonons goes as 1/Omega) times 0.917 from E0^2: 0.77. Within 3 % of 0.75.
