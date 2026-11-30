"use client";

import { useEffect, useRef } from "react";
import { issueUrl } from "./answer.ts";
import { PRESETS, type Preset } from "./presets.ts";
import { type Reference, shortCitation } from "./referenceTypes.ts";
import { RECORDED } from "./recorded.ts";
import { TRIES, type Try } from "./tries.ts";
import { Scene } from "./Scene.tsx";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./PresetPicker.module.css";

/** One entry per paper (a paper can give several reference entries, e.g. two particles). */
function uniqueByPaper(refs: Reference[]): Reference[] {
  const seen = new Set<string>();
  return refs.filter((r) => {
    const key = r.doi ?? r.title;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface PresetPickerProps {
  open: boolean;
  /** the preset the screen holds now */
  current: Preset;
  onPick(preset: Preset): void;
  /** open the preset with one of its things to try made (#113) */
  onTry(preset: Preset, change: Try): void;
  onClose(): void;
}

const NO_INSET = { top: 6, right: 6, bottom: 6, left: 6 };
const nothing = () => {};

/** The preset a newcomer should start from (#113): the simplest trap, marked on its card. */
export const START_HERE = "tweezer";

/**
 * Start from a trap, never from an empty form: one card per trap type. Two
 * sentences on top say what levitation is and what the screen does (#113);
 * each card lists its things to try (tries.ts).
 */
export function PresetPicker({ open, current, onPick, onTry, onClose }: PresetPickerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`${ui.island} ${styles.dialog}`}
      aria-labelledby="presets-title"
      data-testid="presets"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // a click on the backdrop
      }}
    >
      {open && (
        <div className={styles.body}>
          <header className={styles.head}>
            <div>
              <h2 id="presets-title" className={styles.title} tabIndex={-1} autoFocus>
                Start from a trap
              </h2>
              {/* the tweezer's sphere (and the Paul traps') is 200 nm across, a hair about 70 µm: 350 times thinner */}
              <p className={styles.intro} data-testid="presets-intro">
                Light or electric fields can hold a glass sphere hundreds of times thinner than a hair. Pick a trap, change the laser or the particle, and see how firmly it is held and how it moves.
              </p>
              <p className={styles.lead}>New here? Start with the optical tweezer. Everything can be changed afterwards.</p>
            </div>
            <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose} data-testid="presets-close">
              <Icon name="close" />
            </button>
          </header>
          <ul className={styles.cards}>
            {PRESETS.map((preset) => (
              <li key={preset.id} className={styles.item}>
                <button type="button" className={styles.card} data-testid={`preset-${preset.id}`} aria-current={preset.id === current.id || undefined} onClick={() => onPick(preset)}>
                  <span className={styles.picture} aria-hidden="true">
                    <Scene setup={preset.setup} result={RECORDED[preset.id] ?? null} selected={null} onSelect={nothing} inset={NO_INSET} labels={false} grid={false} thumbnail />
                  </span>
                  <span className={styles.text}>
                    <span className={styles.name}>
                      {preset.name}
                      {preset.id === START_HERE && (
                        <span className={`${ui.tag} ${styles.start}`} data-testid="preset-start-here">
                          start here
                        </span>
                      )}
                      {preset.id === current.id && <span className={ui.tag}>open now</span>}
                      {preset.illustrative && (
                        <span className={ui.tag} data-testid={`preset-${preset.id}-illustrative`}>
                          illustrative
                        </span>
                      )}
                    </span>
                    <span className={styles.blurb}>{preset.blurb}</span>
                    <span className={styles.source} data-testid={`preset-${preset.id}-source`}>
                      {preset.source}
                      {preset.pending ? " · not computed yet" : ""}
                      {preset.references[0]?.status === "wanted" && <> · to be checked against {shortCitation(preset.references[0])}</>}
                      {preset.references[0]?.disagrees && (
                        <>
                          {" "}
                          · levtrap disagrees with {shortCitation(preset.references[0])} (issue #{preset.references[0].disagrees})
                        </>
                      )}
                    </span>
                  </span>
                </button>
                {TRIES[preset.id].length > 0 && (
                  <div className={styles.tries} data-testid={`preset-${preset.id}-tries`}>
                    <p className={styles.triesHead} id={`tries-${preset.id}`}>
                      Things to try
                    </p>
                    <ul aria-labelledby={`tries-${preset.id}`}>
                      {TRIES[preset.id].map((t) => (
                        <li key={t.id}>
                          <button
                            type="button"
                            className={styles.try}
                            data-testid={`try-${preset.id}-${t.id}`}
                            aria-describedby={`try-${preset.id}-${t.id}-look`}
                            onClick={() => onTry(preset, t)}
                          >
                            {t.label}
                          </button>{" "}
                          <span className={styles.look} id={`try-${preset.id}-${t.id}-look`}>
                            {t.look}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className={styles.foot} data-testid="presets-sources">
            Each preset will become a setup from a paper once its values are checked against the paper
            (docs/validation/references.md). Papers waiting:{" "}
            {uniqueByPaper(PRESETS.flatMap((p) => p.references.filter((r) => r.status === "wanted" || r.disagrees))).map((r, i) => (
              <span key={r.id}>
                {i > 0 && "; "}
                {r.doi ? (
                  <a href={`https://doi.org/${r.doi}`} target="_blank" rel="noreferrer">
                    {shortCitation(r)}
                  </a>
                ) : (
                  shortCitation(r)
                )}
              </span>
            ))}
            .
          </p>
          {PRESETS.some((p) => p.pending) && (
            <p className={styles.foot}>
              A trap marked “not computed yet” is drawn and can be edited; its numbers arrive with the engine (
              {PRESETS.filter((p) => p.pending).map((p, i) => (
                <span key={p.id}>
                  {i > 0 && ", "}
                  <a href={issueUrl(p.pending!)} target="_blank" rel="noreferrer">
                    issue #{p.pending}
                  </a>
                </span>
              ))}
              ).
            </p>
          )}
        </div>
      )}
    </dialog>
  );
}
