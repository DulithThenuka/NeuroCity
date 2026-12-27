export const labels = ["Fixed", "Actuated", "DQN", "Dueling"];
export const names = ["Fixed time", "Actuated", "Original DQN", "Dueling DDQN"];
export const colors = ["#94b1cd", "#56bbff", "#baa0ff", "#45e7bf"];
export const mean = (rows, k) =>
  rows.reduce((n, r) => n + r[k], 0) / rows.length;
export const metrics = {
  wait: "Mean stop · s",
  kg: "Total CO₂ · kg",
  arrived: "Arrivals",
  burden: "Combined delay · s",
};
export function aggregate(rows) {
  return labels.map((policy) => {
    const subset = rows.filter(
      (r) => r.policy === policy && r.stage === "test",
    );
    return Object.fromEntries(
      [
        ...Object.keys(metrics),
        "entered",
        "scheduled",
        "overrides",
        "decisions",
      ].map((k) => [k, mean(subset, k)]),
    );
  });
}
export function budget(p) {
  return (
    p.train * (1 + Number(p.candidates)) +
    p.validation * p.candidates +
    4 * p.test
  );
}
export function overlaps(p, start) {
  const parts = [
    [start, p.train],
    [p.valid_start, p.validation],
    [p.test_start, p.test],
  ].sort((a, b) => a[0] - b[0]);
  return parts.some(
    ([s, n], i) =>
      s + n > 100000 || (i > 0 && s < parts[i - 1][0] + parts[i - 1][1]),
  );
}
