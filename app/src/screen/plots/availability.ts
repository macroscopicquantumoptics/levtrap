/**
 * Which drawer tabs cannot compute for a setup, and why (#81). A tab that
 * cannot is left out of the plots row (#221); opened anyway (from Search, or
 * kept open while the setup changed), it says why. Only what the setup alone decides is here; what
 * depends on the result (no stable trap) the tab itself says.
 *
 * The radiation pattern's rule mirrors the engine's (`levtrap.solve`, the
 * "pattern" block): every optical field has a pattern (#76), counter-propagating
 * and crossed beams, coherent or not, except a beam focused by an asphere or a
 * parabolic mirror. When the engine computes those too, this rule follows it.
 */
import type { BeamField, Setup } from "../../engine/types.ts";
import type { TabId } from "../Dock.tsx";
import { NO_PAUL } from "./stability.ts";

/** Why the radiation pattern cannot be computed for this setup, or null when it can. */
export function radiationUnavailable(setup: Setup): string | null {
  const beams = setup.trap.fields.filter((f): f is BeamField => f.kind === "beam");
  if (!beams.length) return "There is no light in this trap, so nothing is scattered.";
  if (beams.some((b) => b.focus.kind === "asphere" || b.focus.kind === "parabolic_mirror")) {
    return "The radiation pattern is not computed yet for a beam focused by an asphere or a parabolic mirror.";
  }
  return null;
}

/** Why the Heating and Spectrum tabs are empty in a liquid (#144). */
export const LIQUID_HEATING = "In a liquid the motion is overdamped: there is no gas heating or phonon number to show. The stiffness, the corner frequencies and the position spread are in the strip and under More.";
export const LIQUID_SPECTRUM =
  "In a liquid the bead does not oscillate: its position spectrum is a Lorentzian k_BT / (π² γ_s (f_c² + f²)) that falls off above the corner frequency f_c, which the strip shows.";

/** Why the Temperature tab has no curve in a liquid: the liquid carries the heat away at any pressure (#160). */
export const LIQUID_TEMPERATURE = "In a liquid the bead's surface warms by a fixed amount, P_abs / (4πRκ), at any pressure: it is under More, as Particle temperature.";

/** The tabs that cannot compute for this setup, each with the reason in a sentence. */
export function unavailableTabs(setup: Setup): Partial<Record<TabId, string>> {
  const out: Partial<Record<TabId, string>> = {};
  const light = setup.trap.fields.some((f) => f.kind === "beam");
  const radiation = radiationUnavailable(setup);
  if (radiation) out.radiation = radiation;
  if (setup.environment?.liquid) {
    // overdamped in a liquid (#144): no gas heating, no phonon occupation, no resonance in the spectrum
    out.heating = LIQUID_HEATING;
    out.spectrum = LIQUID_SPECTRUM;
  } else if (!light) {
    out.heating = "Heating rates are computed for traps with a beam. This trap has no light.";
    out.spectrum = "The spectrum needs the heating rates, which are computed for traps with a beam. This trap has no light.";
  }
  // the particle's temperature (#160): from the light it absorbs, in a gas
  if (!light) out.temperature = "The particle heats up from the light it absorbs. This trap has no light.";
  else if (setup.environment?.liquid) out.temperature = LIQUID_TEMPERATURE;
  if (!setup.trap.fields.some((f) => f.kind === "beam" && f.focus.kind === "asphere")) {
    out.wavefront = "The wavefront error is traced for a real lens: choose Lens → Type → Asphere 354330-C.";
  }
  if (!setup.trap.fields.some((f) => f.kind === "paul")) out.stability = NO_PAUL;
  return out;
}

/** The tabs always in the plots row (#221); the others are under More. */
export const FIRST_TABS: readonly TabId[] = ["forces", "potential", "sweep", "spread"];

/**
 * The plots row (#221): of `tabs` (in their order), the first four, and the
 * open one when it is one of the others; More holds the rest. A tab that
 * cannot compute for the setup is in neither, unless it is the one open.
 */
export function plotsRow(tabs: readonly TabId[], unavailable: Partial<Record<TabId, string>>, open: TabId | null): { row: TabId[]; more: TabId[] } {
  const shown = tabs.filter((id) => !unavailable[id] || id === open);
  return { row: shown.filter((id) => FIRST_TABS.includes(id) || id === open), more: shown.filter((id) => !FIRST_TABS.includes(id) && id !== open) };
}
