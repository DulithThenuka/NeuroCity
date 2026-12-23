import test from "node:test";
import assert from "node:assert/strict";
import {
  samples,
  example,
  heavy,
  watchlist,
  stops,
  sweep,
} from "./telemetry.js";
const rows = example.split("\n");
test("CSV series sorts by time and preserves zero values", () => {
  const data = samples(
    [rows[0], rows[2], rows[1], "2025-12-31T12:00:00Z,0,-5,0"].join("\n"),
  );
  assert.equal(data.length, 3);
  assert.equal(data[0].temperature, -5);
  assert.equal(data[0].humidity, 0);
  assert.ok(data[1].time < data[2].time);
});
test("CSV rejects duplicates, missing or impossible measurements and invalid timestamps", () => {
  for (const line of [
    rows[1],
    "now,1,2,3",
    "2025-01-01T00:00:00Z,,2,4",
    "2025-01-01T00:00:00Z,2,3,120",
    "2025-01-01T00:00:00Z,-1,20,30",
  ])
    assert.throws(() => samples([rows[0], rows[1], line].join("\n")));
});
test("demand chart and alerts follow the same road model", () => {
  const roads = [
    { major: true, id: 2, length: 125 },
    { major: false, id: 2, length: 50 },
  ];
  const points = sweep(roads);
  assert.equal(points[0].heavy, 0);
  assert.equal(points.at(-1).heavy, 100);
  assert.equal(watchlist(roads, 160).length, 1);
  assert.equal(heavy({ total: 0 }), 0);
});
test("tour uses available landmarks then separated tall buildings", () => {
  const buildings = [0, 1, 2].map((i) => ({
    id: i,
    center: [150 * i, 0],
    height: 10 * i,
  }));
  assert.deepEqual(
    stops({ buildings }, [buildings[0]]).map((o) => o.id),
    [0, 2, 1],
  );
});
