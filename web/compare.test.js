import {test} from "node:test";
import assert from "node:assert/strict";
import {aggregate, budget, overlaps, labels} from "./compare.js";

test("Full study uses separate seeds and counts each candidate", () => {
  const p = {train:50,validation:10,test:30,candidates:3,valid_start:2000,test_start:6000};
  assert.equal(budget(p),350);
  assert.equal(overlaps(p,42),false);
  assert.equal(overlaps(p,1951),true);
  assert.equal(overlaps(p,1950),false);
});
test("Only held-out episodes enter comparison", () => {
  const rows = labels.flatMap(policy=>["train","validation","test","test"].map((stage,i)=>({stage,policy,wait:i})));
  assert.deepEqual(aggregate(rows).map(r=>r.wait),[2.5,2.5,2.5,2.5]);
});
