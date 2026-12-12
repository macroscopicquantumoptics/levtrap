/**
 * The engine behind the screen: the local Python engine in every run, and
 * Pyodide in the browser when E2E_PYODIDE=1 (the Pages build does that).
 */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { collectErrors, expectedBuild, frequencies, local, open, settled, inStripMenu } from "./helpers";

test("the engine solves the default setup", async ({ page }) => {
  const errors = collectErrors(page);
  // recorded=0: the preset's numbers must come from the engine, not from the recording
  await open(page, "preset=tweezer&recorded=0");
  await settled(page);
  await expect(page.getByTestId("engine-status")).toContainText("Computed in");
  expect(await frequencies(page)).toEqual(["227 kHz", "285 kHz", "96.8 kHz"]);
  // a calm verdict is a "Stable" tag with the sentence as its hover text; where it rests is under More numbers → Position (#220)
  await expect(page.getByTestId("verdict")).toHaveText("Stable");
  await expect(page.getByTestId("verdict")).toHaveAttribute("title", "Stable trap.");
  await inStripMenu(page, "more");
  await expect(page.getByTestId("more-position-note")).toHaveText("The particle rests 216 nm downstream of the focus.");
  await expect(page.getByTestId("depth")).toContainText("386");
  expect(errors).toEqual([]);
});

test("a preset shows its recorded numbers without the engine", async ({ page }) => {
  await page.route("**/api", (route) => route.abort());
  await open(page, "preset=tweezer");
  expect(await frequencies(page)).toEqual(["227 kHz", "285 kHz", "96.8 kHz"]);
  await expect(page.getByTestId("engine-status")).toContainText("Saved numbers for this preset; recomputed as soon as you change anything");
  await expect(page.getByTestId("results")).toHaveAttribute("aria-busy", "false");
});

test("recorded and computed numbers are the same", async ({ page }) => {
  for (const preset of ["tweezer", "paul-linear", "paul-ring"]) {
    await open(page, `preset=${preset}`);
    const recorded = [...(await frequencies(page)), await page.getByTestId("verdict").innerText()];
    await open(page, `preset=${preset}&recorded=0`);
    await settled(page);
    await expect(page.getByTestId("engine-status")).toContainText("Computed in");
    expect([...(await frequencies(page)), await page.getByTestId("verdict").innerText()], preset).toEqual(recorded);
  }
});

