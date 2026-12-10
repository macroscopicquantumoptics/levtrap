"use client";

import { lazy, Suspense, useCallback, useState, type ReactNode } from "react";
import type { EngineStatus } from "../engine/client.ts";
import { busyText } from "../engine/download.ts";
import type { Result, Setup } from "../engine/types.ts";
import { formatNumber, formatSI, siParts } from "../lib/format.ts";
import { firstSentence, issueUrl, shownFrequency, verdict, type Answer, type Verdict as VerdictText } from "./answer.ts";
import { headlineChanges, rowChanges, verdictChange, type Change } from "./compare.ts";
import { inputChanges } from "./inputDiff.ts";
import { DEPTH_MEANING, explainDepth, explainFrequency, explainLiquidStiffness, frequencyMeaning, secondaryNumbers, stiffnessMeaning, type Explanation } from "./explain.ts";
import { useDismiss } from "./hooks.ts";
import { spreadWords } from "./plots/spread.ts";
import { useSpread } from "./plots/spreadStore.ts";
import { partsOf, type PartId } from "./model.ts";
import { DEPTH_SCALE_HINT, DEPTH_SCALE_LABEL, depthScale, type DepthScale } from "./depthScale.ts";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./ResultsStrip.module.css";

export interface ResultsStripProps {
  setup: Setup;
  answer: Answer;
  /** the answer shown belongs to an earlier setup */
  pending: boolean;
  status: EngineStatus | null;
  expanded: boolean;
  onToggle(): void;
  onSelect(id: PartId): void;
  /** the pinned setup the numbers are compared with (#120); null: none is pinned */
  pinned?: Pinned | null;
  /** pin the setup on screen (in place of the one pinned) */
  onPin?(): void;
  onUnpin?(): void;
  /** the answer shown is the one saved with this setup on the last visit (#120): its tooltip */
  saved?: string | null;
}

/** A setup pinned to compare with (#120). */
export interface Pinned {
  /** its name when it was pinned */
  name: string;
  setup: Setup;
  /** null while it is computed, or when it has none */
  result: Result | null;
  /** its result is being computed */
  pending: boolean;
  /** the setup on screen is the pinned one */
  same: boolean;
}

/** An explanation, with the pinned setup's value and the change from it (#120). */
const withPinned = (e: Explanation, value: string | undefined, change: Change | undefined): Explanation =>
  value !== undefined && change ? { ...e, pinned: { value, change: change.text } } : e;

const AXES = ["x", "y", "z"];

// KaTeX comes with the first explanation opened, not with the page
const Explain = lazy(() => import("./Explain.tsx"));

