import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SETUP } from "../engine/setup.ts";
import { AUTOSAVE_KEY, forgetSetup, PIN_KEY, restorePin, restoreSetup, savedNote, savePin, saveSetup, usableResult, type SavedResult, type Store } from "./autosave.ts";
import { canonical, paulAxisOf, withParticle } from "./model.ts";
import { PRESETS } from "./presets.ts";
import { RECORDED } from "./recorded.ts";

function memory(): Store & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

const tweezer = PRESETS[0];
const paul = PRESETS.find((p) => p.id === "paul-linear")!;

test("a saved setup comes back as it was, with its preset", () => {
  const store = memory();
  const edited = withParticle(paul.setup, { radius: 2e-7 });
  saveSetup(store, edited, paul);
  const r = restoreSetup(store, tweezer);
  assert.equal(r.kind, "restored");
  assert.ok(r.kind === "restored");
  assert.deepEqual(r.setup, edited);
  assert.equal(r.preset.id, "paul-linear");
});

test("a Paul trap saved before the axis option opens along z; one turned to y keeps its axis", () => {
  const store = memory();
  // as saved by an earlier version: no axis key at all
  const old = JSON.parse(JSON.stringify(paul.setup)) as typeof paul.setup;
  const trap = old.trap.fields.find((f) => f.kind === "paul")!;
  assert.ok(trap.kind === "paul" && !("axis" in trap));
  saveSetup(store, old, paul);
  const r = restoreSetup(store, tweezer);
  assert.ok(r.kind === "restored");
  assert.deepEqual(r.setup, old);
  const restored = r.setup.trap.fields.find((f) => f.kind === "paul")!;
  assert.equal(restored.kind === "paul" && paulAxisOf(restored), "z");

  const turned = { ...old, trap: { fields: old.trap.fields.map((f) => (f.kind === "paul" ? { ...f, axis: "y" as const } : f)) } };
  saveSetup(store, turned, paul);
  const back = restoreSetup(store, tweezer);
  assert.ok(back.kind === "restored");
  assert.deepEqual(back.setup, turned);

  const wrong = { ...old, trap: { fields: old.trap.fields.map((f) => (f.kind === "paul" ? { ...f, axis: "w" } : f)) } };
  store.setItem(AUTOSAVE_KEY, JSON.stringify({ format: 1, setup: wrong, preset: "paul-linear" }));
  assert.deepEqual(restoreSetup(store, tweezer), { kind: "refused", reason: "trap.fields[0].axis must be one of 'x', 'y', 'z'" });
});

test("nothing saved: nothing restored", () => {
  assert.deepEqual(restoreSetup(memory(), tweezer), { kind: "none" });
});

test("a saved setup that no longer validates is refused, with the reason", () => {
  const store = memory();
  saveSetup(store, withParticle(DEFAULT_SETUP, { radius: -1 }), tweezer);
  assert.deepEqual(restoreSetup(store, tweezer), { kind: "refused", reason: "particle.radius must be greater than 0" });
  store.setItem(AUTOSAVE_KEY, "{not json");
  assert.equal(restoreSetup(store, tweezer).kind, "refused");
  store.setItem(AUTOSAVE_KEY, JSON.stringify({ format: 99, setup: DEFAULT_SETUP, preset: "tweezer" }));
  assert.deepEqual(restoreSetup(store, tweezer), { kind: "refused", reason: "it was saved in a format this version does not read" });
});

test("a blocked storage is not an error", () => {
  const blocked: Store = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };
  saveSetup(blocked, DEFAULT_SETUP, tweezer);
  forgetSetup(blocked);
  assert.deepEqual(restoreSetup(blocked, tweezer), { kind: "none" });
});

test("an unknown preset id falls back", () => {
  const store = memory();
  store.setItem(AUTOSAVE_KEY, JSON.stringify({ format: 1, setup: DEFAULT_SETUP, preset: "gone" }));
  const r = restoreSetup(store, tweezer);
  assert.ok(r.kind === "restored" && r.preset.id === "tweezer");
});

// --- the last result, kept with the setup (#120) ---------------------------------------------

const BUILD = "0.1.0+c48e3c4";
const edited = withParticle(tweezer.setup, { radius: 2e-7 });
const kept = (setup = edited, build = BUILD): SavedResult => ({
  key: canonical(setup),
  build,
  result: RECORDED.tweezer!,
  engine: "0.1.0+c48e3c4",
  computed: "2026-12-01T09:30:00.000Z",
});

test("the last result comes back with its setup when this build computed it (#120)", () => {
  const store = memory();
  saveSetup(store, edited, tweezer, kept());
  const r = restoreSetup(store, tweezer, BUILD);
  assert.ok(r.kind === "restored");
  assert.deepEqual(r.setup, edited);
  assert.deepEqual(r.result, kept());
});

