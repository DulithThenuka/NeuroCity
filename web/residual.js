import { presets as base } from "./recovery.js";

export const residualPlans = base.map((plan) => ({
  ...plan,
  train_start: plan.train_start + 20000,
  valid_start: plan.valid_start + 20000,
  test_start: plan.test_start + 20000,
}));

export function intersections(rows) {
  const groups = new Map();
  for (const r of rows) {
    for (const [id, counts] of Object.entries(r.sites || {})) {
      const sums = groups.get(id) || counts.map(() => 0);
      groups.set(id, counts.map((n, i) => n + sums[i]));
    }
  }
  return [...groups].sort((a,b) => b[1][0] - a[1][0])
    .map(([id, counts]) => [id, ...counts]);
}
