/**
 * #119: small fixes before the public release, found as a first-time
 * visitor, a scientist checking their trap and on a phone. Radius or
 * diameter, a big sphere in the scene, the picker's badges, subscripts,
 * digits, a log axis's unit, the picker's pictures, and ⌘ on a Mac.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { open, openTab, partAt, partButton, selectPart, setField, settled, shot, type Scheme, type View } from "./helpers";
import { PRESETS } from "../../src/screen/presets.ts";

/** px per metre of the scene as drawn, and the scene's size. */
async function sceneScale(page: Page) {
  return page.evaluate(() => {
    const scene = document.querySelector('[data-testid="scene"]')!;
    const label = scene.querySelector('[data-testid="scale-bar"]')!;
    const box = scene.getBoundingClientRect();
    return { pxPerMetre: Number(label.getAttribute("data-px-per-metre")), width: box.width, height: box.height };
  });
}

test("1: the particle's label says r for the radius, and the diameter sits under the radius", async ({ page }) => {
  await open(page, "preset=tweezer");
  await expect(partButton(page, "particle")).toContainText("SiO₂ · r 100 nm");
  await selectPart(page, "particle");
  // in view without opening Advanced, linked to the radius: "200 nm spheres" are typed here
  const diameter = page.getByTestId("field-particle-diameter");
  await expect(diameter).toBeVisible();
  await expect(page.getByTestId("advanced")).not.toHaveAttribute("open", "");
  await expect(diameter).toHaveValue("200");
  await setField(page, "particle-diameter", "300 nm");
  await expect(page.getByTestId("field-particle-radius")).toHaveValue("150");
  await expect(partButton(page, "particle")).toContainText("r 150 nm");
  await shot(page, "fixes-diameter-desktop-light");
});

test("2: a 2 µm sphere shows whole, and Fit takes it in after a zoom", async ({ page }) => {
  await open(page, "preset=tweezer");
  const small = await sceneScale(page);
  await selectPart(page, "particle");
  await setField(page, "particle-radius", "2 µm");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  // the view zooms out by itself, from the setup (the solve of so big a sphere takes a while): its diameter is at
  // most a third of the drawing
  await expect.poll(async () => (await sceneScale(page)).pxPerMetre, { timeout: 30_000 }).toBeLessThan(small.pxPerMetre / 3);
  const fitted = await sceneScale(page);
  expect(2 * 2e-6 * fitted.pxPerMetre).toBeLessThanOrEqual(Math.min(fitted.width, fitted.height) / 3 + 1);
  await shot(page, "fixes-big-sphere-desktop-light");
  // zoom in on it, then Fit: the whole sphere again
  const at = await partAt(page, "particle");
  await page.mouse.move(at.x, at.y);
  for (let k = 0; k < 6; k += 1) await page.mouse.wheel(0, -400);
  await expect.poll(async () => (await sceneScale(page)).pxPerMetre, { timeout: 15_000 }).toBeGreaterThan(fitted.pxPerMetre * 2);
  await page.getByTestId("view-fit").click();
  await expect.poll(async () => (await sceneScale(page)).pxPerMetre / fitted.pxPerMetre, { timeout: 15_000 }).toBeCloseTo(1, 2);
});

