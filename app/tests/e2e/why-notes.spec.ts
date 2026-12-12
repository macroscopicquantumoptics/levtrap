/** #223: notes on hover or keyboard focus; a greyed-out control says why behind an (i) a tap opens. */
import { expect, test, type Page } from "@playwright/test";
import { open, selectPart, setField, settled } from "./helpers";

/** Tap the (i) and read the sentence; a second tap closes it. */
async function tapWhy(page: Page, testId: string, says: RegExp, noteId = `${testId}-note`) {
  const note = page.getByTestId(noteId);
  await expect(note).toBeHidden();
  await page.getByTestId(testId).tap();
  await expect(note).toBeVisible();
  await expect(note).toHaveText(says);
  await expect(page.getByTestId(testId)).toHaveAttribute("aria-expanded", "true");
  await page.getByTestId(testId).tap();
  await expect(note).toBeHidden();
}

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test("every greyed-out control's (i) opens its sentence by a tap", async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, "preset=tweezer", "phone");
    await settled(page);

    // the particle: n, k and density follow the material
    await selectPart(page, "particle");
    await page.getByTestId("inspector").getByTestId("advanced").locator("summary").tap();
    for (const f of ["n", "k", "density"]) {
      await expect(page.getByTestId(`field-particle-${f}`)).toBeDisabled();
      await tapWhy(page, `field-particle-${f}-why`, /follow the material\. Choose Custom to type them\./);
    }

    // an aligned asphere: nothing to compare it with
    await selectPart(page, "lens:0");
    await page.getByTestId("field-lens0-kind").selectOption("asphere");
    await settled(page);
    await expect(page.getByTestId("lens0-compare")).toBeDisabled();
    await tapWhy(page, "lens0-compare-why", /The lens is aligned, with no tilt or decentre/);

    // a lens too weak to hold the particle: no stable trap, no motion
    await page.getByTestId("field-lens0-kind").selectOption("lens");
    await setField(page, "lens0-NA", "0.1");
    await settled(page);
    // on a phone the open settings cover the parts: close them first
    await page.getByRole("button", { name: "Close settings" }).tap();
    await selectPart(page, "particle");
    await expect(page.getByTestId("particle-show-motion")).toBeDisabled();
    await tapWhy(page, "particle-show-motion-why", /no stable trap here, so there is no motion to play/);
  });

  test("a Paul trap's medium and a dark pair's Darken say why by a tap", async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, "preset=paul-linear", "phone");
    await settled(page);
    await selectPart(page, "environment");
    await tapWhy(page, "field-environment-medium-why", /A liquid is computed for ideal lenses alone/);

    await open(page, "preset=ws2-bottle", "phone");
    await settled(page);
    await selectPart(page, "field:1");
    await page.getByTestId("beam1-darken").tap();
    await settled(page);
    await expect(page.getByTestId("beam1-darken")).toBeDisabled();
    await tapWhy(page, "beam1-darken-why", /The focus is dark/, "beam1-darken-note");
  });
});

test("on a desktop, a field's note shows on hover and on keyboard focus, and is hidden otherwise", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page, "preset=tweezer");
  await settled(page);
  await selectPart(page, "lens:0");
  const note = page.getByTestId("inspector").locator('[id="field-lens0-waist-note"]');
  await expect(note).toBeHidden();
  await page.getByTestId("field-lens0-waist").hover();
  await expect(note).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(note).toBeHidden();
  await page.getByTestId("field-lens0-waist").focus();
  await expect(note).toBeVisible();

  // a greyed-out field's sentence: on hover, and on keyboard focus of its (i)
  await selectPart(page, "particle");
  await page.getByTestId("inspector").getByTestId("advanced").locator("summary").click();
  const why = page.getByTestId("field-particle-n-why-note");
  await page.mouse.move(0, 0);
  await expect(why).toBeHidden();
  await page.getByTestId("field-particle-n").hover({ force: true });
  await expect(why).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(why).toBeHidden();
  await page.keyboard.press("Shift");
  await page.getByTestId("field-particle-n-why").focus();
  await expect(why).toBeVisible();
});
