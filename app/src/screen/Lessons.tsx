"use client";

/**
 * Learning mode (#142): pick a lesson, guess, then the engine shows what
 * happens and why. The guesses are scored for fun and kept in this browser.
 */
import { useEffect, useRef, useState } from "react";
import type { Engine } from "../engine/client.ts";
import type { Result, Setup } from "../engine/types.ts";
import { LESSONS, lessonSetups, SCORE_KEY, scoreText, type Lesson, type Score } from "./lessons.ts";
import { PRESETS } from "./presets.ts";
import { RECORDED } from "./recorded.ts";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./Lessons.module.css";

export interface LessonsProps {
  open: boolean;
  /** the lesson to open on, by id */
  start?: string | null;
  engine: (() => Engine) | null;
  onClose(): void;
  /** open the lesson's setup, after the change, in the editor */
  onOpen(setup: Setup): void;
}

function readScore(): Score {
  try {
    const s = JSON.parse(window.localStorage.getItem(SCORE_KEY) ?? "null") as Score | null;
    return s && typeof s.guesses === "object" ? s : { guesses: {} };
  } catch {
    return { guesses: {} };
  }
}

export function Lessons({ open, start, engine, onClose, onOpen }: LessonsProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className={`${ui.island} ${styles.dialog}`} aria-labelledby="lessons-title" data-testid="lessons" onClose={onClose}>
      {open && <Body start={start} engine={engine} onClose={onClose} onOpen={onOpen} />}
    </dialog>
  );
}

function Body({ start, engine, onClose, onOpen }: Omit<LessonsProps, "open">) {
  const [score, setScore] = useState<Score>(readScore);
  const [index, setIndex] = useState(() => Math.max(0, LESSONS.findIndex((l) => l.id === start)));
  const lesson = LESSONS[index];
  const keep = (next: Score) => {
    setScore(next);
    try {
      window.localStorage.setItem(SCORE_KEY, JSON.stringify(next));
    } catch {
      // storage blocked: the score lasts this visit
    }
  };
  return (
    <div className={styles.body}>
      <header className={styles.head}>
        <div>
          <h2 id="lessons-title" className={styles.title}>
            Guess, then see
          </h2>
          <p className={styles.lead} data-testid="lessons-score">
            {scoreText(score)}. The engine and its numbers are the editor&apos;s.
          </p>
        </div>
        <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose} data-testid="lessons-close">
          <Icon name="close" />
        </button>
      </header>
      <nav className={styles.tabs} aria-label="Lessons">
        {LESSONS.map((l, i) => (
          <button key={l.id} type="button" className={styles.tab} aria-current={i === index || undefined} data-right={score.guesses[l.id] ?? undefined} onClick={() => setIndex(i)} data-testid={`lesson-${l.id}`}>
            {i + 1}
          </button>
        ))}
      </nav>
      <One
        key={lesson.id}
        lesson={lesson}
        engine={engine}
        onGuess={(right) => {
          if (!(lesson.id in score.guesses)) keep({ guesses: { ...score.guesses, [lesson.id]: right } });
        }}
        onOpen={onOpen}
        onNext={index + 1 < LESSONS.length ? () => setIndex(index + 1) : null}
      />
    </div>
  );
}

function One({ lesson, engine, onGuess, onOpen, onNext }: { lesson: Lesson; engine: (() => Engine) | null; onGuess(right: boolean): void; onOpen(setup: Setup): void; onNext: (() => void) | null }) {
  const preset = PRESETS.find((p) => p.id === lesson.preset)!;
  const [, changed] = lessonSetups(lesson, preset.setup);
  const [guess, setGuess] = useState<string | null>(null);
  const [state, setState] = useState<{ busy: boolean; error: string | null; shown: { before: Result; after: Result } | null }>({ busy: false, error: null, shown: null });
  const before = RECORDED[lesson.preset] ?? null;

  async function reveal() {
    if (!guess) return;
    setState({ busy: true, error: null, shown: null });
    try {
      const b = before ?? (await engine!().solve(preset.setup, [], { start: null }));
      const a = lesson.change ? await engine!().solve(changed, [], { start: null }) : b;
      onGuess(lesson.answer(b, a) === guess);
      setState({ busy: false, error: null, shown: { before: b, after: a } });
    } catch (err) {
      setState({ busy: false, error: err instanceof Error ? err.message : String(err), shown: null });
    }
  }

  const shown = state.shown;
  const right = shown ? lesson.answer(shown.before, shown.after) : null;
  const needsEngine = lesson.change !== null || !before;
  return (
    <section className={styles.lesson} aria-labelledby={`lesson-q-${lesson.id}`}>
      <p className={styles.from}>{preset.name}</p>
      <h3 id={`lesson-q-${lesson.id}`} className={styles.question}>
        {lesson.question}
      </h3>
      <fieldset className={styles.choices} disabled={!!shown || state.busy}>
        <legend className={styles.legend}>Your guess</legend>
        {lesson.choices.map((c) => (
          <label key={c.id} className={styles.choice} data-right={shown ? c.id === right : undefined} data-guess={c.id === guess || undefined}>
            <input type="radio" name={`lesson-${lesson.id}`} value={c.id} checked={guess === c.id} onChange={() => setGuess(c.id)} data-testid={`choice-${c.id}`} />
            {c.label}
          </label>
        ))}
      </fieldset>
      {!shown && (
        <button type="button" className={`${ui.button} ${styles.primary}`} disabled={!guess || state.busy || (needsEngine && !engine)} onClick={() => void reveal()} data-testid="lesson-reveal">
          {state.busy ? "The engine is computing…" : needsEngine && !engine ? "The engine is not available here" : "Show me"}
        </button>
      )}
      {state.error && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}
      {shown && (
        <div className={styles.reveal} aria-live="polite" data-testid="lesson-revealed" data-right={guess === right}>
          <p className={styles.verdict}>{guess === right ? "Right." : `Not quite: ${lesson.choices.find((c) => c.id === right)?.label.toLowerCase()}.`}</p>
          <p>{lesson.reveal(shown.before, shown.after)}</p>
          <p className={styles.why}>{lesson.why}</p>
          <div className={styles.row}>
            <button type="button" className={ui.button} onClick={() => onOpen(changed)} data-testid="lesson-open">
              Open in the editor
            </button>
            {onNext && (
              <button type="button" className={`${ui.button} ${styles.primary}`} onClick={onNext} data-testid="lesson-next">
                Next lesson
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
