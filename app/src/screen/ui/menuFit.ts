/** Room kept between a menu and the window's edge, and between the menu and its button [px]. */
const EDGE = 8;

/**
 * Where a menu fits (#130): on its own side if it fits there, else on the
 * side with more room, and no taller than that room (it scrolls past it).
 */
export function fitMenu(side: "below" | "above", button: { top: number; bottom: number }, height: number, windowHeight: number) {
  const room = { above: button.top - 2 * EDGE, below: windowHeight - button.bottom - 2 * EDGE };
  const other = side === "below" ? "above" : "below";
  const chosen = height <= room[side] || room[side] >= room[other] ? side : other;
  return { side: chosen, maxHeight: Math.max(room[chosen], 0) };
}

/**
 * Where a menu's left edge goes, in the window (#221): at its button's start,
 * centre or end as asked, then moved in so the whole menu stays inside the
 * window, EDGE from either side. A menu wider than the window starts at EDGE.
 */
export function fitMenuLeft(align: "start" | "center" | "end", button: { left: number; right: number }, width: number, windowWidth: number) {
  const wanted = align === "start" ? button.left : align === "end" ? button.right - width : (button.left + button.right - width) / 2;
  return Math.max(EDGE, Math.min(wanted, windowWidth - EDGE - width));
}
