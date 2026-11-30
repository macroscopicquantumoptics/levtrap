import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseManifest } from "../src/engine/build.ts";
import { buildString, gitBuild, pageBuild, pyprojectVersion, wheelManifest, wheelVersion } from "./version.ts";

const repo = fileURLToPath(new URL("../../", import.meta.url));

test("the build string names the version and the commit (#111)", () => {
  const commit = "c48e3c4d1f2a3b4c5d6e7f8091a2b3c4d5e6f708";
  assert.equal(buildString("0.1.0", commit), "0.1.0+c48e3c4");
  assert.equal(buildString("0.1.0", commit, true), "0.1.0+c48e3c4.dirty");
  assert.equal(buildString("0.1.0", ""), "0.1.0");
});

test("the version comes from the wheel's name, or from pyproject.toml", () => {
  assert.equal(wheelVersion("levtrap-0.1.0-py3-none-any.whl"), "0.1.0");
  assert.throws(() => wheelVersion("other-1.0-py3-none-any.whl"));
  assert.equal(pyprojectVersion('[build-system]\nrequires = []\n\n[project]\nname = "levtrap"\nversion = "0.2.0"\n'), "0.2.0");
  // the repository's own: the same as the package's __version__
  const pkg = pyprojectVersion(readFileSync(`${repo}pyproject.toml`, "utf8"));
  assert.ok(readFileSync(`${repo}src/levtrap/__init__.py`, "utf8").includes(`__version__ = "${pkg}"`));
});

test("this checkout's build: the commit git has checked out", () => {
  const b = gitBuild("0.1.0", repo);
  // in a git checkout, as in CI; a copy without git would give the version alone
  assert.match(b.commit, /^[0-9a-f]{40}$/);
  assert.match(b.version, new RegExp(`^0\\.1\\.0\\+${b.commit.slice(0, 7)}(\\.dirty)?$`));
});

test("the wheel's manifest carries its build string, and the page names the same one", () => {
  const commit = "c48e3c4d1f2a3b4c5d6e7f8091a2b3c4d5e6f708";
  const code = { version: "0.1.0+c48e3c4", commit };
  // what stage-wheel.mjs writes, and what the worker reads (src/engine/build.ts)
  const manifest = wheelManifest("levtrap-0.1.0-py3-none-any.whl", "0123abcd4567", code);
  assert.deepEqual(parseManifest(JSON.parse(JSON.stringify(manifest))), {
    wheel: "0123abcd4567/levtrap-0.1.0-py3-none-any.whl",
    build: "0123abcd4567",
    version: "0.1.0+c48e3c4",
    commit,
  });
  // what next.config.ts bakes into the page: the manifest's, even where git would say otherwise
  assert.deepEqual(pageBuild(manifest, repo), code);
  // no wheel staged: this checkout's git
  assert.deepEqual(pageBuild({}, repo), gitBuild(pyprojectVersion(readFileSync(`${repo}pyproject.toml`, "utf8")), repo));
  assert.deepEqual(pageBuild(null, repo), pageBuild({ build: "0123abcd4567" }, repo));
  // no pyproject.toml either: no version, and the page says it is a development build
  assert.deepEqual(pageBuild({}, "/nonexistent"), { version: "", commit: "" });
});

test("next.config.ts bakes in the variables the page reads", () => {
  const config = readFileSync(fileURLToPath(new URL("../next.config.ts", import.meta.url)), "utf8");
  const page = readFileSync(fileURLToPath(new URL("../src/lib/version.ts", import.meta.url)), "utf8");
  for (const key of ["NEXT_PUBLIC_LEVTRAP_VERSION", "NEXT_PUBLIC_LEVTRAP_COMMIT"]) {
    assert.ok(config.includes(`${key}:`), `next.config.ts does not set ${key}`);
    assert.ok(page.includes(`process.env.${key}`), `src/lib/version.ts does not read ${key}`);
  }
});
