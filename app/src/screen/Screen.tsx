"use client";

import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import type { Engine } from "../engine/client.ts";
import type { Pattern, Setup } from "../engine/types.ts";
import { engineMismatch } from "../engine/build.ts";
import { engineWords, PAGE_ENGINE_BUILD, resultBuild } from "../lib/version.ts";
import type { Answer } from "./answer.ts";
import { AddField } from "./AddField.tsx";
import { Dock, type TabId } from "./Dock.tsx";
import { sourceOf, useAnswer, useIsClient, useMedia, useSize } from "./hooks.ts";
import { Inspector } from "./Inspector.tsx";
import { canonical, partsOf, type PartId } from "./model.ts";
import { PartsRow } from "./PartsRow.tsx";
import { EnvironmentButton } from "./EnvironmentButton.tsx";
import { Checks } from "./Checks.tsx";
import type { LabelOffset, LabelOffsets } from "./scene/labelDrag.ts";
import { PresetPicker } from "./PresetPicker.tsx";
import type { ViewChoice } from "./scene/space.ts";
import { DEFAULT_PRESET, presetBadge, presetById, presetForSetup } from "./presets.ts";
import { Scene } from "./Scene.tsx";
import { restorePin, restoreSetup, savedNote, savePin, saveSetup, type Pin, type Restored, type SavedResult } from "./autosave.ts";
import { fileActions, type Notice } from "./files/actions.ts";
import { ShareLink } from "./files/ShareLink.tsx";
import { PythonDialog } from "./files/PythonDialog.tsx";
import { pythonSnippet } from "./files/python.ts";
import { withPattern } from "./files/results.ts";
import { headlineChanges, linkChangeText, readLinkFragment } from "./files/setupText.ts";
import { initialState, reduce, type ScreenState } from "./store.ts";
import { TopBar, type ShowOptions } from "./TopBar.tsx";
import { MyTrap } from "./MyTrap.tsx";
import { fittedPowers, typedPowerSetup, type FittedPowers } from "./mytrap.ts";
import { Ask } from "./Ask.tsx";
import { Lessons } from "./Lessons.tsx";
import { LESSONS } from "./lessons.ts";
import { QUESTIONS } from "./ask.ts";
import type { QuestionId } from "./ask.ts";
import { Search } from "./Search.tsx";
import { searchEntries, type Entry } from "./search.ts";
import { Tour } from "./tour/Tour.tsx";
import { tourById, type Tour as TourData, type TourId } from "./tour/tours.ts";
import type { Try } from "./tries.ts";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./Screen.module.css";

export interface ScreenProps {
  /** The engine for this page; null for a preview without one. */
  engine: (() => Engine) | null;
}

const WELCOMED_KEY = "levtrap.welcomed";
/** The build a kept result must come from to be shown (#120, lib/version.ts); null: none is kept. */
const RESULT_BUILD = resultBuild();
const NARROW = "(max-width: 720px)";

/**
 * The one screen: the trap drawn, the thing you select and its inputs, and
 * the answer always at the bottom. Query parameters, for links and tests:
 *   ?preset=<id>   start from that preset, without the picker
 *   ?recorded=0    ask the engine even for a preset's own values
 *   ?tour=<id>     start that guided tour (tour/tours.ts), on its preset
 * Without ?preset the last setup is reopened from autosave (autosave.ts).
 */
export function Screen({ engine }: ScreenProps) {
  const isClient = useIsClient();
  // the screen measures itself and reads the address: it renders in the browser only
  if (!isClient) return <div className={styles.screen} />;
  return <ScreenBody engine={engine} />;
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // storage blocked
  }
}

