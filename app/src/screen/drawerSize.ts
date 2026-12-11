/**
 * The plots drawer's height (#199): dragged by its top edge, stepped with the
 * arrow keys, or maximised, and remembered in this browser. The scene above
 * it keeps at least SCENE_MIN px (the top bar's islands and some of the trap),
 * so the dock never covers the scene (`app/DESIGN.md` §1). The screen's grid
 * holds the same floor when More's numbers and the drawer are both open (#217):
 * Screen.module.css repeats the number.
 */

export const DRAWER_KEY = "levtrap.drawer";
/** the drawer's least height: a plot's axes and one row of controls */
export const DRAWER_MIN = 160;
/** what the window keeps above the dock for the scene and its top islands */
export const SCENE_MIN = 240;
/** one arrow-key step */
export const DRAWER_STEP = 40;

/** The tallest the drawer may be: its own height now, plus the room above the dock less the scene's share. */
export function drawerMax(current: number, dockTop: number): number {
  return Math.max(DRAWER_MIN, Math.round(current + dockTop - SCENE_MIN));
}

export function clampDrawer(h: number, max: number): number {
  return Math.round(Math.min(Math.max(h, DRAWER_MIN), Math.max(max, DRAWER_MIN)));
}

/** The height after a key on the resize handle, or null for a key it does not take. Up makes it taller. */
export function drawerKey(key: string, h: number, max: number): number | null {
  if (key === "ArrowUp") return clampDrawer(h + DRAWER_STEP, max);
  if (key === "ArrowDown") return clampDrawer(h - DRAWER_STEP, max);
  if (key === "Home") return DRAWER_MIN;
  if (key === "End") return clampDrawer(max, max);
  return null;
}

/** A remembered height, or null for the default (nothing saved, storage blocked, or junk). */
export function readDrawer(store: Pick<Storage, "getItem"> | null): number | null {
  try {
    const v = Number(store?.getItem(DRAWER_KEY));
    return Number.isFinite(v) && v >= DRAWER_MIN ? v : null;
  } catch {
    return null;
  }
}

export function writeDrawer(store: Pick<Storage, "setItem" | "removeItem"> | null, h: number | null) {
  try {
    if (h === null) store?.removeItem(DRAWER_KEY);
    else store?.setItem(DRAWER_KEY, String(Math.round(h)));
  } catch {
    // storage blocked: the height lasts for this visit only
  }
}
