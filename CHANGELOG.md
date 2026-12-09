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
  still bright at the aperture. No preset uses a filled objective, so no
  preset's numbers moved.

### Added

- The particle's own temperature from the light it absorbs (`thermal` in the
  result; "Particle temperature" in the app), with a warning when it reaches
  the material's melting or decomposition point (#160).
- Share links keep the defaults they were made with, the build and the
  headline numbers; setup files name the build that wrote them (`made_with`)
  (#161).

## 0.1.0

The first release. Preset baselines in `app/src/screen/headlines.json` start
here.