function readParams() {
  const q = new URLSearchParams(window.location.search);
  const store = storage();
  let welcomed = false;
  try {
    welcomed = store?.getItem(WELCOMED_KEY) === "1";
  } catch {
    // storage blocked: the picker shows on every visit
  }
  const tour = tourById(q.get("tour")) ?? null;
  // a link to a lesson (#142) or a question (#140), as the teachers' page gives them
  const lesson = LESSONS.find((l) => l.id === q.get("lesson"))?.id ?? null;
  const ask = QUESTIONS.find((x) => x.id === q.get("ask") && x.id !== "paper")?.id ?? null;
  // a tour's own preset, unless the link names one
  const preset = presetById(q.get("preset")) ?? (tour?.preset ? presetById(tour.preset) : undefined);
  // a shared setup wins over a link to a preset, which wins over what was being edited
  const link = readLinkFragment(window.location.hash);
  let restored: Restored | { kind: "link-refused"; reason: string };
  if (link?.ok) restored = { kind: "restored", setup: link.setup, preset: presetForSetup(link.setup) ?? DEFAULT_PRESET };
  else if (link) restored = { kind: "link-refused", reason: link.reason };
  else restored = preset || !store ? { kind: "none" } : restoreSetup(store, DEFAULT_PRESET, RESULT_BUILD);
  return {
    preset,
    restored,
    // the pinned setup to compare with (#120): it stays pinned whatever opens
    pin: store ? restorePin(store, RESULT_BUILD) : null,
    fromLink: link !== null,
    // what the link remembers of the build that made it (#161)
    linkStamp: link?.ok ? (link.stamp ?? null) : null,
    recorded: q.get("recorded") !== "0",
    firstVisit: !preset && !tour && !lesson && !ask && !welcomed && restored.kind === "none" && !link,
    tour,
    lesson,
    ask,
  };
}

function firstNotice(params: ReturnType<typeof readParams>): Notice | null {
  const r = params.restored;
  if (r.kind === "refused") return { tone: "bad", testId: "autosave-refused", text: `Your last setup could not be opened: ${r.reason}. Started from the ${DEFAULT_PRESET.name.toLowerCase()}.` };
  if (r.kind === "link-refused") return { tone: "bad", testId: "link-refused", text: `The shared link could not be opened: ${r.reason}. Started from the ${DEFAULT_PRESET.name.toLowerCase()}.` };
  return null;
}

function startState(params: ReturnType<typeof readParams>): ScreenState {
  if (params.restored.kind === "restored") return { ...initialState(params.restored.preset), setup: params.restored.setup };
  return initialState(params.preset ?? DEFAULT_PRESET);
}

