/**
 * "Copy as Python" for a sweep (#120): the script that runs the Sweep tab's
 * sweep with levtrap.solve, as the tab does (one solve per value, following
 * one trap if asked), and writes a CSV with, per value, whether the trap is
 * stable and the plotted quantity. Each input's and each output's Python is
 * kept beside its TypeScript in plots/sweep.ts; sweepPython.test.ts runs
 * them. Pinned to the commit the page was built from, as "Copy as Python"
 * (python.ts).
 */
import type { Setup } from "../../engine/types.ts";
import { toFieldText } from "../../lib/units.ts";
import { installLines, PAGE_BUILD, type Build } from "../../lib/version.ts";
import { plainNotation } from "../../lib/notation.ts";
import type { SweepOutput, SweepParam } from "../plots/sweep.ts";
import { pythonLiteral } from "./python.ts";
import { roundNumber } from "./setupText.ts";

export interface SweepScript {
  setup: Setup;
  /** the setup's name, as the top bar shows it */
  name: string;
  param: SweepParam;
  /** SI, as the Sweep's From and To */
  from: number;
  to: number;
  count: number;
  log: boolean;
  /** start each value from the last stable equilibrium ("Follow one trap") */
  follow: boolean;
  output: SweepOutput;
  /** the output's label, as the Plot menu names it */
  outputLabel?: string;
  /** the CSV the script writes */
  file?: string;
}

/** The SI unit a swept input is written in, as the plot's CSV writes it; "1" for a pure number. */
export function sweptUnit(param: SweepParam): string {
  const units: Partial<Record<SweepParam["quantity"], string>> = {
    length: "m",
    power: "W",
    frequency: "Hz",
    voltage: "V",
    pressure: "Pa",
    temperature: "K",
    density: "kg/m³",
    charge: "e",
    angle: "°",
    phase: "rad",
  };
  return units[param.quantity] ?? "1";
}

const indent = (lines: string[], by = 4) => lines.map((l) => `${" ".repeat(by)}${l}`).join("\n");

/** The values of the sweep in Python: NumPy's linspace or geomspace, as sweepValues spaces them. */
function valuesLine({ from, to, count, log }: SweepScript): string {
  const n = Math.max(2, Math.round(count));
  const geometric = log && from > 0 && to > 0;
  // without the float noise of a unit conversion: 50 nm, not 5.0000000000000004e-8 m (#81)
  return `values = np.${geometric ? "geomspace" : "linspace"}(${pythonLiteral(roundNumber(from))}, ${pythonLiteral(roundNumber(to))}, ${n})`;
}

/** The script. `build` is the one whose commit it installs. */
export function sweepPythonScript(script: SweepScript, build: Build = PAGE_BUILD): string {
  const { setup, name, param, from, to, follow, output } = script;
  const unit = sweptUnit(param);
  const shown = (v: number) => (param.unit ? `${toFieldText(v, param.quantity, param.unit, 6)} ${param.unit}` : toFieldText(v, param.quantity, param.unit, 6));
  // as the plot's CSV names its column (csvColumn, #119): "Depth [k_BT]", the unit an output shows in its own
  const yUnit = output.unit || (output.display ?? "").replace(/_\{([^}]*)\}/g, "_$1") || "1";
  const label = plainNotation(script.outputLabel ?? output.label);
  const file = script.file ?? "levtrap-sweep.csv";
  return `# ${name}: ${label} against ${param.label}, as on the levtrap screen's Sweep tab.
${installLines(build).join("\n")}
import copy
import csv
import math
from datetime import datetime, timezone

import numpy as np

import levtrap
from levtrap.solve import UnsupportedSetup, solve

setup = ${pythonLiteral(setup)}

# ${param.label}, from ${shown(from)} to ${shown(to)}${unit === "1" ? "" : `, in ${unit}`}
${valuesLine(script)}
FOLLOW = ${follow ? "True" : "False"}  # start each value from the trap found at the one before
WANT = [${(output.want ?? []).map((w) => JSON.stringify(w)).join(", ")}]  # blocks to compute besides the headline numbers
INPUT = ${JSON.stringify(`${param.label} [${unit}]`)}  # the CSV's columns
QUANTITY, UNIT = ${JSON.stringify(label)}, ${JSON.stringify(yUnit)}
BUILD = ${JSON.stringify(build.version)}  # the build the page runs, as the CSV's first line names it


def with_value(setup, v):
    """The setup with the swept input set to v (SI)."""
    s = copy.deepcopy(setup)
${indent(param.python)}
    return s


def read(result, s):
    """The plotted quantity, from one result: [(name, value or None), ...]."""
${indent(output.python)}


rows, columns, start = [], [], None
for v in values:
    v = float(v)
    s = with_value(setup, v)
    try:
        result = solve(s, want=WANT, start=start if FOLLOW else None)
    except (ValueError, UnsupportedSetup) as error:  # the engine refuses this value: a gap, as on the screen
        print(f"{v:.6g}: {error}")
        rows.append({INPUT: v})
        continue
    if result["stable"] and result["equilibrium"] is not None:
        start = result["equilibrium"]
    row = {INPUT: v, "stable": result["stable"]}
    if FOLLOW:
        # the followed trap vanished and the engine searched afresh
        row["jumped"] = bool((result.get("followed") or {}).get("jumped"))
    for series, value in read(result, s):
        column = f"{QUANTITY} along {series} [{UNIT}]" if series in ("x", "y", "z") else f"{QUANTITY} [{UNIT}]"
        if column not in columns:
            columns.append(column)
        row[column] = value
    rows.append(row)
    print(f"{v:.6g}:", "stable" if result["stable"] else "no stable trap")

with open(${JSON.stringify(file)}, "w", newline="", encoding="utf-8") as f:
    # the page's build where the installed levtrap is its version; otherwise what is installed, and the page's
    engine = BUILD if BUILD.split("+")[0] == levtrap.__version__ else f"{levtrap.__version__} (the page runs {BUILD or 'a development build'})"
    f.write(f"# levtrap {engine}, computed {datetime.now(timezone.utc).isoformat()}\\n")
    writer = csv.DictWriter(f, [INPUT, "stable", *(["jumped"] if FOLLOW else []), *columns])
    writer.writeheader()
    writer.writerows(rows)
print("wrote", ${JSON.stringify(file)})
`;
}
