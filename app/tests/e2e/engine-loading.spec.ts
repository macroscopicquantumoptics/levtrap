/**
 * The engine line while the engine loads (#112): megabytes out of the sizes
 * the server sends. The real Pyodide comes from the CDN (engine.spec.ts runs
 * it with E2E_PYODIDE=1); here a stand-in for pyodide.mjs downloads files of
 * known sizes through the worker's fetch, so the counting runs in every test
 * run, without the network.
 */
import { expect, test } from "@playwright/test";
import { PYODIDE_URL } from "../../src/engine/protocol";
import { collectErrors, frequencies } from "./helpers";

const MB = 1_000_000;

/** pyodide.mjs as the worker uses it: loadPyodide, loadPackage, FS, pyimport, runPython, globals. */
const FAKE_PYODIDE = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// start the downloads, hold them open a while (the screen shows them in flight), then read them
async function download(urls) {
  const responses = await Promise.all(urls.map((url) => fetch(url)));
  await sleep(1500);
  await Promise.all(responses.map((res) => res.arrayBuffer()));
}
export async function loadPyodide({ indexURL }) {
  await download([indexURL + "pyodide.asm.wasm", indexURL + "python_stdlib.zip"]);
  return {
    async loadPackage(names) {
      await download(names.map((n) => indexURL + n + ".whl"));
    },
    pyimport: () => ({ install: async () => {} }),
    runPython: (code) => (code.includes("json.dumps")
      ? JSON.stringify({ python: "3.13.2", numpy: "2.2.5", scipy: "1.14.1", levtrap: "0.0.0" })
      : undefined),
    globals: { get: () => () => JSON.stringify({ ok: false, error: { kind: "internal", message: "stand-in engine" } }) },
    FS: { writeFile: () => {} },
  };
}
`;

const SIZES: Record<string, number> = {
  "pyodide.asm.wasm": 3 * MB,
  "python_stdlib.zip": 2 * MB,
  "numpy.whl": 3 * MB,
  "scipy.whl": 9 * MB,
  "micropip.whl": 0.1 * MB,
};

test("the engine line counts the download in megabytes", async ({ page }) => {
  const errors = collectErrors(page);
  const cors = { "access-control-allow-origin": "*" };
  await page.context().route(`${PYODIDE_URL}**`, async (route) => {
    const name = route.request().url().slice(PYODIDE_URL.length);
    if (name === "pyodide.mjs") return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/javascript" }, body: FAKE_PYODIDE });
    const size = SIZES[name];
    if (!size) return route.fulfill({ status: 404, headers: cors, body: "" });
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/octet-stream" }, body: Buffer.alloc(size) });
  });
  // a wheel of its own, so the test does not need one staged
  await page.context().route("**/wheels/manifest.json", (route) => route.fulfill({ json: { wheel: "test/levtrap-0.0.0-py3-none-any.whl", build: "test" } }));
  await page.context().route("**/wheels/test/*.whl", (route) => route.fulfill({ body: Buffer.alloc(0.13 * MB), contentType: "application/zip" }));
  // every text the engine line shows, however briefly
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { engineTexts: string[] }).engineTexts = seen;
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="engine-status"]')?.textContent;
      if (text && seen.at(-1) !== text) seen.push(text);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto("./?preset=tweezer");
  await expect(page.getByTestId("engine-status")).toContainText("Recorded from the engine for this preset", { timeout: 30_000 });
  expect(await frequencies(page)).toEqual(["227 kHz", "285 kHz", "96.8 kHz"]);
  const texts = await page.evaluate(() => (window as unknown as { engineTexts: string[] }).engineTexts);
  const all = texts.join("\n");
  // every megabyte line has the one form; how many show depends on timing
  const counts = texts
    .filter((t) => t.startsWith("Loading the engine"))
    .map((t) => {
      const m = t.match(/^Loading the engine: (\d+(?:\.\d)?) of (\d+(?:\.\d)?) MB, first visit only$/);
      expect(m, t).not.toBeNull();
      return { loaded: Number(m![1]), total: Number(m![2]) };
    });
  // Pyodide's own files first (5 MB), then the packages join the total (17.1 MB), then the wheel.
  // A routed response arrives all at once, so the bytes in between are for the unit tests (download.test.ts).
  expect(counts.some((c) => c.total === 5), all).toBe(true);
  expect(counts.some((c) => c.total === 17), all).toBe(true);
  expect(counts.at(-1), all).toEqual({ loaded: 17, total: 17 });
  // never backwards
  counts.slice(1).forEach((c, i) => {
    expect(c.loaded, all).toBeGreaterThanOrEqual(counts[i].loaded);
    expect(c.total, all).toBeGreaterThanOrEqual(counts[i].total);
  });
  // between downloads, the stage
  expect(texts.some((t) => t.startsWith("Engine starting:")), all).toBe(true);
  expect(errors).toEqual([]);
});