test("theme toggle switches and remembers the theme", async ({ page }) => {
  await open(page, "preset=tweezer");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

// The real thing: Pyodide from the CDN and the wheel from public/wheels/<build>/
// (stage it with `npm run wheel` before building). Slow and needs the
// network, so only when asked: E2E_PYODIDE=1.
test("the default setup solves in the Pyodide worker", async ({ page }) => {
  test.skip(!process.env.E2E_PYODIDE, "set E2E_PYODIDE=1 (needs the CDN and a staged wheel)");
  test.setTimeout(300_000);
  // every text the engine line shows while it loads, however briefly (#112)
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { engineTexts: string[] }).engineTexts = seen;
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="engine-status"]')?.textContent;
      if (text && seen.at(-1) !== text) seen.push(text);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto("./?preset=tweezer&recorded=0");
  await expect(page.getByTestId("engine-status")).toContainText("Computed in", { timeout: 240_000 });
  expect(await frequencies(page)).toEqual(["227 kHz", "285 kHz", "96.8 kHz"]);
  await expect(page.getByTestId("verdict")).toHaveAttribute("title", /^Stable trap/);
  // the download is counted in megabytes: "of" a total while every file arriving is within the size the CDN
  // sent, without one while a file has no size or is compressed on the way (download.ts). Which of the two
  // the CDN gives is recorded, for the record (#112).
  const texts = await page.evaluate(() => (window as unknown as { engineTexts: string[] }).engineTexts);
  const mb = texts.filter((t) => t.startsWith("Engine: "));
  expect(mb.length, texts.join("\n")).toBeGreaterThan(0);
  const loaded = mb.map((t) => {
    const m = t.match(/^Engine: (\d+(?:\.\d)?)( of \d+(?:\.\d)?)? MB loaded, saved for later visits$/);
    expect(m, t).not.toBeNull();
    return Number(m![1]);
  });
  // never backwards
  loaded.slice(1).forEach((x, i) => expect(x, mb.join("\n")).toBeGreaterThanOrEqual(loaded[i]));
  test.info().annotations.push({ type: "engine loading", description: mb.join(" | ") });
  // the page and the engine come from the same build
  await expect(page.getByTestId("engine-stale")).toHaveCount(0);

  // #111: the numbers name the build string the wheel's manifest carries, the one CI built them from
  const build = await expectedBuild(page);
  expect(build.manifest, "stage the wheel (npm run wheel) before building").not.toBeNull();
  const { version, commit } = build.manifest!;
  expect(version).toMatch(/^\d+\.\d+\.\d+\+[0-9a-f]{7}(\.dirty)?$/);
  expect(version.split("+")[1].slice(0, 7)).toBe(commit.slice(0, 7));
  await page.getByTestId("help").click();
  await expect(page.getByTestId("help-version")).toContainText(`levtrap ${version} · engine: in the browser (levtrap ${version}, Pyodide`);
  await expect(page.getByTestId("help-version")).toHaveAttribute("title", `commit ${commit}`);
  await page.keyboard.press("Escape");
  const saved = async (item: string) => {
    await page.getByTestId("file-menu").click();
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId(item).click()]);
    return readFileSync((await file.path())!, "utf8");
  };
  const json = JSON.parse(await saved("file-results-json"));
  expect(json.result.engine).toBe(version);
  expect(json.result.computed).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  expect(json.result.recorded).toBeUndefined();
  expect(json.levtrap).toBe(version);
  expect((await saved("file-results-csv")).split("\n")[0]).toBe(`# levtrap ${version}, computed ${json.result.computed}`);
});

// #96: the wheel sits in a folder named after its content hash, and a page
// whose engine comes from another build offers a reload.
test("a page from another build than its engine offers a reload", async ({ page }) => {
  test.skip(!process.env.E2E_PYODIDE, "set E2E_PYODIDE=1 (needs the CDN and a staged wheel)");
  test.setTimeout(300_000);
  // the worker's fetches go through the context's routes
  const wheels: string[] = [];
  await page.context().route("**/*.whl", (route) => {
    wheels.push(route.request().url());
    return route.continue();
  });
  await page.context().route("**/wheels/manifest.json", async (route) => {
    const res = await route.fetch();
    const manifest = (await res.json()) as { wheel: string; build: string };
    await route.fulfill({ response: res, json: { ...manifest, build: "000000000000" } });
  });
  await page.goto("./?preset=tweezer&recorded=0");
  await expect(page.getByTestId("engine-status")).toContainText("Computed in", { timeout: 240_000 });
  await expect(page.getByTestId("engine-stale")).toContainText("levtrap was updated.");
  await expect(page.getByTestId("engine-reload")).toBeVisible();
  // Pyodide's own wheels (numpy, micropip) come from its CDN: only levtrap's is ours
  // #112: and no SciPy (16 MB)
  expect(wheels.filter((u) => /scipy/i.test(u)), wheels.join(" ")).toEqual([]);
  const ours = wheels.filter((u) => /\/levtrap-[^/]+\.whl$/.test(u));
  expect(ours.length, wheels.join(" ")).toBeGreaterThan(0);
  expect(ours.every((u) => /\/wheels\/[0-9a-f]{12}\/levtrap-[^/]+\.whl$/.test(u)), ours.join(" ")).toBe(true);
});

test("assets load from the sub-path", async ({ page }) => {
  const failed: string[] = [];
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
  });
  await page.goto(local("preset=tweezer&recorded=0"));
  await settled(page);
  await expect(page.getByTestId("freq-x")).toContainText("kHz");
  expect(failed).toEqual([]);
});
