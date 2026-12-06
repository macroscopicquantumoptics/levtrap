import assert from "node:assert/strict";
import { test } from "node:test";
import { createEngine, isAbortError, type EngineStatus } from "./client.ts";
import type { WorkerReply, WorkerRequest } from "./protocol.ts";
import { DEFAULT_SETUP } from "./setup.ts";
import { localTransport, RESTART_STAGE, workerTransport, type WorkerLike } from "./transports.ts";

test("the local transport posts a solve to the devserver and unwraps its answer", async () => {
  let seen: { url: string; body: unknown } | null = null;
  const fakeFetch = (async (url: string, init: RequestInit) => {
    seen = { url, body: JSON.parse(init.body as string) };
    const inner = JSON.stringify({ ok: true, result: { version: 1 } });
    return new Response(JSON.stringify({ ok: true, result: inner }), { status: 200 });
  }) as unknown as typeof fetch;
  const t = localTransport("http://127.0.0.1:8000/api", fakeFetch);
  const res = await t.request('{"version":1}', "[]", new AbortController().signal);
  assert.deepEqual(res, { ok: true, result: { version: 1 } });
  assert.deepEqual(seen, {
    url: "http://127.0.0.1:8000/api",
    body: { method: "solve", args: ['{"version":1}', "[]", "null"] },
  });
});

test("the local transport reports devserver failures", async () => {
  const fakeFetch = (async () =>
    new Response(JSON.stringify({ ok: false, error: "KeyError: 'solve'" }), { status: 200 })) as unknown as typeof fetch;
  const t = localTransport("http://x/api", fakeFetch);
  await assert.rejects(t.request("{}", "[]", new AbortController().signal), /KeyError/);
});

