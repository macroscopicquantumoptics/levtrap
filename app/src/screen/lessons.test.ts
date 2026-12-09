/**
 * Learning mode (#142): each lesson's right choice and its reveal, from the
 * engine (python3, as in CI), so no lesson promises what the engine does not
 * compute.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Result, Setup, SolveResponse } from "../engine/types.ts";
import { LESSONS, lessonSetups, scoreText } from "./lessons.ts";
import { PRESETS } from "./presets.ts";
import { RECORDED } from "./recorded.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const CODE = "import sys\nsys.path.insert(0, 'src')\nfrom levtrap.solve import solve_json\nprint(solve_json(sys.stdin.read(), '[]'))";

function solve(setup: Setup): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.PYTHON ?? "python3", ["-c", CODE], { cwd: repo });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`the engine exited with ${code}: ${err}`));
      const response = JSON.parse(out) as SolveResponse;
      if (response.ok) resolve(response.result);
      else reject(new Error(response.error));
    });
    child.stdin.end(JSON.stringify(setup));
  });
}

/** The right choice of each lesson, and what its reveal says. */
const WANT: Record<string, [string, RegExp]> = {
  power: ["sqrt2", /^It swings 1\.4\d times faster along x: 227 kHz becomes 32\d kHz\.$/],
  radius: ["further", /^It rests 1\.\d+ µm past the focus instead of 216 nm\.$/],
  na: ["stiffer", /^It swings 1\.\d+ times as fast along x/],
  rf: ["lost", /^The voltage's push, Mathieu q, grows from 0\.32 to 1\.27, past the 0\.91 where the trap stops holding\.$/],
  dark: ["pushed", /^The particle sits where the light is 1\.4 % as bright as the brightest spot nearby\.$/],
};

test("five lessons, each with a question, choices and two sentences of why", () => {
  assert.equal(LESSONS.length, 5);
  for (const l of LESSONS) {
    assert.ok(WANT[l.id], `${l.id} is pinned below`);
    assert.ok(l.choices.some((c) => c.id === WANT[l.id][0]), `${l.id}: the right choice is offered`);
    assert.match(l.question, /\?$/);
    assert.equal(l.why.split(/(?<=\.) (?=[A-Z])/).length, 2, `${l.id}: two sentences`);
  }
  assert.equal(scoreText({ guesses: {} }), "No guesses yet");
  assert.equal(scoreText({ guesses: { power: true, rf: false } }), "1 of 2 guessed right");
});

test("each lesson's right choice and reveal, from the engine", { timeout: 600_000 }, async () => {
  await Promise.all(
    LESSONS.map(async (l) => {
      const preset = PRESETS.find((p) => p.id === l.preset)!;
      const [, changed] = lessonSetups(l, preset.setup);
      const before = RECORDED[l.preset]!;
      const after = l.change ? await solve(changed) : before;
      assert.equal(l.answer(before, after), WANT[l.id][0], l.id);
      assert.match(l.reveal(before, after), WANT[l.id][1], l.id);
    }),
  );
});
