"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isDone, placeCard, type Rect, type Tour as TourData } from "./tours.ts";
import ui from "../ui/ui.module.css";
import styles from "./Tour.module.css";

/** One step, shown as a tour shows it, outside the list of tours. */
export interface Highlight {
  id: "search";
  title: string;
  steps: TourData["steps"];
}

export interface TourProps {
  /** a tour, or the one-step highlight of what the search box found (#141) */
  tour: TourData | Highlight;
  onEnd(): void;
}

/** Room around the highlighted control. */
const PAD = 6;

/** The first of the selectors that is on screen. */
function findTarget(selectors: string[]): HTMLElement | null {
  for (const s of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(s)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

const sameRect = (a: Rect | null, b: Rect | null) =>
  a === b || (a !== null && b !== null && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5);

/**
 * A guided tour: the screen dims around one control, and a card beside it
 * says what it does or what to do. The dimming lets clicks through, so the
 * control can be used while it is highlighted. The target is looked for on
 * every frame: it may appear late (a menu, a panel) and the layout moves.
 */
export function Tour({ tour, onEnd }: TourProps) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [view, setView] = useState({ width: 0, height: 0 });
  const [cardSize, setCardSize] = useState({ width: 320, height: 160 });
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const step = tour.steps[index];
  const last = index === tour.steps.length - 1;

  // follow the target, and move on once the step's action is done
  useEffect(() => {
    let frame = 0;
    let scrolled: HTMLElement | null = null;
    // a step whose action is already done when it opens (Back to it) waits for Next
    let wasDone = isDone(step.until, document);
    const tick = () => {
      const el = findTarget(step.target);
      if (el && el !== scrolled) {
        scrolled = el;
        el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      }
      const r = el?.getBoundingClientRect();
      const nextRect = r ? { left: r.left - PAD, top: r.top - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD } : null;
      setRect((prev) => (sameRect(prev, nextRect) ? prev : nextRect));
      setView((prev) => (prev.width === window.innerWidth && prev.height === window.innerHeight ? prev : { width: window.innerWidth, height: window.innerHeight }));
      const done = isDone(step.until, document);
      if (done && !wasDone) {
        setIndex((i) => Math.min(i + 1, tour.steps.length - 1));
        return;
      }
      wasDone = done;
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [step, tour.steps.length]);

  // the card's own size, for its place
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const measure = () => setCardSize((prev) => (prev.width === el.offsetWidth && prev.height === el.offsetHeight ? prev : { width: el.offsetWidth, height: el.offsetHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // a new step: Next takes the keyboard, without scrolling the page
  useEffect(() => {
    next.current?.focus({ preventScroll: true });
  }, [index]);

  const place = view.width ? placeCard(rect, cardSize, view) : null;
  return (
    <div className={styles.tour} data-testid="tour" data-tour={tour.id} data-step={index}>
      {rect ? (
        <div className={styles.spotlight} style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }} data-testid="tour-spotlight" />
      ) : (
        <div className={styles.dim} />
      )}
      <div
        ref={card}
        className={`${ui.island} ${styles.card}`}
        role="dialog"
        aria-label={`${tour.title}: step ${index + 1} of ${tour.steps.length}`}
        style={place ? { left: place.left, top: place.top } : { visibility: "hidden" }}
        data-testid="tour-card"
      >
        <p className={styles.count}>
          {tour.title} · {index + 1} / {tour.steps.length}
        </p>
        <h2 className={styles.title} data-testid="tour-title">
          {step.title}
        </h2>
        <p className={styles.body} aria-live="polite">
          {step.body}
        </p>
        <div className={styles.actions}>
          <button type="button" className={ui.button} onClick={onEnd} data-testid="tour-end">
            {last ? "Close" : "End tour"}
          </button>
          <span className={styles.spacer} />
          {index > 0 && (
            <button type="button" className={ui.button} onClick={() => setIndex((i) => i - 1)} data-testid="tour-back">
              Back
            </button>
          )}
          <button ref={next} type="button" className={`${ui.button} ${ui.primary}`} onClick={() => (last ? onEnd() : setIndex((i) => i + 1))} data-testid="tour-next">
            {last ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
