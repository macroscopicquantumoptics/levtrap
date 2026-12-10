/**
 * How long a solve will take, said in words while it runs (#165): "about
 * 20 s: a large sphere, ka ≈ 35" instead of a spinner with no estimate.
 *
 * The cost grows with the size parameter ka = 2π n_medium a / λ (the
 * T-matrix order is ka + 3 ka^⅓) and with each beam. NATIVE is one solve of
 * one 0.8 NA beam measured natively (docs/ARCHITECTURE.md, "Limits"); the
 * machine running the page is calibrated against it from its own last solve
 * (`calibrate`), so Pyodide's slowdown and the computer's speed are measured,
 * not assumed. Until a solve has been timed, Pyodide is taken as 3 times
 * slower (the docs' "several times"). Pure but for the calibration.
 */
import type { Setup } from "./types.ts";

/** [ka, seconds] natively, one beam (docs/ARCHITECTURE.md). */
export const NATIVE: [number, number][] = [
  [1, 2.5], [3, 2.6], [6, 2.3], [9.4, 3.4], [12, 4.6], [16, 4.5], [20, 8.9], [25, 9.9], [30, 14], [40, 16], [50, 22], [60, 35], [80, 75],
];
/** Pyodide against native, before this page has timed a solve of its own. */
export const PYODIDE_GUESS = 3;
/** Below this a solve gets no estimate: the result comes before one could be read. */
export const SAY_FROM = 8;

/** The largest size parameter over the setup's beams (0 without a beam), as `levtrap.setup.size_parameter`. */
export function sizeParameter(setup: Setup): number {
  const n = setup.environment?.medium_index ?? 1;
  return Math.max(0, ...setup.trap.fields.flatMap((f) => (f.kind === "beam" ? [(2 * Math.PI * n * setup.particle.radius) / f.wavelength] : [])));
}

/** The native time of one beam at this ka, linear between the table's rows (flat outside it). */
export function nativeSeconds(ka: number): number {
  if (ka <= NATIVE[0][0]) return NATIVE[0][1];
  for (let i = 1; i < NATIVE.length; i++) {
    const [k1, t1] = NATIVE[i];
    if (ka <= k1) {
      const [k0, t0] = NATIVE[i - 1];
      return t0 + ((ka - k0) / (k1 - k0)) * (t1 - t0);
    }
  }
  return NATIVE[NATIVE.length - 1][1];
}

const beamsOf = (setup: Setup) => Math.max(1, setup.trap.fields.filter((f) => f.kind === "beam").length);

/** This page's speed against the table: the last timed solve's time over its native estimate. */
let factor: number | null = null;

/** Record a solve's own time (Result.time), so the next estimate is in this machine's seconds. */
export function calibrate(setup: Setup, seconds: number): void {
  const native = nativeSeconds(sizeParameter(setup)) * beamsOf(setup);
  if (seconds > 0 && Number.isFinite(seconds)) factor = seconds / native;
}

/** Forget the calibration (tests). */
export function resetCalibration(): void {
  factor = null;
}

export interface Estimate {
  seconds: number;
  ka: number;
  /** "about 20 s: a large sphere, ka ≈ 35"; null when it is quick */
  text: string | null;
}

export function solveEstimate(setup: Setup, backend: "pyodide" | "local"): Estimate {
  const ka = sizeParameter(setup);
  const beams = beamsOf(setup);
  const seconds = nativeSeconds(ka) * beams * (factor ?? (backend === "pyodide" ? PYODIDE_GUESS : 1));
  if (seconds < SAY_FROM) return { seconds, ka, text: null };
  const why = [ka >= 12 ? `a large sphere, ka ≈ ${Math.round(ka)}` : null, beams > 1 ? `${beams} beams` : null].filter(Boolean).join(", ");
  const time = seconds < 90 ? `${Math.round(seconds / 5) * 5 || 5} s` : `${Math.round(seconds / 60)} min`;
  return { seconds, ka, text: `about ${time}${why ? `: ${why}` : ""}` };
}
