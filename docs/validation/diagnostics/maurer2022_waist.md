# Maurer et al. 2022, Fig. 2(b): is encircled_waist converged, and what does the paper's w hold? (#234)

Fig. 2(b) plots w / lambda0 of an overfilled lens's focus (f0 = 10) against the NA.
Its definition (App. B 1, Eq. B14 ff.): P(w) = (1 - e^-2) P(infinity), with P(a) the
Poynting flux through a focal-plane disc of radius a. levtrap's w is 1.53-1.60 times
the paper's at every NA. Hoang (#234) asked whether levtrap integrates the Poynting
flux, takes P(infinity) as the a -> infinity limit, and has converged in a and in the grid.

## What levtrap does

`validation.encircled_waist` integrates Re(E x H*) . e_z, the Poynting flux, over the
focal plane out to k r = 0.8 Nmax. It takes P(infinity) as the beam's power before
truncation (1 W), not as the truncated expansion's sum (#234's earlier fix). Both
are as the paper defines them.

## Convergence

`encircled_waist` of the f0 = 10 beam at 1550 nm. Change in w when each setting
moves (`nr` 1200 to 2400 rings; `nphi` 16 to 32; `reach` 0.8 to 0.6 and 0.95 of Nmax):

| NA | Nmax | expansion holds | k NA w | nr 2400 | nphi 32 | reach 0.6 | reach 0.95 |
|---|---|---|---|---|---|---|---|
| 0.15 | 100 | 0.9595 W | 5.053 | +7.5e-6 | 0 | +4.5e-6 | -4.2e-6 |
| 0.3 | 100 | 0.9802 W | 5.053 | +3.0e-5 | 0 | +1.9e-5 | -1.6e-5 |
| 0.5 | 100 | 0.9892 W | 5.051 | +8.7e-5 | 0 | +5.5e-5 | -4.6e-5 |
| 0.75 | 100 | 0.9945 W | 5.033 | +2.0e-4 | 0 | +1.2e-4 | -1.0e-4 |
| 0.9 | 100 | 0.9970 W | 4.973 | +2.9e-4 | 0 | +1.5e-4 | -1.8e-4 |
| 0.98 | 100 | 0.9987 W | 4.787 | +4.9e-4 | 0 | +2.9e-4 | -3.0e-4 |

w is converged to better than 5e-4 at every NA, against a 53-60 % miss. k NA w = 5.05 at
low NA is the scalar Airy focus's 1 - e^-2 radius (5.08), falling at high NA as the
vector focus widens along x. **Convergence is not the cause.**

## What the paper's w holds

The power levtrap's focus passes inside the paper's w (from `encircled_waist` at
fractions 0.70-0.90, interpolated):

| NA | paper's w / lambda0 | levtrap's | ratio | power inside the paper's w |
|---|---|---|---|---|
| 0.15 | 3.354 | 5.362 | 1.599 | 0.829 |
| 0.30 | 1.702 | 2.681 | 1.575 | 0.831 |
| 0.50 | 1.023 | 1.608 | 1.572 | 0.832 |
| 0.75 | 0.681 | 1.068 | 1.568 | 0.836 |
| 0.90 | 0.562 | 0.879 | 1.565 | 0.845 |
| 0.98 | 0.507 | 0.778 | 1.534 | 0.860 |

The paper's w holds 83-86 % of the power, not 86.5 %. Its 1 - e^-2 level lies inside
the first dark ring (83.8 % for the scalar Airy focus), and its curve fits the Airy
radius within it.

**A finite disc for P(infinity) does not explain it.** For the paper's w to hold
1 - e^-2 of P(a_max), P(a_max) would have to be 0.958-0.995 W. That takes a disc of
3.9-8.3 lambda0, 15.7-27.3 in units of 1/(k NA); at NA 0.15 and 0.98 the expansion
does not reach the fraction at all. No single disc size, in either unit, fits every NA.

**A candidate, not tested against a tolerance set beforehand:** the paper's w x NA /
lambda0 is 0.503, 0.511, 0.511, 0.511, 0.506 and 0.497 at the six NAs, nearly
constant. The full width at half maximum of the scalar Airy focus is
0.514 lambda0 / NA, within 1-3 % of the paper's w at every NA. The figure may plot
a full width at half maximum, not the encircled radius its appendix defines. Testing
this needs levtrap's vector-focus FWHM with a tolerance set before computing it, and
the test's quantity should not be changed to it after seeing these numbers. Hoang decides.

## Outcome

Not a levtrap convergence problem. levtrap computes the quantity the appendix
defines, converged. The paper's figure does not hold the power its own definition
says. Outcome (c): the figure's w is not the stated quantity. One candidate (the
FWHM) is left to test.
