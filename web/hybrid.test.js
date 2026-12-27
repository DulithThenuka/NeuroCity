import test from "node:test";
import assert from "node:assert/strict";
import { budget, overlaps, presets, diff } from "./hybrid.js";
test("Disjoint training repetitions and matched test budget", () => {
  assert.deepEqual(presets.map(budget), [31, 900]);
  assert.equal(overlaps(presets[1]), false);
  assert.equal(overlaps({ ...presets[1], test_start: 21299 }), true);
  assert.equal(overlaps({ ...presets[1], test_start: 21300 }), false);
});
test("Paired plot aligns seeds even when policies are reordered", () => {
  const rows = [
    ["Hybrid", 11, 2],
    ["Hybrid", 12, 3],
    ["Actuated", 12, 7],
    ["Actuated", 11, 1],
  ].map(([policy, seed, wait]) => ({ policy, seed, wait }));
  assert.deepEqual(
    diff(rows, "Actuated", "wait").map((r) => r.value),
    [1, -4],
  );
});
