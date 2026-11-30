/**
 * The build string of levtrap that a page or a wheel was built from (#111):
 * the package's version with the commit as a PEP 440 local label,
 * "0.1.0+c48e3c4". The commit names the exact code, so a number exported
 * from the page can be traced back to it, and "Copy as Python" installs it.
 *
 * scripts/stage-wheel.mjs writes it into wheels/manifest.json next to the
 * wheel (`version`, and the full `commit`); next.config.ts bakes the
 * manifest's into the page. With no wheel staged (the local engine, `npm run
 * dev`), next.config.ts asks git here. With no git either, the version has
 * no commit, and the page says so.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface BuildVersion {
  /** "0.1.0+c48e3c4", "0.1.0+c48e3c4.dirty" (uncommitted changes) or "0.1.0" (no commit known) */
  version: string;
  /** the full commit hash; "" when not known */
  commit: string;
}

/** The build string from its parts. `dirty`: built with uncommitted changes to tracked files. */
export function buildString(pkg: string, commit: string, dirty = false): string {
  if (!commit) return pkg;
  return `${pkg}+${commit.slice(0, 7)}${dirty ? ".dirty" : ""}`;
}

/** The version in pyproject.toml's [project] table. */
export function pyprojectVersion(text: string): string {
  const project = text.split(/^\[project\]\s*$/m)[1]?.split(/^\[/m)[0] ?? "";
  const m = /^version\s*=\s*"([^"]+)"/m.exec(project);
  if (!m) throw new Error("pyproject.toml: no version in [project]");
  return m[1];
}

/** The package version in a wheel's file name: levtrap-0.1.0-py3-none-any.whl -> 0.1.0. */
export function wheelVersion(name: string): string {
  const m = /^levtrap-([^-]+)-/.exec(name);
  if (!m) throw new Error(`not a levtrap wheel: ${name}`);
  return m[1];
}

const git = (cwd: string, args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/**
 * The build of the checkout at `cwd`, from git: the commit checked out, and
 * whether tracked files differ from it. CI checks out the commit it builds
 * (GITHUB_SHA, used when git is not there). No commit: the version alone.
 */
export function gitBuild(pkg: string, cwd: string): BuildVersion {
  let commit = "";
  let dirty = false;
  try {
    commit = git(cwd, ["rev-parse", "HEAD"]);
    dirty = git(cwd, ["status", "--porcelain", "--untracked-files=no"]) !== "";
  } catch {
    commit = process.env.GITHUB_SHA ?? "";
  }
  if (!/^[0-9a-f]{40}$/.test(commit)) commit = "";
  return { version: buildString(pkg, commit, dirty), commit };
}

/** What scripts/stage-wheel.mjs writes to wheels/manifest.json (read by src/engine/build.ts parseManifest). */
export interface StagedManifest extends BuildVersion {
  /** "<build>/levtrap-0.1.0-py3-none-any.whl", inside wheels/ */
  wheel: string;
  /** the wheel's content hash (#96) */
  build: string;
}

/** The manifest for a wheel staged in wheels/<build>/, built from the code `code` names. */
export function wheelManifest(wheel: string, build: string, code: BuildVersion): StagedManifest {
  return { wheel: `${build}/${wheel}`, build, version: code.version, commit: code.commit };
}

/**
 * The build the page names (next.config.ts bakes it in). From the staged
 * wheel's manifest when there is one, so the page and the engine it loads
 * name the same build; otherwise from git and pyproject.toml in `repo`;
 * otherwise none.
 */
export function pageBuild(manifest: unknown, repo: string): BuildVersion {
  const m = (manifest && typeof manifest === "object" ? manifest : {}) as { version?: unknown; commit?: unknown };
  if (typeof m.version === "string" && m.version) {
    return { version: m.version, commit: typeof m.commit === "string" ? m.commit : "" };
  }
  try {
    return gitBuild(pyprojectVersion(readFileSync(join(repo, "pyproject.toml"), "utf8")), repo);
  } catch {
    return { version: "", commit: "" };
  }
}
