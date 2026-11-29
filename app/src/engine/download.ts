/**
 * Download progress of the engine in megabytes (#112).
 *
 * The worker wraps `fetch` so every file Pyodide and the worker download
 * (the WebAssembly, the standard library, the packages, the wheel) is
 * counted as it streams in. Each file's size is its Content-Length, which
 * the CDN sends and the browser exposes across origins. Sizes are not
 * hard-coded: the total grows as Pyodide asks for each package.
 *
 * A server may compress a file on the way (then Content-Length is the
 * compressed size and the stream gives more bytes than that): such a file
 * counts at most its Content-Length, and all of it once it has arrived, so
 * the count never runs past the total or backwards. A file without a size
 * makes the total unknown; the text then says how much has arrived.
 */

export interface Download {
  /** bytes arrived (counted up to `total` when that is known) */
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
      if (f.size === null) {
        loaded += f.received;
        if (!f.done) total = null;
        else if (total !== null) total += f.received;
      } else {
        loaded += f.done ? f.size : Math.min(f.received, f.size);
        if (total !== null) total += f.size;
      }
    }
    return { loaded, total };
  }
}

/**
 * Overall progress, never going back: a stage of loading spans
 * `[from, to]` of the bar, and inside it the bytes of the files that stage
 * started (the state now minus the state when it began) move it along.
 * Without a known total the bar stays at the stage's start.
 */
export function stageFraction(from: number, to: number, start: Download, now: Download): number {
  if (start.total === null || now.total === null) return from;
  const total = now.total - start.total;
  if (total <= 0) return from;
  const share = Math.min(1, Math.max(0, (now.loaded - start.loaded) / total));
  return share >= 1 ? to : from + (to - from) * share;
}

/** "12" or "3.4": megabytes (10⁶ bytes), whole above 10. */
export function megabytes(bytes: number): string {
  const mb = bytes / 1e6;
  return mb >= 10 ? String(Math.round(mb)) : mb.toFixed(1);
}

/** The status line while the engine downloads. */
export function downloadText({ loaded, total }: Download): string {
  const amount = total !== null && total > 0 ? `${megabytes(Math.min(loaded, total))} of ${megabytes(total)} MB` : `${megabytes(loaded)} MB`;
  return `Loading the engine: ${amount}, first visit only`;
}

/** The engine's status line while it loads: megabytes while files arrive, else the stage. */
export function loadingText(status: { stage: string; fraction: number; download?: Download }): string {
  if (status.download) return downloadText(status.download);
  return `Engine starting: ${status.stage.toLowerCase()} ${Math.round(status.fraction * 100)}%`;
}

/**
 * `fetch` that counts what arrives into `meter` and calls `onChange` as it
 * does. The response it gives is the same as the original one (status,
 * headers, url and body); anything it cannot count (no body, an error) it
 * passes on untouched.
 */
export function meteredFetch(fetchFn: typeof fetch, meter: DownloadMeter, onChange: () => void): typeof fetch {
  return async (input, init) => {
    const res = await fetchFn(input, init);
    if (!res.ok || !res.body) return res;
    const length = res.headers.get("content-length");
    const file = meter.start(length === null ? null : Number(length));
    onChange();
    const reader = res.body.getReader();
    const counted = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            meter.finish(file);
            onChange();
            controller.close();
            return;
          }
          meter.receive(file, value.byteLength);
          onChange();
          controller.enqueue(value);
        } catch (err) {
          meter.finish(file);
          onChange();
          controller.error(err);
        }
      },
      cancel(reason) {
        meter.finish(file);
        return reader.cancel(reason);
      },
    });
    const out = new Response(counted, { status: res.status, statusText: res.statusText, headers: res.headers });
    // a Response built in script has no url; Pyodide and the wheel install read it
    Object.defineProperty(out, "url", { value: res.url });
    return out;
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