for (const [view, scheme] of [
  ["desktop", "light"],
  ["desktop", "dark"],
  ["phone", "light"],
] as [View, Scheme][]) {
  test(`3, 7: the picker's cards carry a badge, their pictures drawn at once (${view}, ${scheme})`, async ({ page }) => {
    // each picture as React first puts it in the page: a MutationObserver's callback runs before the browser lays
    // the page out, so before any ResizeObserver could measure a box. A picture that measured before drawing
    // would be an empty box here; drawn at once, it holds its shapes, scaled by its viewBox
    await page.addInitScript(() => {
      const first: { shapes: number; viewBox: boolean; sized: boolean }[] = [];
      const seen = new WeakSet<Element>();
      (window as unknown as { thumbnailsFirst: typeof first }).thumbnailsFirst = first;
      new MutationObserver((records) => {
        for (const r of records) {
          for (const node of r.addedNodes) {
            if (!(node instanceof Element)) continue;
            const found = node.matches("[data-thumbnail]") ? [node] : [...node.querySelectorAll("[data-thumbnail]")];
            for (const t of found) {
              if (seen.has(t)) continue;
              seen.add(t);
              const svgs = [...t.querySelectorAll("svg")];
              first.push({
                // the fewest shapes of its two drawings (one per layout)
                shapes: svgs.length ? Math.min(...svgs.map((svg) => svg.querySelectorAll("path, circle").length)) : 0,
                viewBox: svgs.length > 0 && svgs.every((svg) => svg.hasAttribute("viewBox")),
                sized: svgs.some((svg) => svg.hasAttribute("width") || svg.hasAttribute("height")),
              });
            }
          }
        }
      }).observe(document, { childList: true, subtree: true });
    });
    // a first visit: the picker opens over the tweezer
    await open(page, "", view, scheme);
    const picker = page.getByTestId("presets");
    await expect(picker).toBeVisible();
    const first = await page.evaluate(() => (window as unknown as { thumbnailsFirst: { shapes: number; viewBox: boolean; sized: boolean }[] }).thumbnailsFirst);
    expect(first).toHaveLength(PRESETS.length);
    for (const f of first) {
      expect(f.shapes).toBeGreaterThan(0);
      expect(f.viewBox).toBe(true);
      expect(f.sized).toBe(false);
    }
    // and shown at their card's size, the one drawing that fits it
    const drawn = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="presets"] [data-thumbnail]')].map((t) => {
        const svg = [...t.querySelectorAll("svg")].find((s) => getComputedStyle(s).display !== "none");
        const box = svg?.getBoundingClientRect();
        return { width: box?.width ?? 0, height: box?.height ?? 0 };
      }),
    );
    expect(drawn).toHaveLength(PRESETS.length);
    for (const d of drawn) {
      expect(d.width).toBeGreaterThan(50);
      expect(d.height).toBeGreaterThan(50);
    }
    // OTT and the analytic limits agree on the tweezer's trap type; the two papers that differ are named on hover (#264)
    await expect(page.getByTestId("preset-tweezer-badge")).toHaveText("checked against OTT");
    await expect(page.getByTestId("preset-tweezer-badge")).toHaveAttribute("data-tone", "checked");
    await expect(page.getByTestId("preset-tweezer-badge")).toHaveAttribute("title", /two experiments differ \(Jain et al\. 2016, #61; Zheng et al\. 2020, #70\)/);
    // the ring trap's Mathieu edges are among the analytic limits; the linear trap's comparison is pending, not on its card (#266)
    await expect(page.getByTestId("preset-paul-ring-badge")).toHaveText("checked against theory");
    await expect(page.getByTestId("preset-paul-linear-badge")).toHaveCount(0);
    // the WS2 bottle beam is a verified paper's setup (#108); its variation from both sides says it is one
    await expect(page.getByTestId("preset-ws2-bottle-badge")).toHaveText("from a checked paper");
    await expect(page.getByTestId("preset-ws2-bottle-badge")).toHaveAttribute("data-tone", "checked");
    await expect(page.getByTestId("preset-ws2-bottle-badge")).toHaveAttribute("title", /The setup of Illetschek et al\., arXiv:2607\.09896 \(2026\), whose numbers levtrap reproduces/);
    await expect(page.getByTestId("preset-ws2-bottle-illustrative")).toHaveCount(0);
    await expect(page.getByTestId("preset-ws2-counter-bottle-badge")).toHaveCount(0);
    await expect(picker).not.toContainText("pending");
    await expect(picker).not.toContainText("not from a paper yet");
    await expect(picker).not.toContainText("Papers waiting");
    await shot(page, `fixes-picker-${view}-${scheme}`);
  });
}

