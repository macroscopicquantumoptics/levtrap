/**
 * The guided tours: each step points at one control on the screen and says
 * what to do with it. No React here; Tour.tsx draws them. A step's target is
 * a list of CSS selectors, and the first one on screen is highlighted (the
 * particle is where it is drawn on a wide screen, or its label with Show →
 * Labels on, and a chip in the parts row on a narrow one). A step with `until` moves on by itself once the user
 * has done what it asks; Next always works too.
 *
 * The two tutorials follow docs/tutorials/dark-trap.md and
 * docs/tutorials/cavity-cooling.md: a change to one belongs in the other.
 */
import { tutorialUrl } from "../../lib/version.ts";
import type { PresetId } from "../presets.ts";

export type TourId = "screen" | "dark-trap" | "cavity";

/** Done when this selector is on screen, or when this test passes. */
export type Until = string | ((doc: Document) => boolean);

export interface TourStep {
  /** selectors, tried in order; none (or none on screen): the card stands in the middle */
  target: string[];
  title: string;
  body: string;
  until?: Until;
}

export interface Tour {
  id: TourId;
  title: string;
  /** one line for the Help menu */
  summary: string;
  /** a tutorial's written page, with its Python script; none: a tour of the screen */
  page?: string;
  /** the preset loaded when the tour starts; none: the setup on screen stays */
  preset?: PresetId;
  steps: TourStep[];
}

const id = (testId: string) => `[data-testid="${testId}"]`;
/** The particle: its label in the drawing, its chip in the parts row, or (labels off, #222) where it is drawn. */
const PARTICLE = ['[data-testid="scene"] button[data-part="particle"]', '[data-testid="parts"] [data-part="particle"]', id("particle-spot"), '[data-testid="scene"] g[data-part="particle"]'];
const PARTICLE_OPEN = '[data-testid="inspector"][data-part="particle"]';

/** The radius field shows `nm` and the user has left it. */
const radiusIs = (nm: string) => (doc: Document) => {
  const input = doc.querySelector<HTMLInputElement>(id("field-particle-radius"));
  return Boolean(input && doc.activeElement !== input && input.value.trim() === nm);
};

