# levtrap

**Optical and Paul traps for levitated particles, in your browser.**
levtrap computes the trap frequencies, depth, heating rates and detection
efficiency of a levitated sphere in optical, Paul and hybrid traps, in vacuum,
gas or liquid. It is aimed at levitated optomechanics.

* **Your lab's numbers, as you measure them.** Wavelength in nm, power in mW,
  NA, pressure in mbar, the particle's material or its measured n and k (or a
  page of the refractiveindex.info database). The answers come back in Hz, K
  and pN/nm: nothing to convert to and from the dimensionless units the
  Optical Tweezers Toolbox works in.
* **More than the force.** Where the particle sits and how stiffly; the
  photon-recoil heating and how much position information the scattered light
  carries (the detection efficiency into your objective); gas damping; the
  particle's own temperature; and how far each number moves when an uncertain
  input does.

**What makes it different:**

* **You type your lab's numbers:** mW, NA, nm, mbar, the radius and the
  material. No dimensionless beam and particle parameters to work out
  first, as the Optical Tweezers Toolbox needs.
* **It gives more than forces:** photon-recoil heating, the recoil ratio
  Γ/Ω, detection and collection efficiency, the particle's own
  temperature, and how sure each number is.
* **It shows how it is checked:** every claim on the Validation page links
  the test behind it, and the disagreements stay visible.

