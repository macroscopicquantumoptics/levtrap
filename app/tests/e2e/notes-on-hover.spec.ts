/**
 * #223: the grey notes show on hover or focus only; a note that says why something is greyed out
 * has an (i) a tap opens, so a touch screen reads it; an error sentence is never hidden.
 */
import { expect, test, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, open, selectPart, setField, settled, shot, VIEWS } from "./helpers";

/** Every (i) of a "why it is greyed out" sentence in the inspector. */
const whyButtons = (page: Page) => page.getByTestId("inspector").locator('button[aria-controls][data-testid$="-why"]');

/**
 * Tap every (i) in the inspector: each opens its sentence, which names what it says, and a second
 * tap closes it. Returns the sentences read.
 */
async function readEveryWhy(page: Page, expected: number): Promise<string[]> {
  const buttons = whyButtons(page);
  await expect(buttons).toHaveCount(expected);
  const read: string[] = [];
  for (let i = 0; i < expected; i++) {
    const button = buttons.nth(i);
    const note = page.locator(`[id="${await button.getAttribute("aria-controls")}"]`);
    // a tooltip and an accessible name, like every icon
    await expect(button).toHaveAttribute("title", /^Why /);
    await expect(button).toHaveAccessibleName(/^Why /);
    await expect(note).toBeHidden();
    await button.tap();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(note).toBeVisible();
    await expect(note).toBeInViewport();
    read.push((await note.textContent()) ?? "");
    await button.tap();
    await expect(note).toBeHidden();
  }
  return read;
}

test.describe("on a touch screen at 320 px", () => {
  test.use({ viewport: VIEWS.narrow, hasTouch: true, isMobile: true });

  test("a liquid that cannot be chosen says why behind its (i)", async ({ page }) => {
    await open(page, "preset=paul-linear", "narrow");
    await selectPart(page, "environment");
    const [why] = await readEveryWhy(page, 1);
    expect(why).toBe("A liquid is computed for ideal lenses alone, without a Paul trap or a cavity.");
    await expect(page.getByTestId("field-environment-medium")).toHaveAttribute("aria-describedby", /field-environment-medium-why/);
    await page.getByTestId("field-environment-medium-why").tap();
    await expectNoSidewaysScroll(page);
    await shot(page, "notes-why-liquid-narrow-light");
  });

  test("n, k and density of a material say why they cannot be typed, with the material or with a table", async ({ page }) => {
    await open(page, "preset=tweezer", "narrow");
    await selectPart(page, "particle");
    await page.getByTestId("advanced").locator("summary").tap();
    const material = await readEveryWhy(page, 3);
    for (const why of material) expect(why).toBe("n, k and density follow the material. Choose Custom to type them.");
    await expect(page.getByTestId("field-particle-density-why")).toHaveAccessibleName("Why the density cannot be typed");

    // a measured table: n and k follow it
    await page.getByTestId("particle-nk-import").tap();
    const dialog = page.getByTestId("nk-import");
    await dialog.getByTestId("nk-tab-measured").tap();
    await dialog.getByTestId("nk-text").fill("wavelength n k\n1000 1.46 0\n1100 1.44 2e-6");
    await dialog.getByTestId("nk-apply").tap();
    await expect(dialog).toBeHidden();
    // the table's values stay in sight (a status, not a hover note)
    await expect(page.getByTestId("particle-nk")).toBeVisible();
    const advanced = page.getByTestId("advanced");
    if ((await advanced.getAttribute("open")) === null) await advanced.locator("summary").tap();
    const table = await readEveryWhy(page, 3);
    for (const why of table) expect(why).toBe("n and k follow the table; the density follows the material. Remove the table to type them.");

    // Custom with the table: only n and k are greyed
    await page.getByTestId("field-particle-material").selectOption("custom");
    const custom = await readEveryWhy(page, 2);
    for (const why of custom) expect(why).toBe("n and k follow the table. Remove the table to type them.");
    await expect(page.getByTestId("field-particle-density")).toBeEnabled();
  });

  test("Darken the focus, once set, says why it is greyed out behind its (i)", async ({ page }) => {
    await open(page, "preset=ws2-bottle", "narrow");
    await settled(page);
    await selectPart(page, "field:1");
    await expect(page.getByTestId("beam1-darken-why")).toHaveCount(0);
    await page.getByTestId("beam1-darken").tap();
    // the same total (800 mW), split as the engine says: 484.7 mW in beam 1
    await expect.poll(async () => Number.parseFloat(await page.getByTestId("field-beam1-power").inputValue())).toBeCloseTo(484.7, 0);
    await settled(page);
    await expect(page.getByTestId("beam1-darken")).toBeDisabled({ timeout: 30_000 });
    const [why] = await readEveryWhy(page, 1);
    expect(why).toContain("The focus is dark: 60.59 % of the pair's power in beam 2.");
    await page.getByTestId("beam1-darken-why").tap();
    await expectNoSidewaysScroll(page);
    await shot(page, "notes-why-darken-narrow-light");
  });
});

