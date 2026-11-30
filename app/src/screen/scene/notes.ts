/**
 * The scene's corner notes are SVG text, which does not wrap. On a phone a
 * long note (the motion's slow-down and magnification) ran off the left
 * edge (#113): split it into lines that fit, at spaces.
 */

/** About the width of one character of the corner notes (11.5 px, weight 500), in px. */
export const NOTE_CHAR_PX = 6.4;

/**
 * The note in lines of at most `width` px, each but the last ending in its
 * space, so the lines put together are the note again. A word longer than a
 * line gets a line of its own. Only ordinary spaces break, and never one
 * after a number, so a value keeps its unit ("300 K"); the slow-down's
 * digits are grouped by thin spaces, which do not break either.
 */
export function wrapNote(text: string, width: number, charPx = NOTE_CHAR_PX): string[] {
  const max = Math.max(1, Math.floor(width / charPx));
  if (text.length <= max) return [text];
  const words = text.split(" ").reduce<string[]>((out, word) => {
    if (out.length && /\d$/u.test(out[out.length - 1])) out[out.length - 1] += " " + word;
    else out.push(word);
    return out;
  }, []);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (line && (line + word).length > max) {
      lines.push(line);
      line = "";
    }
    line += word + " ";
  }
  lines.push(line.slice(0, -1));
  return lines;
}
