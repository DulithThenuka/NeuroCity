import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { along } from "./geography.js";

import {
  majorRoads,
  profiles,
  palettes,
  ease,
  band,
  ribbons,
  facade,
  lake,
  lamp,
} from "./cinematic.js";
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
  // Flatten a copy of the building mesh along a controllable light vector.
  const shade = new T.Mesh(
    blocks.mesh.geometry,
    new T.ShaderMaterial({
      uniforms: {
        shift: { value: new T.Vector2() },
        strength: { value: 0.34 },
      },
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform vec2 shift;
   void main(){
     vec2 floorPos=position.xz+shift*position.y;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(floorPos.x,.04,floorPos.y,1.);
   }`,
      fragmentShader: `uniform float strength;
   void main(){
     gl_FragColor=vec4(.014,.036,.072,strength);
     #include <colorspace_fragment>
   }`,
    }),
  );
  shade.material.forceSinglePass = true;
  shade.frustumCulled = false;
  shade.renderOrder = -2;
  groups.Buildings.add(shade);
  const parks = polygons(groups.Parks, map.parks, 0.1, "#ffffff");
  const surface = polygons(groups.Water, map.water, 0.2, "#ffffff");
  const mirror = new T.WebGLRenderTarget(1, 1, { depthBuffer: true });
  const uniforms = {
    darkness: { value: 1 },
    dusk: { value: 0 },
    waveTime: { value: 0 },
    waterTint: { value: new T.Color() },
    reflectionMap: { value: mirror.texture },
    reflectivity: { value: 0 },
  };
  blocks.mesh.material.dispose();
  blocks.mesh.material = new T.ShaderMaterial({
    ...facade,
    uniforms: { darkness: uniforms.darkness, dusk: uniforms.dusk },
    vertexColors: true,
    side: T.DoubleSide,
  });
  surface.mesh.material.dispose();
  surface.mesh.material = new T.ShaderMaterial({
    ...lake,
    uniforms,
    side: T.DoubleSide,
  });
  const reflectedScene = new T.Scene();
  const reflection = blocks.mesh.clone();
  reflection.scale.y = -1;
  reflection.position.y = 0.4;
  reflectedScene.add(reflection);
  let mirrorDirty = true;

  linework(groups.Water, map.water, "#2885aa", 0.35);
  linework(groups.Water, map.coast, "#54d3fb", 0.55);
  const roads = map.roads;
  const streets = linework(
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
  const flow = majorRoads(roads);
  const ribbon = ribbons(flow, heat);
  groups.Flow.add(ribbon.mesh);
  const cars = flow
    .flatMap((r) =>
      Array.from(
        { length: Math.min(12, Math.ceil(r.length / 100)) },
        (_, i) => ({ r, phase: (i * 100 + (r.id % 70)) % r.length }),
      ),
    )
    .slice(0, 2400);
  function lights(color) {
    const obj = dots(
      cars.map(({ r }) => r.pts[0]),
      color,
      3,
      groups.Flow,
    );
    obj.material.dispose();
    obj.material = new T.ShaderMaterial({
      ...lamp,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { tint: { value: new T.Color(color) }, scale: { value: 8 } },
    });
    obj.frustumCulled = false;
    obj.renderOrder = 2;
    return obj;
  }
  const heads = lights("#fff6cf"),
    tails = lights("#ff2714");
  const labels = [...(el.querySelectorAll?.("[data-tower]") || [])];
  let quality = profiles.Medium,
    flight = null;
  function resizeMirror() {
    mirror.setSize(
      Math.max(1, Math.round((canvas.width || 1) * quality.reflection)),
      Math.max(1, Math.round((canvas.height || 1) * quality.reflection)),
    );
    mirrorDirty = true;
  }
  let speed = [],
    options = {},
    dirty = true,
    raf,
    prev = 0,
    highlight = null;
  const vehicles = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial(),
    301,
  );
  vehicles.count = 0;
  vehicles.visible = false;
  vehicles.frustumCulled = false;
  scene.add(vehicles);
  const pose = new T.Object3D(),
    paint = new T.Color();
  let fleetRows = null;
  function drawFleet() {
    if (!fleetRows) return;
    const scale = T.MathUtils.clamp(5 / camera.zoom, 1, 5);
    vehicles.count = fleetRows.length;
    fleetRows.forEach(([id, x, y, angle, halt], i) => {
      const size = id === 0 ? scale * 1.5 : scale;
      pose.position.set(x, 1.1 + size * 0.8, -y);
      pose.rotation.y = (-angle * Math.PI) / 180;
      pose.scale.set(size * 1.9, size * 1.6, size * 4.5);
      pose.updateMatrix();
      vehicles.setMatrixAt(i, pose.matrix);
      vehicles.setColorAt(
        i,
        paint.set(id === 0 ? "#438aff" : halt ? "#ff755c" : "#4cffe0"),
      );
    });
    vehicles.instanceMatrix.needsUpdate = true;
    if (vehicles.instanceColor) vehicles.instanceColor.needsUpdate = true;
  }
  function update(next) {
    for (const key in groups) groups[key].visible = !!next[key];
    if (vehicles.visible) groups.Flow.visible = false;
    const angle =
      (((next.sun ?? 35) + (next.environment === "Sunset" ? 75 : 0)) *
        Math.PI) /
      180;
    const stretch =
      next.environment === "Sunset"
        ? 1.9
        : next.environment === "Night"
          ? 0.48
          : 0.76;
    shade.material.uniforms.shift.value.set(
      Math.cos(angle) * stretch,
      Math.sin(angle) * stretch,
    );
    shade.material.uniforms.strength.value =
      next.environment === "Night" ? 0.16 : 0.32;
    shade.visible = !!next.Shadows;
    if (options.environment !== next.environment || !options.demand) {
      const [ground, tint, park, artery, minor, dark, sunset] =
        palettes[next.environment] || palettes.Night;
      scene.background.set(ground);
      uniforms.darkness.value = dark;
      uniforms.dusk.value = sunset;
      uniforms.waterTint.value.set(tint);
      parks.mesh.material.color.set(park);
      const attr = streets.geometry.attributes.color;
      let j = 0;
      for (const r of roads) {
        const rgb = new T.Color(r.major ? artery : minor);
        for (let i = 0; i < (r.pts.length - 1) * 2; i++)
          attr.setXYZ(j++, rgb.r, rgb.g, rgb.b);
      }
      attr.needsUpdate = true;
    }
    if (options.quality !== next.quality || !options.demand) {
      quality = profiles[next.quality] || profiles.Medium;
      renderer.setPixelRatio(Math.min(devicePixelRatio, quality.ratio));
      resizeMirror();
    }
    if (options.demand !== next.demand) {
      ribbon.update(next.demand);
      speed = cars.map(({ r }) => [13, 7, 2][band(r, next.demand)]);
    }
    options = next;
    dirty = true;
    mirrorDirty = true;
  }
  update(settings);
  function center(
    point = [0, 0],
    zoom = 1,
    flat = false,
    instant = false,
    heading = 0,
    duration = 1350,
  ) {
    const target = world(point);
    const offset = flat
      ? new T.Vector3(0, 6500, 0.01)
      : new T.Vector3(1900, zoom > 1 ? 2300 : 4000, 3500);
    offset.applyAxisAngle(new T.Vector3(0, 1, 0), heading);
    flight = {
      duration,
      start: performance.now(),
      origin: controls.target.clone(),
      delta: camera.position.clone().sub(controls.target),
      fromZoom: camera.zoom,
      target,
      offset,
      zoom,
    };
    if (instant || !options.smooth) advance(1);
  }
  function advance(progress) {
    const f = flight,
      t = ease(progress);
    controls.target.lerpVectors(f.origin, f.target, t);
    camera.position.lerpVectors(f.delta, f.offset, t).add(controls.target);
    camera.zoom = Math.exp(
      T.MathUtils.lerp(Math.log(f.fromZoom), Math.log(f.zoom), t),
    );
    camera.updateProjectionMatrix();
    controls.update();
    dirty = true;
    mirrorDirty = true;
    if (progress >= 1) flight = null;
  }
  controls.addEventListener("start", () => {
    flight = null;
  });
  center([0, 0], 1, false, true);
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
    resizeMirror();
    dirty = true;
  });
  observer.observe(el);
  controls.addEventListener("change", () => {
    dirty = true;
    mirrorDirty = true;
  });
  function placeLabels() {
    const occupied = [];
    for (const marker of labels) {
      const { x, y, h } = marker.dataset;
      const v = world([+x, +y], +h).project(camera);
      const left = ((v.x + 1) * el.clientWidth) / 2,
        top = ((1 - v.y) * el.clientHeight) / 2;
      const hide =
        !options.labels ||
        !options.Buildings ||
        left < 70 ||
        left > el.clientWidth - 70 ||
        top < 85 ||
        top > el.clientHeight - 40 ||
        occupied.some(
          ([a, b]) => Math.abs(left - a) < 174 && Math.abs(top - b) < 54,
        );
      marker.hidden = hide;
      if (!hide) {
        occupied.push([left, top]);
        marker.style.left = left + "px";
        marker.style.top = top + "px";
      }
    }
  }
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (now - prev < 1000 / quality.fps - 1 && !dirty) return;
    const moving = groups.Flow.visible && !options.paused;
    const ripples =
      options.Water &&
      quality.reflection &&
      !options.paused &&
      map.water.length;
    if (flight)
      advance(T.MathUtils.clamp((now - flight.start) / flight.duration, 0, 1));
    const dt = Math.min(100, now - prev) / 1000;
    if (ripples) uniforms.waveTime.value += dt;
    prev = now;
    if (!moving && !ripples && !dirty) return;
    if (groups.Flow.visible) {
      const n = Math.min(quality.lights, cars.length);
      const front = heads.geometry.attributes.position,
        rear = tails.geometry.attributes.position;
      heads.geometry.setDrawRange(0, n);
      tails.geometry.setDrawRange(0, n);
      const size =
        Math.min(15, 7 + camera.zoom) *
        Math.min(devicePixelRatio, quality.ratio);
      heads.material.uniforms.scale.value = size;
      tails.material.uniforms.scale.value = size * 0.8;
      for (let i = 0; i < n; i++) {
        const car = cars[i];
        if (moving) car.phase = (car.phase + speed[i] * dt) % car.r.length;
        const [x, y] = along(car.r, car.phase);
        const [u, z] = along(car.r, Math.max(0, car.phase - 5));
        front.setXYZ(i, x, 4, -y);
        rear.setXYZ(i, u, 4, -z);
      }
      front.needsUpdate = rear.needsUpdate = true;
    }
    const reflective =
      options.Water &&
      options.Buildings &&
      quality.reflection > 0 &&
      map.water.length > 0 &&
      renderer.setRenderTarget;
    uniforms.reflectivity.value = reflective ? 1 : 0;
    if (mirrorDirty && reflective) {
      renderer.setRenderTarget(mirror);
      renderer.setClearColor(0, 0);
      renderer.render(reflectedScene, camera);
      renderer.setRenderTarget(null);
      renderer.setClearColor(0, 1);
    }
    if (mirrorDirty) {
      camera.updateMatrixWorld();
      placeLabels();
    }
    mirrorDirty = false;
    drawFleet();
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
    fleet(rows) {
      fleetRows = rows;
      vehicles.visible = rows !== null;
      groups.Flow.visible = !vehicles.visible && !!options.Flow;
      dirty = true;
    },
    focusCar: ([, x, y]) => center([x, y], 12),
    locate: (item) => {
      clear();
      center(item.center, 5);
      onSelect(item);
    },
    fly: (place, index) => {
      clear();
      center(
        place.center,
        T.MathUtils.clamp(890 / (place.height + 90), 2.4, 6),
        false,
        false,
        index * 1.13,
        3100,
      );
    },
    cancelFlight: () => {
      flight = null;
    },
    reset: () => center(),
    top: () =>
      center([controls.target.x, -controls.target.z], camera.zoom, true),
    zoom: (f) => {
      flight = null;
      mirrorDirty = true;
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
      vehicles.dispose();
      mirror.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
