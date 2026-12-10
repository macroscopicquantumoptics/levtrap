"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { engineMismatch } from "../engine/build.ts";
import { solveEstimate } from "../engine/estimate.ts";
import { loadingText } from "../engine/download.ts";
import type { Engine, EngineStatus } from "../engine/client.ts";
import type { Pattern, Result, Setup } from "../engine/types.ts";
import { formatSI } from "../lib/format.ts";
import { PAGE_ENGINE_BUILD, type Provenance } from "../lib/version.ts";
import type { Answer } from "./answer.ts";
import type { PartId } from "./model.ts";
import { SpreadTab } from "./plots/SpreadTab.tsx";
import { ForcesTab, HeatingTab, PotentialTab, RadiationTab, SpectrumTab, StabilityTab, SweepTab, WavefrontTab } from "./plots/tabs.tsx";
import { DesignTab } from "./plots/DesignTab.tsx";
import { unavailableTabs } from "./plots/availability.ts";
import { ResultsStrip, type Pinned } from "./ResultsStrip.tsx";
import { clampDrawer, drawerKey, drawerMax, DRAWER_MIN, readDrawer, writeDrawer } from "./drawerSize.ts";
import { Icon } from "./ui/Icon.tsx";
import { ScrollRow } from "./ui/ScrollRow.tsx";
import ui from "./ui/ui.module.css";
import styles from "./Dock.module.css";

export type TabId = "forces" | "potential" | "sweep" | "spread" | "design" | "radiation" | "heating" | "spectrum" | "wavefront" | "stability";

/** Each tab has its icon (#200): tabs that look like tabs, with a picture to find them by. */
const TABS: { id: TabId; label: string }[] = [
  { id: "forces", label: "Forces" },
  { id: "potential", label: "Potential" },
  { id: "sweep", label: "Sweep" },
  // each number's range as each uncertain input moves (#159)
  { id: "spread", label: "How sure?" },
  { id: "design", label: "Design" },
  { id: "radiation", label: "Radiation" },
  { id: "heating", label: "Heating" },
  { id: "spectrum", label: "Spectrum" },
  { id: "wavefront", label: "Wavefront" },
  // a Paul trap's Mathieu a and q on the first stability region (#120)
  { id: "stability", label: "Stability" },
];

/**
 * The ARIA tabs pattern's keys (#164): Left and Right move to the previous or
 * next tab (round the ends), Home and End to the first and last; Enter or
 * Space opens the one with the focus, as a click does.
 */
