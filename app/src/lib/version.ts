/**
 * Which levtrap the page runs, and where its numbers came from (#111).
 *
 * The build string, "0.1.0+c48e3c4", is the package version with the commit
 * it was built from (app/scripts/version.ts). It is baked into the page at
 * build time from the staged wheel's manifest (next.config.ts), so the page
 * and the engine it loads name the same build; CI's Pages build stages the
 * wheel it has just built (.github/workflows/pages.yml). ".dirty" marks a
 * build with uncommitted changes; a build without git has no commit.
 *
 * Help → About shows it, every CSV export starts with it, the JSON export
 * carries it (with the time the numbers were computed), "Copy as Python"
 * installs its commit and "Report a problem" puts it in the issue.
 */

import { REPO_URL } from "./site.ts";

/** The repository (site.ts holds the address). */
export const REPO = REPO_URL;

/**
 * Help → Validation: the site's own page (src/app/validation/page.tsx) with
 * every check of the physics, each with its test, every paper's status and
 * every comparison, from `python3 -m levtrap.validation`. Under the base path.
 */
export const VALIDATION_URL = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/validation/`;
/** Worked examples, each with the clicks, the numbers to expect and the same in Python. */
export const TUTORIALS_URL = `${REPO}/blob/main/docs/tutorials/README.md`;
/** One written tutorial, by its file in docs/tutorials. */
export const tutorialUrl = (file: string) => `${REPO}/blob/main/docs/tutorials/${file}`;

export interface Build {
  /** "0.1.0+c48e3c4"; "" when the page was built without it */
  version: string;
  /** the full commit hash; "" when not known */
  commit: string;
}

/** This page's build (next.config.ts). */
export const PAGE_BUILD: Build = {
  version: process.env.NEXT_PUBLIC_LEVTRAP_VERSION ?? "",
  commit: process.env.NEXT_PUBLIC_LEVTRAP_COMMIT ?? "",
};

/**
 * "levtrap 0.1.0+c48e3c4". A page built without a version, or without a
 * commit (outside git: the version alone would look like a release), says it
 * is a development build.
 */
export function versionLabel(build: Build): string {
  if (!build.version) return "levtrap, development build (no version)";
  return build.commit ? `levtrap ${build.version}` : `levtrap ${build.version}, development build (no commit)`;
}

/** Built with uncommitted changes to its commit: the commit alone does not give the same code. */
export const isDirty = (build: Build) => build.version.endsWith(".dirty");

/**
 * The engine build this page was built with: the staged wheel's content hash
 * (engine/build.ts, #96); "" when no wheel was staged at build time.
 */
export const PAGE_ENGINE_BUILD: string = process.env.NEXT_PUBLIC_ENGINE_BUILD ?? "";

/**
 * The build a result kept in the browser (the last result, a pinned setup's,
 * #120) is tagged with, and must match to be shown again: the build string,
 * with the wheel's content hash when one was staged. null when the build does
 * not pin the code down: a page built without a version, or one with
 * uncommitted changes (".dirty") and no wheel hash, whose code can change
 * under the same name. Then nothing is kept for later visits, so a number
 * from other code is never shown as this page's.
 */
export function resultBuild(page: Build = PAGE_BUILD, wheel: string = PAGE_ENGINE_BUILD): string | null {
  if (!page.version) return null;
  if (wheel) return `${page.version} wheel ${wheel}`;
  return isDirty(page) ? null : page.version;
}

/**
 * The lines of "Copy as Python" that install levtrap: the commit the page
 * was built from, which gives the same numbers. A release is also on PyPI
 * (#120), but a build between releases is not, and the commit is exact for
 * both. A page built without a commit (a development build outside git)
 * installs main instead, and says so.
 */
export function installLines(build: Build): string[] {
  if (!build.commit) {
    return ["# This page was built without a commit, so this installs the latest main:", `# pip install "git+${REPO}@main"`];
  }
  return [
    `# This installs the exact code this page runs (${versionLabel(build)}):`,
    `# pip install "git+${REPO}@${build.commit}"`,
    ...(isDirty(build) ? ["# The page was built with uncommitted changes to that commit, so its numbers may differ."] : []),
  ];
}

