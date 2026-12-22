import test from "node:test";
import assert from "node:assert/strict";
import {
  profiles,
  trafficStats,
  band,
  ease,
  landmarks,
  ribbons,
} from "./cinematic.js";
const road = (id, length) => ({
  id,
  length,
  major: true,
  pts: [
    [0, 0],
    [length, 0],
  ],
});
test("traffic dashboard measures only displayed major road lengths", () => {
  const roads = [
    road(101, 100),
    road(2, 300),
    road(3, 10),
    { ...road(4, 50), major: false },
  ];
  const stats = trafficStats(roads, 100);
  assert.deepEqual(stats.totals, [100, 0, 300]);
  assert.equal(stats.total, 400);
  assert.equal(stats.mean, 17.1);
  assert.equal(trafficStats([], 20).mean, 0);
  assert.equal(band(roads[1], 20), 0);
  assert.equal(band(roads[1], 160), 2);
});
test("landmarks prioritize matched OSM names and suppress duplicate or adjacent labels", () => {
  const b = (name, height, x) => ({ name, height, center: [x, 0] });
  const list = landmarks([
    b("Offices", 150, 10),
    b("Lotus Tower", 100, 0),
    b("", 200, 900),
    b("Lotus Tower", 10, 500),
    b("Station", 10, 1100),
  ]);
  assert.deepEqual(
    list.map((x) => x.name),
    ["Lotus Tower", "Station"],
  );
});
test("graphics settings and camera easing", () => {
  assert.equal(profiles.Low.reflection, 0);
  assert.ok(profiles.Medium.lights < profiles.High.lights);
  assert.deepEqual([0, 0.5, 1].map(ease), [0, 0.5, 1]);
  assert.ok(ease(0.1) < 0.1 && ease(0.9) > 0.9);
});
test("corridor buffers change with load, without reallocating geometry", () => {
  const { mesh, update } = ribbons(
    [road(2, 250)],
    ["#00ff00", "#ffff00", "#ff0000"],
  );
  const attr = mesh.geometry.attributes.color;
  assert.equal(attr.count, 6);
  update(20);
  assert.equal(attr.getY(0), 1);
  update(160);
  assert.equal(attr.getY(0), 0);
  assert.equal(attr.getX(0), 1);
  mesh.geometry.dispose();
  mesh.material.dispose();
});
