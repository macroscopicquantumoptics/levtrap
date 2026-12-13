/**
 * The engine's download, counted in megabytes (#112). The real Pyodide
 * comes from the CDN (engine.spec.ts runs it with E2E_PYODIDE=1); here a
 * stand-in for pyodide.mjs downloads files of known sizes through the
 * worker's fetch, so the counting runs in every test run, without the
 * network. The files come from a small server in this test that sends them
 * slowly, one of them compressed on the way (as a CDN may), and holds one
 * package half-sent until the test lets it go.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { megabytes } from "../../src/engine/download";
import { PACKAGES, PYODIDE_URL } from "../../src/engine/protocol";
import { collectErrors, sceneDrawn, selectPart, setField, settled, shot, VIEWS } from "./helpers";

const MB = 1_000_000;

/** pyodide.mjs as the worker uses it: loadPyodide, loadPackage, FS, pyimport, runPython, globals. */
const fakePyodide = (files: string) => `
async function download(urls) {
  await Promise.all(urls.map(async (url) => (await fetch(url)).arrayBuffer()));
}
export async function loadPyodide() {
  await download([${JSON.stringify(files)} + "pyodide.asm.wasm", ${JSON.stringify(files)} + "python_stdlib.zip"]);
  return {
    async loadPackage(names) {
      await download(names.map((n) => ${JSON.stringify(files)} + n + ".whl"));
    },
    pyimport: () => ({ install: async () => {} }),
    runPython: (code) => (code.includes("json.dumps")
      ? JSON.stringify({ python: "3.13.2", numpy: "2.2.5", levtrap: "0.0.0" })
      : undefined),
    globals: { get: () => () => JSON.stringify({ ok: false, error: { kind: "internal", message: "stand-in engine" } }) },
    FS: { writeFile: () => {} },
  };
}
`;

/** Bytes after decompression: Pyodide's own two files, then each package (whatever PACKAGES holds), then the wheel. */
const WASM = 3 * MB;
const STDLIB = 2 * MB;
const PACKAGE_SIZES: Record<string, number> = {
  numpy: 3 * MB,
  micropip: 0.1 * MB,
};
const packageSize = (name: string) => PACKAGE_SIZES[name] ?? 1 * MB;
const WHEEL = 0.13 * MB;
/** The package held half-sent until the test releases it. */
const HELD = PACKAGES[0];

/** Bytes that compress about three and a half to one: two random bits each (xorshift, fixed seed). */
function compressible(n: number): Buffer {
  const out = Buffer.alloc(n);
  let x = 12345;
  for (let i = 0; i < n; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    out[i] = 65 + (x & 3);
  }
  return out;
}
const WASM_GZ = gzipSync(compressible(WASM));

let server: Server;
let files = "";
let release: () => void = () => {};
let held: Promise<void> = Promise.resolve();
/** The compressed file's body waits for this: a test that reads every count lets it go once the busy note is on screen. */
let go: Promise<void> = Promise.resolve();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Send `body` in small pieces, pausing between them; `hold` waits half way. */
async function trickle(res: import("node:http").ServerResponse, body: Buffer, chunk: number, hold?: Promise<void>) {
  for (let at = 0; at < body.length; at += chunk) {
    if (hold && at >= body.length / 2) {
      await hold;
      hold = undefined;
    }
    if (res.destroyed) return;
    res.write(body.subarray(at, at + chunk));
    await sleep(30);
  }
  res.end();
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const name = (req.url ?? "").slice(1);
    const cors = {
      "access-control-allow-origin": "*",
      "cache-control": "no-store",
    };
    if (name === "pyodide.asm.wasm") {
      // compressed on the way: Content-Length is the compressed size, the page gets more than that
      res.writeHead(200, {
        ...cors,
        "content-type": "application/wasm",
        "content-encoding": "gzip",
        "content-length": WASM_GZ.length,
      });
      // its count with no total comes first and lasts under a second: on a slow machine the page could still be starting
      res.flushHeaders();
      return void go.then(() => trickle(res, WASM_GZ, 32 * 1024));
    }
    const size = name === "python_stdlib.zip" ? STDLIB : name.endsWith(".whl") ? packageSize(name.slice(0, -4)) : 0;
    if (!size) {
      res.writeHead(404, cors);
      return void res.end();
    }
    res.writeHead(200, {
      ...cors,
      "content-type": "application/octet-stream",
      "content-length": size,
    });
    // the standard library slower than the compressed file, so it is still arriving after that one is complete
    void trickle(res, Buffer.alloc(size), name === "python_stdlib.zip" ? 32 * 1024 : 256 * 1024, name === `${HELD}.whl` ? held : undefined);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  files = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});

test.afterAll(async () => {
  release();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});

