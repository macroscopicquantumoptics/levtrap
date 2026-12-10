# Build issues from the A prototype

Filed on GitHub as #219 (top bar), #220 (results strip), #221 (plots row), #222 (scene), #223 (hover notes), #224 (checks panel), #225 (lens arrow in To scale), #226 (Play zoom inset). Decisions taken: Along and Side move into the Show menu; the rest-position sentence lives only under More numbers; the "Differs" tag is shown on the tweezer too and the two Jain entries are merged; the To scale lens is an edge arrow and the inset is its own issue; the Sketch scale bar's hover text says it measures the light only. The text below is the earlier draft.

Source: branch `agent/ui-declutter-prototype`, variant A (`?variant=A`, the default). The prototype restyles the real
screen with CSS selectors on partial class names; every issue below means doing it properly (props, real class names,
tests), not merging the prototype. Each is sized for one overnight agent run. Labels when filed: `ready-for-agent`,
or `needs-info` where a human decision is listed under "Decide first".

## 1. Top bar: fewer islands, Spotlight search
- Undo and redo join the first island (file menu, name); "Start over" leaves the bar (it stays in the File menu as "Start from a preset").
- A centred search bar that says only "Search". Opening it lists suggestions at once (the five main results, three plots) and no descriptions; typing filters as today. Ctrl K / ⌘ K as before.
- Show and Fit move to the right island; Tutorials, Help, theme become icon-only; Along and Side leave the bar.
- Search finds "internal temperature", "how hot", "melting" (synonyms for the particle temperature row).
- Done when: the existing e2e for search, undo/redo and Start over pass, updated; a test lists the suggestions before typing.
- Decide first: whether Along and Side are dropped or move into the Show menu.

## 2. Results strip: a table, a calm verdict
- Title "Oscillation frequencies" ("Stiffness" in a liquid), f_x f_y f_z as columns, then rows "Trap depth" (with its scale tag) and "Particle temperature" ("Heating of the bead" in a liquid).
- A calm verdict is a "● Stable" tag by the title; the sentences show only for a warning (spirals out, unstable, notices), under the table, folded after the first sentence.
- Pin and More move into one "⋯" menu in the strip's corner ("Pin to compare", "More numbers").
- The strip is as wide as its table (about 420 px); a liquid's "corner x kHz" sits under its stiffness.
- Done when: every number still opens its explanation; the verdict tests (warnings, notices, pinned compare) pass; a test checks the calm and warning cases.
- Decide first: Hoang agrees the "particle rests 216 nm downstream" sentence may live only under More → Position.

## 3. Plots row and engine status
- Text-only tabs: Forces, Potential, Sweep, How sure?, and "More" for the rest. Plots that cannot work for the setup are hidden, not greyed.
- The engine status line leaves the bottom row: a red "⚠ Engine" tag in the strip title only if the engine failed (full message on hover); loading progress stays in the busy indicator.
- Plot captions stay visible (they say how to read the plot).
- Done when: unavailable-tab tests are updated to "hidden"; a failed engine shows the tag; the drawer resize still works.

## 4. Scene: labels off, Environment button, corner
- Labels on the drawing are off by default; Show → Labels turns them on. Fit frames the whole system, lens included (Sketch scale).
- The row of part chips goes (desktop). The Environment becomes one button in the format of "Add field". The phone keeps the chips. Parts are selected by clicking the drawing or with Search.
- Labels can be dragged out of the way (kept for the session); a drag is not a click.
- Scale bar, axes and Sketch | To scale sit in the real lower-right corner; the scene runs behind the narrow strip and keeps the model clear of it. The switch must stay visible whenever the drawing is a sketch.
- Done when: clicking the particle, a lens, a beam, an electrode and the gravity arrow selects each (e2e); the "Not to scale" cue is on screen in Sketch.
- Decide first: Hoang says what the scale bar means in Sketch mode.

## 5. Notes on hover, and a touch path
- The grey sentence under an input, the line under a part's name, the asides under inspector buttons and the line under a menu entry show only on hover or focus.
- Notes that explain why something is disabled get an (i) button that works by tap.
- Done when: a touch device (Playwright mobile) can read every "why is this disabled" note; keyboard focus shows the notes.

## 6. "How levtrap is checked" in the app
- A "Checks" button opens a panel built from `src/validation/report.json`: each compared paper, its values against levtrap's with ✓/✗, a difference's explanation, and "Open this setup", which loads the paper's preset.
- The strip shows "Checked" or "Differs" for an unedited preset whose paper is compared (hidden when the setup is edited or has no comparison); a click opens the panel.
- The three steps to repeat a check are on the panel (open it, compare, Copy as Python).
- Done when: every "Open this setup" loads the preset the paper names (test over report.json); no number is formatted differently from the strip's.
- Decide first (Hoang): the wording ("1 agree, 3 differ", "Differs" on the tweezer, the first preset); merge the two Jain entries into one paper with two spheres.

## 7. To scale: show the lens, zoom on the particle (needs a design pass)
- In To scale the lens is not drawn. Draw it at its real distance or add an arrow "lens 3 mm →".
- Play: a small inset zooms on the particle while it moves, labelled with its magnification.
- Not an overnight run: it needs a prototype of the inset first.

## 8. Usability test (#137), updated
- Add tasks: "find how hot the particle gets", "find out whether this result has been checked against a paper".
- Run it on the prototype branch before issues 1 to 6 are built, so the findings can reorder them.

## Not filed (ideas)
- A 3D drawing of a pump and a thermometer for the environment (new feature).
- Question cards with a Learn / Lab / Research level (tried, dropped: crammed and obstructed the scene; code is in the branch, `?cards=1`).
