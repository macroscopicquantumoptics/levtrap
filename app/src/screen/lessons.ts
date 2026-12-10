/**
 * Learning mode (#142): predict, then reveal. Each lesson asks for a guess
 * before the engine runs, then shows what it computed and two sentences on
 * why. The science is the editor's: the same presets, the same engine, the
 * same numbers. Every reveal is built from the numbers, and lessons.test.ts
 * runs the engine for each lesson and checks the right choice is right, so a
 * lesson cannot go stale.
 */
import type { BeamField, IdealFocus, PaulField, Result, Setup } from "../engine/types.ts";
import { formatNumber, formatSI } from "../lib/format.ts";
import { withField, withParticle } from "./model.ts";
import type { PresetId } from "./presets.ts";

export interface Choice {
  id: string;
  label: string;
}

export interface Lesson {
  id: string;
  /** the guess asked for */
  question: string;
  /** the preset the lesson starts from */
  preset: PresetId;
  /** what the lesson changes; null: it looks at the preset itself */
  change: ((setup: Setup) => Setup) | null;
  choices: Choice[];
  /** which choice the numbers make right */
  answer(before: Result, after: Result): string;
  /** what the engine shows, in one sentence with its numbers */
  reveal(before: Result, after: Result): string;
  /** why, in two sentences */
  why: string;
}

const fx = (r: Result) => r.modes.find((m) => m.name === "x")?.frequency ?? r.modes[0].frequency ?? NaN;
/** how far past the focus the particle rests, along the beam (z) */
const past = (r: Result) => r.equilibrium?.[2] ?? NaN;
const held = (r: Result) => r.stable && !r.dynamics?.unstable;

const beam = (s: Setup) => s.trap.fields.findIndex((f) => f.kind === "beam");
const paul = (s: Setup) => s.trap.fields.findIndex((f) => f.kind === "paul");

export const LESSONS: Lesson[] = [
  {
    id: "power",
    question: "Double the laser power: will the particle swing faster or slower? By how much?",
    preset: "tweezer",
    change: (s) => withField<BeamField>(s, beam(s), { power: 2 * (s.trap.fields[beam(s)] as BeamField).power }),
    choices: [
      { id: "slower", label: "Slower" },
      { id: "same", label: "The same" },
      { id: "sqrt2", label: "Faster, about 1.4 times" },
      { id: "double", label: "Faster, twice as fast" },
    ],
    answer: (b, a) => {
      const r = fx(a) / fx(b);
      return r < 0.97 ? "slower" : r < 1.03 ? "same" : r < 1.7 ? "sqrt2" : "double";
    },
    reveal: (b, a) => `It swings ${formatNumber(fx(a) / fx(b), 3)} times faster along x: ${formatSI(fx(b), "Hz")} becomes ${formatSI(fx(a), "Hz")}.`,
    why: "Twice the light pulls twice as hard, so the trap's spring is twice as stiff. A mass on a spring swings as the square root of its stiffness, and √2 ≈ 1.41.",
  },
  {
    id: "radius",
    question: "Make the sphere three times bigger: does it rest closer to the focus or further past it?",
    preset: "tweezer",
    change: (s) => withParticle(s, { radius: 3 * s.particle.radius }),
    choices: [
      { id: "closer", label: "Closer to the focus" },
      { id: "same", label: "At the same place" },
      { id: "further", label: "Further past the focus, along the beam" },
    ],
    answer: (b, a) => (past(a) > 1.2 * past(b) ? "further" : past(a) < 0.8 * past(b) ? "closer" : "same"),
    reveal: (b, a) => `It rests ${formatSI(past(a), "m")} past the focus instead of ${formatSI(past(b), "m")}.`,
    why: "The light both pulls the sphere into the bright focus and pushes it along the beam. A bigger sphere scatters much more light, so the push grows faster than the pull and the balance moves downstream.",
  },
  {
    id: "na",
    question: "Focus more steeply: raise the lens NA from 0.8 to 0.95. Does the trap get stiffer?",
    preset: "tweezer",
    change: (s) => {
      const i = beam(s);
      const f = s.trap.fields[i] as BeamField;
      return withField<BeamField>(s, i, { focus: { ...(f.focus as Extract<IdealFocus, { NA: number }>), NA: 0.95 } });
    },
    choices: [
      { id: "stiffer", label: "Stiffer" },
      { id: "same", label: "No change" },
      { id: "softer", label: "Softer" },
    ],
    answer: (b, a) => (fx(a) > 1.03 * fx(b) ? "stiffer" : fx(a) < 0.97 * fx(b) ? "softer" : "same"),
    reveal: (b, a) => `It swings ${formatNumber(fx(a) / fx(b), 3)} times as fast along x: ${formatSI(fx(b), "Hz")} becomes ${formatSI(fx(a), "Hz")}.`,
    why: "A steeper cone of light makes a smaller focus, so the brightness falls off over a shorter distance. The pull towards the focus is the slope of the brightness, so it gets steeper too.",
  },
  {
    id: "rf",
    question: "Halve the RF frequency of the Paul trap. Does it still hold the particle?",
    preset: "paul-linear",
    change: (s) => withField<PaulField>(s, paul(s), { rf_frequency: (s.trap.fields[paul(s)] as PaulField).rf_frequency / 2 }),
    choices: [
      { id: "stiffer", label: "Yes, and more firmly" },
      { id: "softer", label: "Yes, but more weakly" },
      { id: "lost", label: "No: it is thrown out" },
    ],
    answer: (b, a) => (!held(a) ? "lost" : fx(a) > fx(b) ? "stiffer" : "softer"),
    reveal: (b, a) =>
      `The voltage's push, Mathieu q, grows from ${formatNumber(Math.abs(b.paul!.q.y), 2)} to ${formatNumber(Math.abs(a.paul!.q.y), 3)}${held(a) ? "" : ", past the 0.91 where the trap stops holding"}.`,
    why: "A Paul trap holds a charge because its field flips before the particle can follow. Too slow a flip lets the particle swing in step with it: above q = 0.91 every swing grows, and the particle is thrown out.",
  },
  {
    id: "dark",
    question: "This WS₂ sphere is held where the light is dimmest. Why?",
    preset: "ws2-bottle",
    change: null,
    choices: [
      { id: "off", label: "The laser is switched off there" },
      { id: "pushed", label: "This sphere is pushed out of bright light, not pulled in" },
      { id: "gravity", label: "Gravity holds it, not the light" },
    ],
    answer: (b) => (b.light?.dark ? "pushed" : "off"),
    reveal: (b) => `The particle sits where the light is ${formatNumber(100 * (b.light?.fraction ?? NaN), 2)} % as bright as the brightest spot nearby.`,
    why: "A sphere about as large as the light's wavelength inside it, with a high index, can answer the light out of step: then the light pushes it from bright to dark instead of pulling it in. Here two beams, opposite in phase, cancel at the focus and leave bright walls around it: the sphere is held in the dark middle.",
  },
];

/** The lesson's setups: the preset's, and after the change (the same, for a lesson that looks at the preset). */
export function lessonSetups(lesson: Lesson, preset: Setup): [Setup, Setup] {
  return [preset, lesson.change ? lesson.change(preset) : preset];
}

/** The score, kept between visits. */
export interface Score {
  /** lesson id → whether the first guess was right */
  guesses: Record<string, boolean>;
}

export const SCORE_KEY = "levtrap:lessons";

export function scoreText(s: Score): string {
  const n = Object.keys(s.guesses).length;
  const right = Object.values(s.guesses).filter(Boolean).length;
  return n ? `${right} of ${n} guessed right` : "No guesses yet";
}
