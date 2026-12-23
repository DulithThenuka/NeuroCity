import test from "node:test";
import assert from "node:assert/strict";
import { between, network } from "./trial.js";
test("OSM reverse one-way, mph and signals preserve the original map", () => {
  const raw = {
    elements: [
      {
        type: "way",
        id: 3,
        nodes: [8, 9],
        tags: {
          highway: "primary",
          oneway: "-1",
          lanes: "2",
          maxspeed: "30 mph",
        },
      },
      { type: "node", id: 8, tags: { highway: "traffic_signals" } },
    ],
  };
  const pts = [
    [1, 2],
    [3, 4],
  ];
  const graph = network(raw, { roads: [{ id: 3, pts }] });
  assert.deepEqual(graph.signals, [8]);
  const road = graph.roads[0];
  assert.deepEqual(road.nodes, [9, 8]);
  assert.deepEqual(road.points, [
    [3, 4],
    [1, 2],
  ]);
  assert.equal(road.one, true);
  assert.equal(road.lanes, 2);
  assert.ok(Math.abs(road.speed - 13.41) < 0.01);
  assert.equal(pts[0][0], 1);
});
test("playback interpolates by vehicle ID through north", () => {
  assert.deepEqual(
    between(
      [[2, 1, 2, 355, 0]],
      [
        [1, 1, 1, 1, 0],
        [2, 3, 4, 5, 1],
      ],
      0.5,
    ),
    [[2, 2, 3, 360, 0]],
  );
});
