/** #218: what a newcomer ran into, from the editor. */
import { expect, test } from "@playwright/test";
import { open, selectPart, settled, shot } from "./helpers";

test("the start window's questions are found by search from the editor, and answer A or B on more than depth", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("search-open").click();
  await page.getByTestId("search-input").fill("which is better");
  await expect(page.getByTestId("search-results").getByRole("option").first()).toContainText("Which is better, A or B?");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("ask-run")).toBeVisible();
  await page.getByTestId("ask-run").click();
  await expect(page.getByTestId("ask-sentence")).toBeVisible({ timeout: 120_000 });
  const numbers = page.getByTestId("ask-numbers");
  await expect(numbers).toContainText("Deeper");
  await expect(numbers).toContainText("Stiffer");
  await expect(numbers).toContainText("Heats less per swing");
  // the material by the name a newcomer knows, as in the editor
  await expect(page.getByTestId("field-ask-material").locator("option:checked")).toHaveText("SiO₂ (silica, glass)");
  await shot(page, "newcomer-compare-desktop-light");
});

test("the particle's Sweep button is beside Radius, and says Sweep", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await selectPart(page, "particle");
  const sweep = page.getByTestId("sweep-particle-radius");
  await expect(sweep).toHaveText("Sweep");
  await expect(page.getByTestId("sweep-particle-diameter")).toHaveCount(0);
  await expect(page.getByTestId("field-particle-material").locator("option:checked")).toHaveText("SiO₂ (silica, glass)");
  await sweep.click();
  await expect(page.getByTestId("drawer")).toHaveAttribute("data-tab", "sweep");
});

test("How sure? says its ranges are fixed and where another range is set", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("tab-spread").click();
  await expect(page.getByTestId("spread-fixed")).toContainText("cannot be changed here");
  await expect(page.getByTestId("spread-fixed")).toContainText('spread={"radius": 0.1}');
});

for (const fonts of ["webfonts", "fallback fonts"]) {
  test(`on a 320 px phone the depth says very deep in words, on one line, with ${fonts}`, async ({ page }) => {
    // the fallback fonts are a little wider: the row has to fit before the webfonts load too
    if (fonts === "fallback fonts") await page.route(/\.woff2?$/, (r) => r.abort());
    await open(page, "preset=tweezer", "phone");
    await page.setViewportSize({ width: 320, height: 760 });
    await settled(page);
    const tag = page.getByTestId("depth-scale");
    await expect(tag).toHaveText("very deep");
    expect((await tag.boundingBox())!.width).toBeGreaterThan(40);
    const row = page.getByTestId("depth");
    expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect((await row.boundingBox())!.height).toBeLessThan(40);
  });
}

test("a phone's top bar has the search button, at every width, over nothing else", async ({ page }) => {
  await open(page, "preset=tweezer", "phone");
  for (let width = 320; width <= 720; width += 10) {
    await page.setViewportSize({ width, height: 760 });
    await expect(page.getByTestId("search-open")).toBeInViewport({ ratio: 1 });
    const ids = ["file-menu", "redo", "search-open", "show-menu", "theme-toggle"];
    const boxes = await Promise.all(ids.map(async (id) => (await page.getByTestId(id).boundingBox())!));
    for (let i = 0; i + 1 < boxes.length; i++) expect(boxes[i].x + boxes[i].width, `${ids[i]} and ${ids[i + 1]} at ${width} px`).toBeLessThanOrEqual(boxes[i + 1].x + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 375, height: 760 });
  await page.getByTestId("search-open").click();
  await expect(page.getByTestId("search-input")).toBeFocused();
});

test.describe("with a touch screen's 38 px buttons", () => {
  test.use({ hasTouch: true, isMobile: true });
  test("the top bar never overlaps, and has the search button from 375 px; below, it is in the File menu", async ({ page }) => {
    await open(page, "preset=tweezer", "narrow");
    for (let width = 320; width <= 720; width += 5) {
      await page.setViewportSize({ width, height: 760 });
      const search = page.getByTestId("search-open");
      if (width >= 375) await expect(search, `at ${width} px`).toBeInViewport({ ratio: 1 });
      else await expect(search, `at ${width} px`).toBeHidden();
      const boxes = await page.locator("header").getByRole("button").evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => ({ name: e.getAttribute("aria-label") ?? e.textContent, left: e.getBoundingClientRect().left, right: e.getBoundingClientRect().right })),
      );
      for (let i = 1; i < boxes.length; i++) expect(boxes[i].left, `${boxes[i].name} at ${width} px`).toBeGreaterThanOrEqual(boxes[i - 1].right - 0.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await page.setViewportSize({ width: 320, height: 760 });
    await page.getByTestId("file-menu").click();
    await page.getByTestId("open-search").click();
    await expect(page.getByTestId("search-input")).toBeFocused();
  });
});

test("on a phone the environment is a button beside Add field, not a chip out of sight", async ({ page }) => {
  for (const view of ["phone", "narrow"] as const) {
    await open(page, "preset=tweezer", view);
    await settled(page);
    const env = page.getByTestId("environment-button");
    await expect(env).toBeInViewport({ ratio: 1 });
    await expect(env).toHaveAccessibleName("Environment");
    await expect(page.getByTestId("parts").locator('[data-part="environment"]')).toHaveCount(0);
    await env.click();
    await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "environment");
    // with a part open, Add field steps aside; the environment stays one tap away
    await expect(env).toBeInViewport({ ratio: 1 });
    await expect(env).toHaveAttribute("aria-pressed", "true");
  }
});
