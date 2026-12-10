"use client";
// PROTOTYPE: throwaway. The floating bar that flips between screen variants.
import { useEffect } from "react";
import { setVariant, VARIANTS, type VariantKey } from "./variant.ts";

export function PrototypeSwitcher({ current }: { current: VariantKey }) {
  const at = VARIANTS.findIndex((v) => v.key === current);
  const go = (d: number) => setVariant(VARIANTS[(at + d + VARIANTS.length) % VARIANTS.length].key);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (process.env.NODE_ENV === "production") return null;
  return (
    <div className="proto-switcher" data-testid="proto-switcher">
      <button type="button" onClick={() => go(-1)} aria-label="Previous variant">←</button>
      <span><b>{VARIANTS[at].key}</b> {VARIANTS[at].name}</span>
      <button type="button" onClick={() => go(1)} aria-label="Next variant">→</button>
    </div>
  );
}
