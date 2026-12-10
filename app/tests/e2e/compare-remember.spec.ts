/**
 * #120: compare with a pinned setup, and remember the last result.
 * 1. Pin the setup on screen; while editing, each number says how it changed from the pinned
 *    one (× for a frequency or a depth, a difference for a position, the verdict unchanged or
 *    what it was), in the strip, under More and in the explanations. Unpin ends it. The pin
 *    survives a reload, beside the autosaved setup.
 * 2. After a reload an edited setup shows its last result at once, marked "Saved result", until
 *    the engine has computed it again; a result from another build, or for another setup, is
 *    not shown.
 */
import { expect, test, type Page, type Route } from "@playwright/test";
import { expectNoSidewaysScroll, frequencies, local, open, sceneDrawn, selectPart, setField, settled, shot, type Scheme, type View } from "./helpers";

const SCHEMES: Scheme[] = ["light", "dark"];

/**
 * Whether this page keeps results for later visits (lib/version.ts resultBuild): a build with
 * uncommitted changes and no staged wheel does not, as its name does not say which code it is.
 */
async function keepsResults(page: Page): Promise<boolean> {
  await page.getByTestId("help").click();
  const version = await page.getByTestId("help-version").innerText();
  await page.keyboard.press("Escape");
  const manifest = await page.request.get("wheels/manifest.json");
  return !/development build \(no version\)/.test(version) && (!/\.dirty/.test(version) || manifest.ok());
}

/**
 * Switch the open page to a theme: the page reads the colour scheme once, when it loads
 * (lib/theme.ts), so the emulated one alone does not repaint it.
 */
async function theme(page: Page, scheme: Scheme) {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), scheme);
  await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
}

/** Hold every request to the engine until `release()`: the page waits as it would for Pyodide. */
async function holdEngine(page: Page): Promise<() => void> {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/api", async (route: Route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  return release;
}

/** The tweezer at 100 mW, computed by the engine; its frequencies. */
async function editAndSolve(page: Page): Promise<string[]> {
  await selectPart(page, "field:0");
  await setField(page, "beam0-power", "100 mW");
  await settled(page);
  await expect(page.getByTestId("engine-status")).toContainText("Computed in");
  return frequencies(page);
}

