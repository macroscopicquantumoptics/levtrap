"use client";
// PROTOTYPE: throwaway. The results as four question cards (variant A), from the other agent's review.
// Thresholds on the scales are PROPOSALS for a physics check, not decided facts.
import { useState, type ReactNode } from "react";
import { Icon } from "../ui/Icon.tsx";

export interface CardRow {
  id: string;
  label: string;
  value: string;
  quantity?: { values: (number | null | undefined)[] };
  node: ReactNode;
}
export type Level = "learn" | "lab" | "research";
type Q = "held" | "firm" | "noisy" | "see";

const GROUPS: { key: Q; question: string; plots: { id: string; label: string }[]; ids: string[] | null }[] = [
  { key: "held", question: "Is it held?", plots: [{ id: "potential", label: "Potential" }, { id: "forces", label: "Forces" }, { id: "stability", label: "Stability" }], ids: null },
  { key: "firm", question: "How firmly?", plots: [{ id: "spread", label: "How sure?" }], ids: ["stiffness", "undamped", "spread", "mass"] },
  { key: "noisy", question: "How noisy, how hot?", plots: [{ id: "heating", label: "Heating" }, { id: "spectrum", label: "Spectrum" }], ids: ["recoil", "reheating", "damping", "drag", "crossover", "temperature"] },
  { key: "see", question: "Can I see it?", plots: [{ id: "radiation", label: "Radiation pattern" }, { id: "wavefront", label: "Wavefront" }], ids: ["scattered", "multipoles", "absorbed"] },
];
/** which cards are open for each level */
// Learn: the verdict, the other cards shut to their questions. Lab: every headline, details on a click. Research: everything open.
const OPEN: Record<Level, Q[]> = { learn: ["held"], lab: [], research: ["held", "firm", "noisy", "see"] };

/** Γ/Ω against 1: a proposed scale (the other agent's), shown as a tag like the depth's */
function recoilScale(q?: { values: (number | null | undefined)[] }) {
  const v = (q?.values ?? []).filter((x): x is number => typeof x === "number");
  if (!v.length) return null;
  return Math.max(...v) < 1
    ? { tone: "deep", word: "below 1", title: "Below 1: the light's kicks add less than one phonon per radian of swing, so recoil does not rule out the ground state. (Proposed scale.)" }
    : { tone: "weak", word: "above 1", title: "Above 1: the light's kicks add more than one phonon per radian of swing, so recoil alone keeps the motion out of the ground state. (Proposed scale.)" };
}

function loadLevel(): Level {
  try {
    const v = window.localStorage.getItem("levtrap.proto.level");
    if (v === "learn" || v === "lab" || v === "research") return v;
  } catch {}
  return "lab";
}

export interface CardsProps {
  compare: ReactNode;
  verdict: ReactNode;
  freq: ReactNode;
  depth: ReactNode;
  side: ReactNode;
  rows: CardRow[];
  listClass: string;
  hasResult: boolean;
  /** the plots that can compute for this setup */
  available: (id: string) => boolean;
  onTab?(id: string): void;
  tab?: string | null;
  actions?: { learn?(): void; myTrap?(): void; exportCsv?(): void; exportJson?(): void };
}

