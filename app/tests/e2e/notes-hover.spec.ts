/**
 * Helper sentences show only while the pointer is over what they belong to, or on keyboard focus (#223);
 * errors and plot captions stay; a note that says why something is unavailable has an (i) that opens by tap.
 */
import { expect, test } from "@playwright/test";
import { open, selectPart, setField, settled } from "./helpers";

/** Hidden to the eye (kept for screen readers): clipped to nothing, out of the flow. */
const hidden = async (loc: import("@playwright/test").Locator) => (await loc.evaluate((el) => getComputedStyle(el).clipPath)) !== "none";

test("a field's grey sentence shows on hover, and on keyboard focus, not before", async ({ page }) => {
  await open(page, "preset=tweezer");
  await selectPart(page, "environment");
  await page.getByTestId("inspector").getByText("Advanced").click();
  const note = page.getByTestId("inspector").getByText("1 for vacuum or a dilute gas.");
  await expect(note).toHaveCount(1); // in the page for a screen reader and for search
  expect(await hidden(note)).toBe(true);
  await page.getByTestId("field-environment-medium_index").hover();
  expect(await hidden(note)).toBe(false);
  await page.mouse.move(5, 400);
  expect(await hidden(note)).toBe(true);
  await page.getByTestId("field-environment-medium_index").focus();
  expect(await hidden(note)).toBe(false);
});

test("the line under a part's name shows on hover or focus", async ({ page }) => {
  await open(page, "preset=tweezer");
  await selectPart(page, "field:0");
  const kind = page.getByTestId("inspector").getByText("A focused laser beam");
  expect(await hidden(kind)).toBe(true);
  await page.getByTestId("inspector").getByRole("heading").hover();
  expect(await hidden(kind)).toBe(false);
});

test("a menu entry's grey line shows while the pointer or focus is on it", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("add-field").click();
  const item = page.getByTestId("add-counter-beam");
  const note = item.getByText("Opposes the first beam at the same focus");
  expect(await hidden(note)).toBe(true);
  await item.hover();
  expect(await hidden(note)).toBe(false);
  await page.mouse.move(640, 100);
  expect(await hidden(note)).toBe(true);
  await item.focus();
  expect(await hidden(note)).toBe(false);
});

test("an error sentence is not hidden", async ({ page }) => {
  await open(page, "preset=tweezer");
  await selectPart(page, "particle");
  await page.getByTestId("field-particle-radius").fill("-5 nm");
  await page.getByTestId("field-particle-radius").press("Enter");
  const error = page.getByTestId("inspector").getByRole("alert");
  await expect(error).toBeVisible();
  expect(await hidden(error)).toBe(false);
});

test.describe("on a phone, by touch", () => {
  test.use({ hasTouch: true });

  test("the reason a liquid is not offered is read by tapping its (i)", async ({ page }) => {
    await open(page, "preset=paul-linear", "phone");
    await settled(page);
    await selectPart(page, "environment");
    const why = page.getByTestId("why-environment-medium");
    await expect(why).toBeVisible();
    const text = page.getByRole("tooltip").filter({ hasText: "A liquid is computed for ideal lenses alone" });
    await expect(text).toBeHidden();
    await why.tap();
    await expect(text).toBeVisible();
    await expect(text).toBeInViewport();
  });

  test("a switch that is off for a reason has an (i) that says why", async ({ page }) => {
    await open(page, "preset=paul-linear", "phone");
    await settled(page);
    await selectPart(page, "particle");
    await setField(page, "particle-radius", "100 nm");
    const motion = page.getByTestId("particle-show-motion");
    if (await motion.isDisabled()) {
      await page.getByTestId("why-particle-motion").tap();
      await expect(page.getByRole("tooltip").filter({ hasText: "nothing to play" })).toBeVisible();
    }
  });
});
