import React, { useEffect, useRef } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Plus, Minus, Scan, Route } from "lucide-react";

export default function City({ frame, result, show, setShow }) {
  const host = useRef(),
    view = useRef();
  useEffect(() => {
    const el = host.current,
      scene = new T.Scene(),
      camera = new T.OrthographicCamera(-500, 500, 500, -500, 1, 5000);
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true });
    } catch {
      el.innerText =
        "Enable WebGL 2 to view the city. The experiment results remain available.";
      return;
    }
    el.append(renderer.domElement);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    scene.background = new T.Color("#0b3549");
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.maxPolarAngle = 1.32;
    controls.minZoom = 0.55;
    controls.maxZoom = 4;
    const reset = () => {
      controls.target.set(400, 0, -400);
      camera.position.set(780, 1160, 560);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      controls.update();
    };
    reset();
    const sun = new T.DirectionalLight(0xd3edff, 2.4);
    sun.position.set(-400, 700, 250);
    scene.add(sun, new T.HemisphereLight(0xe5faff, 0x7390a9, 1.65));
    const cube = new T.BoxGeometry(),
      obj = new T.Object3D(),
      parts = [];
    const block = (x, y, z, w, h, d, color) => {
      obj.position.set(x, y, z);
      obj.scale.set(w, h, d);
      obj.updateMatrix();
      parts.push([obj.matrix.clone(), new T.Color(color)]);
    };
    let seed = 37;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    block(820, -6, -400, 1890, 10, 2700, 0x173440);
    for (let i = 0; i < 180; i++)
      block(
        -130 - rand() * 900,
        -0.2,
        rand() * 2000 - 1400,
        rand() * 21,
        1,
        1,
        0x19546a,
      );
    for (let x = -200; x < 1400; x += 200)
      for (let z = -1400; z < 600; z += 200) {
        if (x < 0) continue;
        block(x + 100, 0, z + 100, 181, 2, 181, 0x355263);
        block(x, 0, z + 100, 16, 1, 200, 0x101e30);
        block(x + 100, 0, z, 200, 1, 16, 0x101e30);
        for (let i = 15; i < 195; i += 12) {
          block(x, 0.65, z + i, 0.85, 0.15, 5, 0x779296);
          block(x + i, 0.65, z, 5, 0.15, 0.85, 0x779296);
        }
        for (let a = 0; a < 4; a++)
          for (let b = 0; b < 4; b++) {
            const u = x + 34 + a * 44,
              v = z + 34 + b * 44;
            if (rand() < 0.24) {
              block(u, 1, v, 42, 1, 42, 0x135351);
              for (let j = 0; j < 7; j++)
                block(
                  u + rand() * 32 - 16,
                  5,
                  v + rand() * 32 - 16,
                  7,
                  7 + rand() * 7,
                  7,
                  0x208074,
                );
            } else {
              const w = 18 + rand() * 20,
                d = 18 + rand() * 20,
                h = 7 + rand() ** 3 * 70 * (x < 400 ? 1.5 : 0.65);
              block(
                u,
                h / 2 + 1,
                v,
                w,
                h,
                d,
                [0x345269, 0x416481, 0x294963, 0x52718a][
                  Math.floor(rand() * 4)
                ],
              );
              block(u, h + 1, v, w + 1, 1, d + 1, 0x718ca3);
              if (h > 27) {
                block(u, h + 3, v, w * 0.55, 4, d * 0.55, 0x425e70);
                for (let floor = 6; floor < h; floor += 6)
                  block(
                    u,
                    floor,
                    v,
                    w + 0.4,
                    0.85,
                    d + 0.4,
                    rand() < 0.15 ? 0xbbb583 : 0x5999b0,
                  );
              }
            }
          }
      }
    for (let a = 200; a <= 600; a += 200)
      for (let b = 200; b <= 600; b += 200) {
        block(a, 1, -b, 19, 0.5, 19, 0x197579);
        if (a < 600) block(a + 100, 1, -b, 181, 0.3, 12, 0x13505b);
        if (b < 600) block(a, 1, -b - 100, 12, 0.3, 181, 0x13505b);
      }
    const buildings = new T.InstancedMesh(
      cube,
      new T.MeshStandardMaterial(),
      parts.length,
    );
    parts.forEach(([m, c], i) => {
      buildings.setMatrixAt(i, m);
      buildings.setColorAt(i, c);
    });
    scene.add(buildings);
    const cars = new T.InstancedMesh(cube, new T.MeshBasicMaterial(), 1500);
    cars.frustumCulled = false;
    cars.count = 0;
    scene.add(cars);
    const overlay = new T.Group();
    scene.add(overlay);
    const draw = () => renderer.render(scene, camera);
    const resize = new ResizeObserver(() => {
      let w = el.clientWidth,
        h = el.clientHeight,
        k = Math.max(1000 / w, 940 / h);
      Object.assign(camera, {
        left: (-w * k) / 2,
        right: (w * k) / 2,
        top: (h * k) / 2,
        bottom: (-h * k) / 2,
      });
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      draw();
    });
    resize.observe(el);
    controls.addEventListener("change", draw);
    view.current = {
      reset,
      zoom(f) {
        camera.zoom = T.MathUtils.clamp(camera.zoom * f, 0.55, 4);
        camera.updateProjectionMatrix();
        draw();
      },
      update(frame, result, show) {
        cars.count = frame?.cars.length || 0;
        frame?.cars.forEach(([id, x, y, s], i) => {
          obj.position.set(x, 5, -y);
          obj.scale.set(5, 5, 5);
          obj.updateMatrix();
          cars.setMatrixAt(i, obj.matrix);
          cars.setColorAt(i, new T.Color(s < 0.1 ? 0xffaa47 : 0x45ffde));
        });
        cars.instanceMatrix.needsUpdate = true;
        if (cars.instanceColor) cars.instanceColor.needsUpdate = true;
        overlay.children.forEach((c) => c.material.dispose());
        overlay.clear();
        const bar = (x, z, w, d, color) => {
          const m = new T.Mesh(cube, new T.MeshBasicMaterial({ color }));
          m.position.set(x, 2, -z);
          m.scale.set(w, 0.5, d);
          overlay.add(m);
        };
        if (result && result.scenario.incident !== "clear")
          bar(
            300,
            400,
            185,
            16,
            result.scenario.incident === "flood" ? 0x218bff : 0xff5050,
          );
        const points = result?.emergency.map((n) => [
          (n.charCodeAt(0) - 64) * 200,
          (Number(n[1]) + 1) * 200,
        ]);
        if (show)
          points?.slice(1).forEach(([x, y], i) => {
            let [a, b] = points[i];
            bar(
              (a + x) / 2,
              (b + y) / 2,
              Math.abs(a - x) + 4,
              Math.abs(b - y) + 4,
              0xf4f7ff,
            );
          });
        draw();
      },
    };
    return () => {
      resize.disconnect();
      controls.dispose();
      cube.dispose();
      scene.traverse((m) => m.material?.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  useEffect(
    () => view.current?.update(frame, result, show),
    [frame, result, show],
  );
  return (
    <>
      <div className="canvas" ref={host} />
      <div className="tools">
        <button
          title="Emergency route"
          className={show ? "selected" : ""}
          onClick={() => setShow(!show)}
        >
          <Route />
        </button>
        <button title="Zoom in" onClick={() => view.current?.zoom(1.2)}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => view.current?.zoom(1 / 1.2)}>
          <Minus />
        </button>
        <button title="Reset camera" onClick={() => view.current?.reset()}>
          <Scan />
        </button>
      </div>
    </>
  );
}
