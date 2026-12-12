/**
 * The guided tours (src/screen/tour): the Tutorials button starts one, the screen dims around
 * one control at a time, and a step that asks for a click moves on once the
 * click is made. The two tutorials load their presets and follow
 * docs/tutorials.
 */
import { expect, test, type Page } from "@playwright/test";
import { open, partButton, settled, shot, fromStripMenu, clickInScene } from "./helpers";

/** The highlight surrounds the element. */
async function expectHighlighted(page: Page, testId: string) {
  const ring = await page.getByTestId("tour-spotlight").boundingBox();
  const el = await page.getByTestId(testId).first().boundingBox();
  expect(ring && el).toBeTruthy();
  expect(ring!.x).toBeLessThanOrEqual(el!.x + 1);
  expect(ring!.y).toBeLessThanOrEqual(el!.y + 1);
  expect(ring!.x + ring!.width).toBeGreaterThanOrEqual(el!.x + el!.width - 1);
  expect(ring!.y + ring!.height).toBeGreaterThanOrEqual(el!.y + el!.height - 1);
}

/** The highlight has settled where it is going (it glides between controls). */
async function still(page: Page) {
  await expect
    .poll(async () => {
      const a = await page.getByTestId("tour-spotlight").boundingBox();
      await page.waitForTimeout(250);
      const b = await page.getByTestId("tour-spotlight").boundingBox();
      return a && b && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.width - b.width) < 1;
    })
    .toBe(true);
}

test("Tutorials starts the tour of the screen; clicking the particle moves it on; Back and End work", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("tutorials").click();
  await page.getByTestId("tutorials-tour-screen").click();
  await expect(page.getByRole("dialog", { name: "Tutorials" })).toHaveCount(0);
  const card = page.getByTestId("tour-card");
  await expect(card).toBeVisible();
  await expect(page.getByTestId("tour-title")).toHaveText("The drawing");
  await page.getByTestId("tour-next").click();
  await expect(page.getByTestId("tour-title")).toHaveText("Select the particle");
  // the dimming lets the click through to the particle, drawn without a label (#222), and the tour moves on
  await expectHighlighted(page, "particle-spot");
  await clickInScene(page, "particle");
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-part", "particle");
  await expect(page.getByTestId("tour-title")).toHaveText("Settings");
  await still(page);
  await expectHighlighted(page, "inspector");
  await shot(page, "tour-screen-settings");
  // Back to a step already done waits for Next
  await page.getByTestId("tour-back").click();
  await expect(page.getByTestId("tour-title")).toHaveText("Select the particle");
  await page.waitForTimeout(300);
  await expect(page.getByTestId("tour-title")).toHaveText("Select the particle");
  await page.getByTestId("tour-end").click();
  await expect(page.getByTestId("tour")).toHaveCount(0);
});

test("the dark-trap tutorial loads its preset, waits for the radius, and opens the sweep", async ({ page }) => {
  await open(page, "tour=dark-trap");
  await expect(page.getByTestId("setup-name")).toContainText("WS₂");
  await expect(page.getByTestId("tour-title")).toHaveText("The WS₂ bottle beam");
  await page.getByTestId("tour-next").click();
  await clickInScene(page, "particle");
  await expect(page.getByTestId("tour-title")).toHaveText("Set the radius");
  await still(page);
  await expectHighlighted(page, "field-particle-radius");
  const radius = page.getByTestId("field-particle-radius");
  await radius.fill("298");
  await radius.press("Enter");
  await radius.blur();
  await expect(page.getByTestId("tour-title")).toHaveText("The verdict");
  await settled(page);
  await page.getByTestId("tour-next").click();
  await page.getByTestId("tour-next").click();
  await expect(page.getByTestId("tour-title")).toHaveText("Open More");
  await fromStripMenu(page, "more");
  await expect(page.getByTestId("tour-title")).toHaveText("Photon recoil");
  await page.getByTestId("tour-next").click();
  await page.getByTestId("tab-sweep").click();
  await expect(page.getByTestId("tour-title")).toHaveText("Sweep the radius");
  await still(page);
  await expectHighlighted(page, "sweep-controls");
  await page.getByTestId("tour-next").click();
  await expect(page.getByTestId("tour-title")).toHaveText("Done");
  await page.getByTestId("tour-next").click();
  await expect(page.getByTestId("tour")).toHaveCount(0);
});

