/**
 * #120: "Copy as Python" from the Sweep's settings: the script that runs the
 * same sweep with levtrap and writes a CSV, in the same dialog as the
 * setup's. src/screen/files/sweepPython.test.ts runs such scripts.
 */
import { expect, test } from "@playwright/test";
import { open, setField, shot, type Scheme } from "./helpers";

for (const scheme of ["light", "dark"] as Scheme[]) {
  test(`the Sweep's settings as a Python script (${scheme})`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, "preset=tweezer", "desktop", scheme);
    await page.getByTestId("tab-sweep").click();
    await page.getByTestId("field-sweep-param").selectOption("particle-radius");
    await setField(page, "sweep-from", "50 nm");
    await setField(page, "sweep-to", "500 nm");
    await setField(page, "sweep-count", "10");
    await page.getByTestId("field-sweep-output").selectOption("depth");
    await page.getByTestId("sweep-python").click();
    const dialog = page.getByTestId("sweep-python-dialog");
    await expect(dialog).toContainText("Copy the sweep as Python");
    const code = page.getByTestId("python-code");
    // the setup's name, the install line of "Copy as Python", the settings of the tab
    await expect(code).toContainText("# Optical tweezer: Depth against Particle · radius");
    await expect(code).toContainText("# This installs the exact code this page runs");
    await expect(code).toContainText("values = np.geomspace(5e-8, 5e-7, 10)");
    await expect(code).toContainText('s["particle"]["radius"] = v');
    await expect(code).toContainText('return [("depth", result["depth"]["kT"] if result["stable"] else None)]');
    // the CSV names the depth's column as the plot's CSV does, "Depth [k_BT]" (#119)
    await expect(code).toContainText('QUANTITY, UNIT = "Depth", "k_BT"');
    await expect(code).toContainText("FOLLOW = True");
    await expect(code).toContainText('"levtrap-sweep.csv"');
    // the screenshot shows the sweep's own part, under the setup
    await code.evaluate((el) => {
      const lines = (el.textContent ?? "").split("\n");
      el.scrollTop = (lines.findIndex((l) => l.startsWith("# Particle · radius")) * el.scrollHeight) / lines.length - 12;
    });
    await shot(page, `sweep-python-desktop-${scheme}`);
    await page.getByTestId("python-copy").click();
    await expect(page.getByTestId("python-copy")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("writer.writerows(rows)");
    // the dialog closes back onto the tab
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(page.getByTestId("sweep-controls")).toBeVisible();
  });
}

test("the information output's script reads the pattern of the lens chosen", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("tab-sweep").click();
  await page.getByTestId("field-sweep-output").selectOption("information");
  await page.getByTestId("field-sweep-info-lens").selectOption("forward");
  await page.getByTestId("field-sweep-info-na").selectOption("0.5");
  await page.getByTestId("sweep-python").click();
  const code = page.getByTestId("python-code");
  await expect(code).toContainText('WANT = ["pattern"]');
  await expect(code).toContainText("# the engine's NAs; the lens of NA 0.5");
  await expect(code).toContainText("Fraction of the position information a forward lens of NA 0.5 collects");
});
