/**
 * A linear Paul trap's radial geometry factor from its rods (levtrap.fields.rods):
 * the Advanced settings take the rods' radius, the engine works out η from it,
 * and Mathieu q shows η with where it came from.
 */
import { expect, test, type Page } from "@playwright/test";
import { open, selectPart, setField, settled, shot, fromStripMenu } from "./helpers";

/** The Paul trap's settings with Advanced open, from whatever is selected now. */
async function paulAdvanced(page: Page) {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await selectPart(page, "field:0");
  const advanced = page.getByTestId("advanced");
  if ((await advanced.getAttribute("open")) === null) await advanced.locator("summary").click();
}

test("rods of 0.3 r0 give η = 0.858, and q shrinks by it", async ({ page }) => {
  await open(page, "preset=paul-linear");
  await paulAdvanced(page);
  // a number, 1, to start with
  await expect(page.getByTestId("field-paul0-radial-from")).toHaveValue("input");
  await expect(page.getByTestId("field-paul0-factor-radial")).toHaveValue("1");
  await page.getByTestId("field-paul0-radial-from").selectOption("rods");
  // the rods the drawing shows: 0.3 r0 of a 1 mm r0
  await expect(page.getByTestId("field-paul0-rod_radius")).toHaveValue("0.3");
  await expect(page.getByTestId("field-paul0-factor-radial")).toHaveCount(0);
  await settled(page);
  await fromStripMenu(page, "more");
  await page.getByTestId("more-mathieu-q").click();
  const explain = page.getByTestId("explain");
  await expect(explain).toContainText("0.272");
  await expect(explain).toContainText("0.8581");
  await expect(explain).toContainText("worked out from the rods (radius 300 µm, 0.3 r₀)");
  await shot(page, "paul-rods-explain");

  // too large is refused in the field, before the engine
  await paulAdvanced(page);
  await setField(page, "paul0-rod_radius", "2.5 mm");
  await expect(page.getByText("At most 2 r₀: larger rods all but touch.")).toBeVisible();

  // back to a number: the factor as entered
  await page.keyboard.press("Escape");
  await page.getByTestId("field-paul0-radial-from").selectOption("input");
  await settled(page);
  await page.getByTestId("more-mathieu-q").click();
  await expect(page.getByTestId("explain")).toContainText("0.317");
  await expect(page.getByTestId("explain")).toContainText("radial geometry factor, as entered");
});

test("the sketch draws the rods thin and says so; to scale they are as wide as hyperbolic electrodes", async ({ page }) => {
  await open(page, "preset=paul-linear");
  // Sketch | To scale (#206): the Sketch button's title says what the sketch changes
  const sketch = page.getByTestId("scale-sketch");
  const toScale = page.getByTestId("scale-true");
  await expect(sketch).toHaveAttribute("aria-pressed", "true");
  await expect(sketch).toHaveAttribute("title", /the rods are drawn thin/);
  await shot(page, "paul-rods-sketch");
  await toScale.click();
  await expect(toScale).toHaveAttribute("aria-pressed", "true");
  await shot(page, "paul-rods-to-scale");
  await sketch.click();

  // rods of a given size are drawn at that size: nothing about them is off scale
  await paulAdvanced(page);
  await page.getByTestId("field-paul0-radial-from").selectOption("rods");
  await settled(page);
  await expect(sketch).not.toHaveAttribute("title", /the rods are drawn thin/);
});
