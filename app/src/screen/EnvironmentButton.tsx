"use client";

import type { Part, PartId } from "./model.ts";
import { Icon } from "./ui/Icon.tsx";
import ui from "./ui/ui.module.css";
import styles from "./AddField.module.css";

export interface EnvironmentButtonProps {
  /** the environment part: the gas or liquid, its pressure and its temperature */
  part: Part;
  selected: PartId | null;
  onSelect(id: PartId | null): void;
}

/**
 * "Environment", beside "Add field" (#222): one button in the same format. Its values (the gas, the
 * pressure, the temperature) show on hover; a click opens the environment's settings, as selecting a part does.
 * The environment is not drawn, so this is where it is found on a wide screen; a phone keeps the chips.
 */
export function EnvironmentButton({ part, selected, onSelect }: EnvironmentButtonProps) {
  return (
    <button
      type="button"
      className={`${ui.island} ${ui.button} ${styles.add}`}
      data-testid="environment-button"
      data-part={part.id}
      data-kind="environment"
      aria-pressed={selected === part.id}
      title={`${part.name}: ${part.summary}. Click for all its settings.`}
      onClick={() => onSelect(selected === part.id ? null : part.id)}
    >
      <Icon name="environment" />
      Environment
    </button>
  );
}