The physics is a Python/NumPy port of a subset of the
[Optical Tweezers Toolbox v1](https://github.com/ilent2/ott) (OTT): the Mie
T-matrix, point-matched focused Gaussian, LG and HG beams, and the
closed-form force/torque expressions. The same package runs in the browser
through [Pyodide](https://pyodide.org) and locally for research scripts.

**Open it:** <https://macroscopicquantumoptics.github.io/levtrap/>. It runs
in your browser; nothing to install.

**Tutorials, the place to start:** the dark trap of arXiv:2607.09896 and
cavity cooling after Delić et al. (2020).

* In the app: click **Tutorials** at the top right, or pick one at the top of
  the **Start from a trap** window. The app walks you through it,
  click by click.
* Written, with a Python script that prints the same numbers:
  [`docs/tutorials/`](docs/tutorials/README.md).

![levtrap: an optical tweezer holding a silica sphere of radius 100 nm, with its trap frequencies, depth and verdict](https://raw.githubusercontent.com/macroscopicquantumoptics/levtrap/main/docs/screenshot.png)

## How to cite

levtrap is made by Hoàng Nguyễn and Kelvin Ho (Macroscopic Quantum Optics,
Aalto University). If you use it in your work, please cite it, with the
version you used:

```bibtex
@software{levtrap,
  author       = {Nguyễn, Hoàng and Ho, Kelvin},
  title        = {levtrap},
  year         = {2026},
  version      = {0.1.0},
  url          = {https://macroscopicquantumoptics.github.io/levtrap/},
  organization = {Macroscopic Quantum Optics, Aalto University},
  note         = {Source: https://github.com/macroscopicquantumoptics/levtrap}
}
```

Please cite the Optical Tweezers Toolbox as well; levtrap's optical forces
are a port of it:

```bibtex
@article{nieminen2007ott,
  author  = {Nieminen, Timo A. and Loke, Vincent L. Y. and Stilgoe, Alexander B.
             and Kn{\"o}ner, Gregor and Bra{\'n}czyk, Agata M.
             and Heckenberg, Norman R. and Rubinsztein-Dunlop, Halina},
  title   = {Optical tweezers computational toolbox},
  journal = {Journal of Optics A: Pure and Applied Optics},
  volume  = {9},
  number  = {8},
  pages   = {S196--S203},
  year    = {2007},
  doi     = {10.1088/1464-4258/9/8/S12}
}
```

The same information is in [`CITATION.cff`](https://github.com/macroscopicquantumoptics/levtrap/blob/main/CITATION.cff), which GitHub's
"Cite this repository" button (on the repository page) reads. The names are
in UTF-8: use biblatex, or a BibTeX set up for UTF-8. Each GitHub release
will get its own DOI from Zenodo (`.zenodo.json`, docs/RELEASING.md); there
is none yet.

## What it does

* **Optical, Paul and hybrid traps on one screen:** up to twelve fields: beams
  (direction, focus, mode, polarisation, interference), linear and ring Paul
  traps, gravity. Every number explains itself, in a plain sentence first
  and then its formula; each preset carries a badge for what its numbers
  are checked against (the details in Help → Validation) and lists a few
  one-click things to try, and Play shows the particle's motion, on a phone
  too; plots of the forces, potential, sweeps, radiation pattern and heating,
  and a Paul trap's Mathieu stability map; setups saved as files or shared as
  links. Pin a setup to compare with: while you edit, each number says how it
  changed from the pinned one ("×0.470" for a frequency, "+12 nm" for a
  position, whether the verdict changed).
* **Particles:** SiO₂, Si, five transition-metal dichalcogenides (WS₂, MoS₂,
  WSe₂, MoTe₂, MoSe₂), diamond, polystyrene, Si₃N₄ and gallium phosphide
  (GaP), or any n, k and density: typed, a measurement pasted or opened as a
  file, or a page of the refractiveindex.info database, searched in the app
  and interpolated at each beam's wavelength. Each value comes with its source
  (`src/levtrap/materials.py`, `particle.nk_source`).
  In a beam, a particle with a radius up to about twice the wavelength is checked
  (size parameter ka = 2πa/λ up to 12, λ in the medium); a larger one is
  computed with a warning, and one past ka = 40 (a 6.8 µm radius at 1064 nm)
  is refused, as its solve would take minutes. A Paul trap alone holds any
  size.
* **Cavity cooling by coherent scattering:** a cavity across the tweezer,
  driven by the light the particle scatters into it: the coupling of each
  motion to the cavity, the cooling rate, the occupation it reaches against
  the gas and the recoil, the photons in the cavity, and the trap frequency
  with the cavity's spring taken at the motion's own frequency, which also
  decides whether the trap holds (dipole model; `src/levtrap/fields/cavity.py`).
* **A real lens:** a beam can be focused by the ray-traced Thorlabs
  354330-C asphere (prescription from the Thorlabs Zemax file), tilted and
  decentred: the focus shift, clipping loss and trap-axis tilt follow.
* **Paper reproduction:** figures of arXiv:2607.09896 (dark trapping of
  WS₂): see [`docs/paper/`](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/paper/README.md). Its two-beam dark trap was
  also run in OTT itself (MATLAB): levtrap's beam and forces agree with OTT's
  to about 1e-14 (`tests/test_ott_dark_trap.py`).

## Validation

**[How levtrap is checked](https://macroscopicquantumoptics.github.io/levtrap/validation/)**
is one page with every check, each claim with the test that runs it (Help →
Validation in the app; the same as markdown in
[`docs/validation/README.md`](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/validation/README.md)).

* **Against other codes:** OTT's own test values, OTT itself run in MATLAB,
  Bohren and Huffman's BHMIE, a Richards-Wolf focus, Thorlabs' Zemax file
  for the real lens, and SciPy's special functions.
* **Against closed-form theory:** energy conservation, the dipole limit and
  its radiation pattern, scattering per multipole, photon recoil, gas
  damping, equipartition, Paul and hybrid traps, stability with a curl and
  cavity cooling.
* **Reproducing a paper:** the dark trap of arXiv:2607.09896, figure by
  figure ([`docs/paper/`](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/paper/README.md)).
* **Published experiments:** trap frequencies and rates from papers,
  compared with levtrap (references in `docs/validation/references.json`,
  checked by `tests/test_literature.py`).

## Licence

levtrap is a derivative work of the Optical Tweezers Toolbox v1 and is
distributed under the same licence: **CC BY-NC 4.0, non-commercial use
only** ([LICENSE.md](https://github.com/macroscopicquantumoptics/levtrap/blob/main/LICENSE.md)). Details and the OTT citation are in
[Credits and licence](#credits-and-licence).

# For developers

## levtrap 2

The screen is `app/` (design in [`app/DESIGN.md`](https://github.com/macroscopicquantumoptics/levtrap/blob/main/app/DESIGN.md)), served at
the site's root; the engine's entry point is `levtrap.solve.solve(setup)`
(architecture in [`docs/ARCHITECTURE.md`](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/ARCHITECTURE.md), work in
[issue #6](https://github.com/macroscopicquantumoptics/levtrap/issues/6)).
The old site (`web/`) is retired; what it did and where that went is in
[`docs/PARITY.md`](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/PARITY.md). Its addresses (`/next/`, `/classic/`,
`lens.html`) lead to the app. The website is deployed by the Pages workflow
(see [CI and the website](#ci-and-the-website)).

## Quick start — web

Open the website and pick a trap. The first visit downloads about 8.5 MB
(Pyodide's Python 5.4 MB, NumPy 2.8 MB, micropip 0.1 MB, levtrap 0.13 MB;
the engine needs no SciPy, which would add 16 MB, #112). The screen counts
the megabytes as they arrive ("Engine: 4 of 8.5 MB loaded, saved for later
visits" at the bottom, and "Loading 4 of 8.5 MB" beside the results while an
edit waits for the engine). A file the server compresses on the way, or
sends without its size, leaves the total out until it is complete ("Engine:
3.4 MB loaded"). Later visits use the browser cache. A preset shows its
recorded numbers at once, so the wait comes with the first edit. Your own
setup is kept in the browser with its last result, so a reload shows that
result at once, marked "Saved result", while the engine computes it again;
a result from another version of the site is not shown.

To run the screen locally from a clean clone, with the engine as native
Python (fast, no Pyodide):

```bash
git clone https://github.com/macroscopicquantumoptics/levtrap && cd levtrap
pip install -e .
python scripts/devserver.py            # the engine on :8000
```

```bash
cd app && npm ci && npm run dev        # open http://localhost:3000/?backend=local
```

Without `?backend=local` the page runs the engine in the browser (Pyodide);
for that, build the wheel and stage it with `npm run wheel` first (then
start or restart `npm run dev`: the page learns the wheel's build when it
starts). Checks:
`npm run typecheck`, `npm run lint`, `npm test` (unit tests; some call the
Python engine) and `npm run test:e2e` (builds, then drives a browser).

## Quick start — Python

The Python docs, with the API reference, every key of the setup and notebooks
that open in Colab, are at
[macroscopicquantumoptics.github.io/levtrap/docs](https://macroscopicquantumoptics.github.io/levtrap/docs/)
(built from `pydocs/` and `examples/notebooks/` by `mkdocs build`).

Each release is published on PyPI (the first with the release workflow
of #120 onwards):

```bash
pip install levtrap
```

Or install it from GitHub, at a commit (File → Copy as Python on the
website gives the commit the page runs, so the code gives the same
numbers), a release tag or `main`:

```bash
pip install "git+https://github.com/macroscopicquantumoptics/levtrap@<commit>"
```

To work on it, from a clone:

```bash
pip install -e ".[test]"   # numpy (the engine), pytest and scipy (tests)
pytest -q                  # ~280 tests, ~2 min
```

```python
from levtrap.solve import solve

setup = {
    "version": 1,
    "particle": {"radius": 100e-9, "n": 1.45, "k": 0.0, "density": 2200},
    "trap": {"fields": [{"kind": "beam", "wavelength": 1064e-9, "power": 0.2,
                         "focus": {"NA": 0.9}, "polarisation": "x"}]},
}
r = solve(setup)                               # SI in, SI out
print(r["stable"], r["equilibrium"], [m["frequency"] for m in r["modes"]], r["depth"]["kT"])

# how sure is each number: each uncertain input moved alone (#159)
r = solve(setup, spread=True)                  # radius ±5 %, density ±3 %, n ±0.01, power ±10 %
for key, row in r["spread"]["outputs"].items():
    print(key, row["low"], row["high"], [b["input"] for b in row["by"]][:2])
```

The setup is described by a JSON Schema,
[`docs/setup.schema.json`](docs/setup.schema.json) (served beside the site as
`setup.schema.json`), for validating setups in other tools and autocompleting
them in an editor; `levtrap.setup.parse` stays the authority.

The setup file is described in `docs/ARCHITECTURE.md` §4 and checked by
`levtrap.setup`. The screen sends the same setup to `levtrap.solve.solve_json`
(in a Pyodide worker, or to `scripts/devserver.py`); File → Copy as Python
gives the code for the setup on screen. The Sweep tab's *Copy as Python*
gives a script for the sweep set up there: the loop over its values, whether
each is stable, the plotted quantity, and a CSV of them. Edit its `values`,
or loop over a second input around it, for questions such as the largest
sphere a trap holds at two wavelengths.

### Versions

Every build names the code it came from: `0.1.0+c48e3c4` is version 0.1.0
at commit `c48e3c4`. Help → About shows it, the results' CSV starts with
it, the JSON has it in `result.engine` with the time in `result.computed`,
and File → Report a problem puts it in the issue. How it is made, and how
a release is tagged: [`docs/RELEASING.md`](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/RELEASING.md).

Lower-level, OTT-style:

```python
import numpy as np
from levtrap.bsc import BscPmGauss
from levtrap.tmatrix import TmatrixMie
from levtrap.force import forcetorque
from levtrap.traps import axial_equilibrium

beam = BscPmGauss("lg", (0, 0), NA=0.9, index_medium=1.0, wavelength0=1064e-9,
                  polarisation=(1, 0), power=1.0)
T = TmatrixMie(100e-9, index_medium=1.0, index_particle=1.45, wavelength0=1064e-9)
z_eq, kz = axial_equilibrium(T, beam)             # metres, (n P / c) per metre
f, torque, spin = forcetorque(beam, T, position=np.array([[0, 0, z_eq]]).T)
```

### Units

Public functions in `levtrap.solve` (the one entry point: Setup in, Result out),
`levtrap.api` and `levtrap.derived` take and return
SI units. Internally the code uses OTT conventions:

* Lengths are in metres; `k_medium = 2π n_medium / λ₀`.
* `forcetorque` returns the dimensionless efficiency **Q**, in units of
  `n_medium P / c`, so **F = Q · n_medium · P / c**. Here P is the beam power
  `Σ(|a|²+|b|²)`, normalised to 1 W or scaled to watts.
* A beam with OTT power `P_ott` and field `E` has intensity
  `I = (P / P_ott) · 4k²|E|²`. This is checked against Mie theory in
  `tests/test_analytic.py`.

## Repository layout

```
src/levtrap/   special.py vswf.py translate.py bsc.py tmatrix.py force.py
               traps.py derived.py dipole.py materials.py lens.py mirror.py
               setup.py solve.py beams.py particle.py focusing.py optics.py
               fields/ solver.py rates.py pattern.py spectrum.py api.py
tests/         ported OTT tests + analytic checks (pytest)
app/           the screen: Next static export, React, TypeScript, three.js.
               src/engine (typed engine client, Pyodide worker, setup
               validation), src/screen (the one screen), tests/e2e
               (Playwright), DESIGN.md
scripts/       devserver.py (the native engine for ?backend=local), pyodide_check.mjs (CI)
ci/workflows/  test.yml, app.yml, pages.yml — a copy of .github/workflows/
examples/      paper_2607_09896.py
docs/paper/    reproduced figures and notes
```

### CI and the website

GitHub only accepts workflow files that are pushed with the `workflow`
permission. A session without it changes `ci/workflows/` only; someone with
the permission then copies the files over:

```bash
cp ci/workflows/*.yml .github/workflows/
```

In **Settings → Pages**, **Source** is **GitHub Actions**. `pages.yml` runs
on every push to `main`: it runs the tests, builds the wheel, checks it in
Pyodide (OTT benchmark), stages the wheel with its build string
(`npm run wheel`), builds `app/` for the site's root with the
redirects of the old addresses (`/next/`, `/classic/`, `lens.html`;
`app/scripts/redirects.ts`), checks it in a headless browser with the
engine in Pyodide, and deploys it.
`app.yml` checks `app/` on every push and pull request.

## Adding a feature

A new kind of field (a trap, a force) or a new number goes through the
same five places:

1. **Physics first, in Python.** Add a field in `src/levtrap/fields/` (a
   class with `force(r)` and `model()`, like `GravityField` or
   `PaulField`) or a module beside the others. Use only NumPy and the
   standard library, so it keeps working in Pyodide (SciPy would add 16 MB
   to the first visit; `levtrap._numeric` has Bessel functions, a sparse
   matrix, a root finder and Mathieu values). If you port OTT code,
   cite the OTT file in the docstring and add a `# OTT:` comment wherever you
   follow a quirk of the original.
2. **The setup and the result.** Add the field's keys to `levtrap.setup`
   (validated, defaults filled, unknown keys kept) and build it in
   `levtrap.solve`; put new numbers in the Result in SI units. Describe both
   in `docs/ARCHITECTURE.md` §4 and §6.
3. **Test it.** Add a pytest in `tests/` with a reference: an OTT test value,
   an analytic result, a limit it must reduce to, or an independent
   implementation. Don't invent reference numbers.
4. **The screen.** Mirror the setup keys in `app/src/engine/types.ts` and
   `validate.ts` (its test compares with `levtrap.setup.parse` case by case);
   add an inspector in `app/src/screen/Inspector.tsx`, a part in `model.ts`,
   a drawable in `scene3d/parts.tsx`, and an entry in the Add field menu.
   A new number gets a row under More and an explanation with its formula in
   `explain.ts` and `formulas.ts` (the formula test typesets it).
5. **Check it.** `pytest -q`; in `app/`, `npm run typecheck`, `npm run lint`,
   `npm test` and `npm run test:e2e`. CI then runs them again, and the
   Pyodide checks.

## Credits and licence

levtrap is a derivative work of the **Optical Tweezers Toolbox v1**,
© 2007–2018 The University of Queensland, and is distributed under the same
licence: **CC BY-NC 4.0, non-commercial use only** (see
[LICENSE.md](https://github.com/macroscopicquantumoptics/levtrap/blob/main/LICENSE.md)). Please cite:

> T. A. Nieminen, V. L. Y. Loke, A. B. Stilgoe, G. Knöner, A. M. Brańczyk,
> N. R. Heckenberg and H. Rubinsztein-Dunlop, "Optical tweezers
> computational toolbox", *J. Opt. A* **9**, S196–S203 (2007).

and levtrap itself (see [How to cite](#how-to-cite)).
