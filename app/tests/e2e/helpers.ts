import { existsSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { LOCAL_API } from "./ports";

/** The page with the local Python engine behind it (scripts/devserver.py). */
export const local = (query = "") => `./?backend=local&api=${encodeURIComponent(LOCAL_API)}${query ? `&${query}` : ""}`;

export const VIEWS = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 375, height: 760 },
  /** the narrowest phones (#103) */
  narrow: { width: 320, height: 760 },
  /** a small desktop window, where Heating's labels used to overlap (#109) */
  small: { width: 600, height: 800 },
} as const;

export type View = keyof typeof VIEWS;
export type Scheme = "light" | "dark";

/**
 * Open the page. A test should start at its size (the config's default is
 * the desktop one; `test.use({ viewport })` for another): resizing a page
 * just before a screenshot races with the browser's compositor.
 */
export async function open(page: Page, query: string, view: View = "desktop", scheme: Scheme = "light") {
  const size = VIEWS[view];
  const now = page.viewportSize();
  if (!now || now.width !== size.width || now.height !== size.height) await page.setViewportSize(size);
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await page.goto(local(query));
  await expect(page.getByTestId("screen")).toBeVisible();
  await sceneDrawn(page);
}

/** Wait for the scene: the 3D one has loaded and drawn (or the flat one stands in for good). */
export async function sceneDrawn(page: Page) {
  await expect(page.getByTestId("scene")).toHaveAttribute("data-renderer", /^(webgl|svg)$/, { timeout: 30_000 });
}

/** Where a part is drawn, in page px: the 3D scene lists every part's screen position. */
export async function partAt(page: Page, id: string): Promise<{ x: number; y: number }> {
  const li = page.getByTestId("scene-anchors").locator(`li[data-part="${id}"]`);
  const box = (await page.getByTestId("scene").boundingBox())!;
  return { x: box.x + Number(await li.getAttribute("data-x")), y: box.y + Number(await li.getAttribute("data-y")) };
}

/** Click a part where it is drawn (not on its label), once the camera has settled. */
export async function clickInScene(page: Page, id: string) {
  await expect(drawnPart(page, id)).toHaveCount(1);
  // the anchors follow the camera: wait until two reads a few frames apart agree
  let at = await partAt(page, id);
  await expect
    .poll(async () => {
      await rendered(page);
      const now = await partAt(page, id);
      const still = Math.hypot(now.x - at.x, now.y - at.y) < 0.5;
      at = now;
      return still;
    })
    .toBe(true);
  await page.mouse.click(at.x, at.y);
}

/** The parts drawn in the scene. */
export const drawnPart = (page: Page, id: string) => page.getByTestId("scene-anchors").locator(`li[data-part="${id}"]`);

/**
 * Select a part the way a user would: on a wide screen by clicking it in the
 * drawing (the labels are off by default, #222), or its label when they are
 * on; the environment, which is not drawn, by its button. On a narrow screen,
 * its chip under the results.
 */
export async function selectPart(page: Page, id: string) {
  const label = page.getByTestId("scene").locator(`button[data-part="${id}"]`);
  const chip = page.getByTestId("parts").locator(`button[data-part="${id}"]`);
  const environment = page.getByTestId("environment-button");
  if (await label.or(chip).count()) await label.or(chip).first().click();
  else if (id === "environment" && (await environment.count())) await environment.click();
  else {
    await clickInScene(page, id);
    // beams on one axis are drawn on top of each other: the click cannot tell them apart, a label can
    const inspector = page.getByTestId("inspector");
    await expect(inspector).toHaveCount(1, { timeout: 5_000 }).catch(() => {});
    if (!(await inspector.count()) || (await inspector.getAttribute("data-part")) !== id) {
      await showLabels(page);
      await label.click();
      await hideLabels(page);
    }
  }
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", id);
}

/**
 * A part's label (with Show → Labels on, #222: they are off by default) in the drawing on a wide screen,
 * the chip under the results on a narrow one.
 */
export function partButton(page: Page, id: string) {
  return page.locator(`[data-testid="scene"] button[data-part="${id}"], [data-testid="parts"] button[data-part="${id}"]`).first();
}

/** Show → Labels off again. */
async function hideLabels(page: Page) {
  await page.getByTestId("show-menu").click();
  await page.getByTestId("show-labels").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("scene").locator("button[data-part]")).toHaveCount(0);
}

/** Show → Labels: name every part in the drawing (off by default since #222). */
export async function showLabels(page: Page) {
  await page.getByTestId("show-menu").click();
  await expect(page.getByTestId("show-labels")).toHaveAttribute("aria-checked", "false");
  await page.getByTestId("show-labels").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("scene").locator("button[data-part]").first()).toBeVisible();
}

/** Screenshots go to the (untracked) test output; `npm run shots` copies them to design/ for review. */
export const SHOTS = process.env.SCREENSHOT_DIR ?? "test-results/screenshots";

/**
 * A screenshot for the design review. The browser can only copy a frame it
 * has painted, so wait for the fonts and then for two frames of the page as
 * it is now; asking earlier fails now and then with "Unable to capture
 * screenshot".
 */
