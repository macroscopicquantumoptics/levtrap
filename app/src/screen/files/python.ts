/**
 * "Copy as Python": the code that computes the same Result with levtrap.solve,
 * the setup written as a Python literal. python.test.ts runs it and compares
 * its numbers with the app's. The snippet installs the commit the page was
 * built from, the exact code (a build between releases is not on PyPI) (#111, lib/version.ts installLines).
 */
import type { Setup } from "../../engine/types.ts";
import { DOCS_URL } from "../../lib/site.ts";
import { installLines, PAGE_BUILD, type Build } from "../../lib/version.ts";

/** A JSON value as a Python literal, indented like the JSON. */
export function pythonLiteral(value: unknown, indent = 0): string {
  const pad = (n: number) => " ".repeat(n);
  if (value === null || value === undefined) return "None";
  if (value === true) return "True";
  if (value === false) return "False";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return value > 0 ? 'float("inf")' : value < 0 ? '-float("inf")' : 'float("nan")';
    // without the float noise of a converted unit (150 nm is 1.5000000000000002e-7 m): 12 digits, far more than
    // any field shows, the same numbers to 1e-12 (#130)
    const v = Number(value.toPrecision(12));
    // very small or large numbers in exponent form, as a physicist writes them: 1.064e-6
    const a = Math.abs(v);
    return a !== 0 && (a < 1e-3 || a >= 1e6) ? v.toExponential() : String(v);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    // short lists of numbers on one line, like vectors
    if (value.every((v) => typeof v === "number") && value.length <= 4) return `[${value.map((v) => pythonLiteral(v)).join(", ")}]`;
    if (!value.length) return "[]";
    return `[\n${value.map((v) => `${pad(indent + 4)}${pythonLiteral(v, indent + 4)},`).join("\n")}\n${pad(indent)}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
  if (!entries.length) return "{}";
  return `{\n${entries.map(([k, v]) => `${pad(indent + 4)}${JSON.stringify(k)}: ${pythonLiteral(v, indent + 4)},`).join("\n")}\n${pad(indent)}}`;
}

/** The snippet. `name` heads it as a comment; `build` is the one whose commit it installs. */
export function pythonSnippet(setup: Setup, name: string, build: Build = PAGE_BUILD): string {
  return `# ${name}: the trap on the levtrap screen, computed with levtrap.
${installLines(build).join("\n")}
from levtrap.solve import solve

setup = ${pythonLiteral(setup)}

result = solve(setup)
print("stable:", result["stable"])
for mode in result["modes"]:
    f = mode["frequency"]
    print(f"f_{mode['name']} =", "none" if f is None else f"{f:.6g} Hz")
print(f"depth = {result['depth']['kT']:.6g} k_BT")
for warning in result["warnings"]:
    print("warning:", warning)
`;
}

/**
 * The docs pages of what a Python script uses (#166): each levtrap function
 * it imports, and the setup's every key when it builds a setup. Pages are
 * mkdocs's (pydocs/), anchors mkdocstrings's (the object's dotted path).
 */
export function pythonDocs(code: string, base: string = DOCS_URL): { label: string; url: string }[] {
  const out: { label: string; url: string }[] = [];
  const pages: [RegExp, string, string][] = [
    [/from levtrap\.solve import [^\n]*\bsolve\b/, "solve", "api/solve/#levtrap.solve.solve"],
    [/spread=/, "spread", "api/spread/"],
    [/from levtrap\.calibrate import/, "calibrate", "api/calibrate/"],
    [/from levtrap\.derived import/, "derived", "api/derived/"],
  ];
  for (const [re, label, path] of pages) if (re.test(code)) out.push({ label, url: base + path });
  if (/\bsetup = \{|\bsetup\["/.test(code) || /\bs\["trap"\]/.test(code)) out.push({ label: "every key of the setup", url: `${base}setup/` });
  return out;
}
