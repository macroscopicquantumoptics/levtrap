/**
 * Symbols with subscripts in plain strings (#119): "k_{B}T", "f_{x}",
 * "T_{eff}", "γ_{fb}/2π". The screen sets the braces' text as a subscript
 * (screen/ui/Notation.tsx: <sub> in HTML, a lowered <tspan> in SVG), as the
 * results strip does; where only plain text can go (an aria-label, a file)
 * `plainNotation` drops the markup.
 */

export interface NotationPiece {
  text: string;
  sub: boolean;
}

const MARK = /_\{([^{}]*)\}/g;

/** "k_{B}T" -> [{ text: "k" }, { text: "B", sub }, { text: "T" }]; text without marks is one piece. */
export function notationPieces(text: string): NotationPiece[] {
  const out: NotationPiece[] = [];
  let at = 0;
  for (const m of text.matchAll(MARK)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index), sub: false });
    if (m[1]) out.push({ text: m[1], sub: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), sub: false });
  return out;
}

/** The text without its marks: "k_{B}T" -> "kBT", for where a subscript cannot be drawn. */
export function plainNotation(text: string): string {
  return text.replace(MARK, "$1");
}