test("the cavity tutorial follows Add field → Cavity to the cooling rate's formula", async ({ page }) => {
  await open(page, "preset=counter");
  await page.getByTestId("tutorials").click();
  await page.getByTestId("tutorials-tour-cavity").click();
  await expect(page.getByTestId("setup-name")).toHaveText("Optical tweezer");
  await page.getByTestId("tour-next").click();
  await page.getByTestId("add-field").click();
  await expect(page.getByTestId("tour-title")).toHaveText("Add a cavity");
  await still(page);
  await expectHighlighted(page, "add-cavity");
  await page.getByTestId("add-cavity").click();
  await expect(page.getByTestId("tour-title")).toHaveText("The cavity of Delić et al.");
  await settled(page);
  await page.getByTestId("tour-next").click();
  await page.getByTestId("tour-next").click();
  await fromStripMenu(page, "more");
  await expect(page.getByTestId("tour-title")).toHaveText("Read the y values");
  await still(page);
  await expectHighlighted(page, "more-cavity-cooling");
  await page.getByTestId("tour-next").click();
  await page.getByTestId("more-cavity-cooling").click();
  await expect(page.getByTestId("tour-title")).toHaveText("The formula");
  await shot(page, "tour-cavity-formula");
  // Undo goes back past the tour's edits to the setup before it
  await page.getByTestId("tour-end").click();
  await page.keyboard.press("Escape");
  for (let i = 0; i < 2; i++) await page.getByTestId("undo").click();
  await expect(page.getByTestId("setup-name")).toContainText("Counter");
});

test("on a phone the tour finds the particle in the parts row and keeps its card on screen", async ({ page }) => {
  await open(page, "tour=screen", "phone");
  await page.getByTestId("tour-next").click();
  await expect(page.getByTestId("tour-title")).toHaveText("Select the particle");
  await still(page);
  const card = await page.getByTestId("tour-card").boundingBox();
  const view = page.viewportSize()!;
  expect(card!.x).toBeGreaterThanOrEqual(0);
  expect(card!.x + card!.width).toBeLessThanOrEqual(view.width);
  expect(card!.y + card!.height).toBeLessThanOrEqual(view.height);
  await partButton(page, "particle").click();
  await expect(page.getByTestId("tour-title")).toHaveText("Settings");
  await shot(page, "tour-screen-phone");
});

test("the start window and the Tutorials button list the tutorials, each with its written page", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("file-menu").click();
  await page.getByTestId("open-presets").click();
  const tutorials = page.getByTestId("presets-tutorials");
  await expect(tutorials).toContainText("Tutorials");
  await expect(page.getByTestId("presets-tour-dark-trap-page")).toHaveAttribute("href", /docs\/tutorials\/dark-trap\.md$/);
  await expect(page.getByTestId("presets-tour-cavity-page")).toHaveAttribute("href", /docs\/tutorials\/cavity-cooling\.md$/);
  await shot(page, "presets-tutorials");
  // a tutorial starts from the start window, on its preset
  await page.getByTestId("presets-tour-dark-trap").click();
  await expect(page.getByTestId("presets")).not.toBeVisible();
  await expect(page.getByTestId("tour-title")).toHaveText("The WS₂ bottle beam");
  await page.getByTestId("tour-end").click();
  // the top right: icon-only (#219), each with its name for a screen reader and for the hover
  await expect(page.getByTestId("tutorials")).toHaveAccessibleName("Tutorials");
  await expect(page.getByTestId("help")).toHaveAccessibleName("Help");
  await page.getByTestId("tutorials").click();
  await expect(page.getByRole("list", { name: "Tutorials" })).toBeVisible();
  await expect(page.getByTestId("tutorials-tour-cavity-page")).toHaveAttribute("href", /docs\/tutorials\/cavity-cooling\.md$/);
  await expect(page.getByTestId("tutorials-tour-screen-page")).toHaveCount(0);
  await shot(page, "tutorials-panel");
});
