/**
 * Which plot tabs the dock shows (#221). The row holds the four everyone
 * starts with; the rest wait under "More", where only those that can compute
 * for the setup are listed. A tab that cannot compute is not offered at all
 * (it was greyed, with its reason as a tooltip, #81), unless its plot is the
 * one that is open.
 */
import type { TabId } from "../Dock.tsx";

/** The tabs in the row, in order. */
export const ROW_TABS: readonly TabId[] = ["forces", "potential", "sweep", "spread"];

/** Every tab, the row's first, then the ones under More in their order. */
export const ALL_TABS: readonly TabId[] = [...ROW_TABS, "design", "radiation", "heating", "temperature", "spectrum", "wavefront", "stability"];

export function visibleTabs(unavailable: Partial<Record<TabId, string>>, open: TabId | null): { row: TabId[]; more: TabId[] } {
  const row = ALL_TABS.filter((id) => (ROW_TABS.includes(id) && !unavailable[id]) || id === open);
  const more = ALL_TABS.filter((id) => !ROW_TABS.includes(id) && !unavailable[id] && id !== open);
  return { row, more };
}
