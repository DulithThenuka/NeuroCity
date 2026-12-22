import test from "node:test";
import assert from "node:assert/strict";
import { measure, routes, study, nodes } from "./network.js";
const frame = {
  t: 0,
  cars: [
    [1, 290, 402, 0, 1],
    [2, 250, 399, 4, 3],
  ],
};
test("CO2 and stopped counts are conserved", () => {
  const links = measure(frame, "clear");
  assert.equal(
    links.reduce((s, l) => s + l.co2, 0),
    4,
  );
  assert.equal(
    links.reduce((s, l) => s + l.queue, 0),
    1,
  );
});
test("Distance, delay and closures affect route choice", () => {
  const normal = routes(measure(frame, "clear"), "A1", "C1");
  assert.equal(normal.Shortest.metres, 400);
  assert.equal(normal.Fastest.metres, 800);
  for (const a of nodes)
    for (const b of nodes)
      if (a !== b) {
        for (const r of Object.values(
          routes(measure(frame, "closure"), a, b),
        )) {
          assert.equal(r.path[0], a);
          assert.equal(r.path.at(-1), b);
          assert.doesNotMatch(r.path.join(""), /A1B1|B1A1/);
        }
      }
});
test("Study includes each strategy for every sample", () => {
  assert.equal(
    study(
      [frame, frame],
      { incident: "clear", seed: 7, demand: 100 },
      "fixed",
      "A1",
      "C1",
    ).split("\n").length,
    9,
  );
});
