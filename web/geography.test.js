import test from "node:test";
import assert from "node:assert/strict";
import { altitude, parseMap, gps, xy, along, rings } from "./geography.js";
import { createAtlas } from "./AtlasView.js";
const a = { lat: 6.93, lon: 79.8505 },
  b = { lat: 6.931, lon: a.lon },
  c = { lat: b.lat, lon: 79.851 },
  d = { lat: a.lat, lon: c.lon };
const fixture = {
  elements: [
    {
      type: "way",
      id: 20,
      tags: { building: "yes", height: "25 m" },
      geometry: [a, b, c, d, a],
    },
    {
      type: "way",
      id: 30,
      tags: { highway: "primary" },
      geometry: [a, b, c],
      nodes: [1, 2, 3],
    },
    {
      type: "way",
      id: 31,
      tags: { highway: "service" },
      geometry: [b, d],
      nodes: [2, 4],
    },
    { type: "node", id: 2, tags: { highway: "traffic_signals" }, ...b },
    {
      type: "relation",
      id: 42,
      tags: { natural: "water" },
      members: [{ geometry: [a, b, c] }, { geometry: [a, d, c] }],
    },
  ],
};
test("projection and heights", () => {
  assert.deepEqual(gps(xy(d)), [d.lat, d.lon]);
  assert.equal(altitude({ height: "10 ft" })[0], 3.048);
  assert.equal(altitude({ "building:levels": 5 })[0], 16);
  assert.equal(altitude({})[0], 9.6);
});
test("junction topology and water rings", () => {
  const m = parseMap(fixture);
  assert.equal(m.junctions.length, 1);
  assert.equal(m.signals.length, 1);
  assert.equal(m.water.length, 1);
  assert.equal(rings([[a, b, c]]).length, 0);
  assert.deepEqual(along(m.roads[0], m.roads[0].length), xy(a));
  assert.throws(() => parseMap({ elements: [] }));
  assert.throws(() => parseMap({ ...fixture, remark: "timeout" }));
});
test("Three.js scene builds, toggles flow, selects a roof and disposes with a stub renderer", (t) => {
  let tick,
    scene,
    chosen,
    camera,
    mirrors = 0;
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    setPointerCapture() {},
    releasePointerCapture() {},
    getRootNode() {
      return this;
    },
    remove() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  });
  const renderer = {
    domElement: canvas,
    setPixelRatio() {},
    setSize() {},
    setRenderTarget(target) {
      if (target) mirrors++;
    },
    setClearColor() {},
    render(s, c) {
      camera = c;
      scene = s;
      c.updateMatrixWorld();
    },
    dispose() {},
  };
  Object.assign(globalThis, {
    devicePixelRatio: 1,
    requestAnimationFrame: (f) => {
      tick = f;
      return 1;
    },
    cancelAnimationFrame() {},
    ResizeObserver: class {
      constructor(f) {
        this.observe = f;
      }
      disconnect() {}
    },
  });
  t.after(() => {
    for (const key of [
      "devicePixelRatio",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "ResizeObserver",
    ])
      delete globalThis[key];
  });
  const map = parseMap(fixture);
  const options = { Buildings: true, Flow: true, demand: 100 };
  const api = createAtlas(
    { clientWidth: 800, clientHeight: 600, appendChild() {} },
    map,
    (x) => (chosen = x),
    options,
    renderer,
  );
  tick(40);
  assert.equal(
    scene.children[0].children[0].geometry.attributes.position.count,
    30,
  );
  api.update({ ...options, demand: 140 });
  api.locate({ center: xy({ lat: 6.9305, lon: 79.85075 }) });
  api.top();
  tick(90);
  for (const name of ["pointerdown", "pointerup"])
    canvas.dispatchEvent(
      Object.assign(new Event(name), {
        clientX: 400,
        clientY: 300,
        pointerId: 1,
        button: 0,
        pointerType: "mouse",
      }),
    );
  assert.equal(chosen.id, 20);
  api.update({
    ...options,
    smooth: true,
    environment: "Sunset",
    quality: "High",
    Water: true,
  });
  api.reset();
  tick(performance.now() + 1500);
  assert.equal(mirrors, 1);
  assert.equal(camera.zoom, 1);
  assert.equal(scene.children[0].children[0].material.uniforms.dusk.value, 1);
  api.update({ ...options, environment: "Day", Water: true, quality: "Low" });
  tick(performance.now() + 1600);
  assert.equal(mirrors, 1);
  assert.equal(
    scene.children[0].children[0].material.uniforms.darkness.value,
    0,
  );
  api.dispose();
});
