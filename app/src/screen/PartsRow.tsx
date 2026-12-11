"use client";

import { useSyncExternalStore } from "react";
import type { Part, PartId } from "./model.ts";
import { Icon } from "./ui/Icon.tsx";
import { ScrollRow } from "./ui/ScrollRow.tsx";
import styles from "./PartsRow.module.css";

export interface PartsRowProps {
  parts: Part[];
  selected: PartId | null;
  onSelect(id: PartId | null): void;
}

/**
 * Every part as a button in one row, on a narrow screen only: it stands in
 * for the labels in the scene, which have no room there. A wide screen has
 * no row (#222): its parts are clicked in the drawing, and the environment is
 * a button (EnvironmentButton.tsx).
 */
export function PartsRow({ parts, selected, onSelect }: PartsRowProps) {
  const compact = useCompactEnvironment();
  // too many parts for the width: the row scrolls, and its edges say so (#103)
  return (
    <ScrollRow testId="parts-scroll">
      {(ref) => (
        <ul className={styles.row} aria-label="Parts of the setup" data-testid="parts" ref={ref}>
          {parts.map((part) => {
            const chip = compact && part.kind === "environment";
            return (
              <li key={part.id}>
                <button
                  type="button"
                  className={styles.chip}
                  data-part={part.id}
                  data-kind={part.kind}
                  data-compact={chip || undefined}
                  aria-pressed={selected === part.id}
                  title={chip ? `${part.name}: ${part.summary}. Click for all its settings.` : undefined}
                  onClick={() => onSelect(selected === part.id ? null : part.id)}
                >
                  <span className={styles.icon}>
                    <Icon name={part.kind} size={14} />
                  </span>
                  <span className={styles.name}>{part.name}</span>
                  <span className={styles.summary}>{chip ? gasFirst(part.summary) : part.summary}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </ScrollRow>
  );
}

/**
 * A prototype for review (#203), not on by default: `?envchip=compact` shows
 * the environment as a compact chip, the gas first ("N₂ · 10⁻⁶ mbar ·
 * 300 K") and no "Environment" word; a click opens the full panel as now.
 */
function useCompactEnvironment(): boolean {
  return useSyncExternalStore(
    noChanges,
    () => new URLSearchParams(window.location.search).get("envchip") === "compact",
    () => false,
  );
}

const noChanges = () => () => {};

/** "10⁻⁶ mbar · N₂ · 300 K" → "N₂ · 10⁻⁶ mbar · 300 K"; a liquid's summary is left as it is. */
export function gasFirst(summary: string): string {
  const [pressure, gas, ...rest] = summary.split(" · ");
  return /bar|Pa/.test(pressure) && gas ? [gas, pressure, ...rest].join(" · ") : summary;
}