/** The answer, always on screen: three frequencies, the depth, and the verdict as a sentence. */
export function ResultsStrip({ setup, answer, pending, status, expanded, onToggle, onSelect, pinned = null, onPin, onUnpin, saved = null }: ResultsStripProps) {
  const { result, notice } = answer;
  const v = verdict(answer, setup);
  const [open, setOpen] = useState<string | null>(null);
  const names = result?.modes.length === 3 ? result.modes.map((m) => m.name) : AXES;
  const loading = pending && status?.state === "loading";
  // against the pinned setup: nothing to show when it is the one on screen, or either has no result
  const against = pinned && !pinned.same ? pinned.result : null;
  const head = against ? headlineChanges(result, against) : null;
  const rows = expanded && result ? secondaryNumbers(result, setup) : [];
  const pinnedRows = against && pinned && rows.length ? secondaryNumbers(against, pinned.setup) : null;
  const rowChange = pinnedRows ? rowChanges(rows, pinnedRows) : null;
  // each frequency's range once "How sure?" has run for this setup (#159)
  const spread = useSpread(setup);
  const range = (key: string) => (spread && !pending ? spreadWords(spread, key, (v) => formatSI(v, "Hz", 3)) : null);
  const pinnedValue = (id: string) => (pinnedRows ? (pinnedRows.find((r) => r.id === id)?.value ?? "—") : undefined);

  return (
    <div className={styles.strip} data-pending={pending || undefined} data-saved={saved ? "" : undefined} aria-busy={pending} data-testid="results">
      {pinned && <CompareBar pinned={pinned} result={result} setup={setup} />}
      <div className={styles.numbers}>
        {result?.liquid &&
          // in a liquid the motion is overdamped (#144): the stiffness and the corner frequency are what is measured
          names.map((name, i) => {
            const m = result.liquid!.modes[i];
            const fc = siParts(m?.corner_frequency, "Hz");
            return (
              <Figure
                key={name}
                id={`stiffness-${name}`}
                label={
                  <>
                    <span className={styles.key} data-axis={name} aria-hidden="true" />
                    <i>κ</i>
                    <sub>{name}</sub>
                  </>
                }
                value={result.stable ? formatNumber(m?.stiffness_pN_per_nm, 3) : "—"}
                unit="pN/nm"
                also={result.stable && fc.value !== "—" ? `corner ${fc.value} ${fc.unit}` : undefined}
                meaning={stiffnessMeaning(name)}
                open={open === name}
                onOpen={(o) => setOpen(o ? name : null)}
                explain={result.stable && m?.stiffness ? () => explainLiquidStiffness(result, i) : null}
              />
            );
          })}
        {!result?.liquid && names.map((name, i) => {
          const mode = result?.modes[i];
          const f = siParts(result && mode ? shownFrequency(result, mode) : null, "Hz");
          return (
            <Figure
              key={name}
              id={`freq-${name}`}
              label={
                <>
                  <span className={styles.key} data-axis={name} aria-hidden="true" />
                  <i>f</i>
                  <sub>{name}</sub>
                </>
              }
              value={f.value}
              unit={f.unit}
              meaning={frequencyMeaning(name)}
              also={(mode && range(`f_${mode.name}`)) ?? undefined}
              change={head?.frequencies[i]}
              open={open === name}
              onOpen={(o) => setOpen(o ? name : null)}
              explain={result && mode && f.value !== "—" ? () => withPinned(explainFrequency(result, setup, i), head?.pinned.frequencies[i], head?.frequencies[i]) : null}
            />
          );
        })}
        <Figure
          id="depth"
          label="Depth"
          // "≥" when the barrier lies past the scan and the potential still rises there (#121)
          value={result && result.stable ? `${result.depth.lower_bound ? "≥ " : ""}${formatNumber(result.depth.kT, 3)}` : "—"}
          unit={
            <>
              k<sub>B</sub>T
            </>
          }
          also={result && result.stable ? `${result.depth.lower_bound ? "≥ " : ""}${formatSI(result.depth.K, "K")}` : undefined}
          meaning={DEPTH_MEANING}
          change={head?.depth}
          scale={result && result.stable ? depthScale(result.depth.kT) : undefined}
          open={open === "depth"}
          onOpen={(o) => setOpen(o ? "depth" : null)}
          explain={result && result.stable ? () => withPinned(explainDepth(result, setup), head?.pinned.depth, head?.depth) : null}
        />
      </div>

      <Verdict
        v={v}
        link={
          notice?.kind === "pending" && notice.ticket ? (
            <a className={styles.link} href={issueUrl(notice.ticket)} target="_blank" rel="noreferrer">
              Issue #{notice.ticket}
            </a>
          ) : notice?.kind === "invalid" && notice.part ? (
            <button type="button" className={styles.link} onClick={() => onSelect(notice.part!)}>
              Show the {partsOf(setup).find((p) => p.id === notice.part)?.name.toLowerCase()}
            </button>
          ) : null
        }
      />

      <div className={styles.side}>
        {onPin && (
          <button
            type="button"
            className={`${ui.button} ${styles.pin}`}
            data-testid="pin"
            disabled={pinned?.same}
            title={pinned?.same ? "This setup is the pinned one" : pinned ? "Pin this setup instead, to compare with it" : "Pin this setup, then compare its numbers as you edit"}
            aria-label={pinned?.same ? "Pinned" : pinned ? "Pin this instead" : "Pin to compare"}
            onClick={onPin}
          >
            <Icon name="pin" />
            <span className={styles.pinLabel}>{pinned?.same ? "Pinned" : pinned ? "Pin this instead" : "Pin to compare"}</span>
          </button>
        )}
        {/* Unpin beside Pin, in the same place (#201) */}
        {pinned && onUnpin && (
          <button type="button" className={`${ui.button} ${styles.unpin}`} data-testid="unpin" aria-label="Unpin the pinned setup" title="Stop comparing" onClick={onUnpin}>
            Unpin
          </button>
        )}
        {/* one status, not three (#203): computing, loading, or the result saved from the last visit; the whole sentence in its tooltip */}
        {(pending || saved) && (
          <span
            className={styles.busy}
            data-saved={saved ? "" : undefined}
            data-busy={pending || undefined}
            data-testid={saved ? "saved-result" : "busy"}
            title={saved ?? (loading ? busyText(status) : "Computing the result for this setup")}
          >
            {pending && <span className={styles.spinner} aria-hidden="true" />}
            {saved ? "Saved result" : loading ? busyText(status) : "Computing"}
          </span>
        )}
        <button
          type="button"
          className={ui.button}
          aria-expanded={expanded}
          aria-controls="more-numbers"
          data-testid="more"
          onClick={onToggle}
          disabled={!result}
        >
          More
          <span className={styles.caret} data-open={expanded || undefined}>
            <Icon name="chevron" />
          </span>
        </button>
      </div>

      {expanded && result && (
        <dl className={styles.secondary} id="more-numbers" data-testid="more-numbers">
          {rows.map((row) => {
            const change = rowChange?.get(row.id);
            return (
              <Pair
                key={row.id}
                id={row.id}
                label={row.label}
                value={row.value}
                change={change}
                explain={() => withPinned(row.explain(), pinnedValue(row.id), change)}
                open={open === row.id}
                onOpen={(o) => setOpen(o ? row.id : null)}
              />
            );
          })}
        </dl>
      )}
    </div>
  );
}

