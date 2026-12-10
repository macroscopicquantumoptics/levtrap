# Changelog

What changed in each version, for anyone whose numbers moved. A change that
moves a preset's headline number (the verdict, a trap frequency or the
depth) must say so here: `app/src/screen/headlines.test.ts` compares every
preset with `app/src/screen/headlines.json` and fails until both the
baseline and this file are updated (#161).

A share link remembers the build that made it and its headline numbers. When
a later build computes different ones, the page says which moved and points
here.

## Unreleased

### Numbers that changed

- **A filled objective (`focus.filling`)**: the beam of a pupil with an edge is
  now projected onto the multipoles instead of point matched (#157). Forces
  and frequencies change by up to about 1e-3 (relative) where the Gaussian is
  still bright at the aperture, and by more in some setups: a 71.5 nm silica
  sphere at NA 0.95 with a filling of 0.6 has f_z = 108.4 kHz (was 109.0,
  0.6 % lower). No preset uses a filled objective, so no preset's
  numbers moved.

### Added

- The screen after a walkthrough of the three tasks of #137 (#200–#205):
  a **Find the limit** button beside Diameter, Power and Wavelength opens
  Sweep set to that input; the drawer's tabs are bordered, with icons, and a
  greyed tab says why at once; **Pin to compare** and **Unpin** share one
  place, the compare line names the inputs that changed, and each ratio is
  coloured by its direction; Depth carries a weak · solid · very deep tag
  (10 and 100 k_BT); the material's sources sit behind an ⓘ, Show in the
  scene is three icon toggles, the strip has one status, and the beam's icon
  is a light wave; a visible **Start over** (Undo takes it back), and one
  view island (Show, Fit, Along, Side); squarer corners, every radius
  through a token.

- The particle's n and k from a table: a page of the refractiveindex.info
  database, searched in the app, or your own measurement pasted or opened
  from a file (Particle → "n, k from refractiveindex.info or a
  measurement…"). levtrap interpolates it linearly at each beam's wavelength
  and refuses a wavelength outside it. In a setup it is `particle.nk`, rows
  `[wavelength, n, k]`, with `particle.nk_source` naming where it came from.
- The particle's own temperature from the light it absorbs (`thermal` in the
  result; "Particle temperature" in the app), with a warning when it reaches
  the material's melting or decomposition point (#160).
- Share links keep the defaults they were made with, the build and the
  headline numbers; setup files name the build that wrote them (`made_with`)
  (#161).
- "How sure?": each headline number's range as each uncertain input (radius,
  density, n, k where it is an upper bound, each beam's power, an
  objective's filling) moves alone, the input that moves it most, and the
  inputs at which the verdict flips (`solve(setup, spread=True)`; the "How
  sure?" tab and the ranges in the results strip) (#159).
- Materials: Si over 0.25-1.45 um, rutile TiO2, PMMA, gold and silver, each
  with the range its data cover (`docs/materials.md`) (#162).
- The setup as a JSON Schema, `docs/setup.schema.json`, and the Python docs
  site: API reference, every setup key, the materials, and notebooks that
  run as the site builds and open in Colab (#166).
- A slow solve says how long it will take and why ("Computing, about 45 s: a
  large sphere, ka ≈ 35"), calibrated against the page's own last solve; the
  presets' native solve times in `docs/timings.md` (#165). CI times every
  commit natively and in Pyodide beside the commit before it, on the same
  runner, and fails a solve that grows by more than 20 %, or a wheel over
  400 KB.
- The site passes an axe-core audit (WCAG 2.1 AA): darker faint text and
  warnings, and the plot tabs follow the arrow keys (#164).

### Changed

- Wording (#170, #180): a depth's temperature reads "116 000 K", not
  "116 kK"; the dipole-formula recoil is two rows, "paper convention: ¼ of
  the physical P_sca, no axis factors" and "physical P_sca", with a line on
  why levtrap's own recoil differs; "Heating of the motion, in phonons/s"
  for "Reheating in phonons/s"; a preset's status line says its numbers are
  saved and recomputed as soon as you change anything.

### Fixed

- Layout (#215–#217): How sure?'s ranges sit on a line of their own under
  each frequency ("216–239 kHz"), so the strip keeps its width and the
  verdict, Depth, Pin and More stay on screen; a sweep's table sits under its
  plot, never over it, and its jumps share one label; with More and a drawer
  open the scene keeps at least 280 px: the drawer shrinks first, then the
  strip scrolls.

## 0.1.0

The first release. Preset baselines in `app/src/screen/headlines.json` start
here.
