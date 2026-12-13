# levtrap 2 — architecture

Status: draft, 2026-11-09. Supersedes `PLAN.md` §6 (web UI) and extends §2 (scope).
`PLAN.md` stays as the record of the OTT port.

## 1. What it is for

A trap simulator an experimentalist can use without a tutorial and a theorist
can trust. Pick a trap, pick a particle, read the numbers.

Three goals, in priority order when they conflict:

1. **Correct.** Every number is traceable to a model, a formula and a test.
2. **Obvious.** One screen. The trap is drawn; you click the thing you want to
   change. No panel hunting.
3. **Broad.** Optical, Paul and hybrid traps share one particle, one
   environment and one set of outputs.

Audience: levitated-optomechanics labs (optical tweezers in vacuum, Paul
traps, hybrid traps). First users know the physics but not the T-matrix
method.

## 2. Vocabulary

| Term | Meaning | Avoid |
|---|---|---|
| **Setup** | Everything needed to compute: particle, trap, environment. Saved as a setup file. | scene, config, request |
| **Particle** | A homogeneous sphere: radius, material (n, k, density), charge. | bead, object |
| **Trap** | A list of **fields** acting on the particle. | potential |
| **Field** | One source of force: a beam, a Paul trap, gravity, a cavity. | component |
| **Beam** | A focused laser beam with a direction, a focus position and a focusing optic. | laser |
| **Environment** | Gas species, pressure, temperature. | bath |
| **Result** | What the engine returns for a setup: equilibrium, frequencies, depth, rates, each with its model and validity. | output |
| **Model** | The approximation behind a number (`mie`, `dipole`, `pseudopotential`, …). | method |
| **Preset** | A named setup with a literature citation. | example |

## 3. Layers

```
app/ (Next static export, React, three.js)     the screen
      │  Setup JSON  ▲ Result JSON
      ▼              │
engine client (TS)  ── Web Worker ──  Pyodide + levtrap wheel
                                         │
src/levtrap/setup.py     parse, validate, migrate a Setup
src/levtrap/solve.py     Setup -> Result; picks models, runs them (the one entry point)
src/levtrap/beams.py     a beam field as an OTT beam in its own frame; optics.py places it in the lab
src/levtrap/particle.py  the particle's n, k, density at a wavelength, and its T-matrix
src/levtrap/focusing.py  beams focused by a real optic (asphere, parabolic mirror)
src/levtrap/fields/      one module per field kind (optical, paul, gravity, cavity)
src/levtrap/rates.py     gas damping, recoil, heating
src/levtrap/spectrum.py  displacement spectrum, occupation, effective temperature (E4)
src/levtrap/pattern.py   scattered far field, collection efficiency
src/levtrap/{bsc,tmatrix,force,translate,…}.py   the OTT port (unchanged)
```

Rules:

* The engine knows nothing about the UI; the UI does no physics. The only
  contract is Setup in, Result out, both plain JSON, both SI.
