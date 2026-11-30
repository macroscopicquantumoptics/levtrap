import assert from "node:assert/strict";
import { test } from "node:test";
import { busyText, DownloadMeter, downloadText, LoadProgress, loadingText, megabytes, meteredFetch, stageFraction, throttle } from "./download.ts";

test("bytes arrived out of the sizes the files declared", () => {
  const m = new DownloadMeter();
  assert.deepEqual(m.state, { loaded: 0, total: 0 });
  assert.equal(m.busy, false);
  const wasm = m.start(2_700_000);
  const zip = m.start(2_400_000);
  m.receive(wasm, 1_000_000);
  m.receive(zip, 400_000);
  assert.deepEqual(m.state, { loaded: 1_400_000, total: 5_100_000 });
  assert.equal(m.busy, true);
  m.receive(zip, 2_000_000);
  m.finish(zip);
  assert.deepEqual(m.state, { loaded: 3_400_000, total: 5_100_000 });
  m.receive(wasm, 1_700_000);
  m.finish(wasm);
  assert.deepEqual(m.state, { loaded: 5_100_000, total: 5_100_000 });
  assert.equal(m.busy, false);
});

test("a file compressed on the way: its size is unknown once it passes the declared one, and what arrived once done", () => {
  const m = new DownloadMeter();
  // Content-Length 2.7 MB on the wire, 9 MB once the browser has decompressed it
  const wasm = m.start(2_700_000);
  const zip = m.start(2_400_000);
  m.receive(wasm, 1_000_000);
  assert.deepEqual(m.state, { loaded: 1_000_000, total: 5_100_000 });
  // past its declared size: the count keeps moving, the total is unknown
  m.receive(wasm, 5_000_000);
  assert.deepEqual(m.state, { loaded: 6_000_000, total: null });
  m.receive(wasm, 3_000_000);
  assert.deepEqual(m.state, { loaded: 9_000_000, total: null });
  m.finish(wasm);
  assert.deepEqual(m.state, { loaded: 9_000_000, total: 11_400_000 });
  m.receive(zip, 2_400_000);
  m.finish(zip);
  assert.deepEqual(m.state, { loaded: 11_400_000, total: 11_400_000 });
});

test("a file without a size makes the total unknown until it has arrived", () => {
  const m = new DownloadMeter();
  const a = m.start(1_000_000);
  const b = m.start(null);
  m.receive(a, 500_000);
  m.receive(b, 300_000);
  assert.deepEqual(m.state, { loaded: 800_000, total: null });
  m.finish(b);
  assert.deepEqual(m.state, { loaded: 800_000, total: 1_300_000 });
  // nonsense lengths are no size
  for (const size of [0, -1, Number.NaN]) assert.equal(new DownloadMeter().start(size).size, null);
});

test("the status line in megabytes", () => {
  assert.equal(megabytes(12_400_000), "12");
  assert.equal(megabytes(25_300_000), "25");
  assert.equal(megabytes(3_420_000), "3.4");
  assert.equal(megabytes(0), "0.0");
  assert.equal(downloadText({ loaded: 12_400_000, total: 25_300_000 }), "Engine: 12 of 25 MB loaded, saved for later visits");
  assert.equal(downloadText({ loaded: 3_420_000, total: null }), "Engine: 3.4 MB loaded, saved for later visits");
  assert.equal(downloadText({ loaded: 0, total: 0 }), "Engine: 0.0 MB loaded, saved for later visits");
  const loading = { stage: "Loading the Python packages", fraction: 0.5, download: { loaded: 12_400_000, total: 25_300_000 } };
  assert.equal(loadingText(loading), "Engine: 12 of 25 MB loaded, saved for later visits");
  // beside the results (phones too): the same numbers, short
  assert.equal(busyText(loading), "Loading 12 of 25 MB");
  assert.equal(busyText({ ...loading, download: { loaded: 3_420_000, total: null } }), "Loading 3.4 MB");
  // nothing arriving: the stage
  assert.equal(loadingText({ stage: "Installing levtrap", fraction: 0.934 }), "Engine starting: installing levtrap 93%");
  assert.equal(busyText({ stage: "Installing levtrap", fraction: 0.934 }), "Starting the engine 93%");
});

test("a stage's share of the bar follows its bytes", () => {
  const start = { loaded: 5_000_000, total: 5_000_000 };
  // the packages stage spans 0.3 to 0.9; its files add 20 MB
  assert.equal(stageFraction(0.3, 0.9, start, { loaded: 5_000_000, total: 25_000_000 }), 0.3);
  assert.ok(Math.abs(stageFraction(0.3, 0.9, start, { loaded: 15_000_000, total: 25_000_000 }) - 0.6) < 1e-12);
  assert.equal(stageFraction(0.3, 0.9, start, { loaded: 25_000_000, total: 25_000_000 }), 0.9);
  // nothing asked for yet, or sizes unknown: the stage's start
  assert.equal(stageFraction(0.3, 0.9, start, start), 0.3);
  assert.equal(stageFraction(0.3, 0.9, start, { loaded: 9_000_000, total: null }), 0.3);
  assert.equal(stageFraction(0.3, 0.9, { loaded: 0, total: null }, { loaded: 9_000_000, total: 9_000_000 }), 0.3);
});

