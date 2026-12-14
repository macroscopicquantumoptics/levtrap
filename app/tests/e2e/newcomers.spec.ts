/**
 * #113: plain words for newcomers, on the screen as it is.
 * 1. The picker opens with two sentences on what levitation is and what one can do here,
 *    and marks the optical tweezer as the place to start.
 * 2. Every explanation opens with one plain sentence before its formula; the same sentence
 *    is the hover text (and accessible description) of f_x, f_y, f_z and Depth.
 * 3. On a phone, Play is in the scene's lower left corner, clear of everything else there.
 * 4. Each preset's card lists things to try: one click makes the change, its line stays on
 *    screen while the setup is that one, and Undo goes back to the preset.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNoSidewaysScroll, frequencies, open, settled, shot, type Scheme, type View, inStripMenu } from "./helpers";

const SCHEMES: Scheme[] = ["light", "dark"];

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  expect(b, "on screen").not.toBeNull();
  return b!;
}

test.describe("1: the picker says what levitation is and where to start", () => {
  for (const view of ["desktop", "phone", "narrow"] as View[]) {
    for (const scheme of SCHEMES) {
      test(`${view} ${scheme}`, async ({ page }) => {
        // a first visit: no preset asked for, nothing saved
        await open(page, "", view, scheme);
        const picker = page.getByTestId("presets");
        await expect(picker).toBeVisible();
        const intro = page.getByTestId("presets-intro");
        await expect(intro).toHaveText(
          "Light or electric fields can hold a glass sphere hundreds of times thinner than a hair. Pick a trap, change the laser or the particle, and see how firmly it is held and how it moves.",
        );
        // the two sentences come before the cards
        expect((await box(intro)).y).toBeLessThan((await box(page.getByTestId("preset-tweezer"))).y);
        await expect(page.getByTestId("preset-tweezer").getByTestId("preset-start-here")).toHaveText("start here");
        await expect(page.getByTestId("preset-start-here")).toHaveCount(1);
        // a first visit has the tweezer open: its card carries both "start here" and "open now", and
        // neither the tags nor the text under them run out of the card (they wrap)
        const card = page.getByTestId("preset-tweezer");
        const cardBox = await box(card);
        for (const tag of [card.getByTestId("preset-start-here"), card.getByText("open now", { exact: true })]) {
          const t = await box(tag);
          expect(t.x + t.width, "the tag is inside the card").toBeLessThanOrEqual(cardBox.x + cardBox.width);
        }
        const text = card.locator("span", { has: page.getByTestId("preset-tweezer-badge") }).last();
        const { scrollWidth, clientWidth } = await text.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
        expect(scrollWidth, "the card's text fits its width").toBeLessThanOrEqual(clientWidth);
        await expectNoSidewaysScroll(page);
        await shot(page, `newcomers-picker-${view}-${scheme}`);
      });
    }
  }
});

test.describe("2: every explanation opens with what the number means", () => {
  test("the hover text of f_x, f_y, f_z and Depth is that sentence", async ({ page }) => {
    await open(page, "preset=tweezer");
    for (const axis of ["x", "y", "z"]) {
      const sentence = `How many times a second the particle swings back and forth along ${axis}.`;
      const figure = page.getByTestId(`freq-${axis}`);
      await expect(figure).toHaveAttribute("title", sentence);
      await expect(figure).toHaveAccessibleDescription(sentence);
      await figure.click();
      await expect(page.getByTestId("explain-meaning")).toHaveText(sentence);
      await page.keyboard.press("Escape");
    }
    const depth = "How much energy it takes to knock the particle out of the trap, compared with the thermal energy at the gas's temperature.";
    await expect(page.getByTestId("depth")).toHaveAttribute("title", depth);
    await expect(page.getByTestId("depth")).toHaveAccessibleDescription(depth);
  });

  for (const preset of ["tweezer", "paul-linear", "ws2-bottle"]) {
    test(`every number of the ${preset}, under More too, starts with a plain sentence before its formula`, async ({ page }) => {
      await open(page, `preset=${preset}`);
      await inStripMenu(page, "more");
      const more = await page
        .getByTestId("more-numbers")
        .locator('button[data-testid^="more-"]')
        .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.testid!));
      const ids = ["freq-x", "freq-y", "freq-z", "depth", ...more];
      expect(more.length).toBeGreaterThan(5);
      for (const id of ids) {
        await page.getByTestId(id).click();
        const explain = page.getByTestId("explain");
        const meaning = explain.getByTestId("explain-meaning");
        await expect(meaning, id).toHaveText(/^[A-Z].+\.$/);
        // the sentence is above the formula
        expect((await box(meaning)).y, id).toBeLessThan((await box(explain.getByTestId("formula"))).y);
        await page.keyboard.press("Escape");
        await expect(explain).toHaveCount(0);
      }
    });
  }

  for (const view of ["desktop", "phone"] as View[]) {
    for (const scheme of SCHEMES) {
      test(`the depth explained, ${view} ${scheme}`, async ({ page }) => {
        await open(page, "preset=tweezer", view, scheme);
        await page.getByTestId("depth").click();
        await expect(page.getByTestId("explain-meaning")).toBeInViewport();
        await page.evaluate(() => document.fonts.ready);
        await expectNoSidewaysScroll(page);
        await shot(page, `newcomers-explain-depth-${view}-${scheme}`);
      });
    }
  }
});

/** Play, on a phone: in the scene's lower left corner, clear of the corner's other things and the strip. */
async function expectPlayClear(page: Page) {
  const play = page.getByTestId("play-motion");
  await expect(play).toBeVisible();
  const p = await box(play);
  const scene = await box(page.getByTestId("scene"));
  expect(p.x).toBeGreaterThanOrEqual(scene.x);
  expect(p.y + p.height).toBeLessThanOrEqual(scene.y + scene.height);
  // in the left half, at the bottom
  expect(p.x + p.width).toBeLessThan(scene.x + scene.width / 2);
  expect(p.y).toBeGreaterThan(scene.y + scene.height / 2);
  const others: [string, Locator][] = [
    ["scale bar", page.getByTestId("scale-bar")],
    ["scale bar line", page.getByTestId("scale-bar-line")],
    ["Sketch | To scale", page.getByTestId("scale-toggle")],
    ["view buttons", page.locator('[data-testid^="view-"]').first().locator("..")],
    ["results", page.getByTestId("results")],
  ];
  for (const [name, locator] of others) {
    if (!(await locator.count())) continue;
    expect(overlaps(p, await box(locator.first())), `Play overlaps the ${name}`).toBe(false);
  }
  // the axes gizmo is drawn right of the scale bar: Play is left of the scale bar
  expect(p.x + p.width).toBeLessThan((await box(page.getByTestId("scale-bar"))).x);
}

