export const policies = ["Fixed", "Actuated", "Q", "DQN"];
export const colors = ["#91a9c2", "#58b6ff", "#bb9afa", "#46e7c0"];
export function mean(rows, get) {
  return rows.reduce((s, r) => s + get(r), 0) / rows.length;
}
export function summary(rows) {
  return policies.map((policy) => {
    const group = rows.filter((r) => r.policy === policy);
    return Object.fromEntries(
      ["wait", "kg", "arrived", "scheduled", "burden", "entered", "peak"].map(
        (k) => [k, mean(group, (r) => r[k])],
      ),
    );
  });
}
export function score(points, idx) {
  return mean(points, (r) => Math.abs(r[idx] - r[2]));
}
export function selectedBin(heat, x, y) {
  return (
    heat.find(
      (r) => r[0] === Math.floor(x / 125) && r[1] === Math.floor(y / 125),
    )?.[2] || 0
  );
}
