import { test } from "node:test";
import assert from "node:assert/strict";
import {
  budget,
  overlaps,
  presets,
  diagnose,
  probability,
} from "./recovery.js";
test("Three disjoint ranges and exact run counts", () => {
  assert.deepEqual(presets.map(budget), [22, 930]);
  assert.ok(!presets.some(overlaps));
  assert.ok(overlaps({ ...presets[1], valid_start: 51299 }));
  assert.ok(overlaps({ ...presets[1], test_start: 53009 }));
});
test("No chance to act is distinct from delegation and saturated intervention", () => {
  const a = { decisions: 10, overrides: 0, p_hold: 0.9 };
  assert.equal(diagnose([]), "No eligible actions");
  assert.equal(diagnose([a]), "No intervention");
  assert.equal(
    diagnose([{ decisions: 100, overrides: 95 }]),
    "High intervention rate",
  );
  assert.equal(probability([a, { decisions: 30, p_hold: 0.1 }], "p_hold"), 0.3);
});