/**
 * The line that says what the numbers are compared with (#120): the pinned
 * setup's name, whether the verdict changed, and Unpin. One line; on a
 * phone the name is cut short, never Unpin.
 */
function CompareBar({ pinned, result, setup }: { pinned: Pinned; result: Result | null; setup: Setup }) {
  // what differs from the pinned setup, in a few words (#201)
  const inputs = pinned.same ? [] : inputChanges(setup, pinned.setup);
  let status: { text: string; changed?: boolean } | null;
  if (pinned.same) status = { text: "the setup on screen" };
  else if (pinned.pending) status = { text: "computing it" };
  else if (!pinned.result) status = { text: "it has no result to compare with" };
  else if (!result) status = null;
  else {
    const c = verdictChange(result, pinned.result);
    status = { text: c.text, changed: !c.same };
  }
  return (
    <div className={styles.compare} data-testid="compare">
      <span className={styles.compareIcon}>
        <Icon name="pin" size={14} />
      </span>
      <span className={styles.compareText}>
        <span className={styles.compareLead}>Compared with </span>
        <strong className={styles.compareName} data-testid="pinned-name" title={pinned.name}>
          {pinned.name}
        </strong>
        {inputs.length > 0 && (
          <span className={styles.compareInputs} data-testid="pinned-inputs">
            {" · "}
            {inputs.join(", ")}
          </span>
        )}
        {status && (
          <span className={styles.compareStatus} data-changed={status.changed || undefined} data-testid="pinned-verdict">
            {" · "}
            {status.text}
          </span>
        )}
      </span>
    </div>
  );
}

/** How a number changed from the pinned setup's, small under it (#120). */
function ChangeNote({ change, id, judged }: { change: Change; id: string; judged?: boolean }) {
  // a headline number (frequency, depth) is coloured by direction: higher is stiffer and deeper (#201)
  return (
    <span
      className={styles.change}
      data-same={change.same || undefined}
      data-direction={change.direction}
      data-judged={judged || undefined}
      data-testid={`${id}-change`}
      title={`Change from the pinned setup${change.direction ? (change.direction === "up" ? ": higher" : ": lower") : ""}`}
    >
      {change.text}
    </span>
  );
}

/**
 * The verdict as sentences: the headline, the cause and what to change (the
 * hint), a link (the ticket, or the part to fix), and the other notes. On a
 * phone only the first sentence shows; "Details" unfolds the rest (#109: the
 * spiral verdict took 300 px, 39 %, of a 320 × 760 phone; folded, 95 px). A verdict with a link keeps
 * it in sight, unfolded.
 */
