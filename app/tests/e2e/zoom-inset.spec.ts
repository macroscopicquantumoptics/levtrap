/** #226: Play in the To scale drawing shows an inset that zooms on the moving particle. */
import { expect, test } from "@playwright/test";
import { open, settled, shot } from "./helpers";

test("Play to scale shows a magnified inset of the particle, asks nothing more of the engine, and Pause hides it", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("scale-true").click();
  await expect(page.getByTestId("zoom-inset")).toHaveCount(0);

  // no solve: the motion is drawn from the result already on screen
  let solves = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api")) solves += 1;
  });
  await page.getByTestId("play-motion").click();
  const inset = page.getByTestId("zoom-inset");
  await expect(inset).toBeVisible();
  const gain = Number(await inset.getAttribute("data-magnification"));
  expect(gain).toBeGreaterThan(1);
  await expect(inset).toContainText(`×${gain}`);
  // the particle moves in it
  const dot = page.getByTestId("zoom-particle");
  const first = await dot.getAttribute("cx");
  await expect.poll(async () => (await dot.getAttribute("cx")) !== first, { timeout: 5_000 }).toBe(true);
  await expect(inset.locator("polyline")).not.toHaveAttribute("points", "");
  await shot(page, "zoom-inset-desktop-light");
  expect(solves).toBe(0);

  await page.getByTestId("play-motion").click();
  await expect(inset).toHaveCount(0);
});

test("in Sketch the particle is enlarged already: Play shows no inset", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await page.getByTestId("play-motion").click();
  await expect(page.getByTestId("play-motion")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("zoom-inset")).toHaveCount(0);
  // switching to scale while it plays brings the inset
  await page.getByTestId("scale-true").click();
  await expect(page.getByTestId("zoom-inset")).toBeVisible();
});
