"use client";

/**
 * Question-first start (#140): a short form per question, the answer as one
 * plain sentence, then the numbers, "Why?" and "Open in the full editor".
 * The sentences come from ask.ts; the engine is the editor's.
 */
import { useEffect, useRef, useState } from "react";
import type { Engine } from "../engine/client.ts";
import type { Result, Setup } from "../engine/types.ts";
import { MATERIAL_NAMES } from "../engine/materials.ts";
import { verdict } from "./answer.ts";
import { materialLabel } from "./model.ts";
import {
  compareAnswer,
  DEFAULT_FORM,
  firmAnswer,
  formProblem,
  heatingAnswer,
  heldAnswer,
  HINTS,
  LABELS,
  QUESTIONS,
  setupFromForm,
  sizesAnswer,
  sizesToTry,
  type Form,
  type FormKey,
  type Plain,
  type QuestionId,
} from "./ask.ts";
import { NumberField, SelectField } from "./ui/fields.tsx";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./Ask.module.css";

export interface AskProps {
  /** the question asked, or null for closed */
  question: QuestionId | null;
  engine: (() => Engine) | null;
  onClose(): void;
  /** ask another question */
  onAsk(question: QuestionId): void;
  /** "Open in the full editor" with this setup */
  onOpen(setup: Setup): void;
}

export function Ask({ question, engine, onClose, onAsk, onOpen }: AskProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = question !== null && question !== "paper";
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className={`${ui.island} ${styles.dialog}`} aria-labelledby="ask-title" data-testid="ask" data-question={question ?? undefined} onClose={onClose}>
      {open && <Body key={question} question={question} engine={engine} onClose={onClose} onAsk={onAsk} onOpen={onOpen} />}
    </dialog>
  );
}

interface Answered {
  plain: Plain;
  /** the setup "Open in the full editor" opens, and its result for "Why?" */
  setup: Setup;
  result: Result | null;
}

function Body({ question, engine, onClose, onAsk, onOpen }: AskProps & { question: QuestionId }) {
  const q = QUESTIONS.find((x) => x.id === question)!;
  const [form, setForm] = useState<Form>(DEFAULT_FORM);
  const [state, setState] = useState<{ busy: string | null; error: string | null; answer: Answered | null }>({ busy: null, error: null, answer: null });
  const [why, setWhy] = useState(false);
  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setState((s) => ({ ...s, answer: null }));
  };
  const problem = formProblem(form, q.inputs);

  async function run() {
    if (!engine || problem) return;
    const solve = (s: Setup) => engine().solve(s, [], { start: null });
    setWhy(false);
    try {
      const setup = setupFromForm(form);
      if (question === "sizes") {
        const radii = sizesToTry(form.radius);
        const rows: { radius: number; result: Result | null }[] = [];
        for (const [i, radius] of radii.entries()) {
          setState({ busy: `Solving ${i + 1} of ${radii.length} sizes…`, error: null, answer: null });
          rows.push({ radius, result: await solve(setupFromForm({ ...form, radius })).catch(() => null) });
        }
        setState({ busy: null, error: null, answer: { plain: sizesAnswer(rows), setup, result: null } });
      } else if (question === "compare") {
        setState({ busy: "Solving A and B…", error: null, answer: null });
        const a = await solve(setup);
        const b = await solve(setupFromForm(form, "B"));
        setState({ busy: null, error: null, answer: { plain: compareAnswer(a, b, form), setup, result: a } });
      } else {
        setState({ busy: "Solving…", error: null, answer: null });
        const r = await solve(setup);
        const plain = question === "firm" ? firmAnswer(r) : question === "heating" ? heatingAnswer(r) : heldAnswer(r);
        setState({ busy: null, error: null, answer: { plain, setup, result: r } });
      }
    } catch (err) {
      setState({ busy: null, error: err instanceof Error ? err.message : String(err), answer: null });
    }
  }

  const field = (k: FormKey) => {
    if (k === "material")
      return <SelectField key={k} id="ask-material" label={LABELS[k]} value={form.material} options={MATERIAL_NAMES.map((m) => ({ value: m, label: materialLabel(m) }))} onChange={(material) => set({ material })} />;
    return <NumberField key={k} id={`ask-${k}`} label={LABELS[k]} note={HINTS[k]} value={form[k]} quantity="number" onCommit={(v) => set({ [k]: v })} />;
  };
  const a = state.answer;
  const v = a?.result ? verdict({ result: a.result, origin: "engine", notice: null }, a.setup) : null;

  return (
    <div className={styles.body}>
      <header className={styles.head}>
        <div>
          <h2 id="ask-title" className={styles.title}>
            {q.title}
          </h2>
          <p className={styles.lead}>Everything not asked is set for you: an ideal lens, one laser beam, high vacuum, room temperature.</p>
        </div>
        <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose} data-testid="ask-close">
          <Icon name="close" />
        </button>
      </header>
      <div className={styles.grid}>{q.inputs.map(field)}</div>
      {problem && <p className={styles.status} data-error>{problem}</p>}
      <button type="button" className={`${ui.button} ${styles.primary}`} disabled={!engine || !!problem || !!state.busy} onClick={() => void run()} data-testid="ask-run">
        {state.busy ?? (engine ? "Answer" : "The engine is not available here")}
      </button>
      {state.error && (
        <p className={styles.status} data-error role="alert">
          {state.error}
        </p>
      )}
      {a && (
        <section className={styles.answer} aria-live="polite" data-testid="ask-answer" data-yes={a.plain.yes ?? undefined}>
          <p className={styles.sentence} data-testid="ask-sentence">
            {a.plain.sentence}
          </p>
          {a.plain.numbers.length > 0 && (
            <dl className={styles.numbers} data-testid="ask-numbers">
              {a.plain.numbers.map((n) => (
                <div key={n.label}>
                  <dt>{n.label}</dt>
                  <dd>{n.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className={styles.row}>
            {v && (
              <button type="button" className={ui.button} aria-expanded={why} onClick={() => setWhy((w) => !w)} data-testid="ask-why">
                Why?
              </button>
            )}
            <button type="button" className={ui.button} onClick={() => onOpen(a.setup)} data-testid="ask-open">
              Open in the full editor
            </button>
          </div>
          {why && v && (
            <div className={styles.why} data-testid="ask-why-text">
              <p>{v.text}</p>
              {v.hint && <p>{v.hint}</p>}
              {v.more.map((m) => (
                <p key={m}>{m}</p>
              ))}
            </div>
          )}
        </section>
      )}
      <nav className={styles.others} aria-label="Other questions">
        {QUESTIONS.filter((x) => x.id !== question).map((x) => (
          <button key={x.id} type="button" className={styles.other} onClick={() => onAsk(x.id)} data-testid={`ask-other-${x.id}`}>
            {x.title}
          </button>
        ))}
      </nav>
    </div>
  );
}

/** The questions as cards, for the start window. */
export function Questions({ onAsk }: { onAsk(question: QuestionId): void }) {
  return (
    <section className={styles.questions} aria-labelledby="questions-title" data-testid="questions">
      <h3 id="questions-title" className={styles.heading}>
        What do you want to know?
      </h3>
      <ul className={styles.cards}>
        {QUESTIONS.map((x, i) => (
          <li key={x.id}>
            <button type="button" className={styles.card} onClick={() => onAsk(x.id)} data-testid={`question-${x.id}`}>
              <span className={styles.number} aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <span className={styles.cardTitle}>{x.title}</span>
                <span className={styles.cardBlurb}>{x.blurb}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