test("a last result from another build, or with no build to tell, is not shown", () => {
  const store = memory();
  saveSetup(store, edited, tweezer, kept());
  const other = restoreSetup(store, tweezer, "0.1.1+d00d00d");
  assert.ok(other.kind === "restored" && other.result === undefined, "another build");
  // a page whose build does not pin its code down (lib/version.ts resultBuild: null) shows none
  const none = restoreSetup(store, tweezer, null);
  assert.ok(none.kind === "restored" && none.result === undefined, "no build");
  // the setup itself still opens
  assert.deepEqual(none.kind === "restored" && none.setup, edited);
});

test("a last result for another setup is neither saved nor shown", () => {
  const store = memory();
  // computed for the preset, saved with the edited setup: dropped on the way in
  saveSetup(store, edited, tweezer, kept(tweezer.setup));
  assert.equal((JSON.parse(store.data.get(AUTOSAVE_KEY)!) as { result?: unknown }).result, undefined);
  // and if one is there all the same (edited by hand, or an older page), it is not shown
  store.setItem(AUTOSAVE_KEY, JSON.stringify({ format: 1, setup: edited, preset: "tweezer", result: kept(tweezer.setup) }));
  const r = restoreSetup(store, tweezer, BUILD);
  assert.ok(r.kind === "restored" && r.result === undefined);
});

test("a damaged last result is not shown, and does not stop the setup opening", () => {
  const store = memory();
  for (const result of [null, 3, { stable: true }, { ...RECORDED.tweezer!, modes: "x" }]) {
    store.setItem(AUTOSAVE_KEY, JSON.stringify({ format: 1, setup: edited, preset: "tweezer", result: { ...kept(), result } }));
    const r = restoreSetup(store, tweezer, BUILD);
    assert.ok(r.kind === "restored" && r.result === undefined, JSON.stringify(result));
  }
  assert.equal(usableResult(undefined, edited, BUILD), null);
});

test("a storage too full for the result still keeps the setup", () => {
  const store = memory();
  const tight: Store = {
    ...store,
    setItem: (k, v) => {
      if (v.length > 5000) throw new Error("QuotaExceededError");
      store.setItem(k, v);
    },
  };
  saveSetup(tight, edited, tweezer, kept());
  const r = restoreSetup(store, tweezer, BUILD);
  assert.ok(r.kind === "restored" && r.result === undefined);
  assert.deepEqual(r.setup, edited);
});

test("the saved result's tooltip names its engine and when, not as a raw timestamp", () => {
  const note = savedNote({ ...kept(), engine: "0.1.0+c48e3c4", computed: "2026-12-01T09:30:00.000Z" });
  assert.match(note, /^The result saved with this setup on your last visit \(levtrap 0\.1\.0\+c48e3c4, computed .*2026.*\)\. The engine is computing it again\.$/);
  assert.doesNotMatch(note, /T09:30:00/);
  // no time, or one that cannot be read: left out
  for (const computed of [null, "yesterday"]) assert.equal(savedNote({ ...kept(), engine: "", computed }), "The result saved with this setup on your last visit (this build). The engine is computing it again.");
});

test("a storage too full for the pinned result still keeps the pin", () => {
  const store = memory();
  const tight: Store = {
    ...store,
    setItem: (k, v) => {
      if (v.length > 5000) throw new Error("QuotaExceededError");
      store.setItem(k, v);
    },
  };
  savePin(tight, { setup: edited, name: "Optical tweezer · edited", result: kept() });
  assert.deepEqual(restorePin(store, BUILD), { setup: edited, name: "Optical tweezer · edited", result: null });
});

// --- the pinned setup (#120) ---------------------------------------------------------------

test("a pinned setup comes back with its result when this build computed it", () => {
  const store = memory();
  savePin(store, { setup: edited, name: "Optical tweezer · edited", result: kept() });
  assert.deepEqual(restorePin(store, BUILD), { setup: edited, name: "Optical tweezer · edited", result: kept() });
  // another build: the setup stays pinned, its result is computed again
  assert.deepEqual(restorePin(store, "0.2.0+0000000"), { setup: edited, name: "Optical tweezer · edited", result: null });
  assert.deepEqual(restorePin(store, null)?.result, null);
});

test("unpinning forgets the pin; a pin that cannot be read is dropped", () => {
  const store = memory();
  savePin(store, { setup: edited, name: "x", result: null });
  assert.ok(store.data.has(PIN_KEY));
  savePin(store, null);
  assert.equal(store.data.has(PIN_KEY), false);
  assert.equal(restorePin(store, BUILD), null);
  for (const text of ["{not json", JSON.stringify({ format: 2, setup: edited, name: "x" }), JSON.stringify({ format: 1, setup: withParticle(edited, { radius: -1 }), name: "x" })]) {
    store.setItem(PIN_KEY, text);
    assert.equal(restorePin(store, BUILD), null, text);
  }
});

test("the pin and the autosave are kept apart", () => {
  const store = memory();
  saveSetup(store, edited, tweezer);
  savePin(store, { setup: paul.setup, name: "Linear Paul trap", result: null });
  const r = restoreSetup(store, tweezer, BUILD);
  assert.ok(r.kind === "restored");
  assert.deepEqual(r.setup, edited);
  assert.deepEqual(restorePin(store, BUILD)?.setup, paul.setup);
});
