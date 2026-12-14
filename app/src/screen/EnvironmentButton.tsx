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
  /** on a phone: the icon only, beside Add field, where the chip at the end of the parts row was out of sight (#218) */
  compact?: boolean;
}

/**
 * "Environment", beside "Add field" (#222): one button in the same format. Its values (the gas, the
 * pressure, the temperature) show on hover; a click opens the environment's settings, as selecting a part does.
 * The environment is not drawn, so this is where it is found, on a phone too, as its icon; the parts
 * row there keeps the parts that are drawn.
 */
export function EnvironmentButton({ part, selected, onSelect, compact = false }: EnvironmentButtonProps) {
  return (
    <button
      type="button"
      className={compact ? `${ui.island} ${ui.iconButton} ${styles.icon}` : `${ui.island} ${ui.button} ${styles.add}`}
      aria-label={compact ? "Environment" : undefined}
      data-testid="environment-button"
      data-part={part.id}
      data-kind="environment"
      aria-pressed={selected === part.id}
      title={`${part.name}: ${part.summary}. Click for all its settings.`}
      onClick={() => onSelect(selected === part.id ? null : part.id)}
    >
      <Icon name="environment" />
      {!compact && "Environment"}
    </button>
  );
}
