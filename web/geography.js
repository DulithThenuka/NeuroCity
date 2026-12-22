// Local east/north metres around central Colombo.
const east = 111320 * Math.cos((6.93 * Math.PI) / 180);
export const xy = ({ lat, lon }) => [
  (lon - 79.8505) * east,
  (lat - 6.93) * 110590,
];
export const gps = ([x, y]) => [6.93 + y / 110590, 79.8505 + x / east];
export const inside = ({ lat, lon }) =>
  lat >= 6.913 && lat <= 6.947 && lon >= 79.832 && lon <= 79.869;
const valid = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon);
const same = (a, b) => a.lat === b.lat && a.lon === b.lon;
export function altitude(t) {
  const h = String(t.height || "")
    .trim()
    .match(/^([0-9.]+)\s*(m|ft|')?$/i);
  const m =
    h && Number(h[1]) * (h[2] && h[2].toLowerCase() !== "m" ? 0.3048 : 1);
  if (m > 0 && m < 600) return [m, "OSM height"];
  const levels = Number(t["building:levels"]);
  return levels > 0 && levels < 150
    ? [levels * 3.2, "Estimated from levels"]
    : [9.6, "Estimated default"];
}
export function rings(parts) {
  const pending = parts
    .filter((p) => p?.length > 1 && p.every(valid))
    .map((p) => p.slice());
  const out = [];
  while (pending.length) {
    let path = pending.pop();
    while (!same(path[0], path.at(-1))) {
      const idx = pending.findIndex(
        (p) => same(p[0], path.at(-1)) || same(p.at(-1), path.at(-1)),
      );
      if (idx < 0) break;
      let [piece] = pending.splice(idx, 1);
      if (!same(path.at(-1), piece[0])) piece.reverse();
      path = path.concat(piece.slice(1));
    }
    if (path.length >= 4 && same(path[0], path.at(-1))) out.push(path);
  }
  return out;
}
export function parseMap(raw) {
  if (!Array.isArray(raw?.elements) || raw.remark)
    throw Error("Expected complete Overpass JSON with geometry.");
  const roads = [],
    buildings = [],
    water = [],
    parks = [],
    coast = [],
    signals = [],
    uses = new Map();
  for (const f of raw.elements) {
    const t = f.tags || {},
      name = String(t["name:en"] || t.name || ""),
      geo = f.geometry;
    if (
      f.type === "node" &&
      t.highway === "traffic_signals" &&
      valid(f) &&
      inside(f)
    )
      signals.push(xy(f));
    if (f.type === "relation" && t.natural === "water") {
      for (const part of rings(
        f.members.filter((m) => m.role !== "inner").map((m) => m.geometry),
      ))
        water.push(part.map(xy));
    }
    if (
      f.type !== "way" ||
      !Array.isArray(geo) ||
      geo.length < 2 ||
      !geo.every(valid) ||
      !geo.some(inside)
    )
      continue;
    const pts = geo.map(xy);
    const item = {
      id: f.id,
      pts,
      name,
      center: pts.reduce(
        ([x, y], [a, b]) => [x + a / pts.length, y + b / pts.length],
        [0, 0],
      ),
    };
    if (t.highway) {
      let length = 0;
      const dist = pts.map(([x, y], i) =>
        i ? (length += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1])) : 0,
      );
      if (length < 1) continue;
      roads.push({
        ...item,
        kind: t.highway,
        dist,
        length,
        major: /^(primary|secondary|trunk|motorway|tertiary)/.test(t.highway),
      });
      for (const [i, id] of (f.nodes || []).entries()) {
        if (!pts[i] || !inside(geo[i])) continue;
        const entry = uses.get(id) || { point: pts[i], neighbors: new Set() };
        if (i) entry.neighbors.add(f.nodes[i - 1]);
        if (i + 1 < f.nodes.length) entry.neighbors.add(f.nodes[i + 1]);
        uses.set(id, entry);
      }
    } else if (t.natural === "coastline") coast.push(pts);
    else if (pts.length >= 4 && same(geo[0], geo.at(-1))) {
      if (t.building && t.building !== "no") {
        const [height, source] = altitude(t);
        buildings.push({ ...item, kind: t.building, height, source });
      } else if (t.natural === "water") water.push(pts);
      else if (t.leisure === "park") parks.push(pts);
    }
  }
  if (!roads.length || !buildings.length)
    throw Error(
      "No usable Colombo roads or buildings. Use the supplied Overpass query.",
    );
  return {
    roads,
    buildings,
    parks,
    coast,
    water,
    signals,
    junctions: [...uses.values()]
      .filter((x) => x.neighbors.size >= 3)
      .map((x) => x.point),
  };
}
export function along(road, offset) {
  const { pts, dist, length } = road;
  const s = ((offset % length) + length) % length;
  let i = 1;
  while (i < dist.length - 1 && dist[i] <= s) i++;
  const t = (s - dist[i - 1]) / (dist[i] - dist[i - 1] || 1);
  return pts[i - 1].map((v, k) => v + (pts[i][k] - v) * t);
}