test("3: Help → Validation keeps the details the cards gave up", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("help").click();
  const checks = page.getByTestId("help-checks");
  await checks.locator("summary").click();
  const tweezer = page.getByTestId("help-checks-tweezer");
  await expect(tweezer).toContainText("checked against OTT");
  // the OTT benchmark says it is another sphere; the papers that differ are named with their issues
  await expect(tweezer).toContainText("OTT v1's own test");
  await expect(tweezer).toContainText("That test is not this preset: its sphere is polystyrene, 1.2 µm in radius, in water");
  await expect(tweezer).toContainText("(issue #61)");
  await expect(tweezer).toContainText("(issue #70)");
  await expect(page.getByTestId("help-checks-ws2-bottle")).toContainText("P. Illetschek et al., arXiv:2607.09896 (2026).");
  await expect(page.getByTestId("help-checks-ws2-counter-bottle")).toContainText("A variation of the setup of Illetschek et al., arXiv:2607.09896 (2026)");
  await expect(page.getByTestId("help-checks-paul-ring")).toContainText("checked against theory");
  // a comparison still pending stays in Help, though the card no longer shows it (#266)
  await expect(page.getByTestId("help-checks-paul-linear")).toContainText("paper comparison pending");
  await expect(page.getByTestId("help-checks-ws2-counter-bottle")).toContainText("after a checked paper");
  await expect(checks.getByRole("link", { name: "How levtrap is checked" })).toBeVisible();
  await shot(page, "fixes-help-validation-desktop-light");
});

test("4: k_BT, f_x, T_eff and γ_fb/2π are set with subscripts", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  // the depth's explanation
  await page.getByTestId("depth").click();
  const value = page.getByTestId("explain-value");
  await expect(value).toHaveText("386 kBT");
  await expect(value.locator("sub")).toHaveText("B");
  await page.keyboard.press("Escape");
  // Design's targets
  await openTab(page, "design");
  await expect(page.getByTestId("design").locator('label[for="field-design-x"] sub')).toHaveText("x");
  await expect(page.getByTestId("design").locator('label[for="field-design-depth"] sub')).toHaveText("B");
  // nothing in a tab is written with an underscore: each checked while it is open (a tab is in the page only then)
  await expect(page.getByTestId("design")).not.toContainText("_");
  // the unit menus' names are plain text, not the fields' ids
  await expect(page.getByTestId("unit-design-x")).toHaveAttribute("aria-label", "Unit of fx");
  // the Potential's title and its axis, in the SVG
  await page.getByTestId("tab-potential").click();
  const potential = page.getByTestId("plot-potential");
  await expect(potential.locator("figcaption sub").first()).toHaveText("B");
  await expect(potential.locator("svg text tspan", { hasText: /^B$/ }).first()).toBeAttached();
  await expect(potential).not.toContainText("_");
  // the Spectrum's title, its markers and its feedback field
  await openTab(page, "spectrum");
  const spectrum = page.getByTestId("plot-spectrum");
  // the title's (its feedback field's comes after)
  await expect(spectrum.locator("figcaption sub").nth(0)).toHaveText("B");
  await expect(spectrum.locator("figcaption sub").nth(1)).toHaveText("eff");
  await expect(page.getByTestId("plot-spectrum-marker").first().locator("tspan", { hasText: /^eff$/ })).toBeAttached();
  await expect(page.locator('label[for="field-spectrum-feedback"] sub')).toHaveText("fb");
  await expect(page.getByTestId("unit-spectrum-feedback")).toHaveAttribute("aria-label", "Unit of Feedback damping γfb/2π");
  await shot(page, "fixes-notation-spectrum-desktop-light");
  await expect(spectrum).not.toContainText("_");
  // the Sweep's menu cannot set a subscript: it says Depth, and the plot's axis gives the unit
  await page.getByTestId("tab-sweep").click();
  await expect(page.getByTestId("field-sweep-output").locator('option[value="depth"]')).toHaveText("Depth");
});

