"use client";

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
 * Every drawn part as a button in one row, on a narrow screen: it stands in
 * for the labels in the scene, which have no room there. The environment,
 * which is not drawn, has its own button beside it (#218).
 */
export function PartsRow({ parts, selected, onSelect }: PartsRowProps) {
  // too many parts for the width: the row scrolls, and its edges say so (#103)
  return (
    <ScrollRow testId="parts-scroll">
      {(ref) => (
        <ul className={styles.row} aria-label="Parts of the setup" data-testid="parts" ref={ref}>
          {parts.map((part) => (
            <li key={part.id}>
              <button
                type="button"
                className={styles.chip}
                data-part={part.id}
                data-kind={part.kind}
                aria-pressed={selected === part.id}
                onClick={() => onSelect(selected === part.id ? null : part.id)}
              >
                <span className={styles.icon}>
                  <Icon name={part.kind} size={14} />
                </span>
                <span className={styles.name}>{part.name}</span>
                <span className={styles.summary}>{part.summary}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </ScrollRow>
  );
}
