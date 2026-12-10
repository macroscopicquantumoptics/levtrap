"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import type { EngineStatus } from "../engine/client.ts";
import { CITE_URL as CITE, REPO_URL as REPO } from "../lib/site.ts";
import { currentTheme, setTheme, subscribeTheme } from "../lib/theme.ts";
import { engineWords, PAGE_BUILD, TUTORIALS_URL, VALIDATION_URL, versionLabel } from "../lib/version.ts";
import { issueUrl } from "./answer.ts";
import type { FileActions } from "./files/actions.ts";
import { useDismiss, useModifierKey } from "./hooks.ts";
import { VIEWS, type ViewChoice } from "./scene/space.ts";
import { PRESETS, presetBadge, presetDetails } from "./presets.ts";
import { THEORY } from "./references.ts";
import { TOURS, type TourId } from "./tour/tours.ts";
import { Icon } from "./ui/Icon.tsx";
import { Menu, MenuHeading, MenuItem, MenuRule } from "./ui/Menu.tsx";
import ui from "./ui/ui.module.css";
import styles from "./TopBar.module.css";

/** A theory paper's status (#151) in Help's word and badge tone: a partial agreement warns, as a disagreement does. */
const THEORY_WORD = { pass: "agrees", partly: "partly agrees", fail: "disagrees", "not read": "not read yet" } as const;
const THEORY_TONE = { pass: "checked", partly: "differs", fail: "differs", "not read": "pending" } as const;

export interface ShowOptions {
  labels: boolean;
  grid: boolean;
  /** the 3D scene's overlays */
  axes: boolean;
  forces: boolean;
  /** drawn to scale (the toggle in the scene's corner) */
  toScale: boolean;
  /** the particle moves as the trap's modes oscillate (the Play button) */
  motion: boolean;
  /** the radiation pattern as a surface about the particle */
  pattern: boolean;
  /** the light's intensity on the lab plane through the trap that faces the camera */
  slice: boolean;
  /** rays traced through a real lens (an asphere) */
  rays: boolean;
}

export interface TopBarProps {
  /** the setup's name: its preset, with "edited" once it differs */
  name: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  show: ShowOptions;
  onShow(show: ShowOptions): void;
  onPresets(): void;
  /** start a guided tour */
  onTour(id: TourId): void;
  status: EngineStatus | null;
  files: FileActions;
  /** open "My trap": type in, calibrate, the range over a real objective (#143) */
  onMyTrap?(): void;
  /** open the search box (#141) */
  onSearch?(): void;
  /** open the lessons: predict, then reveal (#142) */
  onLearn?(): void;
  /** the camera's view; the buttons show only while the scene is drawn in 3D and there is room (#204) */
  view?: ViewChoice;
  onView?(view: ViewChoice): void;
  /** PROTOTYPE: fewer islands: undo and redo join the first one, Start over leaves (it is in the File menu) */
  trim?: boolean;
  /** PROTOTYPE: open "How levtrap is checked" */
  onChecks?(): void;
}

