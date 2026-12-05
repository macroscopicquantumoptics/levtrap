/** Messages between the engine client and the Pyodide worker. */
import type { Download } from "./download.ts";

/** Must match the pyodide CI checks the wheel with (contract.test.ts checks). */
export const PYODIDE_VERSION = "0.29.5";
export const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
/** The Python packages levtrap needs from Pyodide's CDN, loaded in one go so their sizes add up at once. */
export const PACKAGES = ["numpy", "micropip"];

export interface Versions {
  backend: "pyodide" | "local";
  levtrap?: string;
  python?: string;
  numpy?: string;
  pyodide?: string;
  /** The wheel's build (short sha256 of its bytes) from wheels/manifest.json; Pyodide only (#96). */
  build?: string;
  /** The build string of the code the wheel was built from, "0.1.0+c48e3c4" (wheels/manifest.json, #111); Pyodide only. */
  version?: string;
}

/** Client -> worker */
export type WorkerRequest =
  /** Absolute URL of the folder holding manifest.json and the wheel's build folder. */
  | { type: "init"; wheelBase: string }
  /** setup, want and start are JSON text, handed to levtrap.solve.solve_json as is (start: null, or a lab position to follow). */
  | { type: "solve"; id: number; setup: string; want: string; start?: string }
  /** Drop a queued solve; a solve already running finishes and is ignored (or the client restarts the worker, transports.ts). */
  | { type: "cancel"; id: number };

/** Worker -> client */
export type WorkerReply =
  /** download: megabytes arrived and expected, while files are arriving (download.ts) */
  | { type: "progress"; stage: string; fraction: number; download?: Download }
  | { type: "ready"; versions: Versions }
  | { type: "fatal"; error: string }
  /** the worker begins computing this solve (the client restarts the worker when it runs long unwanted, #122) */
  | { type: "started"; id: number }
  /** response is the JSON text solve_json returned */
  | { type: "result"; id: number; response: string; elapsed: number }
  | { type: "cancelled"; id: number };