test.describe("3: Play on a phone", () => {
  for (const view of ["narrow", "phone"] as View[]) {
    for (const scheme of SCHEMES) {
      for (const preset of ["tweezer", "paul-ring"]) {
        test(`${preset}, ${view} ${scheme}`, async ({ page }) => {
          await open(page, `preset=${preset}`, view, scheme);
          await expectPlayClear(page);
          const play = page.getByTestId("play-motion");
          await expect(play).toHaveAccessibleName("Play the particle's motion in the trap");
          await play.click();
          await expect(play).toHaveAttribute("aria-pressed", "true");
          const note = page.getByTestId("motion-note");
          await expect(note).toBeVisible();
          // the note wraps to the scene's width instead of running off its left edge
          const n = await box(note);
          const scene = await box(page.getByTestId("scene"));
          expect(n.x).toBeGreaterThanOrEqual(scene.x);
          expect(n.x + n.width).toBeLessThanOrEqual(scene.x + scene.width);
          expect(overlaps(n, await box(play))).toBe(false);
          await expectNoSidewaysScroll(page);
          await shot(page, `newcomers-play-${preset}-${view}-${scheme}`);
          await play.click();
          await expect(play).toHaveAttribute("aria-pressed", "false");
        });
      }
    }
  }

  test("a selected part's settings do not hide Play", async ({ page }) => {
    await open(page, "preset=tweezer", "phone");
    await page.getByTestId("parts").locator('button[data-part="particle"]').click();
    await expect(page.getByTestId("inspector")).toBeVisible();
    await expect(page.getByTestId("play-motion")).toBeInViewport({ ratio: 1 });
  });

  test("the desktop keeps one Play button, in its corner", async ({ page }) => {
    await open(page, "preset=tweezer");
    await expect(page.getByTestId("play-motion")).toHaveCount(1);
  });
});

test("4: the cards no longer list things to try (#266)", async ({ page }) => {
  await open(page, "");
  await expect(page.getByTestId("presets")).toBeVisible();
  await expect(page.getByTestId("presets")).not.toContainText("Things to try");
  await expect(page.locator('[data-testid^="try-"]')).toHaveCount(0);
});