test("5: worked-out values show four figures; typed ones keep theirs", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await selectPart(page, "lens:0");
  await expect(page.getByTestId("field-lens0-waist")).toHaveValue("0.254");
  await selectPart(page, "particle");
  await page.getByTestId("advanced").locator("summary").click();
  await expect(page.getByTestId("field-particle-mass")).toHaveValue("9.215");
  // the material's index, read from its data: 1.44963 in four figures
  await expect(page.getByTestId("field-particle-n")).toHaveValue("1.45");
  await openTab(page, "design");
  // the trap's own 227.4997 kHz and 386.25 k_BT, in four figures
  await expect(page.getByTestId("field-design-x")).toHaveValue("227.5");
  await expect(page.getByTestId("field-design-depth")).toHaveValue("386.3");
  // a typed target is kept as typed
  await setField(page, "design-x", "321.733 kHz");
  await expect(page.getByTestId("field-design-x")).toHaveValue("321.733");
  await shot(page, "fixes-digits-desktop-light");
});

test("6: a radius swept on a log axis is titled in the unit of its ticks", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-param").selectOption("particle-radius");
  // the depth, in k_BT: the menu cannot say so, the title, the axis and the CSV do
  await page.getByTestId("field-sweep-output").selectOption("depth");
  // the default range, 10 nm to 1 µm, in log
  await expect(page.getByTestId("sweep-log")).toBeChecked();
  const count = page.getByTestId("field-sweep-count");
  await count.fill("3");
  await count.press("Enter");
  await page.getByTestId("sweep-run").click();
  await expect(page.getByTestId("sweep-progress")).toContainText("3 solves", { timeout: 200_000 });
  const svg = page.getByTestId("plot-sweep-chart").locator("svg");
  await expect(svg.locator("text", { hasText: "Particle · radius" })).toHaveText("Particle · radius (nm)");
  const ticks = await svg.locator("text").allTextContents();
  expect(ticks).toEqual(expect.arrayContaining(["10", "100", "1000"]));
  expect(ticks.some((t) => /nm$/.test(t) && t !== "Particle · radius (nm)")).toBe(false);
  await expect(page.getByTestId("plot-sweep").locator("figcaption")).toContainText("Depth in kBT against Particle · radius");
  await expect(page.getByTestId("plot-sweep").locator("figcaption sub")).toHaveText("B");
  await page.getByTestId("plot-sweep-export").click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("plot-sweep-csv").click()]);
  const csv = readFileSync((await file.path())!, "utf8").split("\n");
  expect(csv[1]).toBe("series,Particle · radius [m],Depth [k_BT]");
  await shot(page, "fixes-sweep-axis-desktop-light");
});

test.describe("8: on a Mac", () => {
  test.use({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36" });
  test("Help and the undo buttons say ⌘", async ({ page }) => {
    await open(page, "preset=tweezer");
    await expect(page.getByTestId("undo")).toHaveAttribute("title", "Undo (⌘ Z)");
    await expect(page.getByTestId("redo")).toHaveAttribute("title", "Redo (⌘ Shift Z)");
    await page.getByTestId("help").click();
    await expect(page.getByTestId("help-keys")).toHaveText("⌘ Z undoes · ⌘ Shift Z redoes · Esc deselects");
    await shot(page, "fixes-help-mac-desktop-light");
  });
});

test("8: elsewhere, Help says Ctrl", async ({ page }) => {
  await open(page, "preset=tweezer");
  await expect(page.getByTestId("undo")).toHaveAttribute("title", "Undo (Ctrl Z)");
  await page.getByTestId("help").click();
  await expect(page.getByTestId("help-keys")).toHaveText("Ctrl Z undoes · Ctrl Shift Z redoes · Esc deselects");
});
