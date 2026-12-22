import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { along } from "./geography.js";

const world = ([x, y], h = 0) => new T.Vector3(x, h, -y);
const heat = ["#26dfbd", "#ffba49", "#fc6557"];
export function createAtlas(
  el,
  map,
  onSelect,
  settings,
  renderer = new T.WebGLRenderer({ antialias: true }),
) {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 26000);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const canvas = renderer.domElement;
  el.appendChild(canvas);
  scene.background = new T.Color("#071928");
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = 1.25;
  controls.minZoom = 0.42;
  controls.maxZoom = 22;
  controls.screenSpacePanning = false;
  const groups = {};
  for (const name of [
    "Buildings",
    "Roads",
    "Water",
    "Junctions",
    "Flow",
    "Parks",
  ]) {
    const layer = new T.Group();
    groups[name] = layer;
    scene.add(layer);
  }
  function geometry(vertices, colors) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    return g;
  }
  function linework(group, paths, color, height) {
    const v = [],
      c = [];
    paths.forEach((pts, index) => {
      const tone = new T.Color(
        typeof color === "function" ? color(index) : color,
      );
      for (let i = 1; i < pts.length; i++) {
        v.push(
          pts[i - 1][0],
          height,
          -pts[i - 1][1],
          pts[i][0],
          height,
          -pts[i][1],
        );
        c.push(...tone.toArray(), ...tone.toArray());
      }
    });
    const obj = new T.LineSegments(
      geometry(v, c),
      new T.LineBasicMaterial({ vertexColors: true }),
    );
    group.add(obj);
    return obj;
  }
  function polygons(group, features, base, roof, extrude = false) {
    const v = [],
      c = [],
      ends = [];
    function tri(a, b, d, tone) {
      for (const p of [a, b, d]) {
        v.push(...p);
        c.push(tone.r, tone.g, tone.b);
      }
    }
    for (const item of features) {
      const pts = (extrude ? item.pts : item).slice(0, -1),
        h = extrude ? item.height : base;
      const triangles = T.ShapeUtils.triangulateShape(
        pts.map(([x, y]) => new T.Vector2(x, y)),
        [],
      );
      const top = pts.map(([x, y]) => [x, h, -y]);
      const tint = new T.Color(roof).multiplyScalar(
        extrude ? Math.min(1.65, 0.56 + h / 92) : 1,
      );
      for (const [a, b, d] of triangles) tri(top[a], top[b], top[d], tint);
      if (extrude)
        for (let i = 0; i < pts.length; i++) {
          const [x, y] = pts[i],
            j = (i + 1) % pts.length,
            [u, z] = pts[j];
          const shade = new T.Color("#2b526b").multiplyScalar(
            0.38 + (0.68 * Math.abs(x - u)) / (Math.hypot(x - u, y - z) || 1),
          );
          tri([x, 0, -y], top[i], top[j], shade);
          tri([x, 0, -y], top[j], [u, 0, -z], shade);
        }
      ends.push(v.length / 9);
    }
    const mesh = new T.Mesh(
      geometry(v, c),
      new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    );
    group.add(mesh);
    return { mesh, ends };
  }
  const blocks = polygons(groups.Buildings, map.buildings, 0, "#517b95", true);
  polygons(groups.Parks, map.parks, 0.1, "#125046");
  polygons(groups.Water, map.water, 0.2, "#0b4567");
  linework(groups.Water, map.water, "#2885aa", 0.35);
  linework(groups.Water, map.coast, "#54d3fb", 0.55);
  const roads = map.roads;
  linework(
    groups.Roads,
    roads.map((r) => r.pts),
    (i) => (roads[i].major ? "#b5deee" : "#42637c"),
    1,
  );
  function dots(points, color, size, group) {
    const geom = new T.BufferGeometry().setFromPoints(
      points.map((p) => world(p, 3)),
    );
    const m = new T.Points(
      geom,
      new T.PointsMaterial({ color, size, sizeAttenuation: false }),
    );
    group.add(m);
    return m;
  }
  dots(map.junctions, "#a6d2ff", 2, groups.Junctions);
  dots(map.signals, "#ffcf75", 5, groups.Junctions);
  const flow = roads.filter((r) => r.major && r.length > 18);
  const congestion = (r, load) =>
    Math.min(2, Math.floor(((((r.id * 37) % 101) / 101) * load) / 33.34));
  const cars = flow
    .flatMap((r) =>
      Array.from(
        { length: Math.min(12, Math.ceil(r.length / 100)) },
        (_, i) => ({ r, phase: (i * 100 + (r.id % 70)) % r.length }),
      ),
    )
    .slice(0, 2400);
  const points = dots(
    cars.map(({ r }) => r.pts[0]),
    "#ffffff",
    3,
    groups.Flow,
  );
  points.frustumCulled = false;
  const halo = linework(
    groups.Flow,
    flow.map((r) => r.pts),
    "#ffffff",
    2,
  );
  let speed = [],
    options = {},
    dirty = true,
    raf,
    clock = 0,
    prev = 0,
    highlight = null;
  function update(next) {
    for (const key in groups) groups[key].visible = next[key];
    if (options.demand !== next.demand) {
      const attr = halo.geometry.attributes.color;
      let k = 0;
      for (const r of flow) {
        const tone = new T.Color(heat[congestion(r, next.demand)]);
        for (let j = 1; j < r.pts.length; j++)
          for (let l = 0; l < 2; l++) attr.setXYZ(k++, tone.r, tone.g, tone.b);
      }
      attr.needsUpdate = true;
      speed = cars.map(({ r }) => [13, 7, 2][congestion(r, next.demand)]);
    }
    options = next;
    dirty = true;
  }
  update(settings);
  function center(point = [0, 0], zoom = 1, flat = false) {
    controls.target.copy(world(point));
    camera.position
      .copy(controls.target)
      .add(
        flat ? new T.Vector3(0, 6500, 0.01) : new T.Vector3(1900, 4800, 3200),
      );
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    controls.update();
    dirty = true;
  }
  center();
  const observer = new ResizeObserver(() => {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return;
    const scale = Math.max(4200 / w, 3300 / h) / 2;
    Object.assign(camera, {
      left: -scale * w,
      right: scale * w,
      top: scale * h,
      bottom: -scale * h,
    });
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    dirty = true;
  });
  observer.observe(el);
  controls.addEventListener("change", () => {
    dirty = true;
  });
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (now - prev < 33 && !dirty) return;
    const moving = options.Flow && !options.paused;
    if (moving) clock += Math.min(100, now - prev) / 1000;
    prev = now;
    if (!moving && !dirty) return;
    if (options.Flow) {
      const attr = points.geometry.attributes.position;
      cars.forEach(({ r, phase }, i) => {
        const [x, y] = along(r, phase + speed[i] * clock);
        attr.setXYZ(i, x, 4, -y);
      });
      attr.needsUpdate = true;
    }
    renderer.render(scene, camera);
    dirty = false;
  }
  raf = requestAnimationFrame(tick);
  function clear() {
    if (highlight) {
      scene.remove(highlight);
      highlight.geometry.dispose();
      highlight.material.dispose();
      highlight = null;
    }
    dirty = true;
  }
  function select(item, focus) {
    clear();
    if (item) {
      highlight = linework(
        scene,
        [item.pts],
        "#ffde74",
        (item.height || 1) + 2,
      );
      if (focus) center(item.center, 5);
    }
    onSelect(item);
  }
  let down;
  const ray = new T.Raycaster();
  const start = (e) => {
    down = [e.clientX, e.clientY];
  };
  const pick = (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4)
      return;
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - b.left) * 2) / b.width - 1,
        1 - ((e.clientY - b.top) * 2) / b.height,
      ),
      camera,
    );
    const hit = options.Buildings && ray.intersectObject(blocks.mesh, false)[0];
    if (hit)
      select(map.buildings[blocks.ends.findIndex((n) => n > hit.faceIndex)]);
    else {
      const p = ray.ray.intersectPlane(
        new T.Plane(new T.Vector3(0, 1, 0), 0),
        new T.Vector3(),
      );
      if (p) {
        clear();
        onSelect({ name: "Map point", center: [p.x, -p.z] });
      }
    }
  };
  canvas.addEventListener("pointerdown", start);
  canvas.addEventListener("pointerup", pick);
  return {
    select,
    update,
    locate: (item) => {
      clear();
      center(item.center, 5);
      onSelect(item);
    },
    reset: () => center(),
    top: () =>
      center([controls.target.x, -controls.target.z], camera.zoom, true),
    zoom: (f) => {
      camera.zoom = T.MathUtils.clamp(camera.zoom * f, 0.42, 22);
      camera.updateProjectionMatrix();
      dirty = true;
    },
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      controls.dispose();
      canvas.removeEventListener("pointerdown", start);
      canvas.removeEventListener("pointerup", pick);
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      renderer.dispose();
      canvas.remove();
    },
  };
}