function ScreenBody({ engine }: ScreenProps) {
  const [params] = useState(readParams);
  const [state, dispatch] = useReducer(reduce, params, startState);
  const { setup, selected } = state;
  const solving = useAnswer(setup, engine, params.recorded);
  const { pending, status } = solving;
  const setupKey = useMemo(() => canonical(setup), [setup]);
  // the result saved with this setup on the last visit, by this build (#120): shown, marked, until the engine has answered
  const kept = params.restored.kind === "restored" ? (params.restored.result ?? null) : null;
  const remembered = kept && kept.key === setupKey && pending && !solving.answer.result && !solving.answer.notice ? kept : null;
  const answer: Answer = useMemo(
    () => (remembered ? { result: remembered.result, origin: "saved", notice: null, computed: remembered.computed ?? undefined, engine: remembered.engine } : solving.answer),
    [remembered, solving.answer],
  );
  const source = sourceOf(answer, status);
  const narrow = useMedia(NARROW);
  const [show, setShow] = useState<ShowOptions>({ labels: false, grid: true, axes: false, forces: false, toScale: false, motion: false, pattern: false, slice: false, rays: false });
  // labels dragged out of the way (#222): kept for the session, for the preset they were moved in
  const [moved, setMoved] = useState<{ preset: string; at: LabelOffsets }>({ preset: "", at: {} });
  const labelOffsets = moved.preset === state.preset.id ? moved.at : undefined;
  const moveLabel = (id: string, to: LabelOffset) => setMoved((m) => ({ preset: state.preset.id, at: { ...(m.preset === state.preset.id ? m.at : {}), [id]: to } }));
  // the radiation pattern about the particle: asked of the engine only while shown (its own channel: the Radiation tab asks too)
  const radiated = useAnswer(setup, engine, params.recorded, ["pattern"], show.pattern, "scene:pattern");
  const movable = Boolean(answer.result?.stable && answer.result.equilibrium && answer.result.modes.some((m) => (m.stiffness ?? 0) > 0));
  // the intensity slice asks the engine for the field, only while it is shown
  const sliced = useAnswer(setup, engine, params.recorded, ["field"], show.slice);
  // traced rays: asked of the engine only while shown, and only for a setup with a real lens
  const realLens = setup.trap.fields.some((f) => f.kind === "beam" && f.focus.kind === "asphere");
  const traced = useAnswer(setup, engine, params.recorded, ["lens"], show.rays && realLens);
  const [tab, setTab] = useState<TabId | null>(null);
  // the input Find the limit opened Sweep on (#200); a new tick opens it afresh, set to that input
  const [sweepAsk, setSweepAsk] = useState<{ param: string; tick: number } | null>(null);
  const findLimit = (param: string) => {
    setSweepAsk((s) => ({ param, tick: (s?.tick ?? 0) + 1 }));
    setTab("sweep");
  };
  const [expanded, setExpanded] = useState(false);
  const [picker, setPicker] = useState(params.firstVisit);
  // the picker opened by the File menu (#204, #219): what it loads is one undo step, so Undo takes it back.
  // On a first visit it starts the history afresh
  const [startingOver, setStartingOver] = useState(false);
  // the camera's view (Fit, Along, Side) and whether the scene is in 3D, where the views apply (#204)
  const [view, setView] = useState<ViewChoice>({ name: "fit", tick: 0 });
  const [three, setThree] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(() => firstNotice(params));
  const [python, setPython] = useState(false);
  // the guided tour on screen (tour/tours.ts)
  const [tour, setTour] = useState<TourData | null>(params.tour);
  // the thing to try just made from the picker (#113), with the setup it made: its line shows while that setup is on screen
  const [tried, setTried] = useState<{ key: string; change: Try } | null>(null);
  // "My trap" (#143): its dialog, open or not
  const [myTrap, setMyTrap] = useState(false);
  // the powers as typed and as fitted by My trap (#143): while the beams carry the fitted powers, its range is taken at the typed
  const [calibration, setCalibration] = useState<FittedPowers | null>(null);
  // the search box (#141), and what it found, highlighted as a tour step highlights a control
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<Entry | null>(null);
  // what the search found may be inside a closed Advanced: open it, once the part it is in is on screen (#243)
  useEffect(() => {
    if (!found) return;
    let frame = 0;
    let tries = 0;
    const reveal = () => {
      const el = found.target.map((s) => document.querySelector(s)).find((e) => e !== null && !e.matches('[data-testid="inspector"]'));
      if (!el) {
        if ((tries += 1) < 60) frame = requestAnimationFrame(reveal);
        return;
      }
      for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) (d as HTMLDetailsElement).open = true;
    };
    reveal();
    return () => cancelAnimationFrame(frame);
  }, [found]);
  // the question asked at the start (#140), or null
  const [asked, setAsked] = useState<QuestionId | null>(params.ask);
  // the lessons, open or not (#142)
  const [learning, setLearning] = useState(params.lesson !== null);
  // "How levtrap is checked" (#224)
  const [checking, setChecking] = useState(false);
  // the last pattern the Radiation tab computed, with the setup it belongs to: the results export carries it (#75)
  const [radiation, setRadiation] = useState<{ key: string; pattern: Pattern } | null>(null);
  const keepPattern = useCallback((of: Setup, pattern: Pattern) => {
    const key = canonical(of);
    setRadiation((prev) => (prev && prev.key === key && prev.pattern === pattern ? prev : { key, pattern }));
  }, []);
  // the pattern of this very setup, from the scene's surface or the Radiation tab, if either has computed it
  const computedPattern = (show.pattern && !radiated.pending ? radiated.answer.result?.pattern : null) ?? (radiation?.key === setupKey ? radiation.pattern : null);

  // a shared setup is in the address only to arrive: from now on autosave keeps it, and a reload does not undo edits
  useEffect(() => {
    if (params.fromLink) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, [params.fromLink]);

  // a link made on another build: once this build has computed the link's setup, whether a headline number moved (#161).
  // Shown while that setup is on screen, until dismissed
  const linkKey = useMemo(() => (params.linkStamp && params.restored.kind === "restored" ? canonical(params.restored.setup) : null), [params]);
  const [linkDismissed, setLinkDismissed] = useState(false);
  const linkChanged = useMemo(() => {
    const stamp = params.linkStamp;
    const r = solving.answer.result;
    if (!stamp?.check || linkDismissed || linkKey !== setupKey || pending || solving.answer.origin !== "engine" || !r) return null;
    const changes = headlineChanges(stamp.check, r);
    return changes.length ? linkChangeText(stamp, changes) : null;
  }, [params.linkStamp, linkDismissed, linkKey, setupKey, pending, solving.answer]);

  // a confirmation goes away by itself; a problem stays until dismissed
  useEffect(() => {
    if (notice?.tone !== "ok") return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  // a result computed by an engine from another build than the page's is not kept (#96, #120)
  const versions = status?.state === "ready" ? status.versions : null;
  const staleEngine = engineMismatch(PAGE_ENGINE_BUILD, versions?.build);
  /** A result to keep for later visits: this setup's, from the engine of this very build. */
  const keepable = useCallback(
    (key: string, a: Answer, busy: boolean): SavedResult | null => {
      if (!RESULT_BUILD || busy || !a.result || !a.origin || staleEngine) return null;
      return { key, build: RESULT_BUILD, result: a.result, engine: sourceOf(a, status)?.engine ?? a.result.engine, computed: a.computed ?? null };
    },
    [staleEngine, status],
  );
  // the last result the engine computed for the setup on screen, or the saved one while it is still shown
  const keep = useMemo(
    () => remembered ?? (solving.answer.origin === "engine" ? keepable(setupKey, solving.answer, pending) : null),
    [remembered, solving.answer, pending, setupKey, keepable],
  );

  // every change is kept, with its result once computed, so a reload opens where one left off (#120)
  useEffect(() => {
    const store = storage();
    if (store) saveSetup(store, setup, state.preset, keep);
  }, [setup, state.preset, keep]);

  const parts = partsOf(setup);
  const part = parts.find((p) => p.id === selected);
  const select = (id: PartId | null) => dispatch({ type: "select", id });
  const edit = (next: Setup, pick?: PartId | null) => dispatch({ type: "edit", setup: next, select: pick });
  const named = presetForSetup(setup);
  const name = named ? named.name : `${state.preset.name} · edited`;
  // an unedited preset whose trap type is compared with a paper (or with OTT) says so in the strip; the rest say nothing (#224)
  const badge = named ? presetBadge(named) : null;
  const checkTag = badge && badge.tone !== "pending" ? { tone: badge.tone, title: badge.title } : null;

  // compare with a pinned setup (#120): its result is kept with it, or computed on its own channel
  const [pin, setPin] = useState<Pin | null>(params.pin);
  const pinKey = useMemo(() => (pin ? canonical(pin.setup) : null), [pin]);
  const pinSolve = useAnswer(pin?.setup ?? setup, engine, params.recorded, [], Boolean(pin && !pin.result), "pin");
  const pinnedResult = pin ? (pin.result?.result ?? (pinSolve.pending ? null : pinSolve.answer.result)) : null;
  const pinned = pin ? { name: pin.name, setup: pin.setup, result: pinnedResult, pending: !pin.result && pinSolve.pending, same: pinKey === setupKey } : null;
  // the pin with its result, once the engine has computed it, is kept beside the autosave
  const pinToKeep = useMemo(() => {
    if (!pin || pin.result || !pinKey) return pin;
    const result = keepable(pinKey, pinSolve.answer, pinSolve.pending);
    return result ? { ...pin, result } : pin;
  }, [pin, pinKey, pinSolve.answer, pinSolve.pending, keepable]);
  useEffect(() => {
    const store = storage();
    if (store) savePin(store, pinToKeep);
  }, [pinToKeep]);
  // the answer on screen is this setup's when it is not pending, or the saved one
  const pinThis = () => setPin({ setup, name, result: keepable(setupKey, answer, pending && !remembered) });
  // the saved result's tooltip: where it came from
  const savedTitle = remembered ? savedNote(remembered) : null;

  // which levtrap computed the answer and when, or that it was recorded with its preset (#111)
  const files = fileActions({
    setup,
    name,
    result: withPattern(answer.result, computedPattern),
    from: source,
    engine: versions ? engineWords(versions) : undefined,
    open: (next) => edit(next, null),
    say: setNotice,
    showPython: () => setPython(true),
  });

  /** Start a tour: on its preset, if it has one (one edit: Undo goes back), with nothing selected. */
  const startTour = (id: TourId) => {
    const next = tourById(id);
    if (!next) return;
    const preset = next.preset ? presetById(next.preset) : undefined;
    if (preset) dispatch({ type: "load", preset, keep: true });
    dispatch({ type: "select", id: null });
    setTab(null);
    setPicker(false);
    setTour(next);
  };

  /** Go where a search result is (#141): open its part, tab, second row or action, and highlight it. */
  const go = (entry: Entry) => {
    setSearching(false);
    const g = entry.go;
    if (g.part) dispatch({ type: "select", id: g.part });
    if (g.tab) setTab(g.tab);
    if (g.more) setExpanded(true);
    if (g.action === "presets") {
      setStartingOver(true);
      setPicker(true);
    }
    else if (g.action === "mytrap") setMyTrap(true);
    else if (g.action === "tour") startTour("screen");
    else if (g.action === "learn") setLearning(true);
    else if (g.action === "share") void files.share();
    else if (g.action === "python") files.python();
    else if (g.action === "csv") files.exportCsv?.();
    else if (g.action === "json") files.exportJson?.();
    else if (g.action === "png") void files.exportPng();
    else if (g.action === "save") files.save();
    else if (g.action === "report") files.report();
    if (g.ask) setAsked(g.ask);
    // an action that opens its own window needs no highlight; one that needs a file chosen points at the File menu
    if ((!g.action && !g.ask) || g.action === "open") setFound(entry);
  };

  const closePicker = () => {
    setPicker(false);
    setStartingOver(false);
    try {
      window.localStorage.setItem(WELCOMED_KEY, "1");
    } catch {
      // storage blocked
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && !typing) {
        e.preventDefault();
        dispatch({ type: "redo" });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        // the search box (#141), from anywhere, a field included
        e.preventDefault();
        setSearching(true);
      } else if (e.key === "Escape") {
        if (typing) (e.target as HTMLElement).blur();
        else dispatch({ type: "select", id: null });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const inspectorOpen = Boolean(part);
  const play = <PlayButton playing={show.motion} movable={movable} onPlay={(motion) => setShow((s) => ({ ...s, motion }))} />;
  // the results strip floats over the scene, which runs behind it and keeps clear of its height (#220); with a plot
  // open the dock is a full-width row again and the scene shrinks, and on a phone it is a row under the scene
  const [dockRef, dockSize] = useSize();
  const overlay = !narrow && !tab;
  const inset = narrow
    ? { top: 54, right: 8, bottom: 8, left: 8 }
    : { top: 60, right: inspectorOpen ? 344 : 14, bottom: overlay ? dockSize.height + 24 : 14, left: 14, ...(overlay ? { cornerBottom: 14 } : {}) };

  return (
    <div
      className={styles.screen}
      data-selected={inspectorOpen || undefined}
      data-overlay={overlay || undefined}
      style={overlay ? ({ "--dock-h": `${dockSize.height + 12}px` } as React.CSSProperties) : undefined}
      data-testid="screen"
    >
      <div className={styles.stage}>
        <Scene
          setup={setup}
          result={answer.result}
          selected={selected}
          onSelect={select}
          inset={inset}
          labels={show.labels && !narrow}
          labelOffsets={labelOffsets}
          onLabelMove={moveLabel}
          grid={show.grid}
          overlays={show}
          field={show.slice ? { block: sliced.answer.result?.field ?? null, pending: sliced.pending, notice: sliced.answer.notice?.text ?? null } : null}
          rays={show.rays ? { lenses: realLens ? (traced.answer.result?.lenses ?? null) : null, realLens, pending: traced.pending } : null}
          pattern={show.pattern ? { pattern: radiated.answer.result?.pattern ?? null, pending: radiated.pending, notice: radiated.answer.notice?.text ?? null } : null}
          onScale={(toScale) => setShow((s) => ({ ...s, toScale }))}
          view={view}
          cornerViews={narrow}
          onView={setView}
          onThree={setThree}
        />
        <TopBar
          name={name}
          canUndo={state.past.length > 0}
          canRedo={state.future.length > 0}
          onUndo={() => dispatch({ type: "undo" })}
          onRedo={() => dispatch({ type: "redo" })}
          show={show}
          onShow={setShow}
          onPresets={() => {
            setStartingOver(true);
            setPicker(true);
          }}
          view={three && !narrow ? view : undefined}
          onView={setView}
          onTour={startTour}
          status={status}
          files={files}
          onMyTrap={() => setMyTrap(true)}
          onSearch={() => setSearching(true)}
          onLearn={() => setLearning(true)}
          onChecks={() => setChecking(true)}
        />
        {!narrow && (
          <div className={styles.corner}>
            {play}
            <AddField setup={setup} onEdit={edit} />
            {parts.filter((p) => p.kind === "environment").map((p) => (
              <EnvironmentButton key={p.id} part={p} selected={selected} onSelect={select} />
            ))}
          </div>
        )}
        {/* on a phone the motion is one tap away too, in the scene's free lower left corner (#113) */}
        {narrow && <div className={styles.phonePlay}>{play}</div>}
      </div>

      {tried && tried.key === setupKey && !(notice && !notice.link) && (
        <div className={`${styles.notice} ${styles.tryNotice}`} data-tone="info" role="status" data-testid="try-notice">
          <p>
            <strong>{tried.change.label}.</strong> {tried.change.look} Undo goes back.
          </p>
          <button type="button" onClick={() => setTried(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {linkChanged && (
        <div className={styles.notice} data-tone="bad" role="status" data-testid="link-changed">
          <p>{linkChanged}</p>
          <button type="button" onClick={() => setLinkDismissed(true)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {notice && !notice.link && (
        <div className={styles.notice} data-tone={notice.tone} role="status" data-testid={notice.testId}>
          <p>{notice.text}</p>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <PythonDialog open={python} code={pythonSnippet(setup, name)} onClose={() => setPython(false)} />

      {part && (
        <div className={styles.inspector}>
          <Inspector
            key={part.id}
            setup={setup}
            part={part}
            result={answer.result}
            notice={answer.notice}
            onEdit={edit}
            onClose={() => select(null)}
            engine={engine}
            recorded={params.recorded}
            show={show}
            onShow={setShow}
            movable={movable}
            onTab={setTab}
            onSweep={findLimit}
          />
        </div>
      )}

      <div className={styles.dock} ref={dockRef}>
        {notice?.link && <ShareLink link={notice.link} onClose={() => setNotice(null)} />}
        <Dock
          setup={setup}
          answer={answer}
          pending={pending}
          status={status}
          source={source}
          tab={tab}
          onTab={setTab}
          expanded={expanded}
          onToggle={() => setExpanded((e) => !e)}
          onSelect={select}
          engine={engine}
          recorded={params.recorded}
          onEdit={(next) => edit(next)}
          onPattern={keepPattern}
          name={name}
          pinned={pinned}
          onPin={pinThis}
          onUnpin={() => setPin(null)}
          saved={savedTitle}
          sweepAsk={sweepAsk}
          check={checkTag}
          onCheck={() => setChecking(true)}
        />
      </div>

      {/* on a narrow screen the parts row stays while a part is selected, above its settings, so the next part is one tap away (#81) */}
      {narrow && (
        <div className={styles.sheet} data-selected={inspectorOpen || undefined}>
          {!part && <AddField setup={setup} onEdit={edit} />}
          {/* the environment is not drawn: its button, not a chip at the far end of the row, out of sight (#218) */}
          {parts.filter((p) => p.kind === "environment").map((p) => (
            <EnvironmentButton key={p.id} part={p} selected={selected} onSelect={select} compact />
          ))}
          <PartsRow parts={parts.filter((p) => p.kind !== "environment")} selected={selected} onSelect={select} />
        </div>
      )}

      <Checks
        open={checking}
        onClose={() => setChecking(false)}
        onOpenPreset={(preset) => {
          dispatch({ type: "load", preset, keep: false });
        }}
      />

      <PresetPicker
        open={picker}
        current={state.preset}
        onPick={(preset) => {
          dispatch({ type: "load", preset, keep: startingOver });
          closePicker();
        }}
        onTry={(preset, change) => {
          // the preset, then the change as one edit: Undo goes back to the preset
          const next = change.apply(preset.setup);
          dispatch({ type: "load", preset, keep: startingOver });
          dispatch({ type: "edit", setup: next, select: null });
          setTried({ key: canonical(next), change });
          closePicker();
        }}
        onClose={closePicker}
        onAsk={(q) => {
          closePicker();
          setAsked(q);
        }}
        onTour={(id) => {
          closePicker();
          startTour(id);
        }}
        onMyTrap={() => {
          closePicker();
          setMyTrap(true);
        }}
      />

      <Ask
        question={asked}
        engine={engine}
        onClose={() => setAsked(null)}
        onAsk={(q) => {
          // "Show me a trap from a paper" is the presets
          setAsked(q === "paper" ? null : q);
          if (q === "paper") setPicker(true);
        }}
        onOpen={(next) => {
          edit(next, null);
          setAsked(null);
        }}
      />

      <Lessons
        open={learning}
        start={params.lesson}
        engine={engine}
        onClose={() => setLearning(false)}
        onOpen={(next) => {
          edit(next, null);
          setLearning(false);
        }}
      />

      <Search open={searching} entries={searching ? searchEntries(setup, answer.result) : []} onClose={() => setSearching(false)} onGo={go} />
      {found && (
        <Tour
          key={found.id}
          tour={{ id: "search", title: "Found", steps: [{ target: found.target, title: found.title, body: `${found.where}.` }] }}
          onEnd={() => setFound(null)}
        />
      )}

      <MyTrap
        open={myTrap}
        setup={setup}
        engine={engine}
        onClose={() => setMyTrap(false)}
        onLoad={(next) => {
          edit(next, null);
          setMyTrap(false);
        }}
        typed={typedPowerSetup(setup, calibration)}
        onChecks={() => {
          setMyTrap(false);
          setChecking(true);
        }}
        onCalibrated={(next, note) => {
          setCalibration(fittedPowers(setup, next, calibration));
          // the power is fitted: the screen says so while this setup is on it (#143); Undo goes back
          edit(next, null);
          setTried({ key: canonical(next), change: { id: "calibrated", label: "Power fitted", look: note, apply: (s) => s } });
        }}
      />

      {tour && <Tour key={tour.id} tour={tour} onEnd={() => setTour(null)} />}
    </div>
  );
}

/** Play the particle's motion in the trap, with its trail (the lower left corner, on a phone too). */
function PlayButton({ playing, movable, onPlay }: { playing: boolean; movable: boolean; onPlay(playing: boolean): void }) {
  const label = playing ? "Pause the motion" : movable ? "Play the particle's motion in the trap" : "No motion to play: there is no stable trap";
  return (
    <div className={`${ui.island} ${styles.play}`}>
      <button
        type="button"
        className={ui.iconButton}
        aria-label={label}
        title={label}
        aria-pressed={playing}
        disabled={!movable && !playing}
        data-testid="play-motion"
        onClick={() => onPlay(!playing)}
      >
        <Icon name={playing ? "pause" : "play"} />
      </button>
    </div>
  );
}
