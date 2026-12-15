# Maurer et al. 2022, Fig. 2(b): is the plotted w the focus's full width at half maximum? (#234)

`maurer2022_waist.md` found that the paper's w holds 83-86 % of the power, not the
1 - e^-2 that App. B defines. It also found that w x NA / lambda0 is 0.497-0.511 at
every NA. That is near the scalar Airy focus's full width at half maximum,
0.514 lambda0 / NA. The candidate came from those numbers, so it is tested here
against levtrap's own vector focus, with the test fixed before computing it.

## The test (written 2026-12-15, before computing)

- **Quantity:** levtrap's full width at half maximum of the focal-plane intensity
  |E|^2. It is computed from the azimuthal average of |E|^2 over the focal plane,
  as a diameter, one number per NA. The average is used because the paper gives one
  w per NA and does not say which axis.
- **Beam:** the same as the case: the f0 = 10 overfilled lens, 1550 nm, x-polarised.
- **NAs:** the 18 NAs of the digitised Fig. 2(b) curve.
- **Tolerance:** the curve's own, ±4 % (`case.json`, written when the figure was read).
- **Passes** if every point is within ±4 %. The case's quantity is not changed
  either way: this only says whether the reading is consistent.

**Prediction.** At low NA the vector focus is near the scalar Airy one, whose FWHM
is 0.6-2.2 % above the paper's w, so the points agree. At high NA the vector focus
widens along the polarisation; the azimuthal FWHM grows above 0.514 lambda0 / NA,
while the paper's w x NA falls to 0.497 at NA 0.98. So the highest NAs, 0.95 and
0.98, are expected to miss, by 5-10 %. Expected verdict: **agrees up to about NA 0.9,
misses above.**

## Result (run after the test above was committed)

`python examples/validation/maurer_fwhm.py`: levtrap's FWHM of the azimuthally
averaged focal |E|^2, against the paper's w.

| NA | paper w / lambda0 | levtrap FWHM / lambda0 | FWHM x NA / lambda0 | ratio | ±4 % |
|---|---|---|---|---|---|
| 0.15 | 3.354 | 3.4385 | 0.5158 | 1.025 | ok |
| 0.20 | 2.545 | 2.5860 | 0.5164 | 1.016 | ok |
| 0.25 | 2.036 | 2.0667 | 0.5173 | 1.015 | ok |
| 0.30 | 1.702 | 1.7278 | 0.5183 | 1.015 | ok |
| 0.35 | 1.461 | 1.4859 | 0.5196 | 1.017 | ok |
| 0.40 | 1.279 | 1.3022 | 0.5211 | 1.018 | ok |
| 0.45 | 1.138 | 1.1623 | 0.5229 | 1.021 | ok |
| 0.50 | 1.023 | 1.0508 | 0.5250 | 1.027 | ok |
| 0.55 | 0.930 | 0.9586 | 0.5274 | 1.031 | ok |
| 0.60 | 0.856 | 0.8838 | 0.5302 | 1.033 | ok |
| 0.65 | 0.789 | 0.8212 | 0.5334 | 1.041 | out |
| 0.70 | 0.729 | 0.7672 | 0.5371 | 1.052 | out |
| 0.75 | 0.681 | 0.7221 | 0.5414 | 1.060 | out |
| 0.80 | 0.637 | 0.6829 | 0.5466 | 1.072 | out |
| 0.85 | 0.596 | 0.6502 | 0.5527 | 1.091 | out |
| 0.90 | 0.562 | 0.6226 | 0.5602 | 1.108 | out |
| 0.95 | 0.529 | 0.5998 | 0.5700 | 1.134 | out |
| 0.98 | 0.507 | 0.5895 | 0.5775 | 1.163 | out |

**10 of 18 agree; the FWHM reading fails.** It agrees up to NA 0.6 (1.5-3.3 %) and
misses from NA 0.65, by 4.1 % rising to 16 % at 0.98.

**The prediction was wrong in where the misses start and how large they are:** it
said they would start above NA 0.9 and reach 5-10 %. levtrap's vector focus widens
with NA (FWHM x NA from 0.516 to 0.578), while the paper's w x NA falls (0.503 to
0.507, through a high of 0.511 at NA 0.3-0.75). So the two part steadily from NA 0.5
on.

**Outcome.** The paper's w is neither the encircled radius its appendix defines
(`maurer2022_waist.md`: 1.53-1.60x at every NA) nor the azimuthal full width at
half maximum of the vector focus (above NA 0.6). At low NA it is consistent with a
scalar focus's FWHM. Fig. 2(b) stays a disagreement, outcome (d), the paper's side: the figure's w is
not a quantity the paper defines in a way levtrap can reproduce. No further reading
is tried here. A third candidate chosen after seeing two misses would be fitting the
definition.
