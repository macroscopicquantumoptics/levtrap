/**
 * Download progress of the engine in megabytes (#112).
 *
 * The worker wraps `fetch` so every file Pyodide and the worker download
 * (the WebAssembly, the standard library, the packages, the wheel) is
 * counted as it streams in. Each file's size is its Content-Length, which
 * the CDN sends and the browser exposes across origins. Sizes are not
 * hard-coded: the total grows as Pyodide asks for each package.
 *
 * What is counted is the bytes the browser hands over, after it has
 * decompressed them. A server that compresses a file on the way sends the
 * compressed size as Content-Length, and the file then gives more bytes
 * than that: from that moment its size is unknown, so the text says how
 * much has arrived ("3.4 MB") rather than stand still at the declared size.
 * Once the file is complete its size is what arrived. A file without a size
 * also makes the total unknown until it is complete. The count of arrived
 * bytes never goes back.
 */

export interface Download {
  /** bytes arrived */
  loaded: number;
  /** bytes in all, or null while any file's size is unknown */
  total: number | null;
}

interface File {
  size: number | null;
  received: number;
  done: boolean;
}

/** Bytes arrived out of bytes expected, over all the files started so far. */
export class DownloadMeter {
  private files: File[] = [];

  /** A file started; `size` from its Content-Length, null when it has none. */
  start(size: number | null): File {
    const file: File = { size: size !== null && Number.isFinite(size) && size > 0 ? size : null, received: 0, done: false };
    this.files.push(file);
    return file;
  }

  receive(file: File, bytes: number): void {
    file.received += bytes;
  }

  finish(file: File): void {
    file.done = true;
  }

  /** Files still arriving. */
  get busy(): boolean {
    return this.files.some((f) => !f.done);
  }

  get state(): Download {
    let loaded = 0;
    let total: number | null = 0;
    for (const f of this.files) {
      loaded += f.received;
      // complete: what arrived; arriving within its declared size: that size;
      // no size, or more than it declared (compressed on the way): unknown
      const size = f.done ? f.received : f.size !== null && f.received <= f.size ? f.size : null;
      total = total === null || size === null ? null : total + size;
    }
    return { loaded, total };
  }
}

/**
 * Progress through one stage of loading: the stage spans `[from, to]` of
 * the bar, and inside it the bytes of the files that stage started (the
 * state now minus the state when it began) move it along. Without a known
 * total it is the stage's start. On its own this can go back (a file that
 * starts after another has finished adds to the total); LoadProgress keeps
 * the bar from doing so.
 */
export function stageFraction(from: number, to: number, start: Download, now: Download): number {
  if (start.total === null || now.total === null) return from;
  const total = now.total - start.total;
  if (total <= 0) return from;
  const share = Math.min(1, Math.max(0, (now.loaded - start.loaded) / total));
  return share >= 1 ? to : from + (to - from) * share;
}

/** The stages of loading and the bar over all of them, which never goes back. */
export class LoadProgress {
  private stage: { name: string; from: number; to: number; start: Download } = { name: "Starting", from: 0, to: 0, start: { loaded: 0, total: 0 } };
  private best = 0;

  /** A new stage, spanning `[from, to]` of the bar, starts with the download in state `now`. */
  begin(name: string, from: number, to: number, now: Download): void {
    this.stage = { name, from, to, start: now };
  }

  get name(): string {
    return this.stage.name;
  }

  /** The bar's position for the download in state `now`: the furthest it has been. */
  fraction(now: Download): number {
    const { from, to, start } = this.stage;
    this.best = Math.max(this.best, from, stageFraction(from, to, start, now));
    return this.best;
  }
}

/** "12" or "3.4": megabytes (10⁶ bytes), whole above 10. */
export function megabytes(bytes: number): string {
  const mb = bytes / 1e6;
  return mb >= 10 ? String(Math.round(mb)) : mb.toFixed(1);
}

/** "12 of 25 MB", or "3.4 MB" while the total is unknown. */
export function downloadAmount({ loaded, total }: Download): string {
  return total !== null && total > 0 ? `${megabytes(Math.min(loaded, total))} of ${megabytes(total)} MB` : `${megabytes(loaded)} MB`;
}

/**
 * The long form while the engine downloads: the busy note's hover text (#221).
 * The numbers come first, so a text cut short still shows them; the end is true on
 * a first visit and on later ones (files from the browser cache are counted too).
 */
export function downloadText(download: Download): string {
  return `Engine: ${downloadAmount(download)} loaded, saved for later visits`;
}

interface Loading {
  stage: string;
  fraction: number;
  download?: Download;
}

/** The busy note's hover text while the engine loads: megabytes while files arrive, else the stage. */
export function loadingText(status: Loading): string {
  if (status.download) return downloadText(status.download);
  return `Engine starting: ${status.stage.toLowerCase()} ${Math.round(status.fraction * 100)}%`;
}

/** The short form, the busy note in the results strip's title row. */
export function busyText(status: Loading): string {
  if (status.download) return `Loading ${downloadAmount(status.download)}`;
  return `Starting the engine ${Math.round(status.fraction * 100)}%`;
}

/**
 * `fetch` that counts what arrives into `meter` and calls `onChange` as it
 * does. It returns the original response untouched, so the browser can
 * still use what it keeps for it (Chrome's cache of compiled WebAssembly
 * works only for a response fetched from the network or its cache, not one
 * built in script), and counts a copy of the body (`clone`) as it streams
 * in. Anything it cannot count (no body, an error) passes on as it is.
 */
export function meteredFetch(fetchFn: typeof fetch, meter: DownloadMeter, onChange: () => void): typeof fetch {
  return async (input, init) => {
    const res = await fetchFn(input, init);
    if (!res.ok || !res.body) return res;
    let copy: Response;
    try {
      copy = res.clone();
    } catch {
      return res;
    }
    const length = res.headers.get("content-length");
    const file = meter.start(length === null ? null : Number(length));
    onChange();
    void (async () => {
      const reader = (copy.body as ReadableStream<Uint8Array>).getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          meter.receive(file, value.byteLength);
          onChange();
        }
      } catch {
        // the download failed; whoever reads the response sees the error
      } finally {
        meter.finish(file);
        onChange();
      }
    })();
    return res;
  };
}

/**
 * Calls `fn` at most once per `ms`, and once more after the last call, so a
 * stream of small chunks does not flood the page with messages.
 */
export function throttle(fn: () => void, ms: number, now: () => number = () => Date.now()): { call(): void; flush(): void } {
  let last = -Infinity;
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    timer = null;
    pending = false;
    last = now();
    fn();
  };
  return {
    call() {
      if (now() - last >= ms) run();
      else if (!pending) {
        pending = true;
        timer = setTimeout(run, ms - (now() - last));
      }
    },
    flush() {
      if (timer !== null) clearTimeout(timer);
      if (pending) run();
    },
  };
}