test.describe("2: the last result comes back with the setup", () => {
  test("shown at once after a reload, marked, until the engine has computed it again", async ({ page }) => {
    await open(page, "preset=tweezer");
    const keeps = await keepsResults(page);
    const computed = await editAndSolve(page);
    const release = await holdEngine(page);
    // no ?preset: the autosave opens
    await page.goto(local());
    await sceneDrawn(page);
    if (!keeps) {
      // nothing kept: the safe side
      await expect(page.getByTestId("verdict")).toContainText("No result yet.");
      await expect(page.getByTestId("saved-result")).toHaveCount(0);
      release();
      await settled(page);
      expect(await frequencies(page)).toEqual(computed);
      return;
    }
    const tag = page.getByTestId("saved-result");
    await expect(tag).toBeVisible();
    await expect(tag).toHaveText("Saved result");
    await expect(tag).toHaveAttribute("title", /saved with this setup on your last visit.*computing it again/);
    expect(await frequencies(page)).toEqual(computed);
    await expect(page.getByTestId("verdict")).toContainText("Stable trap.");
    // one status in the strip (#203): the engine line does not say it again
    await expect(page.getByTestId("engine-status")).not.toContainText("Saved from your last visit");
    // still being computed: not called current, and the one status spins
    await expect(page.getByTestId("results")).toHaveAttribute("aria-busy", "true");
    await expect(tag).toHaveAttribute("data-busy", "true");
    for (const scheme of SCHEMES) {
      await theme(page, scheme);
      await shot(page, `remember-saved-desktop-${scheme}`);
    }
    release();
    await settled(page);
    await expect(page.getByTestId("saved-result")).toHaveCount(0);
    await expect(page.getByTestId("engine-status")).toContainText("Computed in");
    expect(await frequencies(page)).toEqual(computed);
  });

  test("a result from another build, or for another setup, is not shown", async ({ page }) => {
    await open(page, "preset=tweezer");
    const keeps = await keepsResults(page);
    await editAndSolve(page);
    const kept = await page.evaluate(() => localStorage.getItem("levtrap.setup"));
    if (!keeps) {
      // a build that does not say which code it is keeps no result at all
      expect(JSON.parse(kept!).result).toBeUndefined();
      return;
    }
    expect(JSON.parse(kept!).result, "the result is kept").toBeTruthy();
    const release = await holdEngine(page);
    for (const change of ["build", "key"] as const) {
      await page.evaluate(
        ([text, field]) => {
          const saved = JSON.parse(text!);
          saved.result[field] = field === "build" ? "0.0.1+0000000" : "another setup";
          localStorage.setItem("levtrap.setup", JSON.stringify(saved));
        },
        [kept, change] as const,
      );
      await page.goto(local());
      await sceneDrawn(page);
      await expect(page.getByTestId("verdict"), change).toContainText("No result yet.");
      await expect(page.getByTestId("saved-result")).toHaveCount(0);
      expect(await frequencies(page)).toEqual(["—", "—", "—"].map((d) => `${d} Hz`));
    }
    release();
    await settled(page);
  });

  test("on a phone the tag stays beside the verdict", async ({ page }) => {
    for (const view of ["phone", "narrow"] as View[]) {
      await open(page, "preset=tweezer", view);
      await selectPart(page, "field:0");
      await setField(page, "beam0-power", "100 mW");
      await settled(page);
      const release = await holdEngine(page);
      await page.goto(local());
      await sceneDrawn(page);
      const tag = page.getByTestId("saved-result");
      if (await tag.count()) {
        await expect(tag).toBeInViewport();
        await expectNoSidewaysScroll(page);
        for (const scheme of SCHEMES) {
          await theme(page, scheme);
          await shot(page, `remember-saved-${view}-${scheme}`);
        }
      }
      release();
      await settled(page);
      await page.unroute("**/api");
      await page.evaluate(() => localStorage.clear());
    }
  });
});

