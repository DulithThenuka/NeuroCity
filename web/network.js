export const nodes = Array.from("ABC").flatMap((l) =>
  [0, 1, 2].map((i) => l + i),
);
export const position = (n) => [
  (n.charCodeAt(0) - 64) * 200,
  (+n[1] + 1) * 200,
];
export const segments = [];
for (let y = 200; y <= 600; y += 200)
  for (let x = 0; x < 800; x += 200)
    segments.push([x, y, x + 200, y], [y, x, y, x + 200]);

export function measure(frame, incident) {
  const links = segments.map(([x, y, u, v]) => ({
    x,
    y,
    u,
    v,
    n: 0,
    speed: 0,
    co2: 0,
    queue: 0,
    blocked: x === 200 && y === 400 && u === 400 ? incident : "clear",
  }));
  for (const [, a, b, s, c] of frame.cars) {
    const link = links.reduce(
      (best, l) => {
        const d = Math.hypot(
          a - Math.max(l.x, Math.min(a, l.u)),
          b - Math.max(l.y, Math.min(b, l.v)),
        );
        return d < best.d ? { d, l } : best;
      },
      { d: Infinity },
    ).l;
    link.n++;
    link.speed += s;
    link.co2 += c;
    if (s < 0.1) link.queue++;
  }
  for (const l of links) {
    l.limit = l.blocked === "flood" ? 3 : 13.89;
    l.velocity = l.n ? l.speed / l.n : l.limit;
    l.delay = Math.max(0, 1 - l.velocity / 13.89);
  }
  return links;
}
// Enumerate all simple routes on the nine-node grid. Costs are snapshot estimates.
export function routes(links, start, end) {
  const paths = [];
  function visit(path, seconds, exposure) {
    const node = path.at(-1);
    if (node === end) {
      paths.push({ path, seconds, exposure, metres: (path.length - 1) * 200 });
      return;
    }
    const [x, y] = position(node);
    for (const next of nodes) {
      if (path.includes(next)) continue;
      const [u, v] = position(next);
      if (Math.abs(x - u) + Math.abs(y - v) !== 200) continue;
      const edge = links.find(
        (l) =>
          l.x === Math.min(x, u) &&
          l.y === Math.min(y, v) &&
          l.u === Math.max(x, u) &&
          l.v === Math.max(y, v),
      );
      if (edge.blocked === "closure") continue;
      const t = 200 / Math.max(2, Math.min(edge.limit, edge.velocity));
      visit([...path, next], seconds + t, exposure + edge.co2 * t);
    }
  }
  visit([start], 0, 0);
  const best = (score) =>
    paths.reduce((a, b) => (score(a) <= score(b) ? a : b));
  const fastest = best((p) => p.seconds),
    clean = best((p) => p.exposure);
  return {
    Shortest: best((p) => p.metres),
    Fastest: fastest,
    Balanced: best(
      (p) =>
        p.seconds / fastest.seconds +
        p.exposure / Math.max(1, clean.exposure, fastest.exposure),
    ),
    Emergency: best((p) => p.seconds * 0.65 + (p.metres / 13.89) * 0.35),
  };
}

export function study(frames, scenario, policy, start, end) {
  const rows = [
    [
      "incident",
      "demand_pct",
      "seed",
      "controller",
      "time_s",
      "strategy",
      "route",
      "metres",
      "estimated_seconds",
      "corridor_co2_proxy_g",
    ],
  ];
  for (const f of frames) {
    const choices = routes(measure(f, scenario.incident), start, end);
    for (const [key, r] of Object.entries(choices))
      rows.push([
        scenario.incident,
        scenario.demand,
        scenario.seed,
        policy,
        f.t,
        key,
        r.path.join(">"),
        r.metres,
        r.seconds.toFixed(3),
        r.exposure.toFixed(3),
      ]);
  }
  return rows.map((r) => r.join(",")).join("\n");
}
