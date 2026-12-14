# Validation against theory and simulation papers

Most experiments leave out an input levtrap needs (the power at the focus, the
filling of the objective), so many of them cannot be checked (the "not tested"
rows of [`README.md`](README.md)). Theory and simulation papers state every
input, so they test the physics itself. This page is the method (issue #151);
each paper has its own issue, and its entry in
[`references.json`](references.json) under `theory` says where it stands.

## The method, the same for every entry

1. **Set up the paper's case exactly as stated.** Write it as a levtrap setup
   in `digitised/<entry>/case.json`, with a source for every input (page,
   equation, table or figure) in its `provenance`, each marked `stated`,
   `inferred` or `assumed`, as the verified experiments are.
2. **Read the paper's numbers.** Take them from tables where possible. Read
   figures with a digitiser (WebPlotDigitizer) and keep the points, one CSV per
   curve, in the same folder ([`digitised/README.md`](digitised/README.md)).
3. **Set the tolerance before computing**, from how precisely the source can be
   read: a few % for a figure, the printed digits for a table. Write it in
   `case.json` beside the curve. Never widen it to make levtrap pass.
4. **Compute with levtrap.** Run
   `python examples/validation/run.py <entry>`. It solves the case at every
   digitised point and compares. Then run it with `--record`, which writes
   `pass` or `fail` into `references.json`, and regenerate the table with
   `python3 -m levtrap.validation`. An entry whose printed numbers are also
   checked by a test names both in `script` (a list, the test first); there
   `--record` writes `digitised_status`, the curves' own result, and the
   entry's `status` sums up both methods and is written by hand, as its `why`
   is.
5. **On a mismatch, open an issue** and find out which side is wrong. Papers can
   be wrong too: a factor of 4 in P_sca was found this way (#139).
6. **For the most important entries, check blind.** A second session
   reproduces the paper's numbers without seeing levtrap's, then compares.

## Where each entry stands

| Entry | Issue | Status |
|---|---|---|
| Mie scattering: MIEV0 and BHMIE test values | #145 | agrees ([`test_mie_published.py`](../../tests/test_mie_published.py)) |
| Analytic limits: dipole force, Mathieu edges, gas damping | #146 | agrees ([`test_analytic_limits.py`](../../tests/test_analytic_limits.py)) |
| Focused-beam forces: Maia Neto and Nussenzveig, Mazolli et al. | #147 | partly agrees ([`test_theory_papers.py`](../../tests/test_theory_papers.py), [`maia_neto_2000.py`](../../examples/validation/maia_neto_2000.py); [`digitised/maia_neto_mazolli`](digitised/maia_neto_mazolli/case.json)): Maia Neto and Nussenzveig agrees both ways: the paper's own expansion and Q_m (0.0883 and 0.0861 against 0.088 and 0.086), and all six digitised curves (Figs. 1-3 within 0.9-3.3 %). Mazolli et al. not read |
| Mie-resonant particles in a tweezer: Lepeshov et al. 2023 | #148 | partly agrees ([`test_theory_papers.py`](../../tests/test_theory_papers.py), [`lepeshov_2023.py`](../../examples/validation/lepeshov_2023.py); [`digitised/lepeshov2023`](digitised/lepeshov2023/case.json)): the dark-focus window and eta_z for silica agree; the fringe trap is lost along y from 273 nm; eta_z for silicon disagrees (an independent two-dipole model gives levtrap's 0.350, not 0.41). Digitised: 2 of 20 curves agree (silica's eta_z, Fig. 4 and printed); Si's sigma_sca agrees at 8 of 9 points; Fig. 3's depths, frequencies and recoil disagree, and its Si and SiO2 curves are not on one footing (their Omega^2 ratio is 3.3-3.6x a two-dipole estimate's, which levtrap gives) |
| Recoil beyond the dipole: Maurer et al. | #149 | partly agrees ([`test_theory_papers.py`](../../tests/test_theory_papers.py), [`maurer_2022.py`](../../examples/validation/maurer_2022.py); [`digitised/maurer2022`](digitised/maurer2022/case.json)): 47 of Fig. 4's 60 detection efficiencies and the recoil's extrema. Digitised: 49 of 64 curves agree, Lambda at every NA for a single beam and for both standing waves (Fig. 9 since #232 fixed the normalisation of a coherent group of beams); Fig. 2(b)'s waist (the paper's own definition, #234) and the efficiencies at R/lambda0 = 2.24 miss |
| Cavity cooling by coherent scattering: Gonzalez-Ballestero et al. 2019 | #150 | partly agrees ([`test_theory_papers.py`](../../tests/test_theory_papers.py), [`gonzalez_ballestero_2019.py`](../../examples/validation/gonzalez_ballestero_2019.py); [`digitised/gonzalez_ballestero2019`](digitised/gonzalez_ballestero2019/case.json)): gas damping and recoil from the paper's inputs agree. Digitised, the whole case solved by levtrap: 2 of 28 curves agree (gas damping, dispersive shift); the paper's fitted elliptical paraxial tweezer cannot be set up in levtrap, so the frequencies, couplings and cooling part, and its Fig. 3(a) displacements disagree with its own Appendix A, which levtrap matches |
| The Innsbruck nanoparticle-ion Paul trap: Gupta et al. 2026 | #271 | agrees ([`test_theory_papers.py`](../../tests/test_theory_papers.py)): the axial frequency, 1.063 kHz against the printed 1.06, and the radial ones against an independent Floquet integration of the Mathieu equation (1329.6 and 1215.7 Hz). levtrap's exact Floquet solution differs from the paper's approximation (its Eq. 11, 1384.7 and 1269.6 Hz) by 4 % at q = 0.57 |
| Gas damping in H₂: Dania et al. 2024 | #271 | agrees ([`test_theory_papers.py`](../../tests/test_theory_papers.py)): 111 Hz/mbar against the paper's theory, 107(10); the measured 900(200) is the paper's question |

#147-#150 are each checked two ways. `tests/test_theory_papers.py` compares
numbers the papers print in their text, tables and figure labels, each at
half a unit in its last printed digit; the README's Validation page lists
every comparison and what levtrap gives where it misses. Their figure curves
are digitised in [`digitised/`](digitised/README.md) and compared by
`run.py`; the entry's `digitised_status` is that comparison's result, and its
`why` gives both. What is still to read is each entry's `needed`.

## What `run.py` can compare

Each curve in `case.json` names a `quantity`, a `sweep` and its CSV:

- `sweep` is a dotted path into the setup (`particle.radius`,
  `trap.fields.0.power`, `trap.fields.1.detuning`). Each digitised x is set
  there (times `x_scale`, to SI) and the case is solved again. The quantity is
  any name that `levtrap.validation.quantity` reads, such as
  `frequency.x`, `stiffness.z`, `depth.K`, `recoil_heating.x`,
  `recoil_ratio.x`, `cavity.coupling.x` or `cavity.cooling_rate.x`.
- `sweep` set to `"position"` compares a force against the offset from the
  focus (`force.z`, `force.x`). The case is solved once, and the force is
  read along the trap's own axis through the equilibrium.
- A quantity read from the fields themselves rather than from a solved
  result (`levtrap.validation.setup_quantity`, #147): `force_on_axis.z`
  with `sweep` `"position"` is the force with the sphere centred at each x on
  the beam axis, the focus at 0, evaluated there (no interpolation, no box);
  `force_on_axis.z@<q>` is the same at a fixed q [m] while another input is
  swept; `max_backward_force.z` is `-min_q F_z` along the axis; and
  `axial_stiffness.z` is `-dF_z/dq` at the stable zero of the force on the
  axis. They need no 3D equilibrium search, so they also work for spheres of
  a few microns, whose search takes gigabytes.
- `sweep` set to `"collection_NA"` reads a `pattern.` quantity that is a list
  over the pattern's NA ladder (0.05, 0.10, ...), such as
  `pattern.information_efficiency.backward.z`, at each digitised NA, from one
  solve with the radiation pattern. An NA off the ladder is not read (never
  interpolated).
- `sweep` set to `"none"` is one solve, for a number printed in the text
  (`pattern.at_trap_NA.backward.information.z`, `cross_section.sca`, ...).
- A curve's `set` (dotted path -> value, e.g. `{"particle.radius": 1.42e-6}`)
  is applied to the case before its sweep, for that curve only, so one case
  holds curves of several radii, materials, NAs, phases, powers or
  detunings, or the two beams of a standing wave (#147-#150).
- `"at": "focus"` holds the particle at the beams' common focus instead of
  at its equilibrium (`levtrap.validation.at_focus`; no trap is searched):
  `recoil_localization.<axis>` (Lambda_u = T_uu / hbar),
  `detection_efficiency.<backward|forward>.<axis>` (the information pattern's
  fraction in a cone of the curve's `collection_NA` about -z or +z) and
  `focus.waist_encircled` (the focal-plane circle passing 1 - e^-2 of the
  power) are read this way (#149).
- `sweep_angle: [a, b]` makes the swept path a unit vector at angle x from
  axis a toward axis b, e.g. a cavity axis `[sin Theta, cos Theta, 0]` with
  `["y", "x"]`.
- `cavity.photons` and `cavity.dispersive_shift` read the cavity block's own
  numbers; `cavity_shift.<axis>` is how far the cavity moves the equilibrium
  (the case solved with it minus without it, #150).

A quantity that `run.py` cannot read yet needs a small addition to
`levtrap.validation.quantity` first. Note the addition in the entry's
`levtrap_model`.
