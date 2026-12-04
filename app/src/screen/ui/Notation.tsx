/**
 * Text with subscripts written "k_{B}T" (lib/notation.ts), set as the
 * results strip sets them (#119): <sub> in HTML, a lowered smaller <tspan>
 * in SVG, so a plot's exported SVG or PNG keeps them.
 */
import { Fragment } from "react";
import { notationPieces } from "../../lib/notation.ts";
import styles from "./ui.module.css";

/** In HTML. */
export function Notation({ text }: { text: string }) {
  return (
    <>
      {notationPieces(text).map((p, i) =>
        p.sub ? (
          <sub key={i} className={styles.sub}>
            {p.text}
          </sub>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  );
}

/**
 * A subscript's size, of the text's, and how far it is lowered, in its own
 * em: until its foot meets the line's, so the label stays within its line
 * and the plot's rows of labels (14 px apart, labels.ts) still clear.
 */
const SIZE = 0.75;
const DROP = 0.1;

/** Inside an SVG <text>: each subscript lowered and smaller, the text after it back on the baseline. */
export function SvgNotation({ text }: { text: string }) {
  const pieces = notationPieces(text);
  return (
    <>
      {pieces.map((p, i) =>
        p.sub ? (
          <tspan key={i} fontSize={`${100 * SIZE}%`} dy={`${DROP}em`}>
            {p.text}
          </tspan>
        ) : (
          <tspan key={i} dy={i > 0 && pieces[i - 1].sub ? `${-DROP * SIZE}em` : undefined}>
            {p.text}
          </tspan>
        ),
      )}
    </>
  );
}
