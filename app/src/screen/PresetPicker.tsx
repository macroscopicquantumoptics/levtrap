"use client";

import { useEffect, useRef } from "react";
import { PRESETS, presetBadge, type Preset } from "./presets.ts";
import { RECORDED } from "./recorded.ts";
import { TRIES, type Try } from "./tries.ts";
import { TOURS, type TourId } from "./tour/tours.ts";
import { SceneThumbnail } from "./Scene.tsx";
import { Icon } from "./ui/Icon.tsx";
import { Questions } from "./Ask.tsx";
import type { QuestionId } from "./ask.ts";
import ui from "./ui/ui.module.css";
import styles from "./PresetPicker.module.css";

export interface PresetPickerProps {
  open: boolean;
  /** the preset the screen holds now */
  current: Preset;
  onPick(preset: Preset): void;
  /** open the preset with one of its things to try made (#113) */
  onTry(preset: Preset, change: Try): void;
  onClose(): void;
  /** close the picker and start a guided tour: the screen's, or a tutorial's */
  onTour?(id: TourId): void;
  /** close the picker and ask a question (#140) */
  onAsk?(question: QuestionId): void;
  /** close the picker and open My trap, to reproduce a paper from its table (#272) */
  onMyTrap?(): void;
}

/** What the card's numbers are checked against, in a few words (presetBadge); the sentence behind it on hover. */
function Badge({ preset }: { preset: Preset }) {
  const badge = presetBadge(preset);
  return (
    <span
      className={`${ui.tag} ${styles.badge}`}
      data-tone={badge.tone}
      data-testid={`preset-${preset.id}-badge`}
      title={badge.title}
    >
      {badge.text}
    </span>
  );
}

/** The preset a newcomer should start from (#113): the simplest trap, marked on its card. */
export const START_HERE = "tweezer";

/**
 * Start from a trap, never from an empty form: one card per trap type. Two
 * sentences on top say what levitation is and what the screen does (#113);
 * each card lists its things to try (tries.ts) and carries a badge for what
 * its numbers are checked against; the details are in Help → Validation (#119).
 */
export function PresetPicker({ open, current, onPick, onTry, onClose, onTour, onAsk, onMyTrap }: PresetPickerProps) {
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
              <p className={styles.lead} data-testid="presets-lab">
                From the lab? Type your numbers as you measure them (nm, mW, mbar, NA): nothing to convert to dimensionless units. Beside the trap you get the recoil heating and the detection efficiency.
              </p>
            </div>
            <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose} data-testid="presets-close">
              <Icon name="close" />
            </button>
          </header>
          {onAsk && <Questions onAsk={(q) => (q === "paper" ? document.getElementById("presets-cards")?.scrollIntoView({ block: "start" }) : onAsk(q))} />}
          {onTour && (
            <section className={styles.tutorials} aria-labelledby="presets-tutorials" data-testid="presets-tutorials">
              <p className={styles.tutorialsHead} id="presets-tutorials">
                Tutorials
                <span className={styles.tutorialsNote}> · the app walks you through each one, click by click; Undo goes back</span>
              </p>
              <ul className={styles.tutorialList}>
                {TOURS.map((t) => (
                  <li key={t.id}>
                    <button type="button" className={styles.tutorial} data-testid={`presets-tour-${t.id}`} onClick={() => onTour(t.id)}>
                      <span className={styles.tutorialTitle}>{t.title.replace(/^Tutorial: (.)/, (_, c: string) => c.toUpperCase())}</span>
                      <span className={styles.tutorialSummary}>{t.summary}</span>
                    </button>
                    {t.page && (
                      <a className={styles.tutorialPage} href={t.page} target="_blank" rel="noreferrer" data-testid={`presets-tour-${t.id}-page`}>
                        Read it, with its Python script
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <h3 id="presets-cards" className={styles.cardsTitle}>
            Or start from a trap
          </h3>
          {onMyTrap && (
            <p className={styles.lead} data-testid="presets-paper">
              A paper of your own?{" "}
              <button type="button" className={styles.paperLink} onClick={onMyTrap} data-testid="presets-reproduce">
                Reproduce it from its table
              </button>
              : the inputs it does not state are calibrated or shown as a range.
            </p>
          )}
          <ul className={styles.cards}>
            {PRESETS.map((preset) => (
              <li key={preset.id} className={styles.item}>
                <button type="button" className={styles.card} data-testid={`preset-${preset.id}`} aria-current={preset.id === current.id || undefined} onClick={() => onPick(preset)}>
                  <span className={styles.picture} aria-hidden="true">
                    <SceneThumbnail setup={preset.setup} result={RECORDED[preset.id] ?? null} />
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
                    </span>
                    <span className={styles.blurb}>{preset.blurb}</span>
                    <span className={styles.badges}>
                      <Badge preset={preset} />
                      {preset.illustrative && (
                        <span className={ui.tag} data-testid={`preset-${preset.id}-illustrative`} title="Its values are an illustration, not a paper's setup">
                          illustrative
                        </span>
                      )}
                      {preset.pending && (
                        <span className={ui.tag} data-testid={`preset-${preset.id}-pending`}>
                          not computed yet
                        </span>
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
          <p className={styles.foot} data-testid="presets-foot">
            What each trap is checked against, and the papers still to compare: Help (?) → Validation.
            {" "}The tutorials are also under Tutorials, at the top right.
          </p>
        </div>
      )}
    </dialog>
  );
}
