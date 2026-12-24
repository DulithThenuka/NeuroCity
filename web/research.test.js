import test from "node:test";
import assert from "node:assert/strict";
import { score, selectedBin, policies, summary } from "./research.js";
test("summary preserves equal seed weights for each policy", () => {
  const rows = policies.flatMap((policy, i) =>
    [1, 3].map((wait) => ({
      policy,
      wait: wait + i,
      arrived: 10,
      scheduled: 12,
      kg: 5,
      entered: 12,
      burden: 3,
      peak: 4,
    })),
  );
  assert.deepEqual(
    summary(rows).map((r) => r.wait),
    [2, 3, 4, 5],
  );
});
test("west and south map cells use floor division", () => {
  assert.equal(selectedBin([[-1, -1, 37]], -5, -120), 37);
  assert.equal(selectedBin([[-1, -1, 37]], 5, -120), 0);
});
test("prediction and persistence MAE use the observed target", () => {
  assert.equal(
    score(
      [
        [50, 2, 1, 5],
        [55, 4, 6, 2],
      ],
      1,
    ),
    1.5,
  );
  assert.equal(
    score(
      [
        [50, 2, 1, 5],
        [55, 4, 6, 2],
      ],
      3,
    ),
    4,
  );
});