test.describe("1: compare with a pinned setup", () => {
  test("pin, edit 1064 nm to 1550 nm, see each number's change, reload, unpin", async ({ page }) => {
    await open(page, "preset=tweezer");
    await expect(page.getByTestId("compare")).toHaveCount(0);
    await page.getByTestId("pin").click();
    const bar = page.getByTestId("compare");
    await expect(bar).toBeVisible();
    await expect(page.getByTestId("pinned-name")).toHaveText("Optical tweezer");
    await expect(page.getByTestId("pinned-verdict")).toContainText("the setup on screen");
    // the setup on screen is the pinned one: nothing to compare, and nothing to pin again
    await expect(page.getByTestId("freq-x-change")).toHaveCount(0);
    await expect(page.getByTestId("pin")).toBeDisabled();

    await selectPart(page, "field:0");
    await setField(page, "beam0-wavelength", "1550 nm");
    await settled(page);
    await expect(page.getByTestId("pin")).toBeEnabled();
    // a longer wavelength focuses less tightly: every frequency falls, by a ratio
    for (const axis of ["x", "y", "z"]) {
      const text = await page.getByTestId(`freq-${axis}-change`).innerText();
      expect(text, axis).toMatch(/^×0\.\d{3}$/);
    }
    await expect(page.getByTestId("depth-change")).toHaveText(/^×\d/);
    await expect(page.getByTestId("pinned-verdict")).toHaveText(/verdict (unchanged|changed: was stable trap)/);
    // the compare line names what changed, and a falling frequency is marked lower (#201)
    await expect(page.getByTestId("pinned-inputs")).toHaveText(" · wavelength 1064 → 1550 nm");
    await expect(page.getByTestId("freq-x-change")).toHaveAttribute("data-direction", "down");
    // Pin and Unpin in one place
    const pin = (await page.getByTestId("pin").boundingBox())!;
    const unpin = (await page.getByTestId("unpin").boundingBox())!;
    expect(Math.abs(pin.y - unpin.y)).toBeLessThan(4);
    expect(unpin.x - (pin.x + pin.width)).toBeLessThan(24);

    // the explanation gives the pinned value and the change
    await page.getByTestId("freq-x").click();
    await expect(page.getByTestId("explain-pinned")).toHaveText(/^Pinned setup: 227 kHz \(×0\.\d{3}\)$/);
    for (const scheme of SCHEMES) {
      await theme(page, scheme);
      await shot(page, `compare-explain-desktop-${scheme}`);
    }
    await page.keyboard.press("Escape");

    // More: the same sphere has the same mass; the rest changed
    await page.getByTestId("more").click();
    await expect(page.getByTestId("more-mass-change")).toHaveText("same");
    await expect(page.getByTestId("more-stiffness-change")).toHaveText(/×0\.\d{3}/);
    await expect(page.getByTestId("more-position-change")).toHaveText(/[+−]\d/);
    for (const scheme of SCHEMES) {
      await theme(page, scheme);
      await shot(page, `compare-more-desktop-${scheme}`);
    }
    await page.getByTestId("more").click();
    const changes = await Promise.all(["x", "y", "z"].map((a) => page.getByTestId(`freq-${a}-change`).innerText()));

    // a reload keeps the pin, beside the autosaved setup
    await page.goto(local());
    await sceneDrawn(page);
    await settled(page);
    await expect(page.getByTestId("pinned-name")).toHaveText("Optical tweezer");
    expect(await Promise.all(["x", "y", "z"].map((a) => page.getByTestId(`freq-${a}-change`).innerText()))).toEqual(changes);

    await page.getByTestId("unpin").click();
    await expect(page.getByTestId("compare")).toHaveCount(0);
    await expect(page.getByTestId("freq-x-change")).toHaveCount(0);
    await page.goto(local());
    await sceneDrawn(page);
    await expect(page.getByTestId("compare")).toHaveCount(0);
  });

  test("one beam against two: the pin stays while another preset opens", async ({ page }) => {
    await open(page, "preset=tweezer");
    await page.getByTestId("pin").click();
    await open(page, "preset=counter");
    await expect(page.getByTestId("pinned-name")).toHaveText("Optical tweezer");
    await expect(page.getByTestId("pinned-verdict")).toHaveText(/· verdict unchanged$/);
    for (const axis of ["x", "y", "z"]) await expect(page.getByTestId(`freq-${axis}-change`)).toHaveText(/^×\d/);
    // pin the two beams instead: the tweezer is now the one compared with them
    await page.getByTestId("pin").click();
    await expect(page.getByTestId("pinned-name")).toHaveText("Counter-propagating beams");
    await open(page, "preset=tweezer");
    await expect(page.getByTestId("pinned-name")).toHaveText("Counter-propagating beams");
    for (const axis of ["x", "y", "z"]) await expect(page.getByTestId(`freq-${axis}-change`)).toHaveText(/^×\d/);
  });

  for (const view of ["phone", "narrow"] as View[]) {
    for (const scheme of SCHEMES) {
      test(`unobtrusive on a phone: ${view} ${scheme}`, async ({ page }) => {
        await open(page, "preset=tweezer", view, scheme);
        await page.getByTestId("pin").click();
        await open(page, "preset=counter", view, scheme);
        const bar = page.getByTestId("compare");
        await expect(bar).toBeVisible();
        // one line, and Unpin in reach
        expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(26);
        await expect(page.getByTestId("unpin")).toBeInViewport();
        for (const axis of ["x", "y", "z"]) await expect(page.getByTestId(`freq-${axis}-change`)).toBeVisible();
        await expectNoSidewaysScroll(page);
        await shot(page, `compare-${view}-${scheme}`);
      });
    }
  }
});