export async function shot(page: Page, name: string) {
  await sceneDrawn(page);
  await page.evaluate(() => document.fonts.ready);
  await rendered(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/**
 * Wait until the page has drawn a frame. Right after setViewportSize Chromium
 * still answers layout queries with the old width's media queries (a strip of
 * 32 px tiles at 540 px), until the next frame applies them.
 */
export async function rendered(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

/** Type into a field and apply it with Enter. */
export async function setField(page: Page, id: string, text: string) {
  const field = page.getByTestId(`field-${id}`);
  await field.fill(text);
  await field.press("Enter");
}

/** The three frequencies as shown, e.g. ["227 kHz", "285 kHz", "96.8 kHz"]. */
export async function frequencies(page: Page): Promise<string[]> {
  const out: string[] = [];
  for (const axis of ["x", "y", "z"]) {
    const text = (await page.getByTestId(`freq-${axis}`).innerText()).replace(/\s+/g, " ");
    out.push(text.replace(/^f ?[xyz] /, ""));
  }
  return out;
}

/**
 * Pin to compare, Unpin, More numbers or Fewer numbers: from the results strip's menu, the "⋯" in
 * its title row (#220). `id` is the item's test id: "pin", "unpin" or "more".
 */
export async function fromStripMenu(page: Page, id: "pin" | "unpin" | "more") {
  await page.getByTestId("strip-menu").click();
  await page.getByRole("menu").getByTestId(id).click();
}

/** Wait until the strip shows the answer to the current setup. */
export async function settled(page: Page) {
  await expect(page.getByTestId("results")).toHaveAttribute("aria-busy", "false", { timeout: 60_000 });
}

/** No sideways scroll: the page is exactly as wide as the window. */
export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface ExpectedBuild {
  /** what Help, the report and a plot's CSV name: "levtrap 0.1.0+c48e3c4" */
  label: RegExp;
  /** the build string alone, as a results JSON's `levtrap` holds it ("" for none) */
  version: RegExp;
  /** the commit "Copy as Python" installs */
  commit: RegExp;
  /** the staged wheel's manifest, when the page was built with one (the Pages run in CI) */
  manifest: { version: string; commit: string } | null;
}

/**
 * The build the page must name (#111, src/lib/version.ts). Built with a
 * staged wheel: exactly the version and commit in its manifest, which the
 * worker loads too. Built in a git checkout (CI's are): a build string with
 * its commit. Only a copy without git may be a development build.
 */
export async function expectedBuild(page: Page): Promise<ExpectedBuild> {
  const res = await page.request.get("wheels/manifest.json");
  const m = res.ok() ? ((await res.json()) as { version?: string; commit?: string }) : {};
  if (m.version) {
    const manifest = { version: m.version, commit: m.commit ?? "" };
    // CI stages the wheel from its git checkout: the commit is known
    if (process.env.CI) expect(manifest.commit).toMatch(/^[0-9a-f]{40}$/);
    return {
      label: new RegExp(`levtrap ${escape(manifest.version)}(?![\\w.+])`),
      version: new RegExp(`^${escape(manifest.version)}$`),
      commit: new RegExp(`@${manifest.commit || "main"}"`),
      manifest,
    };
  }
  if (process.env.CI || existsSync("../.git")) {
    return { label: /levtrap \d+\.\d+\.\d+\+[0-9a-f]{7}(\.dirty)?(?![\w.+])/, version: /^\d+\.\d+\.\d+\+[0-9a-f]{7}(\.dirty)?$/, commit: /@[0-9a-f]{40}"/, manifest: null };
  }
  return {
    label: /levtrap (\d+\.\d+\.\d+\+[0-9a-f]{7}(\.dirty)?|\d+\.\d+\.\d+, development build \(no commit\))|levtrap, development build \(no version\)/,
    version: /^(\d+\.\d+\.\d+(\+[0-9a-f]{7}(\.dirty)?)?)?$/,
    commit: /@([0-9a-f]{40}|main)"/,
    manifest: null,
  };
}

/** Look from Along or Side: both are in the Show menu (#219); the menu may already be open. */
export async function lookFrom(page: Page, name: "along" | "side") {
  const item = page.getByTestId(`view-${name}`);
  if (!(await item.isVisible())) await page.getByTestId("show-menu").click();
  await item.click();
}

/** Each plot's name in Search (src/screen/search.ts), enough to find it. */
const PLOT_SEARCH: Record<string, string> = {
  forces: "Forces plot",
  potential: "Potential plot",
  sweep: "Sweep",
  spread: "How sure",
  design: "Design plot",
  radiation: "Radiation pattern",
  heating: "Heating plot",
  temperature: "Particle temperature plot",
  spectrum: "Spectrum",
  wavefront: "Wavefront",
  stability: "Stability diagram",
};

/**
 * Open a plot the way a user would (#221): its tab in the plots row, or from
 * More when it is one of the others. A plot that cannot compute for the setup
 * is in neither; it opens from Search, to say why. A tab already open is in
 * the row, and a click on it closes it, as before.
 */
export async function openPlot(page: Page, id: string) {
  const tab = page.getByTestId(`tab-${id}`);
  if ((await tab.count()) === 0) {
    const more = page.getByTestId("tab-more");
    if ((await more.count()) > 0) {
      await more.click();
      await expect(page.getByRole("menu", { name: "More plots" })).toBeVisible();
    }
    if ((await tab.count()) === 0) {
      if ((await more.count()) > 0) await page.keyboard.press("Escape");
      await page.keyboard.press("Control+k");
      await page.getByTestId("search-input").fill(PLOT_SEARCH[id]);
      await page.getByTestId(`search-result-plot:${id}`).click();
      await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", id);
      return;
    }
  }
  await tab.click();
}
