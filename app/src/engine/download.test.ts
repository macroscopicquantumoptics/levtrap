import assert from "node:assert/strict";
import { test } from "node:test";
import { DownloadMeter, downloadText, loadingText, megabytes, meteredFetch, stageFraction, throttle } from "./download.ts";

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

test("a compressed file counts up to its declared size, and all of it once done", () => {
  const m = new DownloadMeter();
  // Content-Length 2.7 MB on the wire, 9 MB once the browser has decompressed it
  const wasm = m.start(2_700_000);
  m.receive(wasm, 1_000_000);
  assert.deepEqual(m.state, { loaded: 1_000_000, total: 2_700_000 });
  m.receive(wasm, 5_000_000);
  assert.deepEqual(m.state, { loaded: 2_700_000, total: 2_700_000 });
  m.receive(wasm, 3_000_000);
  m.finish(wasm);
  assert.deepEqual(m.state, { loaded: 2_700_000, total: 2_700_000 });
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
  assert.equal(downloadText({ loaded: 12_400_000, total: 25_300_000 }), "Loading the engine: 12 of 25 MB, first visit only");
  assert.equal(downloadText({ loaded: 3_420_000, total: null }), "Loading the engine: 3.4 MB, first visit only");
  assert.equal(downloadText({ loaded: 0, total: 0 }), "Loading the engine: 0.0 MB, first visit only");
  assert.equal(
    loadingText({ stage: "Loading the Python packages", fraction: 0.5, download: { loaded: 12_400_000, total: 25_300_000 } }),
    "Loading the engine: 12 of 25 MB, first visit only",
  );
  // nothing arriving: the stage, as before
  assert.equal(loadingText({ stage: "Installing levtrap", fraction: 0.934 }), "Engine starting: installing levtrap 93%");
});

test("the bar moves through each stage with its bytes and never goes back", () => {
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

test("meteredFetch counts the body and gives the same response", async () => {
  const body = new Uint8Array(250_000).fill(7);
  const fake: typeof fetch = async () => {
    const res = new Response(body, { status: 200, headers: { "content-length": String(body.length), "content-type": "application/wasm" } });
    Object.defineProperty(res, "url", { value: "https://cdn.example/pyodide.asm.wasm" });
    return res;
  };
  const m = new DownloadMeter();
  const seen: { loaded: number; total: number | null }[] = [];
  const f = meteredFetch(fake, m, () => seen.push(m.state));
  const res = await f("https://cdn.example/pyodide.asm.wasm");
  assert.equal(res.status, 200);
  assert.equal(res.url, "https://cdn.example/pyodide.asm.wasm");
  assert.equal(res.headers.get("content-type"), "application/wasm");
  assert.deepEqual(seen[0], { loaded: 0, total: 250_000 });
  const got = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual(got, body);
  assert.deepEqual(m.state, { loaded: 250_000, total: 250_000 });
  assert.equal(m.busy, false);
});

test("meteredFetch passes errors and failed responses on untouched", async () => {
  const m = new DownloadMeter();
  const notFound = new Response("no", { status: 404 });
  assert.equal(await meteredFetch(async () => notFound, m, () => {})("x"), notFound);
  await assert.rejects(meteredFetch(async () => Promise.reject(new TypeError("offline")), m, () => {})("x"), /offline/);
  assert.deepEqual(m.state, { loaded: 0, total: 0 });
});

test("a response without Content-Length counts what arrives", async () => {
  const m = new DownloadMeter();
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new Uint8Array(1000));
      c.enqueue(new Uint8Array(500));
      c.close();
    },
  });
  const res = await meteredFetch(async () => new Response(stream), m, () => {})("x");
  const reader = res.body!.getReader();
  await reader.read();
  assert.deepEqual(m.state, { loaded: 1000, total: null });
  while (!(await reader.read()).done);
  assert.deepEqual(m.state, { loaded: 1500, total: 1500 });
});

test("throttle: at most one call per interval, and the last one is not lost", async () => {
  let t = 0;
  let calls = 0;
  const th = throttle(() => calls++, 100, () => t);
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
