"use client";

import { lazy, Suspense, useCallback, useState, type ReactNode } from "react";
import type { EngineStatus } from "../engine/client.ts";
import { busyText } from "../engine/download.ts";
import { solveEstimate } from "../engine/estimate.ts";
import type { Result, Setup } from "../engine/types.ts";
import { formatKelvin, formatNumber, formatSI, siParts } from "../lib/format.ts";
import { firstSentence, issueUrl, shownFrequency, verdict, type Answer, type Verdict as VerdictText } from "./answer.ts";
import { changeDirection, headlineChanges, rowChanges, setupChanges, verdictChange, type Change } from "./compare.ts";
import { DEPTH_MEANING, cornerMeaning, depthScale, explainDepth, explainFrequency, explainLiquidStiffness, frequencyMeaning, secondaryNumbers, type Explanation } from "./explain.ts";
import { useDismiss } from "./hooks.ts";
import { LENS_NOTE, spreadRange } from "./plots/spread.ts";
import { useSpread } from "./plots/spreadStore.ts";
import { partsOf, type PartId } from "./model.ts";
import { HOT_RISE, temperatureTone } from "./plots/temperature.ts";
import { Icon } from "./ui/Icon.tsx";
import { Menu, MenuItem } from "./ui/Menu.tsx";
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
  /** a plot is open: the strip is a row again, the depth and the temperature beside the frequencies, so the plot keeps its room (#220) */
  compact?: boolean;
  /** the unedited preset is checked against a paper, or differs from one: a tag that opens "How levtrap is checked" (#224) */
  check?: { tone: "checked" | "differs"; title: string } | null;
  onCheck?(): void;
  /** open the Temperature tab: the badge that says the particle runs hot (#160) */
  onTemperature?(): void;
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

/**
 * The answer, always on screen (#220): a small table (the three frequencies as columns, the depth and the
 * particle's temperature as rows), a calm verdict as a "Stable" tag in the title row, and any other
 * verdict as sentences under the table. Pin and More are in one menu in the title row's corner.
 */
