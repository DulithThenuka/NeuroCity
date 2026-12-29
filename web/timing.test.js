import test from "node:test";
import assert from "node:assert/strict";
import { paired,sites } from "./timing.js";

test("Matched signal probes are independent of row order",()=>{
  const a={policy:"Actuated",seed:1,trips:"one",wait:5};
  const b={...a,policy:"Extend",wait:7};
  assert.equal(paired([b,a])[0].delta,2);
  assert.throws(()=>paired([a,{...b,trips:"two"}]),/mismatch/);
});
test("Counts retain inactive intersections and zero values",()=>{
  assert.deepEqual(sites([{sites:{X:{checks:1},Y:{}}},{sites:{X:{checks:3,cut:0}}}]),
  [{id:"X",checks:4,cut:0},{id:"Y"}]);
});
