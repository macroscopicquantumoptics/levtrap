/**
 * A huge solve cannot freeze the app (#122). The particle's size next to the
 * light is checked on both sides of the engine: a large one warns, one far
 * larger is refused before a solve starts. And a solve that runs long while a
 * newer one waits behind it is stopped by restarting the engine's worker.
 *
 * The restart runs the real worker with a stand-in for pyodide.mjs (as
 * engine-loading.spec.ts does): its solve_json spins for ten minutes on a
 * particle above 1 µm, the way Python would on a huge sphere, and answers any
 * other setup from the local Python engine (scripts/devserver.py, by a
 * synchronous request, as Python would block the worker).
 */
import { expect, test, type Page } from "@playwright/test";
import { PYODIDE_URL } from "../../src/engine/protocol";
import { RESTART_STAGE } from "../../src/engine/transports";
import { collectErrors, frequencies, open, sceneDrawn, selectPart, setField, settled, shot, VIEWS } from "./helpers";
import { LOCAL_API } from "./ports";

const fakePyodide = `
export async function loadPyodide() {
  await new Promise((r) => setTimeout(r, 1500));
  return {
    async loadPackage() {},
    pyimport: () => ({ install: async () => {} }),
    runPython: (code) => (code.includes("json.dumps") ? JSON.stringify({ python: "3.13.2", numpy: "2.2.5", levtrap: "0.0.0" }) : undefined),
    globals: {
      get: () => (setup, want, start) => {
        if (JSON.parse(setup).particle.radius > 1e-6) {
          const end = Date.now() + 600000;
          while (Date.now() < end) {}
        }
        const x = new XMLHttpRequest();
        x.open("POST", ${JSON.stringify(LOCAL_API)}, false);
        x.setRequestHeader("Content-Type", "application/json");
        x.send(JSON.stringify({ method: "solve", args: [setup, want, start] }));
        const r = JSON.parse(x.responseText);
        return r.ok ? r.result : JSON.stringify({ ok: false, error: { kind: "internal", message: r.error } });
      },
    },
    FS: { writeFile: () => {} },
  };
}
`;

async function fakeEngine(page: Page) {
  await page.context().route(`${PYODIDE_URL}**`, (route) =>
    route.request().url() === `${PYODIDE_URL}pyodide.mjs`
      ? route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "text/javascript" }, body: fakePyodide })
      : route.fulfill({ status: 404, body: "" }),
  );
  await page.context().route("**/wheels/manifest.json", (route) => route.fulfill({ json: { wheel: "test/levtrap-0.0.0-py3-none-any.whl", build: "test" } }));
  await page.context().route("**/wheels/test/*.whl", (route) => route.fulfill({ body: Buffer.alloc(16), contentType: "application/zip" }));
  // every hover text of the busy note in the results strip (the long form, #221), however briefly
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="busy"]')?.getAttribute("title");
      if (text && seen.at(-1) !== text) seen.push(text);
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["title"] });
  });
}

test("a long solve no one waits for is stopped, and the newer one is answered", async ({ page }) => {
  // the newer setup's solves go to the local engine, slow on a busy machine
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await fakeEngine(page);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("./?preset=tweezer");
  await sceneDrawn(page);
  // the busy note: the short text on screen, the whole of it on hover
  const line = page.getByTestId("busy");
  await expect(page.getByTestId("results")).toHaveAttribute("data-origin", "preset");
  await expect(page.getByTestId("results")).toHaveAttribute("data-engine", "ready", { timeout: 30_000 });
  await selectPart(page, "particle");
  // a 2 µm sphere: the stand-in engine spins on it for ten minutes
  await setField(page, "particle-radius", "2000 nm");
  await expect(page.getByTestId("results")).toHaveAttribute("aria-busy", "true");
  await page.waitForTimeout(500);
  const t0 = Date.now();
  await setField(page, "particle-radius", "150 nm");
  // after five seconds behind it, the engine restarts and says why
  await expect(line).toHaveAttribute("title", new RegExp(`^Engine starting: ${RESTART_STAGE.toLowerCase()} \\d+%$`), { timeout: 20_000 });
  await shot(page, "engine-restart-desktop-light");
  // answered long before the spinning solve would have ended
  await expect(page.getByTestId("results")).toHaveAttribute("aria-busy", "false", { timeout: 180_000 });
  expect(Date.now() - t0).toBeLessThan(240_000);
  await expect(page.getByTestId("results")).toHaveAttribute("data-origin", "engine");
  await expect(page.getByTestId("field-particle-radius")).toHaveValue("150");
  // the answer for 150 nm, from the local Python engine
  const restarted = await frequencies(page);
  await page.goto(`./?backend=local&api=${encodeURIComponent(LOCAL_API)}&preset=tweezer`);
  await sceneDrawn(page);
  await selectPart(page, "particle");
  await setField(page, "particle-radius", "150 nm");
  await settled(page);
  expect(await frequencies(page)).toEqual(restarted);
  expect(errors).toEqual([]);
});