export function ResultsStrip({ setup, answer, pending, status, expanded, onToggle, onSelect, pinned = null, onPin, onUnpin, saved = null, compact = false, check = null, onCheck, onTemperature }: ResultsStripProps) {
  const { result, notice } = answer;
  // the particle runs hot from the light it absorbs (#160): a badge, only when it matters
  const th = result?.thermal;
  const hot = th && th.rise >= HOT_RISE ? th : null;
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
  const range = (key: string) => (spread && !pending ? spreadRange(spread, key, (v) => formatSI(v, "Hz", 3)) : null);
  const pinnedValue = (id: string) => (pinnedRows ? (pinnedRows.find((r) => r.id === id)?.value ?? "—") : undefined);
  // the particle's temperature, a row of the table under the depth (also under More numbers)
  const heat = result ? secondaryNumbers(result, setup).find((r) => r.id === "temperature") : undefined;
  // a calm verdict is a tag: nothing to warn of, no hint, no notice
  const slow = pending && status?.state === "ready" ? solveEstimate(setup, status.versions.backend).text : null;
  const calm = v.tone === "ok" && v.more.length === 0 && !v.hint && !notice;

  return (
    <div className={styles.strip} data-compact={compact || undefined} data-expanded={(expanded && result) || undefined} data-pending={pending || undefined} data-saved={saved ? "" : undefined} aria-busy={pending} data-testid="results">
      {pinned && <CompareBar pinned={pinned} setup={setup} result={result} onPin={onPin} />}
      <div className={styles.title}>
        <span className={styles.heading}>{result?.liquid ? "Stiffness" : "Oscillation frequencies"}</span>
        {calm && (
          <span className={styles.calm} role="status" title={v.text} data-tone="ok" data-testid="verdict">
            <span className={styles.mark} data-tone="ok" aria-hidden="true" />
            Stable
          </span>
        )}
        {/* the unedited preset is checked against a paper, or differs from one: a tag that opens How levtrap is checked (#224) */}
        {check && (
          <button type="button" className={styles.checkTag} data-tone={check.tone} title={check.title} data-testid="check-tag" onClick={onCheck}>
            {check.tone === "checked" ? "Checked" : "Differs"}
          </button>
        )}
        {/* a failed engine is the one status worth a tag (#221); a working one says nothing, a loading one is the busy note */}
        {status?.state === "failed" && (
          <span className={styles.engineBad} role="alert" title={`The engine did not start: ${status.error}`} data-testid="engine-status" data-state="failed">
            <span aria-hidden="true">⚠</span> Engine
          </span>
        )}
        {/* one status: computing, the engine loading, or a saved result shown until it is computed again (#203) */}
        {pending && (
          <span className={styles.busy} data-testid="busy" title={saved ?? (loading ? busyText(status) : slow ? `Computing, ${slow}` : "Computing the result for this setup; the numbers shown are the last ones")}>
            <span className={styles.spinner} aria-hidden="true" />
            {saved ? (
              <span className={styles.savedTag} data-testid="saved-result" title={saved}>
                Saved result
              </span>
            ) : loading ? (
              busyText(status)
            ) : (
              <>
                Computing
                {/* a slow solve says how long it will take, and why (#165) */}
                {slow && <span className={styles.estimate} data-testid="engine-estimate">, {slow}</span>}
              </>
            )}
          </span>
        )}
        <Menu
          label="Results"
          side="above"
          align="end"
          fixed
          button={(p) => (
            <button type="button" className={`${ui.iconButton} ${styles.dots}`} aria-label="Pin and more numbers" title="Pin to compare, more numbers" data-testid="strip-menu" {...p}>
              <Icon name="more" />
            </button>
          )}
        >
          {(close) => (
            <>
              {pinned && onUnpin ? (
                <MenuItem icon="pin" title="Unpin" note="Stop comparing with the pinned setup" testId="unpin" onSelect={() => { close(); onUnpin(); }} />
              ) : (
                onPin &&
                !pinned && <MenuItem icon="pin" title="Pin to compare" note="Compare its numbers as you edit" testId="pin" onSelect={() => { close(); onPin(); }} />
              )}
              <MenuItem
                title={expanded ? "Fewer numbers" : "More numbers"}
                testId="more"
                disabled={!result}
                onSelect={() => {
                  close();
                  onToggle();
                }}
              />
            </>
          )}
        </Menu>
      </div>
      <div className={styles.numbers}>
        {result?.liquid &&
          // in a liquid the motion is overdamped (#144): the corner frequency is what is measured, with the stiffness beside it
          names.map((name, i) => {
            const m = result.liquid!.modes[i];
            const fc = siParts(result.stable ? m?.corner_frequency : null, "Hz");
            return (
              <Figure
                key={name}
                id={`corner-${name}`}
                label={
                  <>
                    <span className={styles.key} data-axis={name} aria-hidden="true" />
                    <i>f</i>
                    <sub>c,{name}</sub>
                  </>
                }
                value={fc.value}
                unit={fc.unit}
                also={result.stable && m?.stiffness_pN_per_nm != null ? `κ ${formatNumber(m.stiffness_pN_per_nm, 3)} pN/nm` : undefined}
                meaning={cornerMeaning(name)}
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
              range={(mode && range(`f_${mode.name}`)) ?? undefined}
              change={head?.frequencies[i]}
              open={open === name}
              onOpen={(o) => setOpen(o ? name : null)}
              explain={result && mode && f.value !== "—" ? () => withPinned(explainFrequency(result, setup, i), head?.pinned.frequencies[i], head?.frequencies[i]) : null}
            />
          );
        })}
        <Figure
          id="depth"
          row
          label="Trap depth"
          // "≥" when the barrier lies past the scan and the potential still rises there (#121)
          value={result && result.stable ? `${result.depth.lower_bound ? "≥ " : ""}${formatNumber(result.depth.kT, 3)}` : "—"}
          unit={
            <>
              k<sub>B</sub>T
            </>
          }
          also={result && result.stable ? `${result.depth.lower_bound ? "≥ " : ""}${depthKelvin(result.depth.K)}` : undefined}
          meaning={DEPTH_MEANING}
          tag={result && result.stable ? depthScale(result.depth.kT) : undefined}
          change={head?.depth}
          open={open === "depth"}
          onOpen={(o) => setOpen(o ? "depth" : null)}
          explain={result && result.stable ? () => withPinned(explainDepth(result, setup), head?.pinned.depth, head?.depth) : null}
        />
        {heat && (
          <Figure
            id="particle-temperature"
            row
            label={heat.label}
            value={heat.value.replace(/ K$/, "")}
            unit="K"
            meaning={heat.explain().meaning}
            open={open === "table-temperature"}
            onOpen={(o) => setOpen(o ? "table-temperature" : null)}
            explain={() => withPinned(heat.explain(), pinnedValue("temperature"), rowChange?.get("temperature"))}
            extra={
              // the particle runs hot from the light it absorbs (#160): a thermometer beside it opens the Temperature tab
              hot && (
                <button
                  type="button"
                  className={`${ui.iconButton} ${styles.hot}`}
                  data-tone={temperatureTone(hot)}
                  data-testid="hot"
                  aria-label="Temperature against the pressure"
                  title={`The light it absorbs makes the particle at least ${formatNumber(hot.temperature, 4, true)} K${hot.limit ? `; it ${hot.limit.what} at ${formatNumber(hot.limit.temperature, 4, true)} K` : ""}. Click for its temperature against the pressure.`}
                  onClick={onTemperature}
                  disabled={!onTemperature}
                >
                  <Icon name="thermometer" size={14} />
                </button>
              )
            }
          />
        )}
      </div>

      {!calm && (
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
      )}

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
                note={row.note}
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
 * setup's name, the inputs that differ from it (#201), whether the verdict
 * changed, and Pin this instead. One line; on a phone the name is cut short.
 * Unpin is where Pin was, beside More.
 */
/**
 * The depth as a temperature, under its k_BT on a tile: in whole kelvin (#180), but past a million
 * "1.65 MK", as "1.65 × 10⁶ K" does not fit a tile on a 320 px phone; the explanation gives that.
 */
function depthKelvin(K: number): string {
  return Math.abs(K) >= 1e6 ? formatSI(K, "K") : formatKelvin(K);
}

function CompareBar({ pinned, setup, result, onPin }: { pinned: Pinned; setup: Setup; result: Result | null; onPin?(): void }) {
  const differs = pinned.same ? null : setupChanges(pinned.setup, setup);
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
        {differs && (
          <span className={styles.compareDiff} data-testid="pinned-differs" title={`Changed since pinned: ${differs}`}>
            {" · "}
            {differs}
          </span>
        )}
        {status && (
          <span className={styles.compareStatus} data-changed={status.changed || undefined} data-testid="pinned-verdict">
            {" · "}
            {status.text}
          </span>
        )}
      </span>
      {onPin && (
        <button
          type="button"
          className={`${styles.link} ${styles.repin}`}
          data-testid="pin"
          disabled={pinned.same}
          title={pinned.same ? "This setup is the pinned one" : "Pin this setup instead, to compare with it"}
          onClick={onPin}
        >
          Pin this instead
        </button>
      )}
    </div>
  );
}

/** How a number changed from the pinned setup's, small under it (#120). */
function ChangeNote({ change, id }: { change: Change; id: string }) {
  return (
    <span className={styles.change} data-same={change.same || undefined} data-dir={changeDirection(change) ?? undefined} data-testid={`${id}-change`} title="Change from the pinned setup">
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
  /** a row of the table, label at the left and value at the right, rather than a column (#220) */
  row?: boolean;
  label: ReactNode;
  value: string;
  unit: ReactNode;
  /** the same value in another unit, shown small beside it */
  also?: string;
  /** the range "How sure?" found (#159), on a line of its own under the value so the strip keeps its width (#215) */
  range?: { range: string; from: string };
  /** a control beside the number, outside its button */
  extra?: ReactNode;
  /** what it means, in one plain sentence: the hover text, and the explanation's first sentence (#113) */
  meaning: string;
  /** where the value sits on a scale, beside the label (the depth's weak · solid · very deep, #202) */
  tag?: { tone: string; word: string; title: string };
  /** the change from the pinned setup's value (#120) */
  change?: Change;
  open: boolean;
  onOpen(open: boolean): void;
  /** null: nothing to explain (no value) */
  explain: (() => Explanation) | null;
}

/**
 * One headline number. Hover it for what it means (its title, which is also
 * its accessible description); click it for the formula, the inputs and the model.
 */
function Figure({ id, row, label, value, unit, also, range, extra, meaning, tag, change, open, onOpen, explain }: FigureProps) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const close = useCallback(() => onOpen(false), [onOpen]);
  useDismiss(node, open, close);
  return (
    <div className={styles.cell} data-row={row || undefined} ref={setNode}>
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
        <span className={styles.label}>
          {label}
          {tag && (
            <span className={styles.scaleTag} data-tone={tag.tone} title={tag.title} data-testid={`${id}-scale`}>
              {tag.word}
            </span>
          )}
        </span>{" "}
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
        </span>
        {range && (
          <span className={styles.range} data-testid={`${id}-range`} title={`${range.range}, moved most by ${range.from} (How sure?)${range.from.includes("lens model") ? `. ${LENS_NOTE}` : ""}`}>
            {range.range}
          </span>
        )}
        {change && !(change.same && value === "—") && <ChangeNote change={change} id={id} />}
      </button>
      {extra}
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
  /** a line in words under the value (#220) */
  note?: string;
  change?: Change;
  explain(): Explanation;
  open: boolean;
  onOpen(open: boolean): void;
}

/** One number of the second row; it too explains itself. */
function Pair({ id, label, value, note, change, explain, open, onOpen }: PairProps) {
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
        {note && (
          <span className={styles.pairNote} data-testid={`more-${id}-note`}>
            {note}
          </span>
        )}
      </dd>
      {open && <Popover explain={explain} anchor={node} onClose={close} />}
    </div>
  );
}