export function nextTabIndex(key: string, at: number, count: number): number | null {
  if (key === "ArrowRight") return (at + 1) % count;
  if (key === "ArrowLeft") return (at - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

function arrowsBetweenTabs(e: KeyboardEvent<HTMLDivElement>) {
  const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
  const next = at < 0 ? null : nextTabIndex(e.key, at, tabs.length);
  if (next === null) return;
  e.preventDefault();
  tabs[next].focus();
  tabs[next].scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

export interface DockProps {
  setup: Setup;
  answer: Answer;
  pending: boolean;
  status: EngineStatus | null;
  /** where `answer` came from (hooks.ts sourceOf), for the plots' CSVs */
  source: Provenance | null;
  tab: TabId | null;
  onTab(tab: TabId | null): void;
  expanded: boolean;
  onToggle(): void;
  onSelect(id: PartId): void;
  /** the engine, for the plots' own data */
  engine: (() => Engine) | null;
  recorded: boolean;
  /** an edit from a tab (Design → Apply) */
  onEdit?(setup: Setup): void;
  /** the Radiation tab's pattern, once computed, for the results export (#75) */
  onPattern?(setup: Setup, pattern: Pattern): void;
  /** the pinned setup to compare with, and pinning (#120) */
  pinned?: Pinned | null;
  onPin?(): void;
  onUnpin?(): void;
  /** the answer is the one saved with this setup on the last visit (#120): its tooltip */
  saved?: string | null;
  /** the setup's name, as the top bar shows it: it heads the Sweep's Python (#120) */
  name?: string;
}

/** The bottom of the screen: the results strip, always visible, and the plots drawer under it. */
export function Dock({ setup, answer, pending, status, source, tab, onTab, expanded, onToggle, onSelect, engine, recorded, onEdit, onPattern, pinned, onPin, onUnpin, saved, name }: DockProps) {
  // tabs that cannot compute for this setup are greyed, with the reason as the tooltip (#81)
  const unavailable = unavailableTabs(setup);
  const [why, setWhy] = useState<{ text: string; left: number; bottom: number } | null>(null);
  const showWhy = (el: HTMLElement, text: string) => {
    const r = el.getBoundingClientRect();
    setWhy({ text, left: Math.min(r.left, window.innerWidth - 300), bottom: window.innerHeight - r.top + 6 });
  };
  return (
    <section className={`${ui.island} ${styles.dock}`} aria-label="Results">
      <ResultsStrip
        setup={setup}
        answer={answer}
        pending={pending}
        status={status}
        expanded={expanded}
        onToggle={onToggle}
        onSelect={onSelect}
        pinned={pinned}
        onPin={onPin}
        onUnpin={onUnpin}
        saved={saved}
      />
      <div className={styles.bar}>
        {/* on a phone the tabs scroll: the edge with more tabs past it fades, with an arrow (#103) */}
        <ScrollRow testId="tabs-scroll">
          {(ref) => (
            <div className={styles.tabs} role="tablist" aria-label="Plots" ref={ref} onKeyDown={arrowsBetweenTabs}>
              {TABS.map((t) => {
                const why = unavailable[t.id];
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`tab-${t.id}`}
                    className={styles.tab}
                    aria-selected={tab === t.id}
                    aria-controls="drawer"
                    title={why}
                    data-unavailable={why ? "" : undefined}
                    data-testid={`tab-${t.id}`}
                    onClick={() => onTab(tab === t.id ? null : t.id)}
                    // a greyed tab says why at once, on hover and on focus, not only in the slow native tooltip (#200)
                    onPointerEnter={why ? (e) => showWhy(e.currentTarget, why) : undefined}
                    onPointerLeave={why ? () => setWhy(null) : undefined}
                    onFocus={why ? (e) => showWhy(e.currentTarget, why) : undefined}
                    onBlur={why ? () => setWhy(null) : undefined}
                    aria-describedby={why ? `why-${t.id}` : undefined}
                  >
                    <Icon name={`tab-${t.id}`} size={14} />
                    {t.label}
                    {why && (
                      <span id={`why-${t.id}`} hidden>
                        {why}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </ScrollRow>
        {why && (
          <div className={styles.why} role="tooltip" style={{ left: Math.max(8, why.left), bottom: why.bottom }} data-testid="tab-why">
            {why.text}
          </div>
        )}
        <StaleEngine status={status} />
        <EngineLine status={status} answer={answer} pending={pending} setup={setup} />
      </div>
      {tab && (
        <Drawer tab={tab} onClose={() => onTab(null)}>
          <div className={styles.panel} data-pending={pending || undefined}>
            <Panel tab={tab} setup={setup} result={answer.result} source={source} engine={engine} recorded={recorded} onEdit={onEdit} onPattern={onPattern} name={name} />
          </div>
        </Drawer>
      )}
    </section>
  );
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // storage blocked
  }
}

/**
 * The plots drawer (#199). Its top edge is a handle: drag it, or focus it and
 * press Up or Down, to make the plots taller or shorter; double-click it, or
 * the button beside Close, to give them all the room the scene can spare and
 * back. The height is remembered in this browser. It mounts only once a tab
 * is opened, so reading the saved height here cannot differ from the static
 * page's HTML.
 */
function Drawer({ tab, onClose, children }: { tab: TabId; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // null: the stylesheet's default height
  const [height, setHeight] = useState<number | null>(() => readDrawer(storage()));
  // the height before maximising, to go back to
  const [before, setBefore] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number; max: number } | null>(null);

  const measure = () => {
    const el = ref.current;
    const h = el?.getBoundingClientRect().height ?? DRAWER_MIN;
    const top = el?.parentElement?.getBoundingClientRect().top ?? 0;
    const max = drawerMax(h, top);
    setMost(max);
    return { h, max };
  };
  const apply = (h: number | null) => {
    setHeight(h);
    writeDrawer(storage(), h);
  };
  // the most it may grow, as last measured (on a drag, a key or maximising): the handle's aria-valuemax
  const [most, setMost] = useState<number | null>(null);
  const maximised = before !== null;
  const toggle = () => {
    if (maximised) {
      apply(before);
      setBefore(null);
    } else {
      const m = measure();
      setBefore(height ?? m.h);
      apply(m.max);
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const m = measure();
    drag.current = { y: e.clientY, h: m.h, max: m.max };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // up makes it taller
    setHeight(clampDrawer(d.h + d.y - e.clientY, d.max));
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const h = clampDrawer(d.h + d.y - e.clientY, d.max);
    setBefore(null);
    apply(h);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const m = measure();
    const h = drawerKey(e.key, m.h, m.max);
    if (h === null) return;
    e.preventDefault();
    setBefore(null);
    apply(h);
  };

  return (
    <div
      ref={ref}
      className={styles.drawer}
      role="tabpanel"
      id="drawer"
      aria-labelledby={`tab-${tab}`}
      data-testid="drawer"
      data-tab={tab}
      data-sized={height !== null ? "" : undefined}
      style={height !== null ? { height } : undefined}
    >
      <div
        className={styles.handle}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Plot height"
        aria-valuemin={DRAWER_MIN}
        aria-valuemax={most ?? undefined}
        // a focusable separator must say its value (axe aria-required-attr): the stylesheet's default until one is chosen.
        // The drawer mounts only in the browser, after a tab is opened, so window is there.
        aria-valuenow={height ?? Math.round(Math.min(270, 0.38 * window.innerHeight))}
        tabIndex={0}
        title="Drag to resize the plots; double-click to fit the window"
        data-testid="drawer-handle"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
        onDoubleClick={toggle}
        onKeyDown={onKeyDown}
      />
      {children}
      <div className={styles.corner}>
        <button
          type="button"
          className={ui.iconButton}
          aria-label={maximised ? "Make the plots smaller again" : "Make the plots as tall as the window allows"}
          title={maximised ? "Restore" : "Maximise"}
          aria-pressed={maximised}
          data-testid="drawer-maximise"
          onClick={toggle}
        >
          <Icon name={maximised ? "restore" : "maximize"} />
        </button>
        <button type="button" className={ui.iconButton} aria-label="Close the plots" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}

/**
 * The page and the engine it loaded come from different builds: a page from
 * before a deploy (its HTML still cached) with the engine from after it (#96).
 * A reload brings the page up to date.
 */
function StaleEngine({ status }: { status: EngineStatus | null }) {
  const build = status?.state === "ready" ? status.versions.build : undefined;
  if (!engineMismatch(PAGE_ENGINE_BUILD, build)) return null;
  return (
    <p className={styles.stale} role="status" data-testid="engine-stale" title={`page built with engine ${PAGE_ENGINE_BUILD}, engine loaded ${build}`}>
      levtrap was updated.
      <button type="button" className={`${ui.button} ${styles.reload}`} data-testid="engine-reload" onClick={() => window.location.reload()}>
        Reload
      </button>
    </p>
  );
}

/** Where the numbers on screen came from, and the state of the engine. */
function EngineLine({ status, answer, pending, setup }: { status: EngineStatus | null; answer: Answer; pending: boolean; setup: Setup }) {
  let text: string;
  let tone: "plain" | "bad" = "plain";
  let title: string | undefined;
  if (!status) {
    text = "No engine in this preview";
  } else if (status.state === "failed") {
    text = `The engine did not start: ${status.error}`;
    title = text;
    tone = "bad";
  } else if (status.state === "loading") {
    text = loadingText(status);
    // the whole text, where a narrow line cuts it short
    title = text;
  } else {
    const v = status.versions;
    title = v.backend === "local" ? "Local Python engine" : `levtrap ${v.levtrap} · Pyodide ${v.pyodide} · Python ${v.python}`;
    // a slow solve says how long it will take, and why (#165)
    const slow = pending ? solveEstimate(setup, v.backend).text : null;
    if (slow) text = `Computing, ${slow}`;
    else if (answer.origin === "preset") text = "Recorded from the engine for this preset";
    else if (answer.origin === "saved") text = "Saved from your last visit; computing it again";
    else if (answer.origin === "engine" && answer.result) text = `Computed in ${formatSI(answer.result.time, "s", 2, true)}`;
    else text = "Engine ready";
  }
  // a result saved from the last visit: the strip's one status says so (#203), not this line too
  if (answer.origin === "saved" && !pending) text = "Engine ready";
  if (answer.origin === "saved" && pending && text.startsWith("Saved")) text = "Computing";
  return (
    <p className={styles.engine} data-tone={tone} data-state={status?.state ?? "none"} data-testid="engine-status" title={title}>
      {text}
    </p>
  );
}

function Panel({
  tab,
  setup,
  result,
  source,
  engine,
  recorded,
  onEdit,
  onPattern,
  name,
}: {
  tab: TabId;
  setup: Setup;
  result: Result | null;
  /** where `result` came from: Heating and Spectrum draw from it, and their CSVs say so (#111) */
  source: Provenance | null;
  engine: (() => Engine) | null;
  recorded: boolean;
  onEdit?(setup: Setup): void;
  onPattern?(setup: Setup, pattern: Pattern): void;
  name?: string;
}) {
  if (tab === "forces") return <ForcesTab setup={setup} engine={engine} recorded={recorded} />;
  if (tab === "potential") return <PotentialTab setup={setup} engine={engine} recorded={recorded} />;
  if (tab === "sweep") return <SweepTab setup={setup} engine={engine} recorded={recorded} name={name} />;
  if (tab === "spread") return <SpreadTab setup={setup} engine={engine} />;
  if (tab === "design") return <DesignTab setup={setup} result={result} engine={engine} onEdit={onEdit} />;
  if (tab === "radiation") return <RadiationTab setup={setup} engine={engine} recorded={recorded} onPattern={onPattern} />;
  if (tab === "spectrum") return <SpectrumTab setup={setup} result={result} source={source} />;
  if (tab === "wavefront") return <WavefrontTab setup={setup} engine={engine} recorded={recorded} />;
  if (tab === "stability") return <StabilityTab setup={setup} result={result} source={source} />;
  return <HeatingTab setup={setup} result={result} source={source} />;
}