export function Cards({ compare, verdict, freq, depth, side, rows, listClass, hasResult, available, onTab, tab, actions }: CardsProps) {
  const [level, setLevelState] = useState<Level>(loadLevel);
  const [open, setOpen] = useState<Record<Q, boolean>>(() => ({ held: false, firm: false, noisy: false, see: false, ...Object.fromEntries(OPEN[level].map((k) => [k, true])) }));
  const [all, setAll] = useState(false);
  const setLevel = (l: Level) => {
    setLevelState(l);
    setOpen({ held: false, firm: false, noisy: false, see: false, ...Object.fromEntries(OPEN[l].map((k) => [k, true])) });
    try {
      window.localStorage.setItem("levtrap.proto.level", l);
    } catch {}
  };
  const named = new Set(GROUPS.flatMap((g) => g.ids ?? []));
  const rowsOf = (g: (typeof GROUPS)[number]) => (g.ids ? rows.filter((r) => g.ids!.includes(r.id)) : rows.filter((r) => !named.has(r.id)));
  // a card's headline: its first row, for the cards that have no headline figure of their own
  const headline = (g: (typeof GROUPS)[number]) => {
    if (g.key === "noisy") return rows.find((r) => r.id === "recoil") ?? rows.find((r) => r.id === "reheating") ?? rows.find((r) => r.id === "damping");
    if (g.key === "see") return rows.find((r) => r.id === "scattered");
    return undefined;
  };
  const plotButtons = (g: (typeof GROUPS)[number]) =>
    g.plots
      .filter((p) => available(p.id) || tab === p.id)
      .map((p) => (
        <button key={p.id} type="button" className="pc-plot" aria-pressed={tab === p.id} data-testid={`tab-${p.id}`} onClick={() => onTab?.(tab === p.id ? "" : p.id)}>
          {p.label}
        </button>
      ));

  return (
    <div className="pc" data-testid="results">
      {compare}
      <div className="pc-head">
        <div className="proto-seg" role="group" aria-label="How much to show" data-testid="pc-level">
          {(["learn", "lab", "research"] as const).map((l) => (
            <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)}>
              {l === "learn" ? "Learn" : l === "lab" ? "Lab" : "Research"}
            </button>
          ))}
        </div>
        <span className="pc-actions">
          {level === "learn" && actions?.learn && (
            <button type="button" className="pc-link" onClick={actions.learn}>Guess, then see</button>
          )}
          {level === "lab" && actions?.myTrap && (
            <button type="button" className="pc-link" onClick={actions.myTrap}>Calibrate to my trap</button>
          )}
          {level === "research" && (
            <>
              <button type="button" className="pc-link" disabled={!actions?.exportCsv} onClick={actions?.exportCsv}>Export CSV</button>
              <button type="button" className="pc-link" disabled={!actions?.exportJson} onClick={actions?.exportJson}>Export JSON</button>
            </>
          )}
        </span>
        <span className="pc-side">{side}</span>
      </div>

      <div className="pc-grid">
      {GROUPS.map((g) => {
        const isOpen = open[g.key];
        const head = headline(g);
        const rest = rowsOf(g).filter((r) => r !== head);
        const scale = g.key === "noisy" && head?.id === "recoil" ? recoilScale(head.quantity) : null;
        return (
          <section key={g.key} className="pc-card" data-open={isOpen || undefined} data-testid={`card-${g.key}`}>
            <button type="button" className="pc-q" aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [g.key]: !o[g.key] }))}>
              <span className="pc-qtext">{g.question}</span>
              <span className="pc-caret" data-open={isOpen || undefined}><Icon name="chevron" size={14} /></span>
            </button>
            {(level !== "learn" || isOpen) && (
            <div className="pc-body">
              {g.key === "held" && (
                <div className="pc-held">
                  <div className="pc-verdict">{verdict}</div>
                  <div className="pc-depth">{depth}</div>
                </div>
              )}
              {g.key === "firm" && (
                <div className="pc-freq" data-testid="pc-freq">
                  <div className="pc-title">Oscillation frequencies</div>
                  <div className="pc-freqrow">{freq}</div>
                </div>
              )}
              {head && (
                <dl className={`${listClass} pc-headline`}>
                  <div className="pc-headrow">
                    {head.node}
                    {scale && (
                      <span className="pc-scale" data-tone={scale.tone} title={scale.title}>{scale.word}</span>
                    )}
                  </div>
                </dl>
              )}
              {g.key === "see" && !head && <p className="pc-note">No scattering to show for this trap.</p>}
              {isOpen && (rest.length > 0 || g.plots.length > 0) && (
                <>
                  {rest.length > 0 && <dl className={listClass}>{rest.map((r) => r.node)}</dl>}
                  <div className="pc-plots">
                    <span>Plots</span>
                    {plotButtons(g)}
                  </div>
                </>
              )}
            </div>
            )}
          </section>
        );
      })}
      </div>

      <button type="button" className="pc-all" aria-expanded={all} disabled={!hasResult} onClick={() => setAll((a) => !a)}>
        {all ? "Hide" : "Show"} every number ({rows.length})
      </button>
      {all && <dl className={listClass}>{rows.map((r) => r.node)}</dl>}
    </div>
  );
}
