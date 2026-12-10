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
| Mie-resonant particles in a tweezer: Lepeshov et al. 2023 | #148 | disagrees: read and run; the SiO2 detection efficiency of Fig. 4 and its printed 0.42 agree, Si's scattering cross section (Fig. S4) agrees at 8 of 9 points; the trap depths, frequencies and recoil rates of Fig. 3 and Si's detection efficiency do not ([`digitised/lepeshov2023`](digitised/lepeshov2023/case.json)) |
| Recoil beyond the dipole: Maurer et al. | #149 | not read |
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

- `sweep` set to `"collection_NA"` reads a `pattern.` quantity that is a list
  over the pattern's NA ladder (0.05, 0.10, ...), such as
  `pattern.information_efficiency.backward.z`, at each digitised NA, from one
  solve with the radiation pattern. An NA off the ladder is not read (never
  interpolated).
- `sweep` set to `"none"` is one solve, for a number printed in the text
  (`pattern.at_trap_NA.backward.information.z`, `cross_section.sca`, ...).
- A curve's `set` (dotted path -> value) is applied to the case before its
  sweep, so one case holds curves of several materials or phases (#148).

A quantity that `run.py` cannot read yet needs a small addition to
`levtrap.validation.quantity` first. Note the addition in the entry's
`levtrap_model`.