function Verdict({ v, link }: { v: VerdictText; link: ReactNode }) {
  const [unfolded, setUnfolded] = useState(false);
  const [first, after] = firstSentence(v.text);
  const rest = (
    <>
      {after && (
        <span className={styles.headline}>
          {" "}
          {after}
        </span>
      )}
      {v.hint && (
        <span className={styles.hint} data-testid="verdict-hint">
          {" "}
          {v.hint}
        </span>
      )}
      {link && <> {link}</>}
      {v.more.map((sentence) => (
        <span key={sentence} className={styles.more}>
          {" "}
          {sentence}
        </span>
      ))}
    </>
  );
  const folds = !link && Boolean(after || v.hint || v.more.length);
  return (
    <div className={styles.verdict} data-tone={v.tone} data-unfolded={unfolded || undefined} data-testid="verdict" role="status">
      <span className={styles.mark} aria-hidden="true" />
      <p className={styles.sentences}>
        <span className={styles.headline}>{first}</span>
        {folds ? (
          <>
            <span className={styles.rest} id="verdict-rest" data-testid="verdict-rest">
              {rest}
            </span>{" "}
            <button type="button" className={styles.details} aria-expanded={unfolded} aria-controls="verdict-rest" data-testid="verdict-details" onClick={() => setUnfolded((u) => !u)}>
              {unfolded ? "Less" : "Details"}
            </button>
          </>
        ) : (
          rest
        )}
      </p>
    </div>
  );
}

interface FigureProps {
  id: string;
  label: ReactNode;
  value: string;
  unit: ReactNode;
  /** the same value in another unit, shown small beside it */
  also?: string;
  /** what it means, in one plain sentence: the hover text, and the explanation's first sentence (#113) */
  meaning: string;
  /** the change from the pinned setup's value (#120) */
  change?: Change;
  /** the depth's sense of scale, a tag beside it (#202) */
  scale?: DepthScale;
  open: boolean;
  onOpen(open: boolean): void;
  /** null: nothing to explain (no value) */
  explain: (() => Explanation) | null;
}

/**
 * One headline number. Hover it for what it means (its title, which is also
 * its accessible description); click it for the formula, the inputs and the model.
 */
function Figure({ id, label, value, unit, also, meaning, change, scale, open, onOpen, explain }: FigureProps) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const close = useCallback(() => onOpen(false), [onOpen]);
  useDismiss(node, open, close);
  return (
    <div className={styles.cell} ref={setNode}>
      <button
        type="button"
        className={styles.number}
        data-testid={id}
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={!explain}
        onClick={() => onOpen(!open)}
        title={meaning}
      >
        <span className={styles.label}>{label}</span>{" "}
        <span className={styles.value}>
          <span className={styles.figure} data-empty={value === "—" || undefined}>
            {value}
          </span>{" "}
          <span className={styles.unit}>{unit}</span>
          {also && (
            <span className={styles.also} data-testid={`${id}-also`}>
              {also}
            </span>
          )}
          {scale && (
            <span className={styles.scale} data-scale={scale} data-testid={`${id}-scale`} title={DEPTH_SCALE_HINT[scale]}>
              {DEPTH_SCALE_LABEL[scale]}
            </span>
          )}
        </span>
        {change && !(change.same && value === "—") && <ChangeNote change={change} id={id} judged />}
      </button>
      {open && explain && <Popover explain={explain} anchor={node} onClose={close} />}
    </div>
  );
}

/** The explanation, beside its number (the anchor); place.ts says where it opens. */
function Popover({ explain, anchor, onClose }: { explain: () => Explanation; anchor: HTMLElement | null; onClose(): void }) {
  return (
    <Suspense fallback={null}>
      <Explain explanation={explain()} anchor={anchor} onClose={onClose} />
    </Suspense>
  );
}

interface PairProps {
  id: string;
  label: string;
  value: string;
  change?: Change;
  explain(): Explanation;
  open: boolean;
  onOpen(open: boolean): void;
}

/** One number of the second row; it too explains itself. */
function Pair({ id, label, value, change, explain, open, onOpen }: PairProps) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const close = useCallback(() => onOpen(false), [onOpen]);
  useDismiss(node, open, close);
  return (
    <div className={styles.pair} ref={setNode}>
      <dt>{label}</dt>
      <dd>
        <button
          type="button"
          className={styles.pairValue}
          data-testid={`more-${id}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          title="How this number is computed"
          onClick={() => onOpen(!open)}
        >
          {value}
        </button>
        {change && <ChangeNote change={change} id={`more-${id}`} />}
      </dd>
      {open && <Popover explain={explain} anchor={node} onClose={close} />}
    </div>
  );
}

