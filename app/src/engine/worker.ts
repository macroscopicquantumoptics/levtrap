/**
 * Web Worker: loads Pyodide, NumPy and the levtrap wheel, then runs
 * `levtrap.solve.solve_json` so the UI thread never blocks.
 *
 * While it loads it reports the stage and, while files are arriving, the
 * megabytes arrived out of those asked for (download.ts).
 *
 * Solves run one at a time in arrival order, each announced ("started")
 * when it begins. A solve cancelled while still queued is dropped; Python
 * cannot be interrupted mid-solve without cross-origin isolation, which
 * GitHub Pages does not offer, so a running solve finishes and the client
 * ignores its answer, or, when a newer solve has waited too long behind it,
 * terminates this worker and starts a fresh one (transports.ts, #122).
 */
import { parseManifest } from "./build.ts";
import { DownloadMeter, LoadProgress, meteredFetch, throttle } from "./download.ts";
import { PACKAGES, PYODIDE_URL, PYODIDE_VERSION, type Versions, type WorkerReply, type WorkerRequest } from "./protocol.ts";

interface PyProxyFn {
  (...args: string[]): string;
}
interface Pyodide {
  loadPackage(names: string[]): Promise<void>;
  pyimport(name: string): { install(url: string, opts: { deps: boolean }): Promise<void> };
  runPython(code: string): unknown;
  globals: { get(name: string): PyProxyFn };
  FS: { writeFile(path: string, data: Uint8Array): void };
}

const ctx = self as unknown as {
  postMessage(msg: WorkerReply): void;
  addEventListener(type: "message", fn: (ev: MessageEvent<WorkerRequest>) => void): void;
  fetch: typeof fetch;
};

const post = (msg: WorkerReply) => ctx.postMessage(msg);

// Every file downloaded from here on (by Pyodide or by this worker) is
// counted, so the screen can say how many megabytes have arrived (#112).
const meter = new DownloadMeter();
// the bar never goes back, though a stage's total grows as its files start
const bar = new LoadProgress();
// once ready or failed, a late report must not put the screen back to "loading"
let finished = false;
const report = throttle(() => {
  if (finished) return;
  const now = meter.state;
  post({ type: "progress", stage: bar.name, fraction: bar.fraction(now), ...(meter.busy ? { download: now } : {}) });
}, 100);
try {
  ctx.fetch = meteredFetch(ctx.fetch.bind(ctx), meter, report.call);
} catch {
  // no counting: the stages alone report progress
}

/** A stage of loading, spanning `[from, to]` of the progress bar. */
function progress(name: string, from: number, to: number): void {
  report.flush();
  bar.begin(name, from, to, meter.state);
  report.call();
}

let solveJson: PyProxyFn | null = null;
const queue: { id: number; setup: string; want: string; start?: string }[] = [];
const cancelled = new Set<number>();
let pumping = false;

async function init(wheelBase: string): Promise<void> {
  progress("Loading Python (Pyodide)", 0, 0.3);
  const { loadPyodide } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${PYODIDE_URL}pyodide.mjs`)) as {
    loadPyodide(opts: { indexURL: string }): Promise<Pyodide>;
  };
  const py = await loadPyodide({ indexURL: PYODIDE_URL });
  progress("Loading the Python packages", 0.3, 0.9);
  await py.loadPackage(PACKAGES);
  progress("Installing levtrap", 0.9, 1);
  // The manifest's address never changes, so ask the server every time. The
  // wheel's does (wheels/<build>/, #96); no-cache there too, for a manifest
  // from before that change.
  const res = await fetch(new URL("manifest.json", wheelBase), { cache: "no-cache" });
  if (!res.ok) throw new Error(`no engine wheel at ${res.url} (${res.status}); run npm run wheel`);
  const manifest = parseManifest(await res.json());
  const wheelUrl = new URL(manifest.wheel, wheelBase).href;
  const wheel = await fetch(wheelUrl, { cache: "no-cache" });
  if (!wheel.ok) throw new Error(`no engine wheel at ${wheelUrl} (${wheel.status})`);
  const name = manifest.wheel.split("/").at(-1) as string;
  py.FS.writeFile(`/tmp/${name}`, new Uint8Array(await wheel.arrayBuffer()));
  await py.pyimport("micropip").install(`emfs:/tmp/${name}`, { deps: false });
  py.runPython("from levtrap.solve import solve_json");
  solveJson = py.globals.get("solve_json");
  const versions = JSON.parse(
    py.runPython(
      "import json, sys, numpy, levtrap; json.dumps(dict(python=sys.version.split()[0], " +
        "numpy=numpy.__version__, levtrap=levtrap.__version__))",
    ) as string,
  ) as Versions;
  report.flush();
  finished = true;
  post({ type: "ready", versions: { ...versions, backend: "pyodide", pyodide: PYODIDE_VERSION, build: manifest.build, version: manifest.version } });
}

async function pump(): Promise<void> {
  if (pumping || !solveJson) return;
  pumping = true;
  try {
    while (queue.length) {
      // let cancel messages that arrived during the last solve land first
      await new Promise((r) => setTimeout(r, 0));
      const job = queue.shift();
      if (!job) break;
      if (cancelled.delete(job.id)) {
        post({ type: "cancelled", id: job.id });
        continue;
      }
      post({ type: "started", id: job.id });
      const t0 = performance.now();
      const response = solveJson(job.setup, job.want, job.start ?? "null");
      post({ type: "result", id: job.id, response, elapsed: (performance.now() - t0) / 1000 });
    }
  } finally {
    pumping = false;
  }
}

ctx.addEventListener("message", (ev) => {
  const msg = ev.data;
  if (msg.type === "init") {
    init(msg.wheelBase)
      .then(pump)
      .catch((err: unknown) => {
        finished = true;
        post({ type: "fatal", error: err instanceof Error ? err.message : String(err) });
      });
  } else if (msg.type === "solve") {
    queue.push(msg);
    void pump();
  } else if (msg.type === "cancel") {
    if (queue.some((j) => j.id === msg.id)) cancelled.add(msg.id);
  }
});