/** A stand-in for the engine's Web Worker: it records what it is sent, and the test answers for it. */
class FakeWorker implements WorkerLike {
  onmessage: ((ev: MessageEvent<WorkerReply>) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  sent: WorkerRequest[] = [];
  terminated = false;
  postMessage(msg: WorkerRequest) {
    this.sent.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
  reply(msg: WorkerReply) {
    this.onmessage?.({ data: msg } as MessageEvent<WorkerReply>);
  }
  solves() {
    return this.sent.filter((m) => m.type === "solve").map((m) => (m as { id: number; setup: string }).setup);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ok = (frequency: number) => JSON.stringify({ ok: true, result: { version: 1, modes: [{ frequency }] } });

function setupWorkers(restartAfterMs: number) {
  const workers: FakeWorker[] = [];
  const statuses: EngineStatus[] = [];
  const t = workerTransport(
    () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    },
    "http://x/wheels/",
    restartAfterMs,
  );
  t.start((s) => statuses.push(s));
  return { t, workers, statuses };
}

test("the worker is started with the wheel's address and answers a solve", async () => {
  const { t, workers } = setupWorkers(50);
  assert.deepEqual(workers[0].sent, [{ type: "init", wheelBase: "http://x/wheels/" }]);
  const p = t.request("A", "[]", new AbortController().signal);
  assert.deepEqual(workers[0].solves(), ["A"]);
  workers[0].reply({ type: "started", id: 1 });
  workers[0].reply({ type: "result", id: 1, response: ok(1), elapsed: 0.1 });
  assert.deepEqual(await p, { ok: true, result: { version: 1, modes: [{ frequency: 1 }] } });
  await sleep(80);
  assert.equal(workers.length, 1);
  t.dispose();
});

test("a newer solve waiting behind an unwanted long one restarts the worker", async () => {
  const { t, workers, statuses } = setupWorkers(50);
  const old = new AbortController();
  const first = t.request("huge", "[]", old.signal);
  workers[0].reply({ type: "started", id: 1 });
  old.abort();
  await assert.rejects(first, (e) => isAbortError(e));
  assert.deepEqual(workers[0].sent.at(-1), { type: "cancel", id: 1 });
  const second = t.request("small", "[]", new AbortController().signal);
  await sleep(20);
  assert.equal(workers.length, 1, "not before it has waited");
  await sleep(60);
  // the old worker is stopped, a new one loads and gets the waiting solve
  assert.equal(workers[0].terminated, true);
  assert.equal(workers.length, 2);
  assert.deepEqual(workers[1].sent, [
    { type: "init", wheelBase: "http://x/wheels/" },
    { type: "solve", id: 2, setup: "small", want: "[]", start: "null" },
  ]);
  assert.deepEqual(statuses.at(-1), { state: "loading", stage: RESTART_STAGE, fraction: 0 });
  // the old worker's late answer is dropped; the new one's is used
  workers[0].reply({ type: "result", id: 2, response: ok(666), elapsed: 9 });
  // while it loads, the screen says why, whatever stage the new worker is at
  workers[1].reply({ type: "progress", stage: "Loading Python (Pyodide)", fraction: 0.2 });
  assert.deepEqual(statuses.at(-1), { state: "loading", stage: RESTART_STAGE, fraction: 0.2 });
  workers[1].reply({ type: "ready", versions: { backend: "pyodide" } });
  workers[1].reply({ type: "started", id: 2 });
  workers[1].reply({ type: "result", id: 2, response: ok(2), elapsed: 0.1 });
  assert.deepEqual(await second, { ok: true, result: { version: 1, modes: [{ frequency: 2 }] } });
  assert.equal(statuses.at(-1)?.state, "ready");
  t.dispose();
});

test("the first start reports the worker's own stages", () => {
  const { t, workers, statuses } = setupWorkers(50);
  workers[0].reply({ type: "progress", stage: "Loading Python (Pyodide)", fraction: 0.1 });
  assert.deepEqual(statuses.at(-1), { state: "loading", stage: "Loading Python (Pyodide)", fraction: 0.1 });
  t.dispose();
});

test("a long solve someone still waits for is not stopped", async () => {
  const { t, workers } = setupWorkers(30);
  const plot = t.request("plot", "[]", new AbortController().signal);
  workers[0].reply({ type: "started", id: 1 });
  const numbers = t.request("numbers", "[]", new AbortController().signal);
  await sleep(80);
  assert.equal(workers.length, 1);
  assert.equal(workers[0].terminated, false);
  workers[0].reply({ type: "result", id: 1, response: ok(1), elapsed: 1 });
  workers[0].reply({ type: "started", id: 2 });
  workers[0].reply({ type: "result", id: 2, response: ok(2), elapsed: 1 });
  await Promise.all([plot, numbers]);
  t.dispose();
});

test("an unwanted solve that ends in time costs no restart", async () => {
  const { t, workers } = setupWorkers(60);
  const old = new AbortController();
  void t.request("A", "[]", old.signal).catch(() => {});
  workers[0].reply({ type: "started", id: 1 });
  old.abort();
  const next = t.request("B", "[]", new AbortController().signal);
  await sleep(10);
  workers[0].reply({ type: "result", id: 1, response: ok(1), elapsed: 1 });
  workers[0].reply({ type: "started", id: 2 });
  await sleep(90);
  assert.equal(workers.length, 1);
  workers[0].reply({ type: "result", id: 2, response: ok(2), elapsed: 1 });
  assert.equal(((await next) as { result: { modes: { frequency: number }[] } }).result.modes[0].frequency, 2);
  t.dispose();
});

test("no restart while the engine is still loading or idle", async () => {
  const { t, workers } = setupWorkers(20);
  const old = new AbortController();
  void t.request("A", "[]", old.signal).catch(() => {});
  old.abort(); // never started: the worker drops it from its queue
  void t.request("B", "[]", new AbortController().signal).catch(() => {});
  await sleep(60);
  assert.equal(workers.length, 1);
  t.dispose();
});

test("through the engine client: a superseded huge solve gives way to the next one", async () => {
  const { t, workers } = setupWorkers(40);
  const engine = createEngine(t);
  const huge = engine.solve(DEFAULT_SETUP);
  workers[0].reply({ type: "ready", versions: { backend: "pyodide" } });
  workers[0].reply({ type: "started", id: 1 });
  const next = engine.solve({ ...DEFAULT_SETUP, particle: { ...DEFAULT_SETUP.particle, radius: 2e-7 } });
  await assert.rejects(huge, (e) => isAbortError(e));
  await sleep(80);
  assert.equal(engine.status.state, "loading");
  assert.equal(workers.length, 2);
  workers[1].reply({ type: "ready", versions: { backend: "pyodide" } });
  workers[1].reply({ type: "started", id: 2 });
  workers[1].reply({ type: "result", id: 2, response: ok(7), elapsed: 1 });
  assert.equal((await next).modes[0].frequency, 7);
  assert.equal(engine.status.state, "ready");
  engine.dispose();
  assert.equal(workers[1].terminated, true);
});