export const TOURS: Tour[] = [
  {
    id: "screen",
    title: "Tour the screen",
    summary: "What each control does, in a dozen steps",
    steps: [
      {
        target: [id("scene")],
        title: "The drawing",
        body: "Your trap. Click a part to change it; Show → Labels names every part.",
      },
      {
        target: PARTICLE,
        title: "Select the particle",
        body: "Click the particle. Its settings open on the right.",
        until: PARTICLE_OPEN,
      },
      {
        target: [id("inspector")],
        title: "Settings",
        body: "Type a value, with a unit if you like (300 nm, 0.2 W), and press Enter. Esc puts the old value back. Close the panel with × or Esc.",
      },
      {
        target: [id("add-field")],
        title: "Add field",
        body: "Adds a beam, a Paul trap, a cavity or gravity. Each arrives with working values.",
      },
      {
        target: [id("verdict")],
        title: "The verdict",
        body: "Whether the particle is held: \"Stable\" beside the title, or a sentence under the numbers when something is wrong. It follows every change.",
      },
      {
        target: [id("freq-x"), id("results")],
        title: "The numbers",
        body: "The trap frequencies along each axis and the depth. Click a number to see what it means and how it is computed.",
      },
      {
        target: [id("strip-menu")],
        title: "More numbers",
        body: "In the ⋯ menu: everything else (position, stiffness, scattering, heating and, with a cavity, the cooling), and Pin to compare.",
      },
      {
        target: [id("tabs-scroll"), id("tab-forces")],
        title: "Plots",
        body: "Forces, potential, sweeps over any input, the radiation pattern, heating and more. Click a tab to open it.",
      },
      {
        target: [id("play-motion")],
        title: "Play",
        body: "Watch the particle move in the trap. It works only when the trap is stable.",
      },
      {
        target: [id("show-menu")],
        title: "Show",
        body: "Labels, grid, force arrows, the intensity slice, the radiation pattern and the true scale.",
      },
      {
        target: [id("undo")],
        title: "Undo and redo",
        body: "Every edit is one step back. Your setup is kept between visits.",
      },
      {
        target: [id("file-menu")],
        title: "The menu",
        body: "Start from a preset, save or open a setup, copy a share link or the Python that computes these numbers, and export the results.",
      },
      {
        target: [id("tutorials")],
        title: "Tutorials",
        body: "Guided tutorials that rebuild a paper's setup, each with its written page. Start this tour again from here.",
      },
      {
        target: [id("help")],
        title: "Help",
        body: "How the screen works, the conventions, the validation and how to cite.",
      },
    ],
  },
  {
    id: "dark-trap",
    title: "Tutorial: the dark trap",
    summary: "A WS₂ sphere past a dark focus, as in arXiv:2607.09896",
    page: tutorialUrl("dark-trap.md"),
    preset: "ws2-bottle",
    steps: [
      {
        target: [id("setup-name")],
        title: "The WS₂ bottle beam",
        body: "The tour loaded this preset: a WS₂ sphere near the focus of a bottle beam, whose centre is dark. Undo brings back your setup.",
      },
      {
        target: PARTICLE,
        title: "Select the particle",
        body: "Click the particle to open its settings.",
        until: PARTICLE_OPEN,
      },
      {
        target: [id("field-particle-radius")],
        title: "Set the radius",
        body: "Type 298 in Radius and press Enter. The paper's sphere has a radius of 298 nm; the preset opens at 300 nm.",
        until: radiusIs("298"),
      },
      {
        target: [id("verdict")],
        title: "The verdict",
        body: "The force holds the sphere just downstream of the dark focus. But the circularly polarised light pushes it round the axis, and at 10⁻⁶ mbar nothing damps that: it spirals out. The gas damps it enough above 12.2 mbar.",
      },
      {
        target: [id("freq-z"), id("results")],
        title: "The frequencies",
        body: "About 12 kHz across the beam and 16 kHz along it. The paper's Fig. 2b gives about 16 kHz along it.",
      },
      {
        target: [id("strip-menu")],
        title: "Open More",
        body: "Click ⋯, then More numbers, to see the heating.",
        until: id("more-numbers"),
      },
      {
        target: [id("more-recoil"), id("more-numbers")],
        title: "Photon recoil",
        body: "Γ/Ω is 0.494 along z. The paper gives 0.025: its formula counts only the scattered photons, while the app also counts the photons taken out of the beam. The written tutorial splits the two.",
      },
      {
        target: [id("tab-sweep")],
        title: "Open the Sweep tab",
        body: "Click Sweep to redo Fig. 2.",
        until: '[data-testid="drawer"][data-tab="sweep"]',
      },
      {
        target: [id("sweep-controls")],
        title: "Sweep the radius",
        body: "Choose Particle · radius, sweep it from 289 to 307 nm and press Run. Then plot the frequencies or the equilibrium.",
      },
      {
        target: [],
        title: "Done",
        body: "You have the trap of the paper. The written tutorial, with the Python script that prints the same numbers, is under Tutorials, at the top right.",
      },
    ],
  },
  {
    id: "cavity",
    title: "Tutorial: cooling with a cavity",
    summary: "Add a cavity to a tweezer and read the cooling",
    page: tutorialUrl("cavity-cooling.md"),
    preset: "tweezer",
    steps: [
      {
        target: [id("setup-name")],
        title: "The tweezer",
        body: "The tour loaded the default tweezer: a silica sphere in a focused beam. Undo brings back your setup.",
      },
      {
        target: [id("add-field")],
        title: "Add field",
        body: "Click Add field.",
        until: id("add-cavity"),
      },
      {
        target: [id("add-cavity"), id("add-field")],
        title: "Add a cavity",
        body: "Click Cavity.",
        until: '[data-testid="inspector"] [data-testid^="field-cavity"]',
      },
      {
        target: [id("inspector")],
        title: "The cavity of Delić et al.",
        body: "Its defaults are the cavity of Delić et al., Science 2020: length 10.7 mm, finesse 73 000, mode waist 41.1 µm, detuning −315 kHz, with the particle at a node.",
      },
      {
        target: [id("verdict")],
        title: "Wait for the verdict",
        body: "Wait until it says Stable.",
      },
      {
        target: [id("strip-menu")],
        title: "Open More",
        body: "Click ⋯, then More numbers.",
        until: id("more-numbers"),
      },
      {
        target: [id("more-cavity-cooling"), id("more-numbers")],
        title: "Read the y values",
        body: "Three rows belong to the cavity: coupling, cooling rate and occupation. Along y: g/2π ≈ 144 kHz, about 7.8×10⁵ /s and an occupation of about 0.42. The beam is polarised along x, so the cavity lies along y and cools y.",
      },
      {
        target: [id("more-cavity-cooling"), id("more-numbers")],
        title: "How it is computed",
        body: "Click Cavity cooling rate.",
        until: id("explain"),
      },
      {
        target: [id("explain")],
        title: "The formula",
        body: "The cooling rate is A₋ − A₊: A₋ removes phonons, A₊ adds them. Change the detuning in the cavity's settings and watch them move.",
      },
    ],
  },
];

export function tourById(tourId: string | null | undefined): Tour | undefined {
  return TOURS.find((t) => t.id === tourId);
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The gap between the highlight and the card, and the card and the window's edge. */
const GAP = 12;
const EDGE = 8;

/**
 * Where the card goes: below the target if it fits, else above, else beside
 * it, else over it at the bottom of the window; always inside the window.
 * No target: the middle of the window.
 */
export function placeCard(target: Rect | null, card: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const clampX = (x: number) => Math.min(Math.max(x, EDGE), Math.max(EDGE, view.width - card.width - EDGE));
  const clampY = (y: number) => Math.min(Math.max(y, EDGE), Math.max(EDGE, view.height - card.height - EDGE));
  if (!target) return { left: clampX((view.width - card.width) / 2), top: clampY((view.height - card.height) / 2) };
  const centreX = clampX(target.left + target.width / 2 - card.width / 2);
  const below = target.top + target.height + GAP;
  if (below + card.height <= view.height - EDGE) return { left: centreX, top: below };
  const above = target.top - GAP - card.height;
  if (above >= EDGE) return { left: centreX, top: above };
  const centreY = clampY(target.top + target.height / 2 - card.height / 2);
  const right = target.left + target.width + GAP;
  if (right + card.width <= view.width - EDGE) return { left: right, top: centreY };
  const left = target.left - GAP - card.width;
  if (left >= EDGE) return { left, top: centreY };
  return { left: centreX, top: clampY(view.height - card.height - EDGE) };
}

/** Whether a step's `until` holds now. */
export function isDone(until: Until | undefined, doc: Document): boolean {
  if (!until) return false;
  if (typeof until === "function") return until(doc);
  const el = doc.querySelector(until);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 || r.height > 0;
}
