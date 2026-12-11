/** #52, #108: the WS2 bottle-beam dark trap, the setup of a verified paper. */
import { expect, test } from "@playwright/test";
import { open, partButton, settled, shot, fromStripMenu, showLabels } from "./helpers";

test("the WS2 bottle beam is offered as a checked paper's setup, and opens a dark trap", async ({ page }) => {
  await open(page, "preset=tweezer");
  await page.getByTestId("file-menu").click();
  await page.getByTestId("open-presets").click();
  await expect(page.getByTestId("preset-ws2-bottle-illustrative")).toHaveCount(0);
  // the setup of Illetschek et al. with the authors' beam (#108); the rest is in Help → Validation (#119)
  await expect(page.getByTestId("preset-ws2-bottle-badge")).toHaveText("from a checked paper");
  // the picture shows its card, below the fold of the picker's list
  await page.getByTestId("preset-ws2-bottle").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("preset-ws2-bottle-badge")).toBeInViewport();
  await shot(page, "presets-ws2-desktop-light");
  await page.getByTestId("preset-ws2-bottle").click();
  await expect(page.getByTestId("presets")).toBeHidden();
  // the recorded result: held above the dark focus by the force, but its circular polarisation spirals it out in vacuum (#101)
  await expect(page.getByTestId("verdict")).toContainText("at this pressure it spirals out");
  // #170: the headline dark trap says "dark" even while it spirals, and the hint names the design's polarisation as the cause
  await expect(page.getByTestId("verdict")).toContainText("It is a dark trap: the particle sits where the light is");
  // where it rests is under More numbers → Position, not in the verdict (#220)
  await expect(page.getByTestId("verdict")).not.toContainText("downstream of the focus");
  await showLabels(page);
  await expect(partButton(page, "field:1")).toContainText("LG");
  await shot(page, "scene-ws2-desktop-light");
});

test("the WS2 dark trap's scattered light by multipole, shown under More (#80, #108)", async ({ page }) => {
  await open(page, "preset=ws2-bottle");
  await settled(page);
  await fromStripMenu(page, "more");
  // #170: how dark the trap is, as a row of its own
  await expect(page.getByTestId("more-light")).toHaveText(/^\d\.\d % of the peak \(dark\)$/);
  const row = page.getByTestId("more-multipoles");
  await expect(page.getByTestId("more-numbers")).toContainText("Scattered by multipole");
  await expect(row).toHaveText(/^MD 5\d\.\d % · MQ 3\d\.\d % · EQ \d\.\d\d %$/);
  await row.click();
  await expect(page.getByTestId("formula")).toHaveAttribute("data-formula", "multipole-power");
  await expect(page.getByTestId("explain")).toContainText("Scattered power by multipole");
  await expect(page.getByTestId("explain")).toContainText("magnetic dipole; 52.8 % for a plane wave on the same sphere");
  await shot(page, "multipoles-ws2-desktop-light");
});

test("the multipole shares in the dark scheme (#80)", async ({ page }) => {
  await open(page, "preset=ws2-bottle", "desktop", "dark");
  await settled(page);
  await fromStripMenu(page, "more");
  await page.getByTestId("more-multipoles").click();
  await expect(page.getByTestId("explain")).toContainText("Scattered power by multipole");
  await shot(page, "multipoles-ws2-desktop-dark");
});

test("a small silica sphere in the tweezer is an electric dipole (#80)", async ({ page }) => {
  await open(page, "preset=tweezer");
  await settled(page);
  await fromStripMenu(page, "more");
  await expect(page.getByTestId("more-multipoles")).toHaveText(/^ED 99\.\d %/);
});