/** The islands along the top: file menu, name and Start over; undo · redo; the view (Show, Fit, Along, Side); help and theme. */
export function TopBar({ name, canUndo, canRedo, onUndo, onRedo, show, onShow, onPresets, onTour, status, files, onMyTrap, onSearch, onLearn, view, onView, trim = false, onChecks }: TopBarProps) {
  const picker = useRef<HTMLInputElement>(null);
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => "light" as const);
  const mod = useModifierKey();
  const next = theme === "dark" ? "light" : "dark";
  const viewNode = (
      <div className={`${ui.island} ${styles.island} ${styles.viewIsland}`} role="group" aria-label="View">
        <Menu
          label="Show"
          align="center"
          button={(p) => (
            <button type="button" className={ui.button} data-testid="show-menu" {...p}>
              <Icon name="eye" />
              <span className={styles.showText}>Show</span>
            </button>
          )}
        >
          {() => (
            <>
              <MenuItem title="Labels" note="Name every part beside it" checked={show.labels} onSelect={() => onShow({ ...show, labels: !show.labels })} testId="show-labels" />
              <MenuItem title="Grid" checked={show.grid} onSelect={() => onShow({ ...show, grid: !show.grid })} testId="show-grid" />
              <MenuRule />
              <MenuHeading>In the 3D scene</MenuHeading>
              <MenuItem title="Trap axes" note="The eigen-axes through the equilibrium" checked={show.axes} onSelect={() => onShow({ ...show, axes: !show.axes })} testId="show-axes" />
              <MenuItem
                title="Force arrows"
                note="Each field's force on the particle, log length"
                checked={show.forces}
                onSelect={() => onShow({ ...show, forces: !show.forces })}
                testId="show-forces"
              />
              <MenuItem
                title="Radiation pattern"
                note="Where the particle scatters the light, as a surface about it"
                checked={show.pattern}
                onSelect={() => onShow({ ...show, pattern: !show.pattern })}
                testId="show-pattern"
              />
              <MenuItem
                title="To scale"
                note="The particle at its true size, the ideal lens left out"
                checked={show.toScale}
                onSelect={() => onShow({ ...show, toScale: !show.toScale })}
                testId="show-to-scale"
              />
              <MenuItem
                title="Intensity slice"
                note="The light on the plane through the trap that faces you"
                checked={show.slice}
                onSelect={() => onShow({ ...show, slice: !show.slice })}
                testId="show-slice"
              />
              <MenuItem
                title="Traced rays"
                note="Through a real lens (Lens → Asphere)"
                checked={show.rays}
                onSelect={() => onShow({ ...show, rays: !show.rays })}
                testId="show-rays"
              />
            </>
          )}
        </Menu>
        {view && onView && (
          <span className={styles.views}>
            {VIEWS.map((v) => (
              <button
                key={v.name}
                type="button"
                className={`${ui.button} ${styles.view}`}
                title={v.title}
                data-testid={`view-${v.name}`}
                aria-pressed={view.name === v.name}
                onClick={() => onView({ name: v.name, tick: view.tick + 1 })}
              >
                {v.label}
              </button>
            ))}
          </span>
        )}
      </div>
  );

  return (
    <header className={styles.bar}>
      <div className={styles.start}>
        <div className={`${ui.island} ${styles.island}`}>
          <Menu
            label="File"
            button={(p) => (
              <button type="button" className={ui.iconButton} aria-label="File menu" data-testid="file-menu" {...p}>
                <Icon name="menu" />
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuItem
                  icon="plus"
                  title="Start from a preset"
                  note="One per trap type, and the tutorials"
                  testId="open-presets"
                  onSelect={() => {
                    close();
                    onPresets();
                  }}
                />
                {onMyTrap && (
                  <MenuItem
                    title="My trap"
                    note="Type in a paper's table, fit the power to a measured frequency, see a real objective's range"
                    testId="open-mytrap"
                    onSelect={() => {
                      close();
                      onMyTrap();
                    }}
                  />
                )}
                {onSearch && (
                  <MenuItem
                    title="Search"
                    note={`Find an input, a result, a plot or an action (${mod} K)`}
                    testId="open-search"
                    onSelect={() => {
                      close();
                      onSearch();
                    }}
                  />
                )}
                {onLearn && (
                  <MenuItem
                    title="Learn: guess, then see"
                    note="Five questions: guess the answer, then the engine shows it"
                    testId="open-lessons"
                    onSelect={() => {
                      close();
                      onLearn();
                    }}
                  />
                )}
                <MenuRule />
                <MenuHeading>Setup</MenuHeading>
                <MenuItem
                  title="Open a setup file"
                  note=".json, as saved here or written for levtrap.solve"
                  testId="file-open"
                  onSelect={() => {
                    close();
                    picker.current?.click();
                  }}
                />
                <MenuItem
                  title="Save the setup"
                  note="A .json file to open here or in Python"
                  testId="file-save"
                  onSelect={() => {
                    close();
                    files.save();
                  }}
                />
                <MenuItem
                  title="Copy a share link"
                  note="The whole setup in the link; no server"
                  testId="file-share"
                  onSelect={() => {
                    close();
                    void files.share();
                  }}
                />
                <MenuItem
                  title="Copy as Python"
                  note="The code that computes these numbers"
                  testId="file-python"
                  onSelect={() => {
                    close();
                    files.python();
                  }}
                />
                <MenuRule />
                <MenuHeading>Export</MenuHeading>
                <MenuItem
                  title="Results as CSV"
                  note="Every number, in SI units, with its model"
                  testId="file-results-csv"
                  disabled={!files.exportCsv}
                  onSelect={() => {
                    close();
                    files.exportCsv?.();
                  }}
                />
                <MenuItem
                  title="Results as JSON"
                  note="The setup and the engine's whole result"
                  testId="file-results-json"
                  disabled={!files.exportJson}
                  onSelect={() => {
                    close();
                    files.exportJson?.();
                  }}
                />
                <MenuItem
                  title="The scene as PNG"
                  note="The drawing as it is on screen"
                  testId="file-scene-png"
                  onSelect={() => {
                    close();
                    void files.exportPng();
                  }}
                />
                <MenuRule />
                <MenuItem
                  title="Report a problem"
                  note="A new GitHub issue, with this setup's link"
                  testId="file-report"
                  onSelect={() => {
                    close();
                    files.report();
                  }}
                />
              </>
            )}
          </Menu>
          <input
            ref={picker}
            type="file"
            accept=".json,application/json"
            hidden
            data-testid="file-input"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void file.text().then((text) => files.open(text, file.name));
            }}
          />
          <h1 className={styles.wordmark}>
            lev<span>trap</span>
          </h1>
          <span className={styles.name} data-testid="setup-name">
            {name}
          </span>
          {/* starting over is choosing a preset: never an empty screen (DESIGN.md §3). Undo takes it back (#204) */}
          {!trim && (
          <button type="button" className={`${ui.button} ${styles.startOver}`} title="Pick a preset to start from. Undo takes it back." data-testid="start-over" onClick={onPresets}>
            <Icon name="restart" />
            <span className={styles.startOverText}>Start over</span>
          </button>
          )}
          {trim && (
            <span className={styles.trimHistory} role="group" aria-label="History">
          <button type="button" className={ui.iconButton} aria-label="Undo" title={`Undo (${mod} Z)`} disabled={!canUndo} onClick={onUndo} data-testid="undo">
                <Icon name="undo" />
              </button>
              <button type="button" className={ui.iconButton} aria-label="Redo" title={`Redo (${mod} Shift Z)`} disabled={!canRedo} onClick={onRedo} data-testid="redo">
                <Icon name="redo" />
              </button>
            </span>
          )}
        </div>

        {!trim && (
          <div className={`${ui.island} ${styles.island}`} role="group" aria-label="History">
            <button type="button" className={ui.iconButton} aria-label="Undo" title={`Undo (${mod} Z)`} disabled={!canUndo} onClick={onUndo} data-testid="undo">
              <Icon name="undo" />
            </button>
            <button type="button" className={ui.iconButton} aria-label="Redo" title={`Redo (${mod} Shift Z)`} disabled={!canRedo} onClick={onRedo} data-testid="redo">
              <Icon name="redo" />
            </button>
          </div>
        )}
      </div>

      {trim ? (
        <button type="button" className={`${ui.island} proto-spot`} aria-label="Search everything" data-testid="search-spot" onClick={onSearch}>
          <Icon name="search" />
          <span>Search</span>
        </button>
      ) : (
        viewNode
      )}

      <div className="proto-endgroup" data-trim={trim || undefined}>
        {trim && viewNode}
      <div className={`${ui.island} ${styles.island}`}>
          {onSearch && (
            <button type="button" className={`${ui.iconButton} ${styles.searchButton}`} aria-label="Search" title={`Find an input, a result, a plot or an action (${mod} K)`} data-testid="search-open" onClick={onSearch}>
              <Icon name="search" />
            </button>
          )}
          {trim && onChecks && (
          <button type="button" className={ui.button} aria-label="How levtrap is checked" title="How levtrap is checked: the benchmarks" data-testid="open-checks" onClick={onChecks}>
            <Icon name="check" />
            <span className="proto-checks-text">Checks</span>
          </button>
        )}
        <Tutorials onTour={onTour} />
          <Help status={status} files={files} />
          <button type="button" className={ui.iconButton} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`} data-testid="theme-toggle" onClick={() => setTheme(next)}>
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
        </div>
      </div>
    </header>
  );
}

/**
 * The conventions a result depends on but no input shows (#71): beam frames,
 * the phase reference, the power of a coherent group, the NA ↔ waist mapping
 * (#64), the trapping lens (#97), what the depth and the reheating rate
 * include, and what "stable" checks (#101). Folded, so the help stays three
 * lines until asked. The physics is in src/levtrap/optics.py (frames, phase,
 * power), beams.beam_angle (mapping), solve.trap_lens (trapping lens),
 * solver.py (depth, dynamics) and rates.py (reheating).
 */
function Conventions() {
  return (
    <details className={styles.conventions} data-testid="help-conventions">
      <summary className={styles.helpTitle}>Conventions</summary>
      <dl className={styles.conventionList}>
        <dt>Frames</dt>
        <dd>
          In the lab, z is the first beam&apos;s axis and y is up. Each beam is set in its own frame: it travels along its own z and its
          polarisation lies in its own x–y plane. A beam against the first is turned by 180° about x, so its y is the lab&apos;s −y and Circular
          + on it turns the other way in the lab. Circular − on it turns the same way as Circular + on the first beam: Add field → Counter-propagating
          beam picks that sign.
        </dd>
        <dt>Phase</dt>
        <dd>
          A beam&apos;s phase φ multiplies its field by e<sup>iφ</sup> at its own focus, in its own frame. It matters only between beams that
          interfere. Two opposing beams focused at one point, polarised alike in the lab and in phase, have an antinode there.
        </dd>
        <dt>Power</dt>
        <dd>
          Beams that do not interfere each keep their power, and their forces add. Beams that interfere form one field whose power is the sum of
          their powers: interference changes the power of the sum, so the field is rescaled to it. Opposing beams whose cones do not overlap (NA
          below n/√2) keep their own powers. A beam of a coherent group shows the group&apos;s total power: a new total scales every beam of
          the group and keeps their split. Every beam&apos;s power times s, with no gravity and no Paul trap, multiplies every force by s: the
          trap stays where it is, its depth goes as s and each frequency as √s. The Design tab sets the power from this in one step.
        </dd>
        <dt>NA and waist</dt>
        <dd>
          Two descriptions of one focus, through its half-angle θ (NA = n sin θ). Gaussian (OTT), the default, takes tan θ = λ w<sub>p</sub> / (π n
          w₀), as OTT and the papers built on it do. Gaussian (sine) takes sin θ = λ w<sub>p</sub> / (π n w₀): at a small NA the textbook waist λ /
          (π NA), and a tighter focus. w<sub>p</sub> is 1 for a Gaussian and grows with a mode&apos;s order.
        </dd>
        <dt>Trapping lens</dt>
        <dd>
          The lens the first beam goes through. Beams going the same way as the first (the same direction, not merely the same axis) go through
          it too, so its NA is the largest of theirs, at most n. The Radiation tab and the information sweep use this NA.
        </dd>
        <dt>Depth</dt>
        <dd>
          The lowest energy barrier from the trap along the three axes of its modes, of the summed force of every field: the beams, the Paul
          trap&apos;s pseudopotential and gravity. Escape routes off those three lines are not searched.
        </dd>
        <dt>Stability</dt>
        <dd>
          &ldquo;Stable trap&rdquo; needs two things. The force must pull the particle back along every axis. And its motion must not grow:
          light&apos;s force can have a curl, which pushes a displaced particle round an axis (circularly polarised light does this with its spin).
          A thin gas damps the motion too little, so the particle spirals out, though the force alone would hold it. The strip says so, and the
          pressure above which the gas damps it enough; the Heating tab shades the pressures below it. Paul traps are checked with their
          time-averaged pseudopotential, which has no curl.
        </dd>
        <dt>Reheating</dt>
        <dd>
          Per mode, in phonons per second: gas heating, γ k<sub>B</sub>T / (ħΩ), plus photon recoil. The recoil is the backaction of the
          position information the scattered light carries: how much its far field changes when the sphere moves, from the field at the
          trap (Mie theory). It splits into the scattered photons (their Mie pattern), the photons taken out of the beam (the field&apos;s
          gradient at the sphere: less than a plane wave&apos;s along a focused beam) and their cross term, the interference of the two kicks.
          It holds for any beams, standing waves and dark foci included. Laser noise, the recoil of absorbed photons and the heating of
          the sphere by the light it absorbs are not included; when the sphere absorbs more than a tenth of what it scatters, the recoil
          is marked approximate.
        </dd>
      </dl>
    </details>
  );
}

/**
 * What each preset's badge stands for (#119): the check behind it, where the
 * values come from, and the papers still to compare or that levtrap
 * disagrees with, linked. The picker's cards show only the badge. Folded, as
 * Conventions; the full comparison is in docs/validation.
 */
function Validation() {
  return (
    <details className={styles.conventions} data-testid="help-checks">
      <summary className={styles.helpTitle}>Validation</summary>
      <dl className={styles.conventionList}>
        {PRESETS.map((p) => {
          const d = presetDetails(p);
          return (
            <div key={p.id} data-testid={`help-checks-${p.id}`}>
              <dt>
                {p.name} <span className={`${ui.tag} ${styles.checkBadge}`} data-tone={presetBadge(p).tone}>{presetBadge(p).text}</span>
              </dt>
              {d.check && <dd>{d.check}</dd>}
              <dd>{d.source}</dd>
              {d.papers.map(({ reference: r, note }) => (
                <dd key={r.id}>
                  {note}
                  {r.doi && (
                    <>
                      {" "}
                      ·{" "}
                      <a href={`https://doi.org/${r.doi}`} target="_blank" rel="noreferrer">
                        paper
                      </a>
                    </>
                  )}
                </dd>
              ))}
              {p.pending && (
                <dd>
                  Not computed yet: drawn and editable, its numbers arrive with the engine (
                  <a href={issueUrl(p.pending)} target="_blank" rel="noreferrer">
                    issue #{p.pending}
                  </a>
                  ).
                </dd>
              )}
            </div>
          );
        })}
        <div data-testid="help-theory">
          <dt>Theory papers</dt>
          {THEORY.map((t) => (
            <dd key={t.id} data-testid={`help-theory-${t.id}`}>
              <span className={`${ui.tag} ${styles.checkBadge}`} data-tone={THEORY_TONE[t.status]}>
                {THEORY_WORD[t.status]}
              </span>{" "}
              {t.cite}: {t.compares}. Tolerance: {t.tolerance}.{" "}
              <a href={`${REPO}/blob/main/${t.script.split(" ")[0]}`} target="_blank" rel="noreferrer">
                script
              </a>{" "}
              ·{" "}
              <a href={issueUrl(t.issue)} target="_blank" rel="noreferrer">
                issue #{t.issue}
              </a>
            </dd>
          ))}
        </div>
        <dd className={styles.checksMore}>
          Every check, every comparison with its tolerance, and the test behind each:{" "}
          <a href={VALIDATION_URL} target="_blank" rel="noreferrer">
            How levtrap is checked
          </a>
          .
        </dd>
      </dl>
    </details>
  );
}

