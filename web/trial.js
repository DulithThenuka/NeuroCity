// Preserve shared OSM node IDs, including grade separation at crossings.
export function network(raw, map) {
  const byId = new Map(map.roads.map((w) => [w.id, w]));
  const roads = [],
    signals = [];
  for (const f of raw.elements) {
    const t = f.tags || {};
    if (f.type === "node" && t.highway === "traffic_signals")
      signals.push(f.id);
    const w = byId.get(f.id);
    if (
      f.type !== "way" ||
      !w ||
      !Array.isArray(f.nodes) ||
      f.nodes.length !== w.pts.length ||
      !f.nodes.every(Number.isSafeInteger)
    )
      continue;
    if (
      !/^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service)(_link)?$/.test(
        t.highway,
      ) ||
      ["private", "no"].includes(t.motor_vehicle || t.vehicle || t.access)
    )
      continue;
    const reverse = t.oneway === "-1";
    const one =
      reverse ||
      ["yes", "1", "true"].includes(t.oneway) ||
      (t.oneway == null &&
        (t.junction === "roundabout" || t.highway === "motorway"));
    const limit =
      parseFloat(t.maxspeed) *
      (String(t.maxspeed).includes("mph") ? 1.60934 : 1);
    const speed = Math.min(
      35,
      Math.max(2, (limit || (w.major ? 50 : 30)) / 3.6),
    );
    const lanes = Math.max(
      1,
      Math.min(8, Math.floor((parseInt(t.lanes) || 1) / (one ? 1 : 2))),
    );
    const points = w.pts.map((p) => p.map((v) => +v.toFixed(2))),
      nodes = f.nodes.slice();
    if (reverse) {
      nodes.reverse();
      points.reverse();
    }
    roads.push({ id: w.id, nodes, points, lanes, one, speed });
  }
  return { roads, signals };
}

export function between(a, b, t) {
  const next = new Map(b.map((row) => [row[0], row]));
  return a.map((row) => {
    const [k, x, y, angle, halt] = row,
      end = next.get(k);
    if (!end) return row;
    return [
      k,
      x + (end[1] - x) * t,
      y + (end[2] - y) * t,
      angle + (((end[3] - angle + 540) % 360) - 180) * t,
      halt,
    ];
  });
}
