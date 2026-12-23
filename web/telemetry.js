import { majorRoads, trafficStats, band } from "./cinematic.js";
export const heavy = (s) => (s.total ? (100 * s.totals[2]) / s.total : 0);
export function sweep(roads) {
  return Array.from({ length: 15 }, (_, i) => {
    const load = 20 + 10 * i,
      stats = trafficStats(roads, load);
    return { load, speed: stats.mean, heavy: heavy(stats) };
  });
}
export function watchlist(roads, load) {
  return majorRoads(roads)
    .filter((r) => band(r, load) === 2)
    .sort((a, b) => b.length - a.length)
    .slice(0, 8);
}
export function stops(map, places) {
  const unique = [...places];
  for (const b of [...map.buildings].sort((a, b) => b.height - a.height)) {
    if (unique.length >= 8) break;
    if (
      !unique.some(
        (p) =>
          p.id === b.id ||
          Math.hypot(p.center[0] - b.center[0], p.center[1] - b.center[1]) <
            125,
      )
    )
      unique.push(b);
  }
  return unique.slice(0, 8);
}
export function samples(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  if (
    header.trim() !== "timestamp,pm25,temperature,humidity" ||
    !lines.length ||
    lines.length > 10000
  )
    throw Error("Use the template header and 1–10,000 rows.");
  const seen = new Set();
  return lines
    .map((line, i) => {
      const fields = line.split(",").map((x) => x.trim());
      const time = Date.parse(fields[0]);
      const [pm25, temperature, humidity] = fields.slice(1).map(Number);
      if (
        fields.length !== 4 ||
        fields.some((x) => !x) ||
        !/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(fields[0]) ||
        ![time, pm25, temperature, humidity].every(Number.isFinite) ||
        pm25 < 0 ||
        humidity < 0 ||
        humidity > 100 ||
        seen.has(time)
      )
        throw Error("Invalid or duplicate reading on row " + (i + 2));
      seen.add(time);
      return { time, pm25, temperature, humidity };
    })
    .sort((a, b) => a.time - b.time);
}
export const example =
  "timestamp,pm25,temperature,humidity\n" +
  Array.from({ length: 24 }, (_, i) =>
    [
      new Date(Date.UTC(2026, 0, 1, i)).toISOString(),
      [
        14, 15, 17, 17, 23, 30, 28, 25, 21, 18, 15, 13, 12, 14, 16, 18, 20, 28,
        36, 32, 26, 23, 19, 16,
      ][i],
      Math.round(28 + 4 * Math.sin((i - 3) / 4)),
      Math.round(73 - 11 * Math.sin((i - 3) / 4)),
    ].join(","),
  ).join("\n");