/**
 * The tutorials, by name at the top right, where a newcomer looks for them:
 * each one a guided tour (tour/tours.ts) and, for the two worked examples,
 * the written page with its Python script (docs/tutorials).
 */
function Tutorials({ onTour }: { onTour(id: TourId): void }) {
  const [open, setOpen] = useState(false);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(node, open, close);
  return (
    <span className={ui.anchor} ref={setNode}>
      <button type="button" className={ui.button} aria-label="Tutorials" aria-expanded={open} aria-haspopup="dialog" data-testid="tutorials" onClick={() => setOpen((o) => !o)}>
        <Icon name="book" />
        <span className={styles.tutorialsText}>Tutorials</span>
      </button>
      {open && (
        <div className={`${ui.island} ${styles.help}`} role="dialog" aria-label="Tutorials" data-testid="tutorials-panel">
          <p className={styles.helpTitle} id="tutorials-title">
            Tutorials
          </p>
          <p className={styles.about}>The app walks you through each one, click by click. A tutorial loads its preset; Undo goes back.</p>
          <ul className={styles.tours} data-testid="tutorials-list" aria-labelledby="tutorials-title">
            {TOURS.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className={styles.tourButton}
                  data-testid={`tutorials-tour-${t.id}`}
                  onClick={() => {
                    setOpen(false);
                    onTour(t.id);
                  }}
                >
                  <span className={styles.tourTitle}>{t.title}</span>
                  <span className={styles.tourNote}>{t.summary}</span>
                </button>
                {t.page && (
                  <a className={styles.tourPage} href={t.page} target="_blank" rel="noreferrer" data-testid={`tutorials-tour-${t.id}-page`}>
                    Read it, with its Python script
                  </a>
                )}
              </li>
            ))}
          </ul>
          <p className={styles.about}>
            <a href={TUTORIALS_URL} target="_blank" rel="noreferrer" data-testid="tutorials-all">
              All tutorials, written out
            </a>
          </p>
        </div>
      )}
    </span>
  );
}