test.describe("with a mouse", () => {
  test("a field's note, the part's line, an aside and a menu entry's line show on hover only", async ({ page }) => {
    await open(page, "preset=tweezer");
    await settled(page);
    await selectPart(page, "lens:0");
    await page.mouse.move(1, 790);
    const inspector = page.getByTestId("inspector");

    // the helper sentence under the waist
    const waist = inspector.getByTestId("field-lens0-waist").locator("xpath=ancestor::div[2]");
    const note = page.locator("#field-lens0-waist-note");
    await expect(note).toBeHidden();
    await expect(page.getByTestId("field-lens0-waist")).toHaveAttribute("aria-describedby", "field-lens0-waist-note");
    await waist.hover();
    await expect(note).toBeVisible();
    await expect(note).toContainText("Linked to the NA");

    // the line under the part's name
    const kind = inspector.locator("header p");
    await page.mouse.move(1, 790);
    await expect(kind).toBeHidden();
    await inspector.locator("header h2").hover();
    await expect(kind).toBeVisible();

    // the aside at the foot of the lens's settings
    const aside = inspector.getByText("Drawn with its true cone angle.");
    await page.mouse.move(1, 790);
    await expect(aside).toBeHidden();
    await inspector.locator("header h2").hover();
    await expect(aside).toBeVisible();

    // an error sentence is never hidden: it shows with the pointer away
    await setField(page, "lens0-NA", "-1");
    await page.mouse.move(1, 790);
    await expect(inspector.getByRole("alert")).toBeVisible();
    await page.keyboard.press("Escape");

    // the grey line under a menu entry
    await page.getByTestId("file-menu").click();
    const save = page.getByTestId("file-save");
    const line = save.getByText("A .json file to open here or in Python", { exact: true });
    await page.mouse.move(1, 790);
    await expect(line).toBeHidden();
    await expect(save).toHaveAccessibleDescription("A .json file to open here or in Python");
    await save.hover();
    await expect(line).toBeVisible();
    await shot(page, "notes-menu-hover-desktop-light");
  });

  test("a sentence that says why shows on hover too", async ({ page }) => {
    await open(page, "preset=paul-linear");
    await selectPart(page, "environment");
    await page.mouse.move(1, 790);
    const why = page.getByTestId("field-environment-medium-why-note");
    await expect(why).toBeHidden();
    await page.getByTestId("field-environment-medium").hover();
    await expect(why).toBeVisible();
    await shot(page, "notes-why-hover-desktop-light");
  });

  test("keyboard focus shows the notes", async ({ page }) => {
    await open(page, "preset=paul-linear");
    await selectPart(page, "environment");
    await page.mouse.move(1, 790);
    // Tab onto the (i): its sentence shows
    const why = page.getByTestId("field-environment-medium-why-note");
    await page.getByTestId("field-environment-medium").focus();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByTestId("field-environment-medium-why")).toBeFocused();
    await expect(why).toBeVisible();
    // a field with focus shows its helper sentence
    await page.getByTestId("advanced").locator("summary").focus();
    await page.keyboard.press("Enter");
    await page.getByTestId("field-environment-medium_index").focus();
    await expect(page.locator("#field-environment-medium_index-note")).toBeVisible();
    // the line under the part's name, on the Close button's focus
    await page.getByRole("button", { name: "Close settings" }).focus();
    await expect(page.getByTestId("inspector").locator("header p")).toBeVisible();
    // a menu entry reached by the keyboard
    await page.getByTestId("file-menu").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    const first = page.getByRole("menu").getByRole("menuitem").first();
    await expect(first).toBeFocused();
    await expect(first.getByText("One per trap type, and the tutorials", { exact: true })).toBeVisible();
  });
});
