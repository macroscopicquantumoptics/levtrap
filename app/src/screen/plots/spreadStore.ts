/**
 * The last "How sure?" table (#159), kept for the setup it was computed for,
 * so the results strip can show each number's range beside it once the user
 * has run the panel. One table at a time: a new run replaces it.
 */
import { useSyncExternalStore } from "react";
import type { Setup } from "../../engine/types.ts";
import { canonical } from "../model.ts";
import type { SpreadTable } from "./spread.ts";

let current: { key: string; table: SpreadTable } | null = null;
const listeners = new Set<() => void>();

export function setSpread(setup: Setup, table: SpreadTable | null): void {
  current = table ? { key: canonical(setup), table } : null;
  for (const l of listeners) l();
}

export function spreadFor(setup: Setup): SpreadTable | null {
  return current && current.key === canonical(setup) ? current.table : null;
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

/** The table for this setup, or null: re-renders when a run adds to it. */
export function useSpread(setup: Setup): SpreadTable | null {
  const snap = useSyncExternalStore(subscribe, () => current, () => null);
  return snap && snap.key === canonical(setup) ? snap.table : null;
}

/**
 * "Lens: not stated" (#273): How sure? adds the lens model, the Gaussian of the NA against the ideal objective
 * filled to 0.7-1.0, as one more input. One choice for the session (paper mode sets it for a paper whose lens
 * is not stated, #272).
 */
let lensUnknown = false;
const lensListeners = new Set<() => void>();

export function setLensUnknown(on: boolean): void {
  lensUnknown = on;
  for (const l of lensListeners) l();
}

export function useLensUnknown(): boolean {
  return useSyncExternalStore(
    (l) => (lensListeners.add(l), () => void lensListeners.delete(l)),
    () => lensUnknown,
    () => false,
  );
}
