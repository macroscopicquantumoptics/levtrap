/**
 * Autosave: the setup being edited is kept in localStorage, so a reload or a
 * new visit opens where one left off. Versioned, and checked on the way back
 * in by the same rules as the engine (engine/validate.ts): a saved setup that
 * no longer validates is not opened, and the screen says why.
 *
 * The last result the engine computed for that setup is kept with it (#120),
 * tagged with the build that computed it (lib/version.ts resultBuild). A
 * reload shows it at once, marked as the saved result, until the engine has
 * computed the setup again. It is dropped, never shown, when it belongs to
 * another setup or the page is another build (or a build that does not pin
 * its code down): so a number from other code is never on screen as this
 * page's, not even marked.
 *
 * A pinned setup (#120), to compare with while editing, is kept beside it
 * under its own key, with its result and that result's build; a result from
 * another build is dropped and the engine computes the pinned setup again.
 */
import type { Result, Setup } from "../engine/types.ts";
import { SetupError, validateSetup } from "../engine/validate.ts";
import { canonical } from "./model.ts";
import { presetById, type Preset } from "./presets.ts";

export const AUTOSAVE_KEY = "levtrap.setup";
export const PIN_KEY = "levtrap.pin";
const FORMAT = 1;

/** A result kept in the browser, with where it came from. */
export interface SavedResult {
  /** canonical(setup) of the setup it was computed for */
  key: string;
  /** lib/version.ts resultBuild() of the page that kept it */
  build: string;
  result: Result;
  /** the engine that computed it, as the exports name it (lib/version.ts Provenance.engine) */
  engine: string;
  /** ISO 8601, when it was computed */
  computed: string | null;
}

interface Saved {
  format: number;
  /** the setup as edited (not normalised, so a preset still reads as itself) */
  setup: Setup;
  /** the preset it started from */
  preset: string;
  /** the last result computed for `setup` (#120); absent before one was */
  result?: SavedResult;
}

/** Minimal Storage, so tests can pass a fake. */
export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type Restored =
  | { kind: "none" }
  | { kind: "restored"; setup: Setup; preset: Preset; result?: SavedResult }
  | { kind: "refused"; reason: string };

export function saveSetup(store: Store, setup: Setup, preset: Preset, result: SavedResult | null = null): void {
  const saved: Saved = { format: FORMAT, setup, preset: preset.id, ...(result && result.key === canonical(setup) ? { result } : {}) };
  try {
    store.setItem(AUTOSAVE_KEY, JSON.stringify(saved));
  } catch {
    // storage full or blocked: autosave is a convenience; try again without the result
    if (!saved.result) return;
    try {
      store.setItem(AUTOSAVE_KEY, JSON.stringify({ ...saved, result: undefined }));
    } catch {
      // nothing more to do
    }
  }
}

/** Whether a stored result looks like one (the parts the strip reads), so a damaged one is not shown. */
function isResult(r: unknown): r is Result {
  const x = r as Partial<Result> | null;
  return Boolean(x && typeof x === "object" && typeof x.stable === "boolean" && Array.isArray(x.modes) && x.depth && typeof x.depth.kT === "number" && Array.isArray(x.warnings));
}

/**
 * The saved result, when it may be shown for `setup` on a page of `build`:
 * computed for this very setup, by this very build. null otherwise.
 */
export function usableResult(saved: unknown, setup: Setup, build: string | null): SavedResult | null {
  if (!build || !saved || typeof saved !== "object") return null;
  const s = saved as Partial<SavedResult>;
  if (s.build !== build || s.key !== canonical(setup) || !isResult(s.result)) return null;
  return { key: s.key, build: s.build, result: s.result, engine: typeof s.engine === "string" ? s.engine : "", computed: typeof s.computed === "string" ? s.computed : null };
}

/** `build`: this page's resultBuild(); a saved result from another build is dropped. */
export function restoreSetup(store: Store, fallback: Preset, build: string | null = null): Restored {
  let text: string | null;
  try {
    text = store.getItem(AUTOSAVE_KEY);
  } catch {
    return { kind: "none" };
  }
  if (text === null) return { kind: "none" };
  try {
    const saved = JSON.parse(text) as Partial<Saved>;
    if (saved.format !== FORMAT || !saved.setup) return { kind: "refused", reason: "it was saved in a format this version does not read" };
    validateSetup(saved.setup);
    const result = usableResult(saved.result, saved.setup, build);
    return { kind: "restored", setup: saved.setup, preset: presetById(saved.preset) ?? fallback, ...(result ? { result } : {}) };
  } catch (e) {
    const reason = e instanceof SetupError ? (e.path ? `${e.path} ${e.detail}` : e.detail) : "it could not be read";
    return { kind: "refused", reason };
  }
}

export function forgetSetup(store: Store): void {
  try {
    store.removeItem(AUTOSAVE_KEY);
  } catch {
    // nothing to do
  }
}

/** A setup pinned to compare with (#120). */
export interface Pin {
  setup: Setup;
  /** its name when it was pinned, as the top bar showed it */
  name: string;
  /** its result, kept so a reload compares at once; null: the engine computes it */
  result: SavedResult | null;
}

export function savePin(store: Store, pin: Pin | null): void {
  try {
    if (!pin) store.removeItem(PIN_KEY);
    else store.setItem(PIN_KEY, JSON.stringify({ format: FORMAT, ...pin }));
  } catch {
    // storage full or blocked: try again without the result (the engine computes it after a reload)
    if (!pin?.result) return;
    try {
      store.setItem(PIN_KEY, JSON.stringify({ format: FORMAT, ...pin, result: null }));
    } catch {
      // the pin lasts until the page is closed
    }
  }
}

/**
 * The pinned setup, or null when there is none or it no longer validates (a
 * pin is a convenience: one that cannot be read is dropped without a word).
 * Its result is kept only when it is this build's.
 */
export function restorePin(store: Store, build: string | null): Pin | null {
  try {
    const text = store.getItem(PIN_KEY);
    if (text === null) return null;
    const saved = JSON.parse(text) as Partial<Pin> & { format?: number };
    if (saved.format !== FORMAT || !saved.setup) return null;
    validateSetup(saved.setup);
    return { setup: saved.setup, name: typeof saved.name === "string" ? saved.name : "Pinned setup", result: usableResult(saved.result, saved.setup, build) };
  } catch {
    return null;
  }
}

/**
 * The "Saved result" tag's tooltip: which engine computed it and when, in
 * the reader's own time (the exports keep the ISO 8601 time).
 */
export function savedNote(saved: SavedResult): string {
  const at = saved.computed ? new Date(saved.computed) : null;
  const when = at && !Number.isNaN(at.getTime()) ? `, computed ${at.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : "";
  return `The result saved with this setup on your last visit (${saved.engine ? `levtrap ${saved.engine}` : "this build"}${when}). The engine is computing it again.`;
}
