import assert from "node:assert/strict";
import { test } from "node:test";
import { isApple, modifierKey } from "./keys.ts";

test("⌘ on a Mac, Ctrl elsewhere (#119)", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
  const linux = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
  const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
  assert.equal(isApple("MacIntel", mac), true);
  assert.equal(isApple("macOS", mac), true);
  assert.equal(isApple("iPad", ""), true);
  assert.equal(isApple("Linux x86_64", linux), false);
  assert.equal(isApple("Win32", windows), false);
  assert.equal(isApple("", ""), false);
  assert.equal(modifierKey(true), "⌘");
  assert.equal(modifierKey(false), "Ctrl");
});
