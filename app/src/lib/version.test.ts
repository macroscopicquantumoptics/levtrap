import assert from "node:assert/strict";
import { test } from "node:test";
import { csvHeadLine, engineWords, installLines, ISSUE_URL_LIMIT, plotCsvHeadLine, provenance, reportUrl, resultBuild, versionLabel, type Build } from "./version.ts";

const COMMIT = "c48e3c4d1f2a3b4c5d6e7f8091a2b3c4d5e6f708";
const BUILD: Build = { version: "0.1.0+c48e3c4", commit: COMMIT };
const DEV: Build = { version: "", commit: "" };

test("a kept result is tagged with a build that pins the code down, or with none (#120)", () => {
  assert.equal(resultBuild(BUILD, ""), "0.1.0+c48e3c4");
  // the wheel's content hash names the engine's code exactly
  assert.equal(resultBuild(BUILD, "a1b2c3d4e5f6"), "0.1.0+c48e3c4 wheel a1b2c3d4e5f6");
  assert.equal(resultBuild({ version: "0.1.0+c48e3c4.dirty", commit: COMMIT }, "a1b2c3d4e5f6"), "0.1.0+c48e3c4.dirty wheel a1b2c3d4e5f6");
  // uncommitted changes with no wheel, or no version: the name does not say which code, so nothing is kept
  assert.equal(resultBuild({ version: "0.1.0+c48e3c4.dirty", commit: COMMIT }, ""), null);
  assert.equal(resultBuild(DEV, ""), null);
  assert.equal(resultBuild(DEV, "a1b2c3d4e5f6"), null);
});

test("a saved result names the engine that computed it and when (#120)", () => {
  assert.deepEqual(provenance("saved", "0.1.0+c48e3c4", "2026-12-01T09:30:00.000Z", null), { engine: "0.1.0+c48e3c4", computed: "2026-12-01T09:30:00.000Z", recorded: false });
});

test("the page names its build, or says it has none", () => {
  assert.equal(versionLabel(BUILD), "levtrap 0.1.0+c48e3c4");
  assert.match(versionLabel(DEV), /development build/);
  // the version alone, with no commit, would look like a release
  assert.equal(versionLabel({ version: "0.1.0", commit: "" }), "levtrap 0.1.0, development build (no commit)");
});

test("Copy as Python installs the commit the page runs, not a package PyPI does not have (#111)", () => {
  const lines = installLines(BUILD);
  assert.equal(lines.at(-1), `# pip install "git+https://github.com/macroscopicquantumoptics/levtrap@${COMMIT}"`);
  assert.match(lines[0], /not on PyPI/);
  assert.match(lines[0], /0\.1\.0\+c48e3c4/);
  // uncommitted changes: the commit alone is not the same code
  assert.match(installLines({ version: "0.1.0+c48e3c4.dirty", commit: COMMIT }).join("\n"), /uncommitted changes/);
  // no commit (a development build outside git): main, and it says so
  const dev = installLines(DEV);
  assert.equal(dev.at(-1), '# pip install "git+https://github.com/macroscopicquantumoptics/levtrap@main"');
  assert.match(dev[0], /without a commit/);
});