test.beforeEach(async ({ page }) => {
  held = new Promise((r) => (release = r));
  go = Promise.resolve();
  await page.context().route(`${PYODIDE_URL}**`, (route) =>
    route.request().url() === `${PYODIDE_URL}pyodide.mjs`
      ? route.fulfill({
          status: 200,
          headers: {
            "access-control-allow-origin": "*",
            "content-type": "text/javascript",
          },
          body: fakePyodide(files),
        })
      : route.fulfill({ status: 404, body: "" }),
  );
  // a wheel of its own, so the test does not need one staged
  await page.context().route("**/wheels/manifest.json", (route) =>
    route.fulfill({
      json: { wheel: "test/levtrap-0.0.0-py3-none-any.whl", build: "test" },
    }),
  );
  await page.context().route("**/wheels/test/*.whl", (route) =>
    route.fulfill({
      body: Buffer.alloc(WHEEL),
      contentType: "application/zip",
    }),
  );
  // every text the busy note beside the results shows, however briefly
  await page.addInitScript(() => {
    const seen: Record<string, string[]> = { busy: [] };
    (window as unknown as { seen: typeof seen }).seen = seen;
    new MutationObserver(() => {
      for (const [key, id] of [["busy", "busy"]]) {
        const text = document.querySelector(`[data-testid="${id}"]`)?.textContent;
        if (text && seen[key].at(-1) !== text) seen[key].push(text);
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
});

const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: { busy: string[] } }).seen);

test("the busy note counts the download in megabytes (#221: the engine line is gone)", async ({ page }) => {
  const errors = collectErrors(page);
  // recorded=0: the preset's numbers must come from the engine, which is still loading: the busy note shows from the start
  let start = () => {};
  go = new Promise((r) => (start = r));
  await page.goto("./?preset=tweezer&recorded=0");
  const busy = page.getByTestId("busy");
  // the downloads begin once the note is there to count them, whatever the machine's speed
  await expect(busy).toBeVisible({ timeout: 30_000 });
  start();
  go = Promise.resolve();
  // the held package: the total holds every package
  const all = megabytes(WASM + STDLIB + PACKAGES.reduce((s, n) => s + packageSize(n), 0));
  await expect(busy).toHaveText(new RegExp(`^Loading \\d+(\\.\\d)? of ${all.replace(".", "\\.")} MB$`), { timeout: 30_000 });
  // the whole text is the note's title too
  const { text, title } = await busy.evaluate((el) => ({ text: el.textContent, title: el.getAttribute("title") }));
  expect(title).toBe(text);
  // nothing else on screen says it: the engine line is gone
  await expect(page.getByTestId("engine-status")).toHaveCount(0);
  release();
  await settled(page, 30_000);

  const texts = (await seen(page)).busy;
  const log = texts.join("\n");
  const counts = texts
    .filter((t) => t.startsWith("Loading "))
    .map((t) => {
      const m = t.match(/^Loading (\d+(?:\.\d)?)(?: of (\d+(?:\.\d)?))? MB$/);
      expect(m, t).not.toBeNull();
      return { loaded: Number(m![1]), total: m![2] ?? null };
    });
  // the compressed file gave more than its declared size: the count went on without a total
  expect(
    counts.some((c) => c.total === null),
    log,
  ).toBe(true);
  // once it had arrived, its real size joined the total: Pyodide's own files
  expect(
    counts.some((c) => c.total === megabytes(WASM + STDLIB)),
    log,
  ).toBe(true);
  // never backwards
  counts.slice(1).forEach((c, i) => expect(c.loaded, log).toBeGreaterThanOrEqual(counts[i].loaded));
  // between downloads, the stage
  expect(
    texts.some((t) => t.startsWith("Starting the engine")),
    log,
  ).toBe(true);
  expect(errors).toEqual([]);
});

test.describe("on a phone", () => {
  test.use({ viewport: VIEWS.phone });

  test("a phone sees the megabytes beside the results", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("./?preset=tweezer");
    await sceneDrawn(page);
    await selectPart(page, "field:0");
    await setField(page, "beam0-power", "100 mW");
    const busy = page.getByTestId("busy");
    await expect(busy).toBeVisible();
    await expect(busy).toHaveText(/^Loading \d+(\.\d)? of \d+(\.\d)? MB$/, {
      timeout: 30_000,
    });
    await shot(page, "engine-loading-phone-light");
    release();
    await expect(page.getByTestId("results")).toHaveAttribute("aria-busy", "false", { timeout: 30_000 });
    const texts = (await seen(page)).busy;
    const counts = texts.filter((t) => t.startsWith("Loading ")).map((t) => Number(/^Loading (\d+(?:\.\d)?)/.exec(t)![1]));
    counts.slice(1).forEach((c, i) => expect(c, texts.join("\n")).toBeGreaterThanOrEqual(counts[i]));
  });
});