/** Where a result came from: the build that computed it and when, or a preset's recording. */
export interface Provenance {
  /** the build string of the engine that computed it; for a recording, the version it was recorded with */
  engine: string;
  /** ISO 8601, when it was computed; null for a recorded result (its time is not kept) */
  computed: string | null;
  /** recorded for a preset (npm run record), not computed on this page */
  recorded: boolean;
}

/** What the engine reported when it started (engine/protocol.ts Versions). */
export interface EngineVersions {
  backend: "pyodide" | "local";
  version?: string;
  levtrap?: string;
  pyodide?: string;
}

/** The engine in words, for Help and for a report: "in the browser (levtrap 0.1.0+c48e3c4, Pyodide 0.29.5)". */
export function engineWords(v: EngineVersions | null): string {
  if (!v) return "not started";
  if (v.backend === "local") return v.levtrap ? `the local Python engine (levtrap ${v.levtrap})` : "the local Python engine";
  const parts = [v.version || v.levtrap ? `levtrap ${v.version || v.levtrap}` : "", v.pyodide ? `Pyodide ${v.pyodide}` : ""].filter(Boolean);
  return parts.length ? `in the browser (${parts.join(", ")})` : "in the browser";
}

/**
 * The provenance of a result. A recorded one keeps the version it was
 * recorded with (`result.engine`, without a commit). A computed one names the
 * wheel's build the worker reported; the local Python engine has no build
 * string, so its package version is named with it.
 */
export function provenance(
  origin: "engine" | "preset" | "saved" | null,
  resultEngine: string,
  computedAt: string | null | undefined,
  engine: EngineVersions | null,
  page: Build = PAGE_BUILD,
): Provenance {
  if (origin === "preset") return { engine: resultEngine, computed: null, recorded: true };
  // kept from an earlier visit (#120): the engine that computed it then, named when it was kept
  if (origin === "saved") return { engine: resultEngine, computed: computedAt ?? null, recorded: false };
  let name = engine?.version || page.version || resultEngine;
  if (engine?.backend === "local") name = `${resultEngine} (local Python engine)`;
  return { engine: name, computed: computedAt ?? null, recorded: false };
}

/** The first line of a results CSV: which levtrap, and when; or that the numbers were recorded. */
export function csvHeadLine(p: Provenance): string {
  if (p.recorded) return `# levtrap ${p.engine}, recorded with the preset (the time of the recording is not kept)`;
  return `# levtrap ${p.engine}, computed ${p.computed ?? "at an unknown time"}`;
}

/**
 * The first line of a plot's CSV: where the plotted numbers came from, as in
 * the results CSV (the build that computed them and when, or the preset's
 * recording), and when the file was written. A plot with no known source
 * names the page's build.
 */
export function plotCsvHeadLine(source: Provenance | null, now: Date, page: Build = PAGE_BUILD): string {
  const head = source ? csvHeadLine(source) : `# ${versionLabel(page)}`;
  return `${head}; exported ${now.toISOString()}`;
}

/**
 * GitHub's new-issue form takes the title and body from the address. Longer
 * addresses are refused (GitHub answers 414 above about 8 kB), so the body
 * leaves out a share link that would pass this, and says so.
 */
export const ISSUE_URL_LIMIT = 8000;

export interface Report {
  /** the setup's share link (files/setupText.ts shareUrl) */
  shareLink: string;
  /** the setup's name, as the top bar shows it */
  name: string;
  /** the engine, in words: "in the browser (Pyodide 0.29.5)" */
  engine?: string;
  page?: Build;
}

/** A new GitHub issue with the setup's share link and the build in its body (#111). */
export function reportUrl({ shareLink, name, engine, page = PAGE_BUILD }: Report): string {
  const build = page.commit ? `${versionLabel(page)} (commit ${page.commit})` : versionLabel(page);
  const body = (setup: string) =>
    [
      "What went wrong, and what did you expect?",
      "",
      "",
      "",
      "---",
      `Setup (${name}): ${setup}`,
      `Version: ${build}`,
      ...(engine ? [`Engine: ${engine}`] : []),
    ].join("\n");
  const url = (setup: string) => `${REPO}/issues/new?title=${encodeURIComponent("Problem: ")}&body=${encodeURIComponent(body(setup))}`;
  const full = url(shareLink);
  if (full.length <= ISSUE_URL_LIMIT) return full;
  return url(`the link is too long to put here (${shareLink.length} characters). Copy it with File → Copy a share link and paste it below.`);
}