* `src/levtrap` imports numpy and the standard library only. SciPy is a test
  dependency: `levtrap._numeric` has NumPy versions of the few SciPy routines
  the engine used (#112), and `tests/test_numeric.py` checks them against SciPy.
* One entry point: `solve.solve_json` (Setup JSON in, Result JSON out) is what
  the worker and `scripts/devserver.py` call (#122). `solve()` runs one
  function per step, each testable alone (`tests/test_solve_steps.py`):
  `read_setup` (parse, check, resolve the particle), `build_fields`,
  `locate_trap`, `optics_at`, `rates_at`, the dynamics, then
  `optional_blocks`; a Paul trap alone has its own path (`_solve_paul`).
  It builds beams with `beams.py` (`single_beam`, `beam_angle`), the particle's
  T-matrix with `particle.py`, and beams focused by a real optic with
  `focusing.py` (asphere, parabolic mirror). `api.py` keeps what the Pyodide
  check runs besides `solve` (`benchmark`, the field volume `field3d`) and the
  material table; the original engine's entry points (`prepare`, `lens_trap`,
  `lens_sweep`, `handle`, …) are retired.
* Static site, no server, ever.

A running solve cannot be interrupted: Python in a worker stops only with
`pyodide.setInterruptBuffer`, which needs cross-origin isolation, and GitHub
Pages does not give it. So the worker announces each solve as it starts it
(`"started"`), and when the solve it is running is no longer wanted
(superseded or cancelled) while a newer one has waited 5 s behind it, the
client terminates the worker and starts a fresh one
(`app/src/engine/transports.ts`, `RESTART_AFTER_MS`, #122). The screen shows
the engine loading again ("Restarting after a long solve") and the waiting
solves go to the new worker. A fresh engine starts in a few seconds from the
browser's cache; a solve of the presets takes one or two.

How the browser gets the engine. `npm run wheel` (`app/scripts/stage-wheel.mjs`)
copies the wheel to `public/wheels/<build>/levtrap-….whl`, where `<build>` is
the first 12 hex digits of the sha256 of the wheel's bytes, and writes
`public/wheels/manifest.json`: `{"wheel": "<build>/levtrap-….whl", "build": "<build>"}`.
The worker (`app/src/engine/worker.ts`) fetches the manifest and the wheel
with `cache: "no-cache"` and installs the wheel with micropip. GitHub Pages
caches every file for ten minutes; a new wheel has a new address, so a
browser never installs an old wheel under a new page (#96).
`app/next.config.ts` reads the manifest's `build` when the app is built and
bakes it in as `NEXT_PUBLIC_ENGINE_BUILD`. The worker reports the build it
installed; when the two differ (an old page, still cached, with the new
engine), the screen says so and offers a reload (`app/src/engine/build.ts`).
So stage the wheel before `npm run build`, and restart `npm run dev` after
staging a new one. With no wheel staged at build time, or with
`?backend=local`, there is nothing to compare and no notice.

The manifest also names the code the wheel was built from (#111):
`"version": "0.1.0+c48e3c4"` (the package version and the commit) and the
full `"commit"`, from git when the wheel is staged
(`app/scripts/version.ts`). The page bakes them in too, and shows the
version in Help, in the first line of every CSV export and in the JSON
export's `result.engine` (with `result.computed`, the time). "Copy as
Python" installs that commit. See [`RELEASING.md`](RELEASING.md).

While it loads, the worker counts the download (#112). It wraps `fetch`
before it imports Pyodide, so every file Pyodide or the worker downloads is
counted (`app/src/engine/download.ts`). The wrapper hands back the original
response untouched (so the browser can still reuse what it cached for it,
such as Chrome's compiled WebAssembly) and counts a copy of its body
(`Response.clone`) as it streams in; each file's size is its
Content-Length. The worker reports the megabytes arrived out of the sizes
known so far, and the screen shows "Engine: 4 of 8.5 MB loaded, saved for
later visits" (and "Loading 4 of 8.5 MB" beside the results). Nothing about
the packages' sizes is hard-coded: the total grows as Pyodide asks for each
file (the packages, `PACKAGES` in `protocol.ts`, are loaded in one
`loadPackage` call, so their sizes add up together). What is counted is the
bytes after the browser has decompressed them: a file the server compresses
on the way gives more than its Content-Length, and from then until it is
complete the total is left out ("Engine: 3.4 MB loaded"), as it is for a
file without a size. Files from the browser cache stream in quickly and are
counted the same way. The progress fraction keeps the furthest it has
reached, so it never goes back when a later file joins a stage's total.

## 4. Setup file (version 1)

```jsonc
{
  "version": 1,
  "particle": {"radius": 1e-7, "material": "SiO2",   // or n, k, density given
               "n": 1.45, "k": 0.0, "density": 2200, "charge": 0,  // charge in e
               "nk": [[1.0e-6, 1.46, 0.0], [1.1e-6, 1.44, 2e-6]],  // optional: a measured (or
                                                      //  refractiveindex.info) index, rows [wavelength m, n, k],
                                                      //  linear between rows at each beam's wavelength; overrides
                                                      //  the material's index, n or k given override it
               "nk_source": "our ellipsometry"},      // optional: where the table comes from (kept, shown)
  "environment": {"pressure": 1e-6,                   // Pa
                  "temperature": 300, "gas": "N2", "medium_index": 1.0,
                  // a liquid instead (#144): "water" (IAPWS 2008 viscosity, Kell density), "glycerol" (Cheng 2008,
                  // Volk & Kaehler 2018) or "other" with "viscosity" [Pa s]; "liquid_density" [kg/m^3] overrides the
                  // density that buoys the particle under gravity (1000 for "other"). Its index is the default medium_index.
                  "liquid": null, "viscosity": null, "liquid_density": null},
  "trap": {"fields": [
    {"kind": "beam", "wavelength": 1.064e-6, "power": 0.1,
     "focus": {"kind": "lens", "NA": 0.8},            // + optional "filling": the beam fills an aplanatic
                                                      //  objective's aperture (1/e^2 radius / aperture, #61);
                                                      //  + optional "mapping": "ott" (default, tan theta, as
                                                      //  OTT-based papers) or "sine" (textbook Gaussian, #64);
                                                      //  + optional "aberration" with "filling": Zernike terms
                                                      //  in waves rms over the pupil, {"spherical", "coma_x",
                                                      //  "coma_y", "astigmatism_0", "astigmatism_45"} (#83);
                                                      // or {"kind": "asphere", "lens": "354330-C",
                                                      //  "beam_diameter": 2.5e-3, "tilt_deg": [0, 0],
                                                      //  "decentre": [0, 0]} (E1); or {"kind": "parabolic_mirror",
                                                      //  "focal_length": 3e-3, "rim_radius": 9e-3, "hole_radius": 0,
                                                      //  "beam_diameter": 10e-3} (E3, levtrap.mirror)
     "mode": {"type": "lg", "indices": [0, 0]},
     "polarisation": "x",
     "direction": [0, 0, 1], "position": [0, 0, 0],   // propagation axis, focus point [m]
     "phase": 0.0, "coherent_with": null},            // id of another beam, or null
    {"kind": "paul", "geometry": "linear",            // "linear" | "ring"
     "axis": "z",                                     // lab axis of the trap's axis: "x" | "y" | "z" (default)
     "rf_voltage": 300, "rf_frequency": 5e3,          // V (amplitude), Hz
     "dc_voltage": 0, "endcap_voltage": 5,
     "r0": 1e-3, "z0": 2e-3,                          // m
     "rod_radius": null,                              // m, a linear trap's round rods: the radial factor
                                                      //  is then computed from them (levtrap.fields.rods)
     "geometry_factors": {"radial": 1.0, "axial": 0.3}},
    {"kind": "gravity", "g": [0, -9.81, 0]},
    {"kind": "cavity", "driven_by": "beam1",          // id of the beam whose scattered light drives it (#120)
     "direction": [1, 0, 0], "position": [0, 0, 0],   // the cavity's axis, a point on it [m]
     "length": 1.07e-2, "waist": 41.1e-6,             // m
     "finesse": 73000,                                // or "linewidth": κ/2π [Hz], one of the two
     "detuning": -315e3,                              // Hz, (ω_laser − ω_cavity)/2π: negative cools
     "phase": 1.5708}                                 // the mode is cos(k s + phase) along the axis:
                                                      //  π/2 (default) a node at "position", 0 an antinode
  ]}
}
```

* A setup file saved by any released version keeps opening in every later
  one. Migrations live in `setup.py`, one function per version step.
* Unknown keys are kept and reported, not dropped.
* Lab frame: z is the optical axis of the first beam, y is up. A Paul trap
  is centred at the origin; its axis (a linear trap's rods, a ring's
  normal) is z unless `axis` turns it to x or y (`src/levtrap/fields/paul.py`).
* A beam's `polarisation` and `phase` are in its own frame (#71,
  `src/levtrap/optics.py`): the beam is built along +z and turned the
  shortest way to its `direction`; one along −z is turned by π about x, so
  its y is the lab's −y and `"circular+"` on it turns the other way in the
  lab. `phase` multiplies the beam's coefficients by e^{iφ} about its own
  focus. Beams linked by `coherent_with` are rescaled together to the sum of
  their `power`s; the others keep their own.
* A cavity (#120, `src/levtrap/fields/cavity.py`) is driven by coherent
  scattering: the particle scatters its beam's light (the whole coherent
  group of that beam) into the cavity's standing-wave mode, of field
  E_c = √(2ħω/ε₀V) per photon, V = π w² L / 4, polarised as the beam's field
  at `position` across the cavity axis. In the dipole model the coupling is
  G(r) = −(Re α/4) E_c f(r) E*(r)·ε. The trap is searched without the
  cavity; its static force then moves the equilibrium, and its spring joins
  the modes at each motion's own frequency (#130, below). A trap has at most
  one cavity.
* Paul trap a and q follow Leibfried et al., RMP 75, 281 (2003) (see
  `src/levtrap/fields/paul.py` for the per-geometry formulas).
* Limits (#122). The particle's size parameter ka = 2π n_medium a / λ (a its
  radius, λ a beam's vacuum wavelength, the largest over the beams) sets the
  T-matrix order, ka + 3 ka^⅓ (OTT's `ka2nmax`), and with it how long a solve
  takes. levtrap is checked up to ka = 12 (`KA_TESTED`: the Mie coefficients
  against Bohren & Huffman's BHMIE up to ka = 12 in `tests/test_tmatrix_mie.py`;
  OTT's axial-equilibrium benchmark is at ka = 3π ≈ 9.4 in
  `tests/test_examples.py`); above it a solve warns. Above ka = 40 (`KA_MAX`)
  a setup is refused: `setup.parse` and the app's `validateSetup` both say so,
  so a typo or a shared link with a 10 µm sphere (ka ≈ 59 at 1064 nm) or a
  1 mm one (ka ≈ 5900) never reaches the engine. A trap has at most 12 fields
  (`MAX_FIELDS`). The limit comes from the time one solve of a single 0.8 NA
  beam at 1064 nm takes natively (one thread, on a busy 4-core machine);
  Pyodide in a browser is several times slower:

  | ka | 1 | 3 | 6 | 9.4 | 12 | 16 | 20 | 25 | 30 | 40 | 50 | 60 | 80 |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|---|
  | T-matrix order | 4 | 8 | 12 | 16 | 19 | 24 | 29 | 34 | 40 | 51 | 62 | 72 | 93 |
  | solve [s] | 2.5 | 2.6 | 2.3 | 3.4 | 4.6 | 4.5 | 8.9 | 9.9 | 14 | 16 | 22 | 35 | 75 |

## 5. Field interface

```python
class Field(Protocol):
    def force(self, r: np.ndarray) -> np.ndarray: ...        # (N,3) m -> (N,3) N, time-averaged
    def model(self) -> ModelInfo: ...                        # name, validity, warnings
```

`solve.py` sums the forces of all fields and, on the summed force:

* finds the equilibrium (3D Newton from a coarse scan, ±3 µm along each
  beam and ±1.5 µm across it); if that finds no stable trap, a wider search
  reaches as far as the optics: four Rayleigh ranges along each beam focused
  by a lens and three waists across it, plus the particle's radius
  (`solve.optics_reach`, #121), so a weak beam holding a sphere several
  Rayleigh ranges past its focus is found,
* takes the 3×3 stiffness matrix by central differences, diagonalises its
  symmetric part, and reports eigen-frequencies and eigen-axes,
* integrates the depth along each eigen-axis to the nearest barrier, and
  along the two diagonals between the axes of the two lowest, where a way out
  is often lower than along either (#121); a line whose barrier lies past its
  end, the potential still rising there, is doubled towards the optics' reach,
  and if it still is, the depth along it is a lower bound,
* checks the motion with the full matrix, curl included, and the gas
  damping (`dynamics`, #101).

`stable` is the static verdict: the symmetric part of K is positive. Optical
forces need not be conservative. The antisymmetric part (the curl) does not
change that verdict, but it can make the motion grow. The spin of circularly
polarised light, for example, gives K_xy = −K_yx = a: a displaced particle is
pushed round the beam axis. With k_x = k_y = k = m ω₀² one circular motion
grows at (a/k) ω₀/2 − γ/2, so in vacuum the particle spirals out (Svak et
al., Nat. Commun. 9, 5453 (2018)). With k_x ≠ k_y and no damping the motion
stays bounded while |a| < |k_x − k_y|/2. `levtrap.solver.dynamics` takes the
eigenvalues of [[0, I], [−K/m, −γ I]] and reports the largest growth rate per
mode. `damping_needed` is the smallest γ that holds every motion (exact for
damping the same on every axis: γ* = max |Im μ| / √(Re μ) over the
eigenvalues μ of K/m). `pressure_threshold` is the pressure whose gas damping
(`rates.gas_damping`, root-found in log p) reaches γ*. Below it the trap is
dynamically unstable. In the WS2 dark trap (circular +, 1e-6 mbar N₂) the
curl is 9 % of K: x and y grow at about 1e4 /s, and the gas holds the
particle only above about 65 mbar. With linear polarisation there is no curl.
Central differences give a small false curl (about 1e-5 of K for a tilted,
linearly polarised beam). So K is also taken at twice the step: the
difference estimates its error, and a curl within three times that error is
noise. It reads 0 and is dropped before the check. A real curl does not
change with the step.
The 3 % `nonconservative` note is a different matter: it says the depth and
frequencies, taken from the symmetric part, are approximate. A Paul trap
alone has no curl (its pseudopotential and gravity are conservative), so its
`dynamics` is `null`. With light the RF enters as its time-averaged
pseudopotential; the curl is the light's, and the RF's parametric
resonances stay the Floquet check of the `paul` block.

So any new trap type is one new `Field`; frequencies, depth and stability
come for free. Coherent beams are grouped into a single optical field before
the force is taken (interference matters); incoherent ones are separate
fields.

Models per field:

| Field | Model | Valid when | Source |
|---|---|---|---|
| beam | `mie` (T-matrix) | sphere, any size | OTT port |
| beam | `dipole` (overlay only) | radius ≪ λ | `dipole.py` |
| paul | `pseudopotential` | Mathieu \|q\| ≲ 0.4 | Mathieu equation |
| paul | `mathieu` (exact secular frequency) | inside first stability region (an axis with no RF: any a > 0) | Floquet exponent |
| gravity | exact | — | — |
| cavity | `coherent scattering (dipole)` | ka ≲ 0.5; linear response: the spring and the rates at the motion's own frequency; the depth without the cavity | `fields/cavity.py`; Delić et al., PRL 122, 123602 (2019) |

The cavity's static force holds its spring at zero frequency, which holds
only for a cavity much faster than the motion (κ ≫ Ω); levtrap's default
cavity (κ/2π = 192 kHz) is slower than a tweezer's motion. So
(`levtrap.solve.cavity_trap`, #130) the trap is searched with the other
fields, the cavity's static force moves the equilibrium (Newton steps), and
each mode's frequency solves m Ω² = k(Ω), its stiffness along its own axis
of K(Ω) = K − k(0) M + k(Ω) M: K the stiffness of every field's static force,
M = Re(c c^H)/ħ with c = ∂G − (Re α/4) E_c² ∂(f²) a*, and
k(Ω) = (Δ−Ω)/((Δ−Ω)² + κ²/4) + (Δ+Ω)/((Δ+Ω)² + κ²/4). The modes, the
verdict, the dynamics and the breakdown all hold that spring; a mode the
cavity's spring alone makes loose gets its own warning ("No stable trap: the
cavity's spring pushes the particle away along …"). The depth is taken with
the other fields. The `cavity` block's `frequency` is the mode's, and
`frequency_shift` it less the frequency with the static spring. It gives per
mode the coupling
ħg = x_zpf |∂G − (Re α/4) E_c² ∂(f²) a*|, the sideband rates
A∓ = g²κ/((Δ ± Ω)² + κ²/4), the cooling A− − A+ and the occupation
(Γ_heat + A+)/(A− − A+ + γ), Γ_heat the `rates` block's reheating.

## 6. Result (version 1)

```jsonc
{
  "version": 1,
  "stable": true,
  "equilibrium": [0, 0, 4.0e-7],
  "modes": [{"axis": [1,0,0], "frequency": 1.5e5, "stiffness": 1e-6, "depth": 3e-19,
             "depth_lower_bound": false}, …],   // the barrier is past the line's end, still rising (#121)
  "depth": {"J": 3e-19, "K": 2.2e4, "kT": 72,  // the lowest over the axes and two diagonals (#121)
            "lower_bound": false, "along": "between z and x", "axis": [0.71, 0, 0.71]},
  "optical": {"P_sca": …, "P_abs": …, "Qsca": …, "Qabs": …,
              "Qsca_multipoles": {"ED": …, "MD": …, "EQ": …, "MQ": …, "EO": …, "MO": …, "higher": …},  // plane wave (#80)
              "P_sca_multipoles": {"ED": …, …}},   // W: the beams' own split of P_sca at the equilibrium (#80)
  "paul": {"q": {...}, "a": {...}, "stable": true, "secular": {...}, "micromotion": [...]},
  "rates": {"gas_damping": …, "recoil_heating": [...], "reheating_phonons_per_s": [...],
            "modes": [{"recoil_scattered": …, "recoil_incident": …, "recoil_cross": …, …}],  // recoil split (#78, #95)
            "scattered_moments": {"mean": [...], "second": [[...]]}},  // <n>, <n n> of the Mie pattern (#78)
  "thermal": {"temperature": 1276, "bound": "lower",   // K: P_abs = gas conduction + radiation, alpha = eps = 1 (#160)
              "curve": [{"pressure": 1e-7, "temperature": …}, …],  // the same against pressure [Pa]
              "limit": {"temperature": 373, "what": "softens (glass transition)", "exceeds": true, …},
              "k_over_10": …},                     // when the material's k is an upper bound. In a gas only;
                                                   // in a liquid, liquid.heating.rise = P_abs / (4 pi R kappa)
  "light": {"intensity": 1.3e9, "peak": 1.0e11,    // W/m²: at the equilibrium; the most on the three lab planes (#139)
            "fraction": 0.013, "dark": true},       // intensity / peak; dark below 0.1. With light and an equilibrium
  "recoil_ratio": {"wavelength": 1.55e-6,          // Γ/Ω per mode, three ways (#139)
                   "modes": [{"name": "z", "paper": 0.026,  // ω P_sca/(5 m c² Ω²), P_sca as arXiv:2607.09896 (ED+MD+EQ+MQ, /4)
                              "physical": 0.10,      // the same formula with the full P_sca
                              "levtrap": 0.49}]},    // rates' recoil_heating / Ω: beyond the dipole
  "dynamics": {"growth_rate": [9.7e3, 9.7e3, -1.7e-4],  // 1/s per mode, with the curl and the gas damping (#101)
               "unstable": true,                        // some motion grows at this pressure
               "damping_needed": 1.95e4, "gas_damping": 3.3e-4,  // 1/s
               "pressure_threshold": 6.5e3,             // Pa: dynamically unstable below it; null if none
               "curl": {"xy": -3.1e-6, "xz": 0, "yz": 0},  // N/m: (K_ij − K_ji)/2 per block
               "curl_ratio": 0.095, "K": [[...]], "notes": [...]},  // null when not stable or a Paul trap alone
  "lenses": [{"field": 0, "focus_shift": [...], "clipping_loss": …, …,      // per beam through an asphere (E1)
              "rays": [...], "wavefront": {...}}],                         // with want "lens": traced rays, W map (#49)
  "mirrors": [{"field": 0, "reflected": 0.98, "rim_angle_deg": 112.6,     // per beam from a parabolic mirror (E3)
               "hole_angle_deg": 9.5, "deep": true, "clipping_loss": …, "Nmax": 25}],
  "cavity": {"field": 3, "driven_by": "beam1",       // with a cavity field (#120); null without an equilibrium
             "linewidth": 1.92e5, "finesse": 73000, "fsr": 1.4e10,  // Hz, κ/2π; Hz
             "mode_volume": 1.4e-11, "field_per_photon": 54.5,       // m³, V/m
             "detuning": -3.15e5, "dispersive_shift": 0,             // Hz
             "drive_field": 2.5e7, "drive": 3e-7, "photons": 1e-24,  // V/m; Hz, |G|/2πħ; at the equilibrium
             "modes": [{"name": "x", "axis": [1, 0, 0],
                        "coupling": 8.0e4,                          // Hz, g/2π
                        "anti_stokes": 3.3e5, "stokes": 1.3e4,      // 1/s, A− and A+
                        "cooling_rate": 3.2e5,                      // 1/s, A− − A+ (negative heats)
                        "occupation_min": 0.042, "occupation": 0.17,  // A+/(A− − A+); with the gas and the recoil
                        "frequency": 4.33e5, "frequency_shift": 6.6e4}, …]},  // Hz: the mode's; it less with the static spring
  "coherent": [{"fields": [0, 1],         // per coherent pair of beams (indices into trap.fields), if any (#79):
                "dark_split": 0.629,      //  the fraction of the pair's power in the second beam that darkens
                "residual": 0.0}],        //  the first beam's focus, and |E|² left there over the two intensities
                                          //  added (0: a null; levtrap.optics.dark_split)
  "pattern": {...,                        // on request: lab frame, every optical field (#76)
              "trap_NA": 0.8, "trap_axis": [0, 0, 1],   // the trapping lens's NA, the first beam's direction
              "trap_NA_fields": [0], "trap_NA_field": 0,  // beams going that way; the one whose NA it is (#97)
              "at_trap_NA": {"forward": {...}, "backward": {...}}},  // cones of trap_NA about ±trap_axis
  "field": {"centre": [...], "planes": {"xz": {"u": [...], "v": [...], "I": [[...]]}, "yz": …, "xy": …},
            "max": …},                    // on request: intensity [W/m²] on the lab planes (#48)
  "curves": {...},                        // on request: force cuts, potential, map
  "followed": {"start": [...], "jumped": false},  // with solve(..., start=r): the trap followed from r, or a jump (#50)
  "models": [{"quantity": "modes", "model": "mie", "validity": "ok", "notes": []}],
  "warnings": ["Paul q = 0.62: pseudopotential is inaccurate, using Mathieu"]
}
```

`curves` and `pattern` are computed only when asked for, so the headline
numbers stay fast.

The radiation pattern (#76) is computed for every optical field, in the lab
frame: a coherent group (beams in any direction, through any focus) scatters
its summed incident beam, the same one the force uses; fields that do not
interfere add their patterns, collected powers and position information, and
the fractions are those of the sums. "The trapping lens" is the lens the
first beam goes through, and `trap_axis` is the first beam's direction. Beams
going the same way as the first (the same direction, not merely the same
axis) share that lens, so it must be as wide as the widest of them: `trap_NA`
is the largest of their NAs, at most n_medium (#97; `levtrap.solve.trap_lens`).
`trap_NA_fields` lists those beams (indices into `trap.fields`) and
`trap_NA_field` the one whose NA it is. In the WS2 dark trap beam 1 has NA
0.30 and beam 2 NA 0.71, so the trapping lens has NA 0.71. Beams going
another way have lenses of their own. `at_trap_NA.backward` is a cone of that NA about
−`trap_axis` (looking back through the trapping lens), `forward` one about
+`trap_axis`. The collection and information curves (`collection`,
`information_efficiency`) are about the fixed lab directions ±z, ±x, ±y. A beam
focused by an asphere or a parabolic mirror has no pattern yet.

The recoil heating (#95) is the backaction of the position information in the
scattered light (Tebbenjohanns, Frimmer & Novotny, PRA 100, 043821 (2019)):
Γ_u = M_uu / (2 m ω Ω_u), with M_uu = ∮ |∂F/∂u|² dΩ the information of the
scattered far field F about the position along u (the `pattern` block's
`information_total`, summed over fields that do not interfere, each at its own
ω). Every solve computes M at the equilibrium (`levtrap.pattern.recoil_information`,
model `information`), without the pattern's sphere grid: seven scatterings and a
small exact quadrature. It splits exactly as ∂F/∂u = G_u − i k n_u F into the
scattered photons (k² P_sca ⟨n n⟩, the Mie pattern), the beam photons (|G_u|²,
what the sphere scatters from the incident field's gradient) and their cross
term (2 Re ∮ G_u*·(−i k n_u F) dΩ, the interference of the two kicks; it is
not tied to ⟨n⟩ and can appear across the beam): `recoil_scattered`,
`recoil_incident`, `recoil_cross`. A plane wave gives
the photon picture of `rates.recoil_heating` (the fallback, `mie-pattern`);
at a focus the beam photons weigh ⟨cos θ⟩² < 1 along the axis (Gouy), and
standing waves and dark foci follow the actual field. Absorbed photons are
not included: above 1 % of P_sca a note says so, above 10 % the recoil is
marked approximate.

## 7. The screen

One page, the Tabletop idea applied to a trap.

```
┌──────────────────────────────────────────────────────────────┐
│ [≡ file]            [undo · show · redo]              [?]    │
│                                                              │
│                                              ┌─ inspector ─┐ │
│        3D scene: the trap, drawn             │ shown only  │ │
│        beams, lens, electrodes, particle     │ when a      │ │
│        click a thing to select it            │ thing is    │ │
│                                              │ selected    │ │
│ [+ field]                                    └─────────────┘ │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ fx 152 kHz   fy 171 kHz   fz 48 kHz   depth 72 kT  ● stable│
│ └──────────────────────────────────────────────────────────┘ │
│ [Forces] [Potential] [Sweep] [Radiation] [Heating] [Spectrum]│
└──────────────────────────────────────────────────────────────┘
```

Rules for every UI issue:

* **Start from a preset, never from an empty form.** First load opens a
  working tweezer with numbers on screen.
* **At most six inputs visible per selected thing.** Everything else sits in
  one "Advanced" fold whose summary shows any non-default value.
* **The results strip is always visible** and always current. A stale value
  is dimmed while recomputing, never blank.
* **Every number explains itself**: click it for one plain sentence on what
  it means, then the formula, the model used and its validity. No separate
  glossary page.
* **Fields take units as typed** (`100 nm`, `0.1 W`, `1e-6 mbar`); the unit
  selector keeps the physical quantity.
* **Warnings are sentences in the results strip**, not banners: "No stable
  trap: the scattering force pushes the particle out along z."
* Plots are inline SVG, coloured from the theme tokens. Plotly is dropped.
* Undo/redo, autosave to localStorage, share link with the setup in the URL
  hash, light and dark. The autosave keeps the last result with the build
  that computed it, shown marked after a reload until the engine recomputes
  it, and dropped for another setup or build; a pinned setup to compare with
  is kept beside it (#120, `app/src/screen/autosave.ts`, `compare.ts`).

Patterns are taken from QUOP (Apache 2.0): the HUD islands, inspector,
number-draft fields, linked unit fields, formula sheet, snapshot undo, share
link. Code copied from QUOP keeps its licence header and is listed in
`app/NOTICE`. levtrap gets its own name and look, not QUOP's brand.

Stack: Next (static export) + React + TypeScript + three.js via
react-three-fiber, KaTeX, Node test runner, Playwright. Lives in `app/`;
`web/` was deleted once `app/` reached parity (E2, `docs/PARITY.md`).

## 8. Trust

* Reference values come from the OTT test-suite, analytic limits, or a
  published paper with the citation in the test. **Never invent a reference
  number**; if none exists, the test is a self-consistency check and says so.
* Each preset names its paper and the measured numbers it should reproduce;
  a test compares them and the tolerance is stated.
* Each quantity in a Result carries its model and validity, and the UI shows
  it.

## 9. Milestones

| | Contents |
|---|---|
| **A — Foundation** | Setup/Result schema, field interface + generic solver, `app/` scaffold with engine client |
| **B — Traps** | beam direction/position (counter-propagating, standing wave), Paul trap, hybrid sum, charge and gravity |
| **C — Numbers** | rates (gas damping, recoil, heating), radiation pattern and collection efficiency, literature validation |
| **D — Screen** | scene, inspector, results strip, plots drawer, presets, share/save |
| **E — Parity and beyond** | lens-tilt as a focusing optic, retire `web/`, parabolic mirror, dynamics/PSD |

A and the engine half of B/C do not depend on the screen and can run in
parallel with D once the schema issue is merged.