test("where a result came from: the engine's build and when, or the preset's recording", () => {
  const at = "2026-12-01T09:30:00.000Z";
  // the worker reports the wheel's build string
  assert.deepEqual(provenance("engine", "0.1.0", at, { backend: "pyodide", version: "0.1.0+aaaaaaa" }, BUILD), {
    engine: "0.1.0+aaaaaaa",
    computed: at,
    recorded: false,
  });
  // a manifest from before #111: the page's own build
  assert.equal(provenance("engine", "0.1.0", at, { backend: "pyodide" }, BUILD).engine, "0.1.0+c48e3c4");
  // the local Python engine has no build string: its package version, named as local
  assert.equal(provenance("engine", "0.1.0", at, { backend: "local" }, BUILD).engine, "0.1.0 (local Python engine)");
  // a recording keeps its version and has no time
  assert.deepEqual(provenance("preset", "0.1.0", at, { backend: "pyodide", version: "0.1.0+aaaaaaa" }, BUILD), {
    engine: "0.1.0",
    computed: null,
    recorded: true,
  });
  assert.equal(csvHeadLine({ engine: "0.1.0+c48e3c4", computed: at, recorded: false }), `# levtrap 0.1.0+c48e3c4, computed ${at}`);
  assert.match(csvHeadLine({ engine: "0.1.0", computed: null, recorded: true }), /^# levtrap 0\.1\.0, recorded with the preset/);
});

test("a plot's CSV names where its numbers came from, not the page, and when it was exported", () => {
  const at = "2026-12-01T09:30:00.000Z";
  const now = new Date("2026-12-02T10:00:00.000Z");
  // computed: the engine's build and the time, then the export time
  assert.equal(
    plotCsvHeadLine({ engine: "0.1.0+aaaaaaa", computed: at, recorded: false }, now, BUILD),
    `# levtrap 0.1.0+aaaaaaa, computed ${at}; exported 2026-12-02T10:00:00.000Z`,
  );
  // a preset's recording: its version, no invented time, not the page's build
  const recorded = plotCsvHeadLine({ engine: "0.1.0", computed: null, recorded: true }, now, BUILD);
  assert.match(recorded, /^# levtrap 0\.1\.0, recorded with the preset \(the time of the recording is not kept\); exported 2026-12-02T10:00:00\.000Z$/);
  assert.ok(!recorded.includes("c48e3c4"));
  // no known source: the page's build
  assert.equal(plotCsvHeadLine(null, now, BUILD), "# levtrap 0.1.0+c48e3c4; exported 2026-12-02T10:00:00.000Z");
});

test("Report a problem: a new issue with the setup's link and the build in its body (#111)", () => {
  const link = "https://example.org/levtrap/#setup=N4Ig";
  const url = new URL(reportUrl({ shareLink: link, name: "Optical tweezer", engine: "in the browser (Pyodide 0.29.5)", page: BUILD }));
  assert.equal(`${url.origin}${url.pathname}`, "https://github.com/macroscopicquantumoptics/levtrap/issues/new");
  assert.match(url.searchParams.get("title")!, /^Problem/);
  const body = url.searchParams.get("body")!;
  assert.ok(body.includes(`Setup (Optical tweezer): ${link}`), body);
  assert.ok(body.includes(`levtrap 0.1.0+c48e3c4 (commit ${COMMIT})`), body);
  assert.ok(body.includes("Engine: in the browser (Pyodide 0.29.5)"));
  // URL-encoded: the link's # and = do not end the address or the body
  assert.ok(!reportUrl({ shareLink: link, name: "x", page: BUILD }).includes("#setup"));
});

test("the engine in words, for Help and a report", () => {
  assert.equal(engineWords({ backend: "pyodide", version: "0.1.0+c48e3c4", pyodide: "0.29.5" }), "in the browser (levtrap 0.1.0+c48e3c4, Pyodide 0.29.5)");
  assert.equal(engineWords({ backend: "local" }), "the local Python engine");
  assert.equal(engineWords({ backend: "local", levtrap: "0.1.0" }), "the local Python engine (levtrap 0.1.0)");
  assert.equal(engineWords(null), "not started");
});

test("a share link too long for GitHub's form is left out, and the body says so", () => {
  const long = `https://example.org/#setup=${"A".repeat(ISSUE_URL_LIMIT)}`;
  const url = reportUrl({ shareLink: long, name: "Optical tweezer", page: BUILD });
  assert.ok(url.length <= ISSUE_URL_LIMIT);
  const body = new URL(url).searchParams.get("body")!;
  assert.match(body, /too long to put here \(\d+ characters\)/);
  assert.match(body, /Copy a share link/);
  assert.ok(body.includes("0.1.0+c48e3c4"));
});