test("the bar never goes back when a file starts after another has finished", () => {
  const m = new DownloadMeter();
  const bar = new LoadProgress();
  const seen: number[] = [];
  bar.begin("Loading Python (Pyodide)", 0, 0.3, m.state);
  seen.push(bar.fraction(m.state));
  // the small lock file first, complete before the WebAssembly starts
  const lock = m.start(300_000);
  m.receive(lock, 300_000);
  m.finish(lock);
  seen.push(bar.fraction(m.state));
  assert.equal(stageFraction(0, 0.3, { loaded: 0, total: 0 }, m.state), 0.3);
  const wasm = m.start(2_700_000);
  m.receive(wasm, 100_000);
  // on its own the stage's share drops to (0.3 + 0.1) / 3 of 0.3 = 0.04
  assert.ok(Math.abs(stageFraction(0, 0.3, { loaded: 0, total: 0 }, m.state) - 0.04) < 1e-12);
  seen.push(bar.fraction(m.state));
  m.receive(wasm, 2_600_000);
  m.finish(wasm);
  seen.push(bar.fraction(m.state));
  // the next stage starts at its own start, and a file of unknown size holds it there
  bar.begin("Loading the Python packages", 0.3, 0.9, m.state);
  const pkg = m.start(null);
  m.receive(pkg, 1_000_000);
  seen.push(bar.fraction(m.state));
  m.finish(pkg);
  seen.push(bar.fraction(m.state));
  assert.deepEqual(seen, [0, 0.3, 0.3, 0.3, 0.3, 0.9]);
  assert.equal(bar.name, "Loading the Python packages");
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], String(seen));
});

test("meteredFetch counts the body and gives back the original response", async () => {
  const body = new Uint8Array(250_000).fill(7);
  const original = new Response(body, { status: 200, headers: { "content-length": String(body.length), "content-type": "application/wasm" } });
  const m = new DownloadMeter();
  const seen: { loaded: number; total: number | null }[] = [];
  const f = meteredFetch(
    async () => original,
    m,
    () => seen.push(m.state),
  );
  const res = await f("https://cdn.example/pyodide.asm.wasm");
  // the very response the browser fetched (its cache of compiled WebAssembly needs it)
  assert.equal(res, original);
  assert.deepEqual(seen[0], { loaded: 0, total: 250_000 });
  const got = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual(got, body);
  // the copy is counted as it streams, whether or not the original has been read
  while (m.busy) await new Promise((r) => setTimeout(r, 1));
  assert.deepEqual(m.state, { loaded: 250_000, total: 250_000 });
});

test("meteredFetch counts the download even before the response is read", async () => {
  const m = new DownloadMeter();
  const res = await meteredFetch(
    async () => new Response(new Uint8Array(1000), { headers: { "content-length": "1000" } }),
    m,
    () => {},
  )("x");
  while (m.busy) await new Promise((r) => setTimeout(r, 1));
  assert.deepEqual(m.state, { loaded: 1000, total: 1000 });
  assert.equal((await res.arrayBuffer()).byteLength, 1000);
});

test("meteredFetch passes errors and failed responses on untouched", async () => {
  const m = new DownloadMeter();
  const notFound = new Response("no", { status: 404 });
  assert.equal(
    await meteredFetch(
      async () => notFound,
      m,
      () => {},
    )("x"),
    notFound,
  );
  await assert.rejects(
    meteredFetch(
      async () => Promise.reject(new TypeError("offline")),
      m,
      () => {},
    )("x"),
    /offline/,
  );
  assert.deepEqual(m.state, { loaded: 0, total: 0 });
});

test("a response without Content-Length counts what arrives", async () => {
  const m = new DownloadMeter();
  let more!: () => void;
  const gate = new Promise<void>((r) => (more = r));
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      c.enqueue(new Uint8Array(1000));
      await gate;
      c.enqueue(new Uint8Array(500));
      c.close();
    },
  });
  const seen: { loaded: number; total: number | null }[] = [];
  const res = await meteredFetch(
    async () => new Response(stream),
    m,
    () => seen.push(m.state),
  )("x");
  while (!seen.some((s) => s.loaded === 1000)) await new Promise((r) => setTimeout(r, 1));
  assert.deepEqual(m.state, { loaded: 1000, total: null });
  more();
  assert.equal((await res.arrayBuffer()).byteLength, 1500);
  while (m.busy) await new Promise((r) => setTimeout(r, 1));
  assert.deepEqual(m.state, { loaded: 1500, total: 1500 });
});

test("throttle: at most one call per interval, and the last one is not lost", async () => {
  let t = 0;
  let calls = 0;
  const th = throttle(
    () => calls++,
    100,
    () => t,
  );
  th.call();
  assert.equal(calls, 1);
  t = 10;
  th.call();
  th.call();
  assert.equal(calls, 1);
  th.flush();
  assert.equal(calls, 2);
  t = 500;
  th.call();
  assert.equal(calls, 3);
  th.flush();
  assert.equal(calls, 3);
});
