import test from "node:test";
import assert from "node:assert/strict";
import { intersections, residualPlans } from "./residual.js";
import { budget, overlaps } from "./recovery.js";

test("Residual pilots and full study use separate traffic seeds", () => {
  assert.deepEqual(residualPlans.map(budget), [22,930]);
  assert.ok(residualPlans.every(p => !overlaps(p) && p.train_start >= 60000));
  assert.ok(residualPlans[1].train_start > residualPlans[0].test_start + 4);
});

test("Intersection totals preserve legal opportunities and chosen actions", () => {
  assert.deepEqual(intersections([
    {sites: {B:[2,1,1,0,2,0], A:[1,0,0,1,0,1]}},
    {sites: {B:[1,1,0,0,1,0]}}
  ]), [["B",3,2,1,0,3,0],["A",1,0,0,1,0,1]]);
});
