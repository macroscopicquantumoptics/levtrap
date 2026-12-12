/**
 * #165: a slow solve says how long it will take, and why, while it runs.
 */
import { expect, test } from "@playwright/test";
import { open, selectPart, setField, settled } from "./helpers";

test("a 6 µm sphere: the busy note gives an estimate in words while it computes (#165, #221)", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "preset=tweezer");
  await settled(page);
  const line = page.getByTestId("busy");
  await selectPart(page, "particle");
  // ka = 2π · 6 µm / 1064 nm ≈ 35: about 15 s natively
  await setField(page, "particle-radius", "6000 nm");
  await expect(line).toHaveText(/^Computing, about \d+ (s|min): a large sphere, ka ≈ 35$/, { timeout: 10_000 });
  // the whole of it on hover too
  await expect(line).toHaveAttribute("title", /^Computing, about \d+ (s|min): a large sphere, ka ≈ 35$/);
  // once it is done the note goes: a working engine shows nothing (#221)
  await expect(page.getByTestId("results")).toHaveAttribute("data-origin", "engine", { timeout: 200_000 });
  await expect(line).toHaveCount(0);
});
