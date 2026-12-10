/**
 * The file menu's actions: open and save a setup file, copy a share link or
 * the Python that computes the setup, export the results and the scene, and
 * report a problem with the setup attached (#111).
 */
import type { Result, Setup } from "../../engine/types.ts";
import { PAGE_BUILD, reportUrl, type Provenance } from "../../lib/version.ts";
import { download } from "./download.ts";
import { resultsCsv, resultsJson } from "./results.ts";
import { headline, readSetupText, setupFileText, shareUrl, type LinkStamp } from "./setupText.ts";

/**
 * A sentence over the screen: a confirmation goes by itself, a problem waits
 * to be dismissed. "info" is neither (#74): the share link shown because the
 * clipboard refused it, in a field to copy from, waiting until dismissed.
 */
export interface Notice {
  tone: "ok" | "info" | "bad";
  text: string;
  testId: string;
  /** the share link, shown in a read-only field with a Copy button (tone "info") */
  link?: string;
}

export interface FileActions {
  open(text: string, fileName: string): void;
  save(): void;
  share(): Promise<void>;
  python(): void;
  /** null when there are no results to export */
  exportCsv: (() => void) | null;
  exportJson: (() => void) | null;
  exportPng(): Promise<void>;
  /** A new GitHub issue with the setup's share link and the build in its body (#111). */
  reportUrl(): string;
  /** Opens reportUrl() in a new tab. */
  report(): void;
}

interface Context {
  setup: Setup;
  name: string;
  result: Result | null;
  /** where `result` came from (lib/version.ts); null with no result */
  from: Provenance | null;
  /** the engine, in words, for a report: "in the browser (Pyodide 0.29.5)" */
  engine?: string;
  open(setup: Setup): void;
  say(notice: Notice): void;
  showPython(): void;
}

/** A file name from the setup's name: "optical-tweezer-edited". */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "setup";

export function fileActions({ setup, name, result, from, engine, open, say, showPython }: Context): FileActions {
  const base = `levtrap-${slug(name)}`;
  // the link remembers the build and the numbers on screen, so a later build can say when its own differ (#161)
  const stamp: LinkStamp = { made: PAGE_BUILD.version, check: result ? headline(result) : null };
  const report = () => reportUrl({ shareLink: shareUrl(setup, window.location.href, stamp), name, engine });
  return {
    open(text, fileName) {
      const opened = readSetupText(text);
      if (opened.ok) {
        open(opened.setup);
        say({ tone: "ok", text: `Opened ${fileName}.`, testId: "file-opened" });
      } else {
        say({ tone: "bad", text: `${fileName} could not be opened: ${opened.reason}.`, testId: "file-refused" });
      }
    },
    save() {
      download(`${base}.json`, new Blob([setupFileText(setup)], { type: "application/json" }));
    },
    async share() {
      const url = shareUrl(setup, window.location.href, stamp);
      try {
        await navigator.clipboard.writeText(url);
        say({ tone: "ok", text: "A link to this setup is on the clipboard. It holds the whole setup; nothing is sent anywhere.", testId: "link-copied" });
      } catch {
        // not an error: the link is shown to copy by hand, in a field rather than a sentence it would widen (#74)
        say({ tone: "info", text: "The clipboard is not available here.", testId: "link-shown", link: url });
      }
    },
    python: showPython,
    exportCsv: result && from ? () => download(`${base}-results.csv`, new Blob([resultsCsv(result, from, setup)], { type: "text/csv" })) : null,
    exportJson: result && from ? () => download(`${base}-results.json`, new Blob([resultsJson(setup, result, from)], { type: "application/json" })) : null,
    reportUrl: report,
    report() {
      window.open(report(), "_blank", "noopener,noreferrer");
    },
    async exportPng() {
      const scene = document.querySelector<HTMLElement>('[data-testid="scene"]');
      const gl = scene?.querySelector("canvas");
      if (!scene || !gl) {
        say({ tone: "bad", text: "The scene can be saved as an image only when it is drawn in 3D.", testId: "png-refused" });
        return;
      }
      // the drawing on the scene's own background (the canvas is transparent)
      const out = document.createElement("canvas");
      out.width = gl.width;
      out.height = gl.height;
      const ctx = out.getContext("2d")!;
      ctx.fillStyle = getComputedStyle(scene).backgroundColor;
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(gl, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/png"));
      if (blob) download(`${base}-scene.png`, blob);
    },
  };
}
