# Jain et al. 2016, reheating at R = 52.7 nm: levtrap against the paper's own theory (#282)

The entry `jain2016_recoil_r527` compares levtrap's total reheating along y
(recoil plus gas) with the measured Gamma_1 = 20.9 kHz: levtrap gives 11.8e3 /s,
0.566 of it. Hoang read arXiv:1603.03420v2 (#282, 15 Dec): the paper's own recoil
theory, Eq. 11, predicts 15.5 kHz for this particle (0.74 of its measurement), and
its fit to the data is not uniform (0.74x to 1.3x across its four cases).

## levtrap's numbers for the entry's setup

`solve()` of `jain2016_recoil_r527` as committed (70 mW, Gaussian of NA 0.9, 1064 nm,
silica, n 1.45, R = 52.7 nm, 3e-8 mbar N2):

| along | frequency | recoil | of which scattered | gas | reheating |
|---|---|---|---|---|---|
| x (polarisation) | 151.2 kHz | 5.56e3 /s | 4.28e3 /s | 7.97e3 /s | 13.5e3 /s |
| y (the paper's R1 axis) | 210.2 kHz | 6.09e3 /s | 6.16e3 /s | 5.73e3 /s | 11.8e3 /s |
| z | 77.1 kHz | 39.1e3 /s | 16.8e3 /s | 15.6e3 /s | 54.8e3 /s |

The rates are phonons per second, Gamma / (hbar Omega) of the heating power.

## Theory against theory

A phonon rate depends on the frequency it is counted at, and levtrap's f_y is
1.41 times the measured 148.8 kHz (issue #61). The heating power, Gamma x hbar Omega,
does not. levtrap's recoil heating power along y is
6.09e3 /s x 210.2 kHz = 1.28e9 /s^2. The paper's Eq. 11, **if** it is evaluated at
the measured 148.8 kHz, gives 15.5e3 /s x 148.8 kHz = 2.31e9 /s^2. So levtrap's
recoil is **0.555** of the paper's theory in heating power (and 8.6e3 /s counted at
148.8 kHz).

That is close to 1/2. For a dipole polarised along x, the recoil along y is twice
the recoil along x. levtrap's scattered recoil here is 2.0 times along y what it
is along x, in heating power. So one reading is that Eq. 11 carries the
along-y factor and levtrap the along-x one, or the reverse. Another is that the
two foci differ in intensity at the particle: the paper's model is paraxial. **Not
decided here.** It needs Eq. 11's prefactor, the axis it applies to, and the
frequency it is evaluated at (to read from the paper).

## The gas

levtrap's gas heating along y at 3e-8 mbar is 5.73e3 /s, about as large as its
recoil. The paper bounds the gas only indirectly (#282: shot noise at least 25x the
thermal decoherence at its pressures). levtrap's gas number depends on the gas and
the accommodation it assumes (N2, not stated).

## Outcome

(c), as #282 proposes. The measured rate may include heating the paper does not
separate: the gas, which levtrap puts at about half its own total, and pointing
noise, not discussed. The paper's model is paraxial. levtrap's 0.566x of the
measurement is in the same direction as the paper's own 0.74x. One question stays
open, the factor of about 2 against Eq. 11 in heating power.
