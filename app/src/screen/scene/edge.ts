/**
 * An arrow at the edge of the room towards something drawn outside it
 * (#225: the lens, millimetres from a focus micrometres across, in the To
 * scale drawing). No React here; Scene3D draws it.
 */

export interface Room {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface EdgeArrow {
  /** px: the arrow's centre, inside the room */
  x: number;
  y: number;
  /** one of → ↗ ↑ ↖ ← ↙ ↓ ↘, the nearest to the direction on screen */
  glyph: string;
}

const GLYPHS = ["→", "↗", "↑", "↖", "←", "↙", "↓", "↘"];

/** Whether a point [px] is in the room, with `slack` px to spare. */
export function inRoom(at: [number, number], room: Room, slack = 8): boolean {
  return at[0] >= room.left - slack && at[0] <= room.right + slack && at[1] >= room.top - slack && at[1] <= room.bottom + slack;
}

/**
 * Where an arrow towards `target` sits: on the line from `from` (the room's
 * centre) to the target, `margin` px inside the room's edge (`half` px half
 * wide, 14 px half high, so it stays whole). Null when the target is at `from`.
 */
export function edgeArrow(from: [number, number], target: [number, number], room: Room, half: number, margin = 10): EdgeArrow | null {
  const [dx, dy] = [target[0] - from[0], target[1] - from[1]];
  if (Math.hypot(dx, dy) < 1e-6) return null;
  const xEdge = dx > 0 ? room.right - margin - half : room.left + margin + half;
  const yEdge = dy > 0 ? room.bottom - margin - 14 : room.top + margin + 14;
  const t = Math.min(dx ? (xEdge - from[0]) / dx : Infinity, dy ? (yEdge - from[1]) / dy : Infinity);
  const x = Math.min(Math.max(from[0] + dx * t, room.left + margin + half), room.right - margin - half);
  const y = Math.min(Math.max(from[1] + dy * t, room.top + margin + 14), room.bottom - margin - 14);
  // screen y grows downwards: up on screen is a positive angle
  const angle = Math.atan2(-dy, dx);
  const glyph = GLYPHS[((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8];
  return { x, y, glyph };
}
