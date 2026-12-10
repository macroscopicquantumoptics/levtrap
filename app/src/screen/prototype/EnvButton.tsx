"use client";
// PROTOTYPE: throwaway. A has no row of part chips (the parts are clicked in the drawing, or found with Search);
// the environment is not drawn, so it gets one button, in the format of "Add field".
import type { Part, PartId } from "../model.ts";
import { Icon } from "../ui/Icon.tsx";
import ui from "../ui/ui.module.css";

export function EnvButton({ parts, selected, onSelect }: { parts: Part[]; selected: PartId | null; onSelect(id: PartId | null): void }) {
  const env = parts.find((p) => p.kind === "environment");
  if (!env) return null;
  return (
    <button
      type="button"
      className={`${ui.island} ${ui.button} pa-env`}
      aria-pressed={selected === env.id}
      title={`${env.summary}. Click for all its settings.`}
      data-testid="env-button"
      onClick={() => onSelect(selected === env.id ? null : env.id)}
    >
      <Icon name="environment" />
      Environment
    </button>
  );
}
