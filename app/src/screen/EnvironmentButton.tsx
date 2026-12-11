"use client";

import type { Part, PartId } from "./model.ts";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./AddField.module.css";

export interface EnvironmentButtonProps {
  parts: Part[];
  selected: PartId | null;
  onSelect(id: PartId | null): void;
}

/**
 * "Environment", beside "Add field" and in its format (#222): the environment
 * is not drawn, so on a desktop it is this one button. Its values show on
 * hover; a click opens its settings (a second click closes them). The other
 * parts are clicked in the drawing, or found with Search.
 */
export function EnvironmentButton({ parts, selected, onSelect }: EnvironmentButtonProps) {
  const environment = parts.find((p) => p.kind === "environment");
  if (!environment) return null;
  const pressed = selected === environment.id;
  return (
    <button
      type="button"
      className={`${ui.island} ${ui.button} ${styles.add}`}
      aria-pressed={pressed}
      title={`${environment.summary}. Click for all its settings.`}
      data-part={environment.id}
      data-testid="environment-button"
      onClick={() => onSelect(pressed ? null : environment.id)}
    >
      <Icon name="environment" />
      {environment.name}
    </button>
  );
}
