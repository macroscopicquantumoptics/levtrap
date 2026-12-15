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
