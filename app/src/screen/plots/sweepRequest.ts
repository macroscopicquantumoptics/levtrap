/**
 * "Find the limit" (#200): a field in the inspector asks the Sweep tab to
 * open on its own input, so a question like "what is the biggest sphere?" is
 * answered by a sweep rather than by trying values by hand.
 */
import { createContext, useContext } from "react";

export interface SweepRequest {
  /** the sweep parameter's id (plots/sweep.ts), e.g. "beam0-power" or "particle-radius" */
  param: string;
  /** a new request each time, even for the same input */
  tick: number;
}

let current: SweepRequest | null = null;
const listeners = new Set<() => void>();

export function requestSweep(param: string): void {
  current = { param, tick: (current?.tick ?? 0) + 1 };
  for (const l of listeners) l();
}

export function subscribeSweepRequest(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const sweepRequest = (): SweepRequest | null => current;

/** Opens Sweep on an input; null where there is no drawer to open (a preview). */
export const FindLimitContext = createContext<((param: string) => void) | null>(null);
export const useFindLimit = () => useContext(FindLimitContext);
