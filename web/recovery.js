export const presets = [
  {
    train: 2,
    repeats: 1,
    validation: 2,
    test: 4,
    train_start: 41000,
    valid_start: 43000,
    test_start: 45000,
    weight: 1,
  },
  {
    train: 100,
    repeats: 3,
    validation: 10,
    test: 50,
    train_start: 51000,
    valid_start: 53000,
    test_start: 55000,
    weight: 1,
  },
];
export const budget = (p) =>
  2 * p.train * p.repeats +
  p.validation * (1 + 4 * p.repeats) +
  p.test * (1 + p.repeats);
export function overlaps(p) {
  const spans = [
    [p.train_start, p.train * p.repeats],
    [p.valid_start, p.validation],
    [p.test_start, p.test],
  ].sort((a, b) => a[0] - b[0]);
  return spans.slice(1).some(([s], i) => s < spans[i][0] + spans[i][1]);
}
export const total = (rs, k) => rs.reduce((n, r) => n + r[k], 0);
export function diagnose(rs) {
  const n = total(rs, "decisions"),
    m = total(rs, "overrides");
  return !n
    ? "No eligible actions"
    : !m
      ? "No intervention"
      : m === n
        ? "Always intervenes"
        : m / n < 0.01
          ? "Rare interventions"
          : m / n > 0.9
            ? "High intervention rate"
            : "Mixed actions";
}
export function probability(rs, key) {
  const n = total(rs, "decisions");
  return n ? rs.reduce((s, r) => s + r[key] * r.decisions, 0) / n : null;
}
