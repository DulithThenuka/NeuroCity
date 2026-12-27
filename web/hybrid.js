export const presets = [
  {
    train: 2,
    repeats: 2,
    test: 3,
    train_start: 11000,
    test_start: 17000,
    weight: 1,
  },
  {
    train: 100,
    repeats: 3,
    test: 50,
    train_start: 21000,
    test_start: 31000,
    weight: 1,
  },
];
export const budget = (p) => p.train * p.repeats + p.test * (3 + 3 * p.repeats);
export const overlaps = (p) =>
  p.train_start < p.test_start + p.test &&
  p.test_start < p.train_start + p.train * p.repeats;
export const names = {
  Hybrid: "Hybrid PPO",
  Actuated: "Actuated",
  Pressure: "Max pressure¹",
  Fixed: "Fixed time",
  Ungated: "Gate off",
  Local: "Local only",
};
export const metrics = {
  wait: "Mean stopped time (s)",
  kg: "CO₂ per run (kg)",
  arrived: "Completed trips",
  burden: "Delay incl. entry (s)",
};
export const mean = (rows, key) =>
  rows.reduce((s, r) => s + r[key], 0) / rows.length;
export const select = (rows, p) => rows.filter((r) => r.policy === p);
export const diff = (rows, p, k) => {
  const index = new Map(select(rows, p).map((r) => [r.seed, r[k]]));
  return select(rows, "Hybrid").map((r) => ({
    seed: r.seed,
    value: r[k] - index.get(r.seed),
  }));
};