/** How the screen works in a few lines, and what levtrap is. No separate help page. */
function Help({ status, files }: { status: EngineStatus | null; files: FileActions }) {
  const [open, setOpen] = useState(false);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(node, open, close);
  const v = status?.state === "ready" ? status.versions : null;
  // ⌘ on a Mac, as Screen.tsx takes it (#119)
  const mod = useModifierKey();
  return (
    <span className={ui.anchor} ref={setNode}>
      <button type="button" className={ui.button} aria-label="Help" aria-expanded={open} aria-haspopup="dialog" data-testid="help" onClick={() => setOpen((o) => !o)}>
        <Icon name="help" />
        <span className={styles.helpText}>Help</span>
      </button>
      {open && (
        <div className={`${ui.island} ${styles.help}`} role="dialog" aria-label="Help">
          <p className={styles.helpTitle}>How it works</p>
          <ol className={styles.steps}>
            <li>Click a thing in the drawing to change it.</li>
            <li>Read the answer at the bottom. It follows every change.</li>
            <li>Click a number to see what it means and how it is computed.</li>
            <li>Press Play, at the lower left of the drawing, to watch the particle move.</li>
            <li>New here? Open Tutorials, at the top right, or the menu (≡) at the top left and Start from a preset. Each trap lists things to try.</li>
          </ol>
          <p className={styles.keys} data-testid="help-keys">
            <kbd>{mod}</kbd> <kbd>Z</kbd> undoes · <kbd>{mod}</kbd> <kbd>Shift</kbd> <kbd>Z</kbd> redoes · <kbd>Esc</kbd> deselects
          </p>
          <Conventions />
          <Validation />
          <p className={styles.helpTitle}>About</p>
          <p className={styles.about}>
            levtrap computes the forces on a levitated sphere in optical and Paul traps. The optical part is a port of the{" "}
            <a href="https://github.com/ilent2/ott" target="_blank" rel="noreferrer">
              Optical Tweezers Toolbox v1
            </a>{" "}
            © The University of Queensland, licensed CC BY-NC 4.0: non-commercial use only.
          </p>
          <p className={styles.about} data-testid="help-authors">
            Made by Hoàng Nguyễn and Kelvin Ho, Macroscopic Quantum Optics, Aalto University. If you use it in your work, please cite it and
            the Optical Tweezers Toolbox:{" "}
            <a href={CITE} target="_blank" rel="noreferrer" data-testid="help-cite">
              How to cite
            </a>
            .
          </p>
          <p className={styles.about}>
            The engine runs in your browser. The first visit downloads it, and the screen counts the megabytes as they arrive; later visits use
            the browser&apos;s cache. Each particle material shows its n, k, density and their source.
          </p>
          <p className={styles.about}>
            <a href={REPO} target="_blank" rel="noreferrer">
              Source
            </a>{" "}
            ·{" "}
            <a href={`${REPO}/tree/main/docs`} target="_blank" rel="noreferrer" data-testid="help-docs">
              Docs
            </a>{" "}
            ·{" "}
            <a href={TUTORIALS_URL} target="_blank" rel="noreferrer" data-testid="help-tutorials">
              Tutorials
            </a>{" "}
            ·{" "}
            <a href={VALIDATION_URL} target="_blank" rel="noreferrer" data-testid="help-validation">
              Validation
            </a>{" "}
            ·{" "}
            <a href={files.reportUrl()} target="_blank" rel="noreferrer" data-testid="help-report">
              Report a problem
            </a>
          </p>
          <p className={`${styles.about} ${styles.versions}`} data-testid="help-version" title={PAGE_BUILD.commit ? `commit ${PAGE_BUILD.commit}` : undefined}>
            {versionLabel(PAGE_BUILD)}
            {v && <> · engine: {engineWords(v)}</>}
          </p>
        </div>
      )}
    </span>
  );
}