test("a large particle warns, and one far larger is refused before a solve", async ({ page }) => {
  await open(page, "preset=tweezer");
  await selectPart(page, "particle");
  // ka = 2π a / λ ≈ 15 at 1064 nm: solved, with a warning
  await setField(page, "particle-radius", "2500 nm");
  await settled(page);
  const verdict = page.getByTestId("verdict");
  await expect(verdict).toContainText("The particle is large for the light: its size parameter ka is about 15, and levtrap is checked up to ka = 12.");
  await shot(page, "large-particle-desktop-light");
  // a 10 µm sphere (ka ≈ 59): refused at once, naming the part
  await setField(page, "particle-radius", "10000 nm");
  await settled(page);
  await expect(verdict).toContainText("Particle: radius is too large for the light: its size parameter ka is about 59, and levtrap takes at most 40");
  await shot(page, "too-large-particle-desktop-light");
});

test("a shared link with a 1 mm sphere is refused, and the page starts as usual", async ({ page }) => {
  const LZString = (await import("lz-string")).default;
  const setup = {
    version: 1,
    particle: { radius: 1e-3, material: "SiO2" },
    trap: { fields: [{ kind: "beam", id: "beam1", wavelength: 1.064e-6, power: 0.2, focus: { kind: "lens", NA: 0.8 } }] },
  };
  await page.goto(`./?backend=local&api=${encodeURIComponent(LOCAL_API)}#setup=${LZString.compressToEncodedURIComponent(JSON.stringify(setup))}`);
  await sceneDrawn(page);
  await expect(page.getByTestId("link-refused")).toContainText("particle.radius is too large for the light: its size parameter ka is about 5905");
});

test("the add-field menu stops at twelve fields", async ({ page }) => {
  const LZString = (await import("lz-string")).default;
  const beam = (i: number) => ({ kind: "beam", id: `b${i}`, wavelength: 1.064e-6, power: 0.02, focus: { kind: "lens", NA: 0.8 }, position: [0, 0, i * 1e-6] });
  const setup = { version: 1, particle: { radius: 1e-7, material: "SiO2" }, trap: { fields: Array.from({ length: 12 }, (_, i) => beam(i)) } };
  await page.goto(`./?backend=local&api=${encodeURIComponent(LOCAL_API)}#setup=${LZString.compressToEncodedURIComponent(JSON.stringify(setup))}`);
  await sceneDrawn(page);
  await expect(page.getByTestId("link-refused")).toHaveCount(0);
  await page.getByTestId("add-field").click();
  for (const id of ["add-counter-beam", "add-co-beam"]) {
    await expect(page.getByTestId(id)).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId(id)).toContainText("12 fields at most");
  }
});

test("an engine that does not start: a red tag in the strip's title row, the whole message on hover (#221)", async ({ page }) => {
  // Pyodide cannot be fetched: the worker cannot load the engine
  await page.context().route(`${PYODIDE_URL}**`, (route) => route.fulfill({ status: 404, body: "" }));
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("./?preset=tweezer");
  await sceneDrawn(page);
  const tag = page.getByTestId("engine-failed");
  await expect(tag).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("results")).toHaveAttribute("data-engine", "failed");
  await expect(tag).toContainText("⚠ Engine");
  await expect(tag).toHaveAttribute("title", /^The engine did not start: \S/);
  await expect(tag).toContainText("The engine did not start:");
  // in the title row, beside "Oscillation frequencies"
  const row = page.getByTestId("results-title").locator("..");
  await expect(row.getByTestId("engine-failed")).toBeVisible();
  // the preset's recorded numbers still show; the line under the results is gone
  expect(await frequencies(page)).toEqual(["227 kHz", "285 kHz", "96.8 kHz"]);
  await expect(page.getByTestId("engine-status")).toHaveCount(0);
  await shot(page, "engine-failed-desktop-light");
});

// on a phone the title row holds the title, Stable, the tag and the ⋯: the title gives way, the ⋯ stays in the strip and works (#221)
for (const view of ["phone", "narrow"] as const) {
  test(`with the engine failed the strip's ⋯ menu still works at ${VIEWS[view].width} px (#221)`, async ({ page }) => {
    await page.context().route(`${PYODIDE_URL}**`, (route) => route.fulfill({ status: 404, body: "" }));
    await page.setViewportSize(VIEWS[view]);
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("./?preset=tweezer");
    await sceneDrawn(page);
    const tag = page.getByTestId("engine-failed");
    await expect(tag).toBeVisible({ timeout: 30_000 });
    const strip = (await page.getByTestId("results").boundingBox())!;
    for (const id of ["engine-failed", "strip-menu"]) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.x, id).toBeGreaterThanOrEqual(strip.x);
      expect(box.x + box.width, id).toBeLessThanOrEqual(strip.x + strip.width);
    }
    // the title is cut short rather than pushing the ⋯ out; its whole text is its hover text
    await expect(page.getByTestId("results-title")).toHaveAttribute("title", "Oscillation frequencies");
    await page.getByTestId("strip-menu").click();
    const pin = page.getByRole("menu").getByTestId("pin");
    await expect(pin).toBeInViewport({ ratio: 1 });
    await pin.click();
    await expect(page.getByTestId("compare")).toBeVisible();
    await shot(page, `engine-failed-${view}-light`);
  });
}
