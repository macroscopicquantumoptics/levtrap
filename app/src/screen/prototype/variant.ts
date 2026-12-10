// PROTOTYPE: throwaway. Which screen variant is shown, from ?variant= (see prototype/README.md).
import { useSyncExternalStore } from "react";

export const VARIANTS = [
  { key: "today", name: "Today (for comparison)" },
  { key: "A", name: "Trim: same layout, less on it" },
  { key: "B", name: "Three views: Answer | Numbers | Plots" },
  { key: "C", name: "Side panel: results beside the scene" },
] as const;
export type VariantKey = (typeof VARIANTS)[number]["key"];

const listeners = new Set<() => void>();

function read(): VariantKey {
  const v = new URLSearchParams(window.location.search).get("variant");
  return VARIANTS.find((x) => x.key.toLowerCase() === v?.toLowerCase())?.key ?? "A";
}

export function setVariant(key: VariantKey) {
  const url = new URL(window.location.href);
  url.searchParams.set("variant", key);
  window.history.replaceState(null, "", url);
  listeners.forEach((l) => l());
}

export function useVariant(): VariantKey {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener("popstate", cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("popstate", cb);
      };
    },
    read,
    () => "A" as VariantKey,
  );
}

/** PROTOTYPE: the four question cards (variant A, ?cards=1); off by default */
export function cardsOn(variant: string): boolean {
  return variant === "A" && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("cards") === "1";
}
