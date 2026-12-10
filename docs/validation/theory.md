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
   `python3 -m levtrap.validation`.
5. **On a mismatch, open an issue** and find out which side is wrong. Papers can
   be wrong too: a factor of 4 in P_sca was found this way (#139).
6. **For the most important entries, check blind.** A second session
   reproduces the paper's numbers without seeing levtrap's, then compares.

## Where each entry stands

| Entry | Issue | Status |
|---|---|---|
| Mie scattering: MIEV0 and BHMIE test values | #145 | agrees ([`test_mie_published.py`](../../tests/test_mie_published.py)) |
| Analytic limits: dipole force, Mathieu edges, gas damping | #146 | agrees ([`test_analytic_limits.py`](../../tests/test_analytic_limits.py)) |
| Focused-beam forces: Maia Neto and Nussenzveig, Mazolli et al. | #147 | not read |
| Mie-resonant particles in a tweezer: Lepeshov et al. 2023 | #148 | not read |
| Recoil beyond the dipole: Maurer et al. | #149 | disagrees in part: 28 of 64 curves agree; Lambda agrees at NA 0.5 and 0.75, is about 5 % low at NA 0.1 (levtrap's overfilled low-NA beam is not converged in Nmax) and 3 % high at NA 0.25; Fig. 2(b)'s waist disagrees ([`references.json`](references.json)) |
| Cavity cooling by coherent scattering: Gonzalez-Ballestero et al. 2019 | #150 | not read |

"Not read" means that no input and no figure has been read yet: the session
that set up this method could not reach arXiv or the publishers. Each entry
lists what is still to be read (`needed`) and which levtrap model it tests
(`levtrap_model`). `run.py` prints both until the entry's `case.json` exists,
and it never fills an input itself.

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

- `set` (dotted path -> value) is applied to the case before the sweep: the
  curve's own NA, or the two beams of a standing wave.
- `"at": "focus"` holds the particle at the beams' common focus instead of
  at its equilibrium (`levtrap.validation.at_focus`; no trap is searched):
  `recoil_localization.<axis>` (Lambda_u = T_uu / hbar),
  `detection_efficiency.<backward|forward>.<axis>` (the information pattern's
  fraction in a cone of the curve's `collection_NA` about -z or +z) and
  `focus.waist_encircled` (the focal-plane circle passing 1 - e^-2 of the
  power) are read this way (#149).

A quantity that `run.py` cannot read yet, such as an information radiation
pattern for #149, needs a small addition to
`levtrap.validation.quantity` first. Note the addition in the entry's
`levtrap_model`.
