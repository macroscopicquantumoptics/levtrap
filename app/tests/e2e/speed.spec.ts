/**
 * #165: a slow solve says how long it will take, and why, while it runs.
 */
import { expect, test } from "@playwright/test";
import { open, selectPart, setField, settled } from "./helpers";

test("a 6 µm sphere: the engine line gives an estimate in words while it computes", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=tweezer");
  await settled(page);
  const line = page.getByTestId("engine-status");
  await selectPart(page, "particle");
  // ka = 2π · 6 µm / 1064 nm ≈ 35: about 15 s natively
  await setField(page, "particle-radius", "6000 nm");
  await expect(line).toHaveText(/^Computing, about \d+ (s|min): a large sphere, ka ≈ 35$/, { timeout: 10_000 });
  // and once it is done, the time it took
  await expect(line).toHaveText(/^Computed in /, { timeout: 200_000 });
});
