/**
 * What differs between two setups, in a few words (#201): "wavelength 1064 →
 * 1550 nm", for the line that says what the numbers are compared with.
 */
import type { Setup } from "../engine/types.ts";
import { formatSI } from "../lib/format.ts";
import { toFieldText, type Quantity } from "../lib/units.ts";

type Leaf = string | number | boolean | null;

/** The inputs a reader knows by name, by the last key of their path: the word, and the unit they read in. */
const NAMED: Record<string, { word: string; quantity?: Quantity; unit?: string }> = {
  wavelength: { word: "wavelength", quantity: "length", unit: "nm" },
  power: { word: "power", quantity: "power", unit: "mW" },
  NA: { word: "NA" },
  filling: { word: "filling" },
  radius: { word: "radius", quantity: "length", unit: "nm" },
  material: { word: "material" },
  n: { word: "n" },
  k: { word: "k" },
  density: { word: "density", quantity: "density", unit: "kg/m³" },
  charge: { word: "charge" },
  pressure: { word: "pressure", quantity: "pressure", unit: "mbar" },
  temperature: { word: "temperature", quantity: "temperature", unit: "K" },
  gas: { word: "gas" },
  liquid: { word: "liquid" },
  rf_voltage: { word: "RF voltage", quantity: "voltage", unit: "V" },
  rf_frequency: { word: "RF frequency", quantity: "frequency", unit: "kHz" },
  dc_voltage: { word: "DC voltage", quantity: "voltage", unit: "V" },
  mode: { word: "beam mode" },
  polarisation: { word: "polarisation" },
};

const RANK = Object.keys(NAMED);

/** Every primitive value in a setup, by its path ("trap.fields.0.wavelength"). */
function leaves(value: unknown, path: string, out: Map<string, Leaf>): Map<string, Leaf> {
  if (value === undefined) return out;
  if (value === null || typeof value !== "object") {
    out.set(path, value as Leaf);
    return out;
  }
  // a whole array of numbers (a position, a direction) is one input
  if (Array.isArray(value) && value.every((v) => typeof v === "number")) {
    out.set(path, value.join(", "));
    return out;
  }
  for (const [key, v] of Object.entries(value)) leaves(v, path ? `${path}.${key}` : key, out);
  return out;
}

function shown(value: Leaf, name: { quantity?: Quantity; unit?: string }): string {
  if (value === null) return "none";
  if (typeof value === "number" && name.quantity && name.unit) return toFieldText(value, name.quantity, name.unit, 4);
  if (typeof value === "number") return formatSI(value, "", 3, true);
  return String(value);
}

/**
 * The inputs that differ, each as "word before → after unit", the named ones
 * first; at most `max` of them, then "N more". Fields added or taken away
 * read as "fields 1 → 2". None: [].
 */
export function inputChanges(now: Setup, then: Setup, max = 2): string[] {
  const a = leaves(now, "", new Map());
  const b = leaves(then, "", new Map());
  const named: { rank: number; text: string }[] = [];
  let others = 0;
  const fieldsNow = now.trap.fields.length;
  const fieldsThen = then.trap.fields.length;
  if (fieldsNow !== fieldsThen) named.push({ rank: -1, text: `fields ${fieldsThen} → ${fieldsNow}` });
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    // with fields added or removed, each field's own keys are not a like-for-like change
    if (fieldsNow !== fieldsThen && path.startsWith("trap.fields.")) continue;
    // the name and the provenance are labels, not inputs
    if (/(^|\.)(name|id|nk_source|made_with|source)$/.test(path) || path.startsWith("particle.nk.")) continue;
    const x = a.get(path);
    const y = b.get(path);
    if (x === y) continue;
    const key = path.split(".").pop()!;
    const name = NAMED[key];
    if (!name) {
      others++;
      continue;
    }
    const unit = name.unit && typeof (x ?? y) === "number" ? ` ${name.unit}` : "";
    const before = y === undefined ? "default" : shown(y, name);
    const after = x === undefined ? "default" : shown(x, name);
    named.push({ rank: RANK.indexOf(key), text: `${name.word} ${before} → ${after}${unit}` });
  }
  // in the order the inputs are listed above (the trap, the particle, the environment), not the setup's key order
  named.sort((p, q) => p.rank - q.rank);
  const shownNames = named.slice(0, max).map((c) => c.text);
  const more = named.length - shownNames.length + others;
  if (more) shownNames.push(`${more} more`);
  return shownNames;
}
