# levtrap: the screen

Status: **prototype for review** (issue #17, D1). The layout, the look and
the wording below are proposals until a human approves them. D2 to D6 build
on what is approved; section 12 lists the decisions that are open.

The prototype is clickable and runs on the real engine. Try it with
`npm run dev` (see the README), or look at the screenshots, in order and
with captions, in [`design/README.md`](design/README.md).

![The tweezer preset: the trap drawn, the answer at the bottom](design/screens/w1-2-answer-desktop-light.webp)

## 1. The idea

One screen. The trap is drawn; you click the thing you want to change; the
answer stays at the bottom and follows every change.

| Region | What it holds |
|---|---|
| **Scene** | The trap, drawn from the setup. Fills the screen. |
| **Islands** | Small groups of controls floating over the scene: file menu, name and Start over, then undo · redo (top left); the view, Show with Fit · Along · Side (top centre, #204); the ✓ of How levtrap is checked (#224), help and theme (top right), Play, "Add field" and "Environment" (bottom left; #222). |
| **Inspector** | The inputs of the selected thing. Shown only while something is selected. |
| **Results strip** | A small table: the three frequencies, the depth, the particle's temperature, and the verdict. Always visible. |
| **Plots drawer** | One tab per plot, under the strip. Closed until a tab is clicked. |

The strip and the drawer form the **dock**. On a desktop with no plot open
the dock floats over the scene's lower left, as wide as the strip's table
(about 420 px): the scene runs behind it and keeps the model clear of its
height, and the corner's Play and Add field sit above it (#220). The scale
bar, the axes, gravity's arrow and Sketch | To scale stay in the scene's real
lower right corner, beside the strip (#222). When a plot
opens, the dock is a full-width row under the scene again: the scene gets
shorter and is drawn again to fit. On a phone the dock is always a row under
the scene.

## 2. Vocabulary

The words of `docs/ARCHITECTURE.md` §2, used the same way everywhere (code,
labels, tests): **setup**, **particle**, **trap**, **field**, **beam**,
**environment**, **result**, **model**, **preset**.

The screen adds four:

| Term | Meaning | Avoid |
|---|---|---|
| **Part** | A thing that can be selected: the particle, a beam, a lens, a Paul trap, gravity, the environment. | object, element, component |
| **Lens** | The focusing optic of one beam. A part of its own, although the setup stores it inside the beam (`focus`). | objective, optic |
| **Label** | The pill beside a part with its name and its key values. | tag, chip |
| **Verdict** | What the strip says about whether the trap holds: a "Stable" tag when all is well, sentences when not. | status, message |

## 3. The rules, and how the prototype keeps them

These are the rules of `docs/ARCHITECTURE.md` §7. Each has a test in
`tests/e2e/`.

| Rule | In the prototype |
|---|---|
| **Start from a preset, never from an empty form.** | A first visit opens the tweezer with its numbers on screen, and the preset picker over it. The picker opens with two plain sentences for a newcomer: "Light or electric fields can hold a glass sphere hundreds of times thinner than a hair. Pick a trap, change the laser or the particle, and see how firmly it is held and how it moves." (the sphere of the tweezer and the Paul traps is 200 nm across, a hair about 70 µm), and the optical tweezer's card is tagged "start here" (#113). Every field added later arrives with working values. |
| **At most six inputs per selected thing.** | The largest inspector (the Paul trap) has six. Everything else is in one Advanced fold. Its summary names what differs from the default ("LG₀₁", "axial factor 0.3"), so a closed fold hides nothing that matters. |
| **The strip is always visible and always current.** | The strip is outside the scene, so nothing covers it. While a new result is computed the old numbers are dimmed, not removed. |
| **Every number explains itself.** | Click a number, in the strip or under More: one plain sentence on what it means ("How many times a second the particle swings back and forth along x.", #113), then its formula typeset (KaTeX, from the formula sheet `src/screen/formulas.ts`, with its source), the values that went in, the model and its validity, and a Copy button that copies the full SI value. A test typesets every formula, and another checks every explanation opens with one plain sentence, free of symbols and jargon. Hovering f_x, f_y, f_z (κ_x, κ_y, κ_z in a liquid), Trap depth or Particle temperature shows the same sentence (its title, also its accessible description). There is no glossary page. |
| **Fields take units as typed.** | `200 mW`, `0.2 W`, `1e-6 mbar`. Enter or leaving the field applies; Esc puts the old value back. The unit selector changes how the value reads, not the value. A mistake is answered with a sentence under the field. |
| **Warnings are sentences in the strip.** | "No stable trap along x and y: outside the first Mathieu stability region." followed by the usual cause and what to change, under the strip's table, folded after the first sentence behind "Details" (#220). Each engine warning has a code and its copy in `src/screen/warnings.ts`; a test checks the engine still writes each one. No banners, no pop-ups. |
| **Plots are inline SVG in the theme's colours.** | The Forces tab. No Plotly. |
| **Undo and redo, light and dark.** | One step per edit; Ctrl Z and Ctrl Shift Z, ⌘ Z and ⌘ Shift Z on a Mac (Help and the buttons' tooltips say the key of the computer they are on, #119). Every edit is autosaved in the browser; a reload opens where you left off (a saved setup that no longer validates is not opened, and the screen says why). The last result the engine computed for it is kept with it, tagged with the build that computed it, and shown at once after a reload, marked as saved, until the engine has computed it again (#120, §6). |
| **A setup travels as a file or a link.** | File menu: open and save a setup `.json` (the engine's own format, so `levtrap.solve` reads it), copy a share link (the setup lz-compressed in the fragment: no server, nothing sent), copy the Python that computes the same numbers, export the results (CSV: every number in SI with its model, the static verdict and, apart, the motion with the curl: spirals out or not, growth rates, damping needed, the pressure below which it spirals out, #101; JSON: the setup and the whole result; both carry the radiation pattern once the Radiation tab or the scene's pattern has computed it for this setup, #75) and the scene as PNG. Every export names the build that computed its numbers (#111, `src/lib/version.ts`, `docs/RELEASING.md`): the results CSV starts with a line `# levtrap 0.1.0+c48e3c4, computed <ISO 8601 time>`, the JSON has `result.engine` and `result.computed`, and a preset's recorded numbers say they are recorded, with their version and no time; a plot's CSV starts with the same line for the numbers it draws (the tab's own answer, or the strip's for Heating and Spectrum, or the sweep's solves), then when it was exported. Copy as Python installs the commit the page was built from, from GitHub (levtrap is not on PyPI; a build without a commit installs main and says so). The Sweep tab has its own *Copy as Python* (#120), in the same dialog: a script, pinned the same way, that runs the sweep as set there (input, From, To, Points, Log spacing, Follow one trap, Plot) with `levtrap.solve` and writes `levtrap-sweep.csv`, a row per value: the value in SI, whether the trap is stable, whether the followed trap jumped, and the plotted quantity per series, after a first line naming the build and the time (the page's build, `# levtrap 0.1.0+c48e3c4, computed …`, where the installed levtrap has its version; otherwise the installed version and the page's build). A value the engine refuses (a setup error, or one it cannot compute yet) is a row with only its value, a gap, as on the screen. Each input and output keeps its Python beside its TypeScript (`src/screen/plots/sweep.ts`); `src/screen/files/sweepPython.test.ts` checks every one against the page and runs scripts against the engine. Report a problem, last in the menu and in Help, opens a new GitHub issue in a new tab with the setup's share link and the build in its text; a link too long for GitHub's form is left out, and the text says so. Opening a file is an edit, so Ctrl Z takes it back. A link opens in place of the autosave and then leaves the address. Where the clipboard is refused (an embedded pane, an iframe), the link is shown under the scene in a read-only field, selected on focus, with a Copy button: a neutral notice that waits to be dismissed and never widens the screen (#74). The file and the link carry no float noise: a number is rounded to 12 significant digits when that moves it by no more than a few units in the last place, so 129.8 mW is written 0.1298, not 0.12980000000000003 (#81). |

Three more rules came out of building it:

* **Every number on screen comes from the engine.** A preset shows the
  result the engine recorded for it; anything else is computed. For a setup
  the engine cannot compute yet, the strip shows no numbers and says why,
  with the issue that will change it. Nothing is made up.
* **An invalid setup names the thing to fix.** "Particle: a Paul trap needs
  a charged particle…" with a "Show the particle" button that selects it.
* **Nothing is reachable by the mouse only.** Search (Ctrl K, ⌘ K) finds
  every part by its name ("Beam 2", "Lens", "Environment") and opens it;
  the environment is a button; with Show → Labels on, every label is a
  button; on a phone every part is a chip. The drawing itself is decoration
  for a screen reader (#222).

**For newcomers (#113).** No second mode: plain words go into the places
that already exist. The picker's two sentences and "start here" are above.
Each preset's card lists two or three **things to try**, each a one-click
change with a line on what to look for ("Double the power: the particle
swings about 1.4 times faster along every axis, and the depth doubles.").
They are on the card, not a hint under the verdict, so they never take room
on the screen itself, and on a phone they cost nothing until the picker is
opened. A click opens the preset and makes the change as one edit, so Undo
goes back to the preset; the line shows at the top of the scene, under the
top bar, with a Dismiss button, while the setup is that one
(`src/screen/tries.ts`). On a phone it sits under the view buttons, so Fit,
Along and Side stay in reach. Every line was
read off the engine, and `tries.test.ts` runs the engine for each change
and checks its line against the numbers. On a phone, Play sits in the
scene's lower left corner, as on the desktop: a button on the drawing is
found by looking at it, while Motion in the Show menu is two taps away and
hidden behind a menu (the axes, the scale bar, Sketch | To scale and the view
buttons are on the right; an e2e test checks Play overlaps none of them at
320 and 375 px).

## 4. The scene

The scene is the trap in 3D (`src/screen/scene3d/`, react-three-fiber),
drawn from the setup, one drawable per kind of field. The flat SVG drawing
of the prototype stays for three jobs: the preset cards' thumbnails, the
moment while three.js loads, and browsers without WebGL (`?scene=svg` asks
for it). A thumbnail (`SceneThumbnail`) is drawn at a fixed size and scaled
to its card by the SVG's viewBox, once per layout of the picker, so it shows
with the card's first render instead of after the page has measured it
(#119: on a first visit the pictures stayed grey for seconds while three.js
loaded).

* **Camera.** Orthographic, so a length across the view is drawn at the same
  scale wherever it is, and the scale bar is true everywhere in the picture.
  The scene is drawn in micrometres, so a 0.25 µm waist and a 3 mm
  electrode are both exact in one picture.
* **Views.** Fit (from above and a little upstream, the first beam running
  across; it frames the whole system at the Sketch scale, the lens's symbol
  included, above the strip: an e2e test checks every preset, #222), Along
  (looking down the first beam, or down a Paul trap's axis),
  Side (the beam left to right, y up). The buttons are top right. Drag
  turns the view, the wheel or a pinch zooms about the pointer, right-drag
  pans. The axes in the corner turn with the view.
* **Two scales.** A trap with light only fits the focus (micrometres); a
  trap with electrodes fits the electrodes (millimetres). Either way the
  particle shows whole: its diameter is at most a third of the drawing's
  smaller side, so a 2 µm sphere in a tweezer zooms the view out (#119,
  `particleScale`). The zoom crosses
  from one to the other without a step, and the scale bar follows: it is a
  round length (1, 2 or 5 × 10ⁿ) that is exactly as long as it says. When
  the view is far smaller than the electrodes, they are drawn faint, so the
  focus is not seen against a wall of metal.
* **To scale:** the particle at the computed equilibrium (in the tweezer
  216 nm downstream of the focus), the beam's waist and its cone angle (the
  hyperbola w(ζ) = √(w₀² + ζ² tan²θ)), the light's direction and focus, and
  the electrodes: a linear trap's rods are round, of radius 1.145 r₀ with
  their surfaces r₀ from the axis (the radius that best mimics hyperbolic
  electrodes), the RF pair on x; its end caps are rings at ±z₀, open so that
  light along z passes. A ring trap's ring has inner radius r₀; its end caps
  sit at ±z₀. That is a trap along z; a trap whose axis is set to x or y is
  drawn turned a quarter turn onto that axis (the RF pair stays on x along y,
  and moves to z along x).
* **Not to scale:** the distance from an ideal lens to its focus (the lens
  is a symbol of the focusing optic, placed where the cone is 40 % of the
  view wide), and a particle that would be smaller than 4.5 px. Such a particle
  is drawn larger inside a dotted ring, and its label says "enlarged".
* **Sketch | To scale** (lower right, above the scale bar; #206) is a
  two-button switch styled like the views, the current one highlighted.
  It is on screen whenever the drawing is a sketch, at every preset: it is
  the cue that the picture is not to scale (#222).
  Sketch's tooltip lists what it changes: the lens symbol, an enlarged
  particle, magnified motion. To scale draws the
  particle at its true size, the beam's waist and cone as they are (they
  always are), the motion not magnified, and the ideal lens's symbol left
  out (an ideal lens has only an NA, no size or distance): its cone runs on
  and its label waits at the edge of the view. A real lens and a mirror are
  always drawn to scale. Show → To scale is the same switch. To scale, a
  particle smaller than 4.5 px gets a thin ring where it is, its size
  ("particle, 2 µm across") and Zoom to particle, which keeps the direction
  and zooms to it. The scale bar stays in both: the waist and cone are
  always at their true size. Its hover text says so: "Scale of the light:
  the beam's width and focus. In Sketch the particle is enlarged and the
  lens is a symbol." (#222).
  To scale, a lens out of view or with no size has an **arrow at the edge**
  (#225): a pill on the line from the particle towards the lens, with the
  lens's name and, for a real asphere, its distance from the focus (its
  back focal length, "Lens 1.8 mm"). An ideal lens has no distance, so its
  pill gives the name only and its hover text says why. A click opens the
  lens's settings. The pills give way while Show → Labels is on.
  To scale, while Play runs, a **zoom inset** (200 px, upper right, clear of
  the corner and its notes; #226) draws the same motion magnified (the gain
  brings the largest spread to about 26 px), with the trap's axes, a short
  trail, the particle's centre as a dot and its outline as a faint ring. It is fed by the scene's own animation, frame by frame: no
  second drawing and no extra solve. Sketch magnifies the motion already,
  so there is no inset there.
* **The corner** (the scale bar, the axes, gravity's arrow, Sketch | To
  scale and the notes above them) sits in the scene's real lower right
  corner, also while the strip floats over the lower left; the notes wrap
  to the room right of the strip. In a window too narrow for both, the
  corner moves up above the strip (#222).
* **Motion** (the Play button, lower left, on a phone too; or the particle's inspector):
  the particle moves as the trap's modes oscillate, with a trail of the last
  ten periods of the slowest mode, fading with age. Each mode is a harmonic
  oscillator along its eigen-axis with the thermal variance k_BT/k at the
  gas temperature (equipartition); its two quadratures wander slowly
  (Ornstein–Uhlenbeck, twelve periods), so the path is a slowly changing
  Lissajous figure. Slowed down so the slowest mode takes 1.6 s (the fastest
  at most 6 Hz); frequency ratios kept. Not to scale, it is magnified by a
  round factor (1, 2 or 5 × 10ⁿ) to at least the drawn particle's radius; the
  note by the corner says the slow-down and the magnification
  (`src/screen/scene/motion.ts`). Disabled without a stable trap. The
  corner's notes wrap to the scene's width, so on a phone this one takes
  two lines (375 px) or three (320 px) instead of running off the left edge;
  a number keeps its unit on its line (`src/screen/scene/notes.ts`, #113).
* **Radiation pattern** (Show menu, or the particle's inspector): the
  scattered power per solid angle as a surface about the particle, its
  distance from the centre in each direction proportional to I(θ, φ), the
  largest 80 px at the fitted scale (an angular plot: not to scale). From the
  engine (`want=["pattern"]`, the same grid as the Radiation tab), asked only
  while shown, and recomputed after every edit (`src/screen/scene/lobe.ts`).
* **A real lens** (the asphere, E1) is drawn from its prescription at its
  true size and distance (its back surface one back focal length before the
  aligned focus), tilted and decentred as set, and the light converges to
  where the ray trace puts the focus. Zoomed in on the focus it is out of
  view; its label then waits at the edge of the view, towards it.
* **Compare with the aligned lens** (lens inspector, #51): for a tilted or
  decentred asphere, a button solves the same setup with the lens aligned,
  starting from the particle's equilibrium so both describe the same trap
  (continuation, #50), and shows how far the particle moved (and along
  x, y, z) and each trap frequency against the aligned lens's. It updates
  with each edit while open; for an aligned lens the button is disabled.
* **A parabolic mirror** (E3) is drawn at its true size about the focus:
  the paraboloid between its hole and its rim, faint (a deep mirror stands
  all round the trap, which must stay in view through it), its rim and hole
  outlined; the outline carries the selection. The light is drawn as the
  cone of the beam's 1/e² edge on the mirror (at most 80°); the collimated
  input coming down around the focus is not drawn.
* **The light** is a volume: its brightness follows the intensity on the
  axis (1/w²), fades out past the focus, and fades upstream of the lens.
  Its colour is the wavelength's own when visible; infrared is the theme's
  laser red.
* **In the way.** A rod between the camera and the trap centre is drawn
  faint, and clicks pass through it.
* **Labels** are off by default: the drawing is the trap and nothing else
  (#222). Show → Labels names every part, with the values worth seeing
  without a click: "Beam 1064 nm · 200 mW", "Lens NA 0.8",
  "Particle SiO₂ · r 100 nm" (r: the radius, as spheres are usually sold by
  their diameter, #119), so the setup can be read off the drawing.
  A label and the drawn thing both select the part. A part turned or zoomed
  out of the view has no label. With labels hidden, hovering a thing names it.
  Labels that would cover each other (beams on one axis, their lenses) are
  staggered by a label's height (#81, `src/screen/scene/labels.ts`). A label
  can be dragged out of the way; it stays where it was put for the session
  (this tab, reloads included), and the particle's leader follows it. A
  press that moves under 4 px is a click; a drag selects nothing
  (`src/screen/scene/nudges.ts`, #222).
* **Selecting.** A part is selected by clicking it in the drawing (the
  particle, a lens, a beam, an electrode, gravity's arrow) or with Search.
  The environment is not drawn: on a desktop it is one button, "Environment",
  beside "Add field" and in its format; its values show on hover, a click
  opens its settings. There is no row of parts on a desktop (#222).
  The selected part glows in the selection blue (the light:
  its edges) and its label turns blue. A ray through the scene meets several
  things: the particle wins over the lens and electrodes, which win over the
  light. Clicking the table deselects, and so does Esc; a drag never selects.
* **Overlays** (Show menu): the trap's eigen-axes through the equilibrium,
  and each field's force on the particle as an arrow (length on a log
  scale; only when more than one field shares the load, since with one the
  force at the equilibrium is zero).
* **Intensity slice** (Show menu, #48): the light's intensity, from the
  engine (`solve(…, want=["field"])`), on the lab plane through the trap
  that faces the camera: x–z or y–z from the side, x–y looking along a beam
  on z. It follows the view as the scene turns. It is drawn in the light's
  colour, opacity growing with the intensity, and while it is on it replaces
  the schematic light: interference (a standing wave's fringes) shows. A
  note by the scale bar names the plane and the peak intensity. It covers
  the box the force curves cover; the page asks for it only while it is
  shown.
* **Traced rays** (Show menu, #49): with a real lens (the asphere), two fans
  of rays traced through it (across x and across y, within the beam's 1/e²
  diameter), from the incoming beam, refracted at both surfaces, to the
  plane of its best focus; brighter where the beam is more intense. Zoomed
  out to millimetres they show the lens at work; the marginal rays miss the
  focus by its spherical aberration. Asked of the engine
  (`want=["lens"]`) only while shown.
* **Narrow screens.** There is no room for labels, so the parts become a row
  of buttons under the results (a phone keeps them, #222). The row stays while a part is selected,
  between the results and its settings, so the next part is one tap away
  (#81). When the parts do not fit, the row scrolls sideways like the tabs:
  the edge with more parts past it fades, with a small arrow (#103, §7).
  The top bar keeps its three islands: below 720 px the setup's name and
  the word "Show" go; below 380 px the islands no longer keep the middle
  one centred, and the gaps and the wordmark get smaller. At 320 px with a
  touch screen's 38 px buttons, the theme button ran 13 px past the window
  (its island, 17 px); now every control is inside it (#109).

## 5. The inspector: what each thing shows

"Visible" inputs are the ones a lab changes between one experiment and the
next. The reason each one is visible is in the last column.

**Particle**

| Input | Where | Why visible |
|---|---|---|
| Material | visible | It fixes n, k and density; most users know the material, not the index. The values it gives are shown under it, with their source. SiO₂, Si, five TMDs, diamond, polystyrene and Si₃N₄ (#112), GaP (#120), then Custom; a material without data at the beam's wavelength says so and asks for Custom. |
| Radius | visible | The quantity every frequency and rate depends on most strongly. |
| Diameter | visible, under Radius; linked to it | Spheres are sold by their diameter: someone with "200 nm spheres" types 200 here, not in Radius, and gets the right sphere (#119). |
| Mass | Advanced; linked to the radius | Rarely the number one starts from. |
| Charge | visible when the trap has a Paul field or the charge is not zero; otherwise Advanced | A Paul trap does nothing without it; a tweezer does not use it. |
| n, k, density | Advanced; editable when Material is Custom | They follow the material. |

**Beam**

| Input | Where | Why visible |
|---|---|---|
| Power | visible | The knob turned most often. |
| Wavelength | visible | A lab names its laser by wavelength and power. |
| Polarisation | visible | It is why f_x and f_y differ. It is in the beam's own frame (#71): on a beam not along beam 1 a note says so, and against beam 1 that Circular + turns the other way in the lab. |
| Direction | visible on a second beam | "Against beam 1" or "with beam 1": the difference between a counter-propagating trap and a superposition. Add field → Counter-propagating beam copies beam 1 but flips a circular polarisation (Circular + ↔ Circular −), so the two turn the same way in the lab and, once they interfere, make a standing wave (#71). |
| Interferes with | visible when there is another beam | Whether the forces add or the fields do (a standing wave). |
| Phase | visible when the beam interferes with another | Only then does it mean anything. Its note gives the reference: a factor e^iφ on the beam's field at its own focus, in its own frame (#71). |
| Darken the focus (a button) | visible on either beam of a coherent pair, once the result has the pair | A bottle beam (LG₀₀ + LG₁₀, the WS₂ preset) is dark only at one power split. The button sets the engine's split (`Result.coherent`, `levtrap.optics.dark_split`, #79) at the same total power: the two beams equally bright at the first beam's focus. Its sentence says the share it sets and whether the beams then cancel; when their phases or polarisations keep them from cancelling, it says how bright the focus stays. Greyed out when the split is already that one. Not offered for a group of three beams, or when one beam has no light at the focus. `src/screen/darken.ts`. |
| Coherent power | visible on each beam of a coherent group | The group's total power, the sum of its beams' powers (#97). A new total scales each beam's power and keeps their split, so a dark focus stays dark. A group with no power gets the total split evenly. `groupPower`, `withGroupPower` in `src/screen/plots/sweep.ts`. |
| Mode (Gaussian, LG, HG) and its indices; focus position x, y, z | Advanced | Most traps use a Gaussian beam focused at the origin. |

**Lens**

| Input | Where | Why visible |
|---|---|---|
| Type | visible | Ideal lens, the ray-traced asphere Thorlabs 354330-C (E1) or a parabolic mirror (E3); the last two are offered in a gas or vacuum, for a Gaussian beam. The part is then called Mirror. |
| Focal length, rim radius, beam diameter | visible: Mirror | They set the angles the light comes from (the rim's note says how far round, and whether the mirror is deep) and how much of the beam it catches. |
| Hole radius | Advanced: Mirror | Most mirrors have none or a small one; the note says which angles it removes. |
| NA and waist w₀ | visible, linked | Two descriptions of one focus: typing one updates the other (the waist through the mode's order). The setup keeps the one typed last. They set the trap's geometry, and with it every frequency. |
| Half-angle | Advanced, linked | The third description of the same focus. |
| Focus model, Filling | Advanced; Filling then visible in place of the waist | "Gaussian (OTT)" (the default: OTT's paraxial beam mapped by tan θ, as OTT-based papers use NA and waist), "Gaussian (sine)" (#64: mapped by sin θ as its angular spectrum is, with an aplanatic √cos θ; at small NA the textbook waist λ / (π NA), and a tighter focus than OTT's) or "Filled objective" (#61): an aplanatic objective of that NA whose back aperture the beam fills, the filling being the beam's 1/e² radius over the aperture's. Papers state an objective's NA, rarely how it was filled; the trap softens as the filling falls, most along the beam. |
| Aberration (#83) | Advanced, for a filled objective only: spherical, astigmatism 0° / 45°, coma x / y, each in waves rms, between −1 and 1; the fold's summary names the nonzero ones | A real objective's wavefront error over its pupil (Zernike). Spherical aberration softens the trap most along the beam: about 0.085 λ rms, just past the Maréchal limit 0.07, brings a 100× NA 0.9 objective to the measured frequency ratios (docs/validation/focus.md, #70). Kept through edits of the NA and the filling; dropped with another focus model. |

**Paul trap**

| Input | Where | Why visible |
|---|---|---|
| Geometry | visible | Linear or ring: two different traps. |
| RF voltage, RF frequency | visible | They set q, and so whether the trap is stable. |
| Radius r₀, half-length z₀ | visible | The size of the trap; q goes as 1/r₀². |
| End-cap voltage | visible for a linear trap | It makes the axial confinement. A ring trap does not use it. |
| DC voltage, geometry factors | Advanced | Zero and one for an ideal trap. |

**Particle: Show in the scene.** Under the particle's inputs, the things
drawn about it: the radiation pattern, the motion and the trap axes (the
same switches as the Show menu and the Play button), and a button that
opens the Radiation tab.

**Gravity:** Direction visible (down, along the beam, against the beam: how
the trap stands in the lab). The acceleration is Advanced.

**Environment:** Pressure, gas and temperature visible (they set the damping
and heating rates, and the depth in k_BT). The medium index is Advanced: it
is 1 in vacuum.

## 6. The results strip

The strip is a small table (#220). A title row, "Oscillation frequencies"
("Stiffness" in a liquid), holds the calm verdict, the busy status and the
**⋯** menu in its corner. Under it f<sub>x</sub>, f<sub>y</sub>,
f<sub>z</sub> are three columns, each in its axis colour; then a row
"Trap depth" with its scale tag (weak · solid · very deep) and the same in
kelvin, and a row "Particle temperature" ("Heating of the bead" in a
liquid). Every number opens its explanation. In a liquid each column is the
stiffness κ in pN/nm, with "corner 1.23 kHz" on a line under it (its hover
text says what the corner frequency means; at 320 px the value goes to a
line of its own, whole, so it stays in its column). With a plot open on a desktop
the dock is the window's width and the table is one row of five: the three
columns, then the depth and the temperature beside them, so the plot keeps
its room. When the particle runs hot
(#160) a thermometer beside its temperature opens the Temperature tab.
When the setup is an unedited preset whose paper levtrap is compared with,
a tag in the title row says **Checked** (the paper agrees) or **Differs**
(it gives other numbers), its hover text the preset badge's sentence; a
click opens **How levtrap is checked** (#224). That dialog, also behind the
✓ in the top bar's right island and in Search ("validation", "papers"),
lists each paper: its values beside levtrap's with ✓ or ✗, why a
difference is there, Open this setup, how to repeat a check and a link to
the Validation page. It is built from the validation report, the data
behind /validation.

**A calm verdict** (stable, no warning, no hint, no notice) is a small
"● Stable" tag in the title row; its hover text is the whole sentence
("Stable trap.", or "Stable dark trap: the particle sits where the light is
3 % of its peak."), and a screen reader reads that sentence. **Any other
verdict** (a warning, spirals out, no stable trap, a notice) says its
sentences under the table, as wide as it, folded after the first sentence
behind "Details" on every screen. A verdict with a link (the ticket, the
part to fix) stays unfolded.

**Where the particle rests** ("The particle rests 216 nm downstream of the
focus.") is not in the verdict: it is the second sentence of More numbers →
Position's explanation (#220, `restsSentence` in `answer.ts`).

**The ⋯ menu** holds "Pin to compare" (or "Unpin" while a setup is
pinned) and "More numbers" (or "Fewer numbers"). On a desktop it opens
above the ⋯; on a phone, where the strip sits in a dock that scrolls under
the scene, it opens below it, over the strip.

| State | What the strip shows |
|---|---|
| Stable | Numbers and "● Stable" by the title; its hover text is "Stable trap.", for a Paul trap with the largest Mathieu q. |
| Spirals out | The force holds the particle, but the curl of the light's force grows its motion faster than the gas damps it (#101). A red diamond and "Stable without the curl, but at this pressure the particle spirals out: its motion along x and y grows by a factor e every 103 µs." Then the pressure above which the gas holds it, the usual cause (circular polarisation), where it rests and the other warnings. The numbers stay: they are the force's. |
| Not stable | A red diamond, the reason along which axis ("No stable trap along z: …"), then the usual cause and what to change. An axis without a restoring force shows a dash. |
| Recomputing | The previous numbers, dimmed, and "Computing" in the title row. |
| Engine starting | The same, with "Starting the engine 35%". A preset's numbers are on screen before the engine is ready. |
| Saved result | After a reload, an edited setup's last result, at full strength, with a "Saved result" tag in the title row (its tooltip names the build and the time it was computed), until the engine has computed it again (#120). |
| Not computed yet | Dashes, an empty ring, the reason, and a link to the issue. |
| Invalid setup | Dashes, the reason in the engine's words, and a button that selects the part to fix. |
| Particle too large | A particle past the size levtrap is checked for (size parameter ka above 12) is computed, with "The particle is large for the light: …" and what brings ka down. Past ka = 40 it is an invalid setup: "Particle: radius is too large for the light …" (#122). |
| Engine failed | The reason. |

Numbers have three significant figures and an SI prefix ("96.8 kHz").
Each frequency carries a short line in its axis colour; the text itself
stays in the text colour. The depth is in k_BT, with the same in kelvin
beside it ("386 k_BT 116 000 K"). Below 900 px a value that does not fit
wraps inside its column. Below 520 px the figures get smaller, and smaller
again below 360 px, so each frequency keeps one line. Nothing runs past the
window from 900 px down to 320 px (#103).

A folded verdict shows its first sentence only (the whole spiral
sentence); a "Details" link unfolds the rest: the pressure, the cause and
the other notes. The spiral verdict took 300 px of a 320 × 760 phone (39 %);
folded it takes 95 px (13 %), with a mouse or a touch screen alike (#109).
Since #220 the desktop folds it too, under the table.

An explanation opens beside its number (`src/screen/place.ts`): upwards
when it fits there, else on the side with more room, and no taller than
that room; a long one scrolls inside. It never starts above the window:
with Heating open at 1280 × 800, "Motion with the curl" started at −232 px
and now opens downwards, 384–792 px (#109). Below 520 px it is a sheet
along the bottom of the window. A formula wider than its box breaks into
lines (`\begin{gathered}`), so none scrolls sideways; on the narrowest
phones the formulas are a little smaller. An e2e test typesets every
formula on the sheet in the explanation's box, desktop and phone, so a new
one that is too wide fails.

**More numbers**, in the ⋯ menu, opens the numbers behind the
headline ones (the particle's temperature is a row of the table, so not
here): position, stiffness, mass, scattered and absorbed power, gas
damping, reheating, the photon recoil per radian of swing Γ/Ω (the number papers
quote; its explanation splits it into scattered photons, beam photons and
their cross term, #78; the recoil is the backaction of the position
information in the scattered light, from the field at the trap, #95; the
cross term is then the interference of the two kicks, on any axis, and
only a Result from the photon picture calls it forward or backward
scattering) and the
pressure below which recoil wins, and for a Paul trap q, a and the
micromotion amplitude. Each of them explains itself too. The stiffness
explanation also gives the curl per block, a_xy, a_xz, a_yz: half of
K_ij − K_ji. When there is a curl that needs damping, "Motion with the
curl" says "spirals out below 65.4 mbar" (or "held above …"); its
explanation gives the growth rate per mode, the gas damping, the damping
the curl needs and that pressure (#101).
"Scattered by multipole" gives the largest shares of the scattered power
("MQ 61.5 % · MD 20.6 % · EQ 15.2 %" for the WS₂ dark trap): the beams' own
split at the equilibrium, and in its explanation each multipole's power
beside its share for a plane wave on the same sphere (#80). The two differ:
a focused or structured beam excites each order with its own weight.

**The saved result** (#120, `src/screen/autosave.ts`). The autosave keeps
the last result the engine computed for the setup, with the build that
computed it (`lib/version.ts` `resultBuild`: the build string, with the
wheel's content hash when one is staged). A reload shows it at once, as a
preset's recording is, but marked: the "Saved result" tag, with "Saved from your
last visit; computing it again" as its hover text, and the strip stays busy
until the engine's own answer replaces it. It is dropped, never shown, when
it was computed for another setup or by another build. A build whose name
does not pin its code down (uncommitted changes and no wheel hash, or no
version) keeps none. A different build could show it marked as old, but a
stale number on screen for ten seconds is worse than "No result yet": a
fixed bug would come back until the engine answers. An answer from an engine
of another build than the page's (#96) is not kept either.

**Compare with a pinned setup** (#120, #201, `src/screen/compare.ts`).
**Pin to compare**, in the ⋯ menu beside More numbers (#220), pins the
setup on screen with its result; while a setup is pinned **Unpin** takes
its place. While you edit, a line across the top of the
strip says what the numbers are compared with and what differs: "Compared
with Optical tweezer · 1064 nm → 1550 nm · verdict unchanged" (or "verdict
changed: was stable trap"), and **Pin this instead** at its end. Each
headline number gets a line under it: a ratio for what scales (the
frequencies, the depth: "▼ ×0.470"), green with ▲ when it went up, amber
with ▼ when down, and "same" when it reads the same at three figures. Under More every row compares the same way: a ratio for the
stiffness, mass, powers, damping, reheating, recoil and pressures; a
difference for what can be zero or change sign (the position, Mathieu a,
the lens's focus shift and clipping, the mirror's share and angle: "−216
nm"); a row without numbers compares as shown ("was spirals out below 65.4
mbar"), and one the pinned setup has not got is "new". An explanation
names the pinned value and the change: "Pinned setup: 227 kHz (×0.470)".
On a desktop the line wraps inside the strip's width (#220), so what
differs and the verdict always show. On a phone the line keeps to one row:
"Compared with" and Pin this instead go, a long name is cut short, and the
whole line is its hover text. The pin is kept in the browser beside the autosave
(`levtrap.pin`), with its result and that result's build; after a reload
from another build the engine computes the pinned setup again. Pinning the
setup on screen while it is the pinned one is disabled; pinning another
replaces the pin.

**The engine's state** (#221). A working engine shows nothing: there is no
line under the results saying where the numbers came from or how long they
took. If the engine failed to start, a red **⚠ Engine** tag sits in the
strip's title row, on every screen (at 320 px the title is cut short
for it, never the ⋯), with "The engine did not start: …" as
its hover text and what a screen reader reads; the preset's recorded numbers
stay on screen. Everything else is the busy note in the title row, shown
while the strip waits for an answer. While the engine loads in the browser
it says "Loading 4 of 8.5 MB", and its hover text is the long form, which
counts the download in megabytes: "Engine: 4 of 8.5 MB loaded, saved for
later visits" (#112), the numbers first. A preset opens on its recorded
numbers, so its first visit shows no loading at all until something is
edited. The worker counts every
file as it arrives against the size the server sends, and the total grows
as Pyodide asks for each package. A file without a size, or one the server
compresses on the way (it gives more bytes than its declared size), leaves
the total out until it is complete ("Engine: 3.4 MB loaded"); the count of
arrived megabytes never goes back, and neither does the progress behind
"Starting the engine 93%". Between downloads the hover text names the stage
("Engine starting: installing levtrap 93%"). `src/engine/download.ts`.
A slow solve says how long it will take, and why (#165): "Computing, about
15 s: a large sphere, ka ≈ 35". `src/engine/estimate.ts`.
When the page and the engine it loaded come from different builds (a page
from before a deploy, still cached, with the engine from after it, #96),
the plots row also says "levtrap was updated." with a Reload button, on
every screen. `src/engine/build.ts`;
docs/ARCHITECTURE.md §3 says how the build is known.
A solve cannot be interrupted in the browser, so when one runs long after
the setup has changed (a huge sphere typed by mistake, then corrected) and
the new setup has waited 5 s, the engine is restarted (#122): the busy note
says "Starting the engine 40%", its hover text "Engine starting: restarting
after a long solve 40%", until the fresh engine
is ready, and the new setup is computed then. `src/engine/transports.ts`.

## 7. The plots drawer

Opened on demand, one tab at a time. A tab asks the engine for its own data
while it is open (the strip never waits for a plot): Forces and Potential for
the force cuts, Radiation for the pattern. Heating and Spectrum draw from the
result the strip already has, and Sweep runs one solve per value when asked.
**The plots row** (#221) is words, no icons: **Forces**, **Potential**,
**Sweep**, **How sure?**, then **More**, a menu of the other plots, each
with the line that says what it draws. The one open from More joins the
row while it is open; on a phone the row scrolls to show it, and it takes
the focus. More's menu sits in the window, never cut off by the dock. A plot that cannot compute for the setup is hidden,
not greyed (#81): Radiation without light or with an asphere or a mirror (any
other beams have a pattern: counter-propagating and crossed beams, coherent or
not, #76); Heating, Temperature and Spectrum without light (and in a liquid);
Wavefront without an asphere; Stability without a Paul trap (#120)
(`src/screen/plots/availability.ts`). One that is open stays, though: one
opened from Search, or one the setup changed under. Its panel says why it
is empty, and so does its tab at once on hover or focus. The row is never
wider than the results strip: with no plot open the dock is as wide as the
strip's table, and the tabs scroll inside it. Each plot keeps the caption
over it, which says how to read it.

On a wide screen the drawer's top edge is a handle (#199): drag it, or focus
it and press Up or Down (Home and End for the least and the most), to make
the plots taller or shorter. Double-clicking it, or the button above Close,
gives the plots all the room the scene can spare and then puts them back.
The scene always keeps 240 px above the dock, and the drawer is never less
than 160 px; opening More with the drawer open shrinks the drawer, and More's
numbers scroll in their own box, before the scene gives up any of that room. The height is remembered in this browser (`levtrap.drawer`). A
phone keeps the fixed drawer for now. `src/screen/drawerSize.ts`.

Where the tabs do not fit (the narrowest phones) the row scrolls sideways (#103); More stays in sight at its end. The
edge with more tabs past it fades out, and a small round arrow on that edge
scrolls on by most of the row. Both go away at the end they reached. The
fade is a mask on the row's own pixels, so it needs no colour and looks the
same in light and dark. The arrows are for the pointer only (hidden from
screen readers and not in the Tab order): every tab takes focus itself, and
a focused tab scrolls clear of the fade. `src/screen/ui/ScrollRow.tsx`, used by the tab row
and the parts row.

| Tab | What it draws |
|---|---|
| Forces | The force along each eigen-axis of the trap, through the equilibrium. "Dipole approximation" draws the same with the light as a point dipole, dashed: where Mie theory matters shows. |
| Potential | The potential along each axis in k_BT (the force integrated from the equilibrium), and the harmonic trap of the same stiffness dashed: anharmonicity shows where they part. Its barriers are the depths in the strip. |
| Design | The inverse of a sweep: type the trap you want (f_x, f_y, f_z and the depth, each ticked to aim for it; they start at the trap's own numbers) and tick the inputs that may change (by default a beam's power and NA, or a Paul trap's RF voltage and frequency). Find searches with Nelder–Mead on Σ ln²(achieved / wanted), one solve per trial (at most 40, following one trap), each input on a scale that keeps it allowed (log for a positive input, logistic for an NA or a pair's power share, linear for a phase, #79). The table gives now, wanted and found; Apply puts the values found into the setup (one undo step). With fewer inputs than targets it finds the best compromise. Power is an exact scale for a trap of light only (no gravity, no Paul trap; #102): every force goes as the power, so the equilibrium stays, each frequency goes as √P and the depth as P. A power scale (the only beam's power, or *All beams · power*, offered with two beams or more and ticked by default then; one beam's power among several is not one, since it changes the split) is not searched: its best value is fitted in closed form, ln s = −Σ p d / Σ p² with d = ln(achieved / wanted) and p = ½ for a frequency, 1 for the depth. Alone, it is set in one step and checked with one solve; only if the check misses (a stale result, rounding, the trap lost) is it fitted again from that solve, at most `SCALE_STEPS` (3) checks in all, plus one solve first when there is no current result. With other inputs, Nelder–Mead searches those and fits the scale for each trial, then one solve checks the best (a second only if that solve fails; if both fail, the table says the values are predicted, not yet checked). The total power stays between 1 µW and 100 W: a scale beyond is clamped, and the table says so. Gravity or a Paul trap, or a target that is not a power law of the scale, fall back to the plain search. `src/screen/plots/design.ts`. |
| Sweep | Any input of the setup (power, wavelength, NA, radius, charge, RF voltage and frequency, pressure, temperature…) against a headline number (the frequencies, the depth, the position along the beam, the scattered power). One solve per value, with progress and Cancel; the values without a stable trap are shaded. Each edge between a stable value and an unstable one is marked with its value, on the plot and in the progress line: "stable up to 310 nm (diameter 620 nm)" or "stable from 0.381", halfway between the two values, so it is known to within half a step (#199). A value the engine refused is a gap, not an edge. "Follow one trap" (on by default, #50) starts each value from the equilibrium found at the one before (continuation); where that trap vanished and the engine searched afresh, a line marks the jump and the progress counts them. Outputs also include the absorbed power and the recoil heating per mode. An NA sweep changes only the NA of an ideal lens and keeps its mapping and filling (#72); a lens given by waist or half-angle starts from its own NA (the Inspector's relation) and becomes an NA lens of the same model. Log spacing starts on only when the range spans a decade or more (the default range of radius, pressure and RF frequency; a 290–310 nm scan is linear); the box overrides it. The particle's density is an input of every trap, and its refractive index of every trap with light (#120): a material's index at the beam's wavelength becomes a typed n that keeps the material's k and density, so it is offered only where the material has data there and, for a material, only when all beams have one wavelength (one n would replace its index at each colour); it runs ±0.5 about its own, from no lower than 1. Neither is a knob of Design. Beams that interfere add two inputs (#79): the phase of each beam of a coherent group but the first (0 to 2π; only differences matter), and, for a pair, the share of its power in the second beam at the same total (0 to 1). The output "Information collected (a lens)" plots the fraction of the position information a lens collects (Tebbenjohanns et al., PRA 100, 043821), chosen by lens (backward, forward, both, or a side lens on the x or y axis as on the Radiation tab, #97), axis (x, y, z, or all three) and NA (the trapping lens's, which follows an NA sweep of the widest beam going the first beam's way, or one of the engine's NAs in steps of 0.05; the engine gives a side lens only at those, so choosing one moves the NA from the trapping lens's to 0.5 and greys that option out): each value then solves with the radiation pattern, as the Radiation tab reads it; it is greyed out when the pattern cannot be computed, and a sweep run for another output asks to be run again. `src/screen/plots/sweep.ts`.|
| Radiation | Where the scattered light goes, in two planes through the beam axis (polar); the fraction a lens of each NA collects, forward, backward and the two together (their cones never overlap for NA ≤ n, so the fractions add); and the fraction of the position information a lens collects, per axis, for a lens chosen backward, forward, forward + backward, or at the side on the x or y axis (#75). The trapping lens's NA is marked, and a line under the plot gives what lenses of that NA collect: the trapping lens itself looking back, one of the same NA opposite it, and both. With several beams (#76) the pattern is that of all of them (beams that interfere scatter their summed field; the others add their light), and the trapping lens is the one the first beam goes through: forward and backward at its NA are along and against that beam. Beams going the same way as the first (the same direction, not merely the same axis) share that lens, so its NA is the largest of theirs, at most n (#97). In the WS₂ bottle beam Beam 1 has NA 0.30 and Beam 2 NA 0.71: the lens has NA 0.71. With several beams the line says whose NA it is. |
| Heating | The reheating rate of each mode against pressure (10⁻⁹ to 10³ mbar), with photon recoil alone dashed, the setup's pressure marked, and a dot where recoil and gas heat equally. When the force has a curl, the pressures below which the particle spirals out are shaded and the threshold is marked ("spirals out below 65.4 mbar", #101). "At 1e-6 mbar" shows the rates as a table. |
| Wavefront | For a real lens (#49): the wavefront error about its best focus across the beam on the lens, on a diverging scale (red ahead, blue behind a perfect converging wave), with its intensity-weighted rms, the lens readout's number. Tilt and defocus are taken out (the focus moved instead). Without a real lens the tab says how to choose one. |
| Stability | For a Paul trap (#120): the first stability region of the Mathieu equation, a₀(\|q\|) < a < b₁(\|q\|), filled between its two edges, with a dot for each axis of the trap at its \|q\| and a from the result (the strip's, so it follows every edit). Under the plot, a sentence per axis, one for axes at one point (a linear trap's x and y): inside or outside, and how far along q is to the edge at its own a (the linear trap at 5 kHz: x and y at q = 0.317, 35 % of the way to 0.909). Where the drawer is too short for both (a phone), the map keeps the height its axes need and the sentences scroll into view under it. An axis with no RF (a linear trap's own axis) sits on the a axis, held by its static well for any a > 0 (x'' + a x = 0 has no RF to drive it; the engine agrees). With light (a hybrid trap) the dots still place the RF's own a and q, but the first region no longer decides: the light's static force makes the full a far larger, and the engine judges each axis by the Floquet criterion in any band. The sentence then gives the full a per axis and that verdict (stable, or a parametric resonance), never "outside the region" for an axis the strip calls stable; the logic is `axisSentence` in `stability.ts`. The edges are the engine's characteristic values (`levtrap._numeric.mathieu_a`, `mathieu_b`) on a grid of q to 3 in steps of 0.01, recorded by `npm run record` into `plots/mathieu.ts`; the map runs to q = 1, wider for a trap beyond it. `src/screen/plots/stability.ts`. |
| Spectrum | The displacement spectrum each mode would show on an analyser (E4): a Lorentzian at its frequency, γ/2π wide, whose area is k_BT_eff/(mΩ²); T_eff balances the reheating against the damping, and is marked on each peak. "Feedback damping" adds linewidth to every mode (ideal cold damping: no added noise) and cools them. "Occupation" shows, per mode, the linewidth, phonon number, T_eff and rms displacement. Computed in the page from the result (`plots/spectrum.ts`, a copy of `levtrap.spectrum`); for traps with light, as the rates are. |

Every plot is the same component (`src/screen/plots/Plot.tsx`, inline SVG
in the theme's colours): SI-prefixed ticks, log axes where a quantity spans
decades (one prefix for the whole axis, so its title's unit is its ticks':
a radius swept from 10 nm to 1 µm reads "(nm)" under 10, 100, 1000, #119), a crosshair readout by pointer or arrow keys, drag to zoom and Fit
to go back, a direct label on each line and a legend, a Table of the same
data, and Export as PNG, SVG (the colours written in) or CSV (SI units).
A direct label goes where it is clearest of every line, above or below its
own; lines drawn on top of each other share one. Markers' labels (the
spectrum's peaks) take rows, so close markers do not write over each other
(#81, `src/screen/plots/labels.ts`). A shaded band's label (Heating: "the
particle spirals out") takes a row the same way, first, so it never sits
on a marker's label at any width (#109). A band zoomed out of view has no
label and takes no row. The direct labels keep clear of these rows (#109:
on Spectrum below 600 px, a peak's label sat on "along y").
Series take the axis colours, or `--series-a` and `--series-b` for two
series that are not axes; both sets pass the colour-vision checks in each
theme. A dashed line is always a second version of the same quantity (a
model, a fit, one part of a sum), said once in the legend. A region filled
between two lines (Stability's stable region, #120) is in `--ok`, named
inside it; a plot whose marked points are data (Stability's axes) lists them
in its Table and CSV after the lines.

## 8. Tokens

All colours, sizes and fonts are CSS variables in `src/app/globals.css`;
components use nothing else. Light and dark are two sets of values, switched
by `data-theme` on `<html>`. The palette is the one A3 gave levtrap, extended
for the scene.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--scene` | `#e9ecf1` | `#090c11` | the table the trap is drawn on |
| `--surface`, `--island` | `#ffffff` | `#151a22` | islands, inspector, dock |
| `--surface-2` | `#eceef2` | `#1c222c` | hover, field units, table heads |
| `--border` | `#d5d9e0` | `#2b3340` | hairlines |
| `--text`, `--text-muted`, `--text-faint` | `#171a21`, `#5a6170`, `#8a92a0` | `#e6e8ee`, `#98a0b0`, `#6b7484` | text; never a data colour |
| `--accent` | `#c42a3b` | `#ff5c6c` | the wordmark |
| `--light` | `#d0303f` | `#ff4d5e` | laser light in the scene (infrared; a visible wavelength takes its own colour) |
| `--glass` | `#5fa8c4` | `#6fc3e0` | lenses |
| `--metal`, `--metal-rf` | `#aeb6c2`, `#7fb8c8` | `#4a5361`, `#2f6f86` | electrodes; the two rod pairs |
| `--particle` | `#6d28d9` | `#a78bfa` | the particle |
| `--select` | `#2563eb` | `#60a5fa` | selection, focus ring, links |
| `--ok`, `--warn`, `--danger` | `#15803d`, `#b45309`, `#b91c1c` | `#4ade80`, `#fbbf24`, `#f87171` | the verdict; always with a shape and a sentence |
| `--axis-x`, `--axis-y`, `--axis-z` | `#eb6834`, `#1baf7a`, `#2a78d6` | `#d95926`, `#199e70`, `#3987e5` | the three axes: scene axes, strip, plots |

The three axis colours were checked as a set, against both surfaces, for
colour-blind separation (worst pair ΔE 9.2 light, 9.4 dark, target 8),
normal-vision separation (24.0 and 20.9, floor 15) and contrast. The green
is below 3:1 on white, so it never carries meaning alone: every series is
also named in text, and the plot has a table.

Type: IBM Plex Sans for text, JetBrains Mono for values typed or read as
data (fields, labels, tables). Sizes: 12 to 13 px for controls, 15 px for
text, 23 px for the headline numbers. Controls are 32 px high, 38 px on a
touch screen. Islands have a 12 px radius and one shadow.

## 9. Copy

* **A label is a few words.** "Power", "RF frequency", "Interferes with".
  No colon, no unit in the label: the unit is in the field.
* **A note is one sentence.** It says what the reader needs to do or know,
  nothing else.
* **Sentence case** everywhere. No exclamation marks.
* **Say what is, not what went wrong inside.** "Not computed yet: a Paul trap
  together with a beam." Not "UnsupportedSetup".
* **The engine's sentences are shown as they are.** The screen adds the name
  of the part in front, and nothing else.
* **Numbers:** three significant figures, SI prefix, a real minus sign, a
  thin "·" between values of a triple. A field keeps what was typed (up to
  six figures), but a value the screen worked out shows four (#119,
  `DERIVED_DIGITS`): the mass from the radius, the waist from the NA (or the
  NA from the waist, whichever was not typed), a material's n and k, and
  Design's targets until one
  is typed (321.7 kHz, not 321.733 kHz). Files and exports keep full
  precision.
* **Symbols** are set with real subscripts wherever they appear, as in the
  results strip: k<sub>B</sub>T, f<sub>x</sub>, T<sub>eff</sub>,
  γ<sub>fb</sub>/2π (#119). Strings write them `k_{B}T` (`src/lib/notation.ts`);
  `Notation` sets them as `<sub>` in HTML and as a lowered `<tspan>` in a
  plot's SVG, so an exported SVG or PNG keeps them. A menu's `<option>`
  cannot hold a subscript, so the Sweep's output menu says "Depth" and the
  plot's axis says "Depth (k<sub>B</sub>T)".
* **Names:** parts are named by kind and numbered only when there are two
  ("Beam", then "Beam 1" and "Beam 2").
* **A shared link** shows the page's title, "levtrap: optical and Paul traps
  for levitated particles, in your browser", a one-sentence description and
  a picture of the tweezer as the scene draws it (#112). The texts are in
  `src/lib/site.ts`; `src/app/layout.tsx` turns them into the Open Graph and
  Twitter tags, with absolute addresses on the public site. The icon is a
  laser focus in the laser red holding a particle in the particle violet,
  on graphite (`src/app/icon.svg`); the touch icon is the same, square
  (iOS rounds it). `scripts/preview-image.mjs` draws
  `public/og-image.png`, `apple-icon.png`, `public/favicon.ico` (RGBA images,
  which Turbopack needs; linked from `layout.tsx`, since Next under Turbopack
  leaves out the link of `app/favicon.ico` when there is a base path) and the README's
  `docs/screenshot.png` from the built app; run it again when the scene's
  look changes. The old site's redirect pages (`scripts/redirects.ts`)
  carry the same tags and icons, since link previews do not follow a
  redirect.
* **Who made it:** Help → About names the authors and the group
  (Hoàng Nguyễn and Kelvin Ho, Macroscopic Quantum Optics, Aalto
  University), links to the README's "How to cite", and keeps the credit
  to OTT and its licence.

## 10. Where every input of the old site goes

The full checklist, outputs included, with what was dropped and what is to
be ticketed, is `docs/PARITY.md` (E2).

`web/index.html` (trap simulator):

| Old input | Now | Note |
|---|---|---|
| Preset | visible: preset picker | On a first visit and in the file menu. |
| Material | visible: Particle | |
| Radius | visible: Particle | |
| n, k, density | Advanced: Particle | Follow the material. |
| Medium index | Advanced: Environment | |
| Wavelength | visible: Beam | Per beam now. |
| Total power | visible: Beam, as Power | Each beam has its own power. |
| Mode family, mode indices | Advanced: Beam | |
| Polarisation | visible: Beam | |
| NA and waist, linked | visible: Lens | |
| Add a second, coherent beam | visible: Add field, then Beam: Interferes with | A beam is a field like any other. |
| Component ratio P₂/P₁ | removed | Replaced by each beam's own power. |
| Relative phase | visible when beams interfere: Beam | |
| Auto power split for a dark focus | removed | A helper, not an input. Decision 6. |
| Multipole switches (ED, MD, EQ, MQ, n ≥ 3) | removed | Unphysical switches for teaching. Decision 6. |
| Overlay dipole approximation | Plots drawer: Forces (D5) | A plot option, not part of the setup. |
| z range, x and y range, points per line | removed | The engine chooses the scan; the plot gets a Fit button (D5). |
| Temperature | visible: Environment | |
| Draw the optical axis horizontal or vertical | removed | z is horizontal; gravity's direction says how the trap stands. |
| 3D view: build, intensity or gradient, three cut planes, glow, contrast, log brightness, show particle, force arrows, reset | Show menu (D3): intensity slice, force arrows, trap axes | The scene is always there; nothing to build. The sliders go. |
| Sweep: vary, from, to, steps, show, run, cancel | Plots drawer: Sweep (D5) | |
| "Start here" panel, "What am I looking at?" notes, glossary | removed | Every number explains itself, starting with a plain sentence; the help is five lines, plus a folded Conventions section (#71) and a folded Validation section, each preset's check, source and papers (#119); on a phone Help scrolls within the window. Conventions: beam frames, the phase reference, the power of beams that interfere, the NA ↔ waist mapping (#64), which lens is the trapping lens (#97), and what Depth and Reheating include. Its About section links Source, Docs, Validation (docs/validation/README.md: the checks of the physics, each with its test, and every paper's status) and Report a problem, and names the page's build and the engine's (#111). |

`web/lens.html` (lens tilt), all in E1:

| Old input | Now |
|---|---|
| Tilt about x, tilt about y | visible: Lens, when its type is the asphere |
| Decentre x (and now y) | Advanced: Lens (asphere) |
| Pivot point | gone: the lens tilts about its centre, as the old page's default |
| Beam diameter | visible: Lens (asphere) |
| Wavelength, power, polarisation | visible: Beam |
| Particle inputs, temperature | Particle, Environment |
| Sweep | Plots drawer: Sweep |

Old outputs: z_eq is in the verdict and under More; f_x, f_y, f_z and the
depth are the strip; scattered power and mass are under More; the recoil
ratio became the Heating tab; Q_sca, Q_abs, absorbed power and N_max move
into the explanations (D4). The force curves are the Forces tab; the force
map becomes an overlay of the scene (D3); the multipole bars became the
"Scattered by multipole" row under More (#80); the per-order switches wait
for decision 6.

New inputs with no old counterpart: charge, pressure, gas, the Paul trap,
gravity, a beam's direction and focus position.

## 11. What the prototype is not

* A setup is checked in the browser by `src/engine/validate.ts`, a port of
  `setup.parse` with the same messages, before it is autosaved, opened from
  a file or loaded from a link.
* The unit-aware fields are written here, not ported from QUOP (its code was
  not reachable from this work). Radius, diameter and mass are linked, as
  are NA, waist and half-angle (`src/lib/linked.ts`).
* Presets are example values. Each card carries one small badge for what its
  numbers are checked against (#119, `presetBadge`): "from a checked paper"
  (green) once a verified paper replaces the example; "differs from a paper"
  (amber) where a verified paper on the trap type gives other numbers (C4:
  the tweezer, Jain et al. #61 and Zheng et al. #70), even though OTT v1's
  own sphere benchmark holds, since that benchmark is another sphere
  (1.2 µm polystyrene in water, a beam given by its angle); "checked against
  OTT" (green) where the tests run OTT on the preset's own beams (the WS₂
  bottle beam: OTT run in MATLAB, its forces on a sphere 2 nm smaller); and
  "paper comparison pending" otherwise. Hovering the badge says why in a
  sentence, and each OTT sentence says how its test differs from the
  preset. The rest, which used to crowd every card and close
  the dialog (the source, issue numbers, the papers waiting), is in
  Help → Validation (`presetDetails`): per preset its badge, the check, where
  the values come from, and each paper still to compare or that levtrap
  disagrees with, linked to its DOI, then the link to `docs/validation`. The
  picker ends with one line pointing there. The papers come from
  `docs/validation/references.json` (C3). A verified entry the schema can
  hold replaces the example and is cited (`buildPresets`, tested). A
  verified entry levtrap disagrees with beyond its tolerance (C4: an issue
  and `known_disagreement`) is named in Help → Validation with its issue, but
  does not replace the example: today the tweezer's paper, Jain et al. 2016
  (#61). When the entry has a `check` (what levtrap does match, and on which
  unstated parameter; a test in `tests/test_literature.py` holds it), the
  check is given instead of the bare disagreement (#111): "Jain et al. …:
  levtrap gives the paper's frequencies within about 6 % with the objective
  filled to 0.7; the paper does not give its filling (issue #61)".
* One preset is illustrative only (#52): the WS₂ bottle beam, a dark trap
  after Illetschek et al., arXiv:2607.09896, as the old site had it. Its card
  is tagged "illustrative"; Help → Validation says it is not validated, and
  that the paper does not give the power split (the split that darkens the focus is used,
  0.37 : 0.63 of 0.8 W, as `examples/paper_2607_09896.py` computes). It
  becomes a cited setup once C3 verifies a dark-trap reference. A second
  illustrative preset, "WS₂ counter-propagating bottle beams" (#97), is the
  mirror-symmetric four-beam trap of #71 and #76: the same pair along +z and
  along −z (Circular −, phases swapped), each pair at half the power, all four
  coherent with beam 1. The sphere sits at the dark focus, z = 0.
* The Sweep sweeps one input at a time; a two-dimensional map is not built.

## 12. Decisions for a human

1. **The scene: a drawing or a free 3D view?** D3 made the 3D view the
   default, opening at an oblique Fit view that reads like the prototype's
   drawing; the flat drawing remains for thumbnails and without WebGL.
   The other option was to keep the flat drawing as the default and offer
   3D as a second view.
2. **The drawing as the navigation.** A part is clicked where it is drawn;
   its name and key values are one Show → Labels away (off by default since
   #222, which also removed the desktop's row of parts). The alternative is a
   list of parts in a side panel. The drawing keeps the screen to one place
   to look.
3. **The lens is its own part.** Its inputs (NA today; tilt, decentre and
   beam diameter with E1) are not mixed with the beam's.
4. **A first visit opens the picker over a working tweezer.** The
   alternative is no picker until asked for.
5. **Pressure reads in mbar** (the setup stores Pa). Pa and Torr are in the
   unit selector.
6. **Teaching switches and the dark-focus helper are gone from the screen.**
   E2 asks for a human decision on the multipole switches. The dark-focus
   power split could come back as an action on a pair of interfering beams.
7. **Example presets.** Is it right to ship presets with example values
   (badged "paper comparison pending" or "differs from a paper"; Help →
   Validation says "Example values, not from a paper yet") until C3 has
   verified entries? The Paul presets
   use 30 elementary charges so that the linear trap of ARCHITECTURE §4
   (300 V, 5 kHz, r₀ 1 mm) is stable with q = 0.32.
8. **The look.** Colours, type and density as in the screenshots.

## 13. The screenshots

`npm run test:e2e` photographs the walkthroughs; `npm run shots` copies them
to `design/screens/` as lossless WebP. [`design/README.md`](design/README.md)
shows them in order. Names end in the view and the theme.

| File | Shows |
|---|---|
| `w1-1-first-visit-*` | Task 1, "what are my trap frequencies at 200 mW?": a first visit, the picker over the tweezer. |
| `w1-2-answer-*` | The answer without a click: the strip gives the frequencies; the drawing has no labels (#222; the phone's beam chip says 200 mW). |
| `w1-3-beam-selected-*` | The beam selected, its three inputs. |
| `w1-4-power-changed-*` | 100 mW typed with its unit; the strip has followed. |
| `w2-1-add-field-*` | Task 2, "add a counter-propagating beam": the Add field menu. |
| `w2-2-beam-added-*` | The second beam and its lens, selected. The scattering forces cancel: the particle moves back to the focus and the trap is stiffer. |
| `w2-3-standing-wave-*` | The two beams made to interfere: a standing wave, 1.06 MHz along the beams. |
| `w3-1-presets-*` | Task 3, "is my Paul trap stable at 5 kHz?": the picker, opened from the file menu. |
| `w3-2-answer-*` | The linear Paul trap at 5 kHz: "Stable trap. Mathieu q = 0.32 on x and y." |
| `w3-3-unstable-*` | At 2.5 kHz: not stable, in the engine's words. |
| `explain-frequency-*` | A number explaining itself. |
| `more-*` | The numbers behind the headline ones. |
| `forces-*`, `heating-*` | The two real tabs of the drawer. |
| `recomputing-*` | A result on its way: the old numbers stay, dimmed. |
| `unstable-tweezer-*` | A tweezer at NA 0.3: no stable trap. |
| `invalid-*` | A Paul trap added to a neutral particle: the setup is invalid and the strip names the part to fix. |
| `drawer-phone-*` | The drawer at 375 px. |
| `ui-polish-*` | #81: the dark trap's labels staggered, the plots row of a Paul trap without light (its plots that cannot compute hidden, #221), the Forces and Spectrum labels clear of the data, the parts row kept above a selected part at 375 px. |
| `phone-width-*` | #103: the dark trap's strip at 375 and 320 px with the kelvin figure under the depth; the tab row faded at its start and its end (at 320 px since #221: four tabs and More fit at 375), light and dark; the parts row scrolled to its end. |
| `newcomers-*` | #113: the picker's two sentences and "start here", the depth explained with its plain sentence first, Play in the scene's corner at 320 and 375 px, a thing to try made from the picker with its line on screen; desktop and phone, light and dark. |
| `layout-*` | #109: "Motion with the curl" and the stiffness explained inside the window with Heating open; Heating's labels apart in a 600 px window (`small`); the top bar at 320 px, with a mouse and with a touch screen; the dark trap's verdict on a phone, folded and unfolded; light and dark. |
| `release-help-*` | #111: Help → About with the build string, the engine, and the Validation and Report a problem links; desktop, 375 and 320 px, light and dark. |
| `materials-gap-*`, `sweep-index-*`, `sweep-density-paul-*`, `sweep-python-*`, `stability-*` | #120: GaP picked for the tweezer's sphere, with Bond's n at 1064 nm and its sources; an index sweep of the tweezer's sphere and a density sweep of the linear Paul trap; the Sweep's settings as a Python script, light and dark; the Stability tab for the linear Paul trap at 5 kHz (desktop light and dark, phone) and at 2.5 kHz, outside the region; `stability-paul-light-*`, the same trap at 2.5 kHz with the tweezer's beam added: the RF's own point outside the region, the sentence giving the full a and the engine's stable verdict. |
| `scene-declutter-*`, `scene-label-dragged-*` | #222: the tweezer and the linear Paul trap without labels or a row of parts, "Environment" beside Add field, the scale bar, axes, gravity's arrow and Sketch | To scale in the real lower right corner beside the floating strip; the particle's label dragged aside with its leader, labels on. |
| `checks-*` | #224: How levtrap is checked, on a desktop and a phone; each paper's values beside levtrap's, Agrees or Differs. |
| `lens-arrow-*`, `zoom-inset-*` | #225, #226: To scale, the pill at the edge pointing to the ideal lens and to the asphere with its distance; Play to scale with the magnified inset. |
| `plots-row-*`, `engine-failed-*` | #221: the plots row in words with More open, the row no wider than the strip, Potential open with its caption; More open and its plot shown in the row at 320 and 375 px; the red "⚠ Engine" tag in the title row when the engine did not start, at desktop, 375 and 320 px. |
| `help-about-*`, `engine-loading-*` | #112: Help → About with the authors, the group and How to cite; the engine's first download counted in megabytes on a phone. |
| `remember-saved-*` | #120: after a reload, the tweezer at 100 mW shows its saved result at once, tagged "Saved result", while the engine computes it again; desktop, 375 and 320 px, light and dark. |
| `compare-*` | #120: the tweezer pinned, then at 1550 nm: each frequency's ratio to the pinned one, the depth's, the explanation with the pinned value, and More with every row's change; on a phone (375 and 320 px) the two counter-propagating beams against the pinned tweezer, the compare line on one row; light and dark. |
| `engine-restart-*`, `large-particle-*`, `too-large-particle-*` | #122: the engine restarting after a long solve no one waits for any more; a 2.5 µm sphere at 1064 nm computed with its warning; a 10 µm one refused, naming the particle. |
| `fixes-*` | #119: the particle labelled `r 100 nm` with Diameter under Radius; a 2 µm sphere whole in the fitted scene; the picker's badges with its pictures drawn at once (desktop light and dark, phone); Help → Validation with each preset's check, source and papers; the Spectrum with T<sub>eff</sub> and k<sub>B</sub>T set as subscripts; four figures in worked-out fields and Design's targets; a radius sweep of the depth, its axis titled in nm and its title in k<sub>B</sub>T; Help with ⌘ on a Mac. `presets-sources-*`, `presets-ws2-*` and `newcomers-picker-*` are retaken with the badges, `release-help-*` with Help's Validation fold. |

## 14. What this was built without

The ticket asks to read `BUILDER.md` and `DESIGN.md` of QUOP
(`kakitkelvinho/quop`) for the patterns. That repository was not readable
from the session that built this, so the patterns were taken from their
description in `docs/ARCHITECTURE.md` §7: islands, an inspector only for the
selection, progressive disclosure, snapshot undo. Someone who knows QUOP
should check the prototype against it.
