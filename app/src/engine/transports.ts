import { abortError, type EngineStatus, type Transport } from "./client.ts";
import type { WorkerReply, WorkerRequest } from "./protocol.ts";
import type { SolveResponse } from "./types.ts";

/**
 * How long a newer solve may wait behind a running one that nobody wants any
 * more (superseded or cancelled) before the worker is stopped and a fresh
 * one started (#122). Python in the worker cannot be interrupted without
 * cross-origin isolation, which GitHub Pages does not give, so a huge solve
 * (a sphere far bigger than the light, from a typo or a shared link) would
 * otherwise hold up every solve after it. A fresh engine starts in a few
 * seconds from the browser's cache; a solve of the presets takes one or two.
 */
export const RESTART_AFTER_MS = 5000;

/** The stage the screen shows while a fresh engine starts after a long solve was stopped. */
export const RESTART_STAGE = "Restarting after a long solve";

/** The part of a Worker the transport uses (a stand-in in the tests). */
export type WorkerLike = Pick<Worker, "postMessage" | "terminate"> & {
  onmessage: ((ev: MessageEvent<WorkerReply>) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
};

interface Job {
  setup: string;
  want: string;
  start: string;
  /** when it was sent (ms) */
  since: number;
  resolve(r: SolveResponse): void;
  reject(e: unknown): void;
}

/**
 * Runs the engine in a Web Worker with Pyodide. The worker solves one setup
 * at a time, in order, and says when it starts one. When a solve that no one
 * waits for any more (superseded or cancelled) is still running while a
 * newer one has waited `restartAfterMs`, the worker is terminated and a fresh
 * one started; the solves still waiting are sent to it, and the screen shows
 * the engine loading meanwhile.
 */
export function workerTransport(makeWorker: () => WorkerLike, wheelBase: string, restartAfterMs = RESTART_AFTER_MS): Transport {
  let worker: WorkerLike | null = null;
  let nextId = 1;
  /** the solve the worker is computing, if any */
  let running: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** a fresh worker is loading after a long solve was stopped */
  let restarting = false;
  let report: (status: EngineStatus) => void = () => {};
  const pending = new Map<number, Job>();
  const send = (msg: WorkerRequest) => worker?.postMessage(msg);
  const solve = (id: number, job: Job) => send({ type: "solve", id, setup: job.setup, want: job.want, start: job.start });

  function onMessage(msg: WorkerReply): void {
    switch (msg.type) {
      case "progress":
        // a restarted engine says why it is loading again, whatever stage it is at
        report({ state: "loading", stage: restarting ? RESTART_STAGE : msg.stage, fraction: msg.fraction, ...(msg.download ? { download: msg.download } : {}) });
        break;
      case "ready":
        restarting = false;
        report({ state: "ready", versions: msg.versions });
        break;
      case "fatal":
        restarting = false;
        report({ state: "failed", error: msg.error });
        for (const p of pending.values()) p.reject(new Error(msg.error));
        pending.clear();
        break;
      case "started":
        running = msg.id;
        watch();
        break;
      case "result": {
        if (running === msg.id) running = null;
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        p?.resolve(JSON.parse(msg.response) as SolveResponse);
        break;
      }
      case "cancelled":
        if (running === msg.id) running = null;
        pending.delete(msg.id);
        break;
    }
  }

  function boot(): void {
    const w = makeWorker();
    worker = w;
    // a worker that was replaced may still have answers in flight: they are dropped
    w.onmessage = (ev) => {
      if (worker === w) onMessage(ev.data);
    };
    w.onerror = (ev) => {
      if (worker === w) report({ state: "failed", error: ev.message || "the engine worker failed" });
    };
    send({ type: "init", wheelBase });
  }

  /** The running solve holds up a wanted one: when the oldest of those has waited long enough, restart. */
  function watch(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (running === null || pending.has(running)) return;
    const waiting = [...pending.values()];
    if (!waiting.length) return;
    const oldest = Math.min(...waiting.map((j) => j.since));
    timer = setTimeout(restart, Math.max(0, oldest + restartAfterMs - Date.now()));
  }

  function restart(): void {
    timer = null;
    if (running === null || pending.has(running) || !pending.size) return;
    worker?.terminate();
    running = null;
    restarting = true;
    report({ state: "loading", stage: RESTART_STAGE, fraction: 0 });
    boot();
    for (const [id, job] of pending) solve(id, job);
  }

  return {
    start(onStatus) {
      report = onStatus;
      boot();
    },
    request(setup, want, signal, start = "null") {
      const id = nextId++;
      return new Promise<SolveResponse>((resolve, reject) => {
        const job: Job = { setup, want, start, since: Date.now(), resolve, reject };
        pending.set(id, job);
        signal.addEventListener(
          "abort",
          () => {
            if (!pending.delete(id)) return;
            send({ type: "cancel", id });
            reject(signal.reason ?? abortError());
            watch();
          },
          { once: true },
        );
        solve(id, job);
        watch();
      });
    },
    dispose() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      worker?.terminate();
      worker = null;
      for (const p of pending.values()) p.reject(abortError("engine disposed"));
      pending.clear();
    },
  };
}

/**
 * Posts to `scripts/devserver.py` (native Python, no Pyodide): the fast path
 * for development and for the browser tests.
 */
export function localTransport(apiUrl: string, fetchFn: typeof fetch = (...a) => fetch(...a)): Transport {
  return {
    start(onStatus: (s: EngineStatus) => void) {
      onStatus({ state: "ready", versions: { backend: "local" } });
    },
    async request(setup, want, signal, start = "null") {
      const res = await fetchFn(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: "solve", args: [setup, want, start] }),
        signal,
      });
      if (!res.ok) throw new Error(`local engine: HTTP ${res.status}`);
      const body = (await res.json()) as { ok: true; result: string } | { ok: false; error: string };
      if (!body.ok) throw new Error(`local engine: ${body.error}`);
      return JSON.parse(body.result) as SolveResponse;
    },
    dispose() {},
  };
}
