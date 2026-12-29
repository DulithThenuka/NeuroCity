export const policies = ["Actuated", "Extend", "Shorten"];
export const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
export function sites(rows) {
  const result = new Map();
  for (const row of rows) {
    for (const [id, counts] of Object.entries(row.sites)) {
      const current = result.get(id) || {};
      for (const [k, v] of Object.entries(counts))
        current[k] = (current[k] || 0) + v;
      result.set(id, current);
    }
  }
  return [...result].map(([id, v]) => ({ ...v, id }));
}
export function paired(rows) {
  const base = new Map(
    rows.filter((r) => r.policy === "Actuated").map((r) => [r.seed, r]),
  );
  return rows.map((r) => {
    const b = base.get(r.seed);
    if (!b || r.trips !== b.trips) throw Error("Trip mismatch");
    return { ...r, delta: r.wait - b.wait };
  });
}
