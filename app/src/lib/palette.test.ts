/**
 * The plots' colours stay apart for colour-blind readers (#164): the x, y, z
 * axis colours and the two series colours, simulated for protanopia,
 * deuteranopia and tritanopia (Machado, Oliveira and Fernandes, IEEE TVCG
 * 15, 1291 (2009), severity 1), stay at least ΔE*ab 40 apart, and each line
 * keeps 3:1 against the surface it is drawn on (WCAG 1.4.11).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const CSS = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const SIM: Record<string, number[][]> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};

function tokens(theme: "light" | "dark"): Record<string, string> {
  const block = CSS.match(theme === "light" ? /\[data-theme="light"\] \{([^}]*)\}/ : /\[data-theme="dark"\] \{([^}]*)\}/)![1];
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}
const linear = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
const luminance = (hex: string) => {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
function lab(rgb: number[]): number[] {
  const m = [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]];
  const white = [0.95047, 1, 1.08883];
  const f = m.map((row, i) => row.reduce((s, v, j) => s + v * rgb[j], 0) / white[i]).map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116));
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}
const seen = (hex: string, sim: number[][]) => lab(sim.map((row) => Math.min(1, Math.max(0, row.reduce((s, v, j) => s + v * linear(hex)[j], 0)))));
const deltaE = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

for (const theme of ["light", "dark"] as const) {
  test(`${theme}: x, y, z and the two series stay apart to every eye, and stand out from the surface`, () => {
    const t = tokens(theme);
    for (const set of [["axis-x", "axis-y", "axis-z"], ["series-a", "series-b"]]) {
      for (const [eye, sim] of Object.entries(SIM)) {
        for (let i = 0; i < set.length; i++) {
          for (let j = i + 1; j < set.length; j++) {
            const d = deltaE(seen(t[set[i]], sim), seen(t[set[j]], sim));
            assert.ok(d >= 40, `${theme} ${eye}: ${set[i]} and ${set[j]} are ΔE ${d.toFixed(0)} apart`);
          }
        }
      }
      for (const name of set) assert.ok(contrast(t[name], t.surface) >= 3, `${theme} ${name}: ${contrast(t[name], t.surface).toFixed(2)}:1 on the surface`);
    }
  });
}
