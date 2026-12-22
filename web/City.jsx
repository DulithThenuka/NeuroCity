import React, { useEffect, useRef } from "react";
import { OrthographicCamera, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Plus, Minus, Scan, Box, Map as MapIcon, MapPin, Hospital } from "lucide-react";
import { position, nodes } from "./network";

function skyline(ctx, p, w, h) {
  let seed = 391;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.fillStyle = "#061d30";
  ctx.fillRect(0, 0, w, h);
  function poly(points, color, stroke, width = 1) {
    ctx.beginPath();
    for (const pt of points) ctx.lineTo(...pt);
    if (color) {
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  const coast = (y) => -49 + 24 * Math.sin(y / 110) + 17 * Math.cos(y / 65);
  for (let i = 0; i < 4500; i++) {
    const x = -random() * 1300,
      y = random() * 3200 - 1200;
    poly([p(x, y), p(x + random() * 22, y + 3)], null, "#3a8cb62e", 0.65);
  }
  const shore = Array.from({ length: 201 }, (_, i) => {
    let y = i * 20 - 1600;
    return p(coast(y), y);
  });
  poly([...shore, p(2500, 2400), p(2500, -1600)], "#0b2031");
  poly(shore, null, "#21748a", 3);
  poly(shore, null, "#74d3dc", 0.7);
  for (let y = 50; y < 1200; y += 110) {
    const x = coast(y);
    poly(
      [p(x, y), p(x - 100, y), p(x - 100, y + 9), p(x, y + 9)],
      "#213b4b",
      "#558399",
      0.6,
    );
    for (let i = 0; i < 5; i++)
      poly([p(x - 20 * i, y), p(x - 20 * i - 3, y)], null, "#ffc476", 2);
  }
  const towers = [];
  for (let x = 0; x < 1700; x += 50)
    for (let y = -750; y < 1650; y += 50) {
      const a = x + 25,
        b = y + 25;
      if (a > 790 && a < 1020 + 80 * Math.sin(b / 125) && b > 0 && b < 890)
        continue;
      const high = Math.exp(-((a - 300) ** 2 + (b - 530) ** 2) / 110000);
      const height = 6 + random() ** 3 * (32 + high * 94);
      const park = random() < 0.1;
      const size = 10 + random() * 8,
        depth = 9 + random() * 9;
      const [sx, sy] = p(a, b);
      if (sx < -140 || sx > w + 140 || sy < -120 || sy > h + 320) continue;
      poly(
        [
          p(x + 2, y + 2),
          p(x + 48, y + 2),
          p(x + 48, y + 48),
          p(x + 2, y + 48),
        ],
        park ? "#103e40" : "#132e40",
        "#335267",
        0.6,
      );
      for (let k = 0; k < 5; k++) {
        let t = random() * 50;
        poly(
          [p(x + t, y + 1), p(x + t + 2, y + 1)],
          null,
          random() < 0.65 ? "#ffa85a" : "#83ccff",
          1,
        );
      }
      if (park) continue;
      towers.push({ a, b, height, size, depth, sy, shade: random(), seed });
    }
  for (let y of [0, 200, 400, 600, 800, 1000]) {
    for (const axis of [0, 1]) {
      const line = axis ? [p(y, -800), p(y, 1700)] : [p(0, y), p(1700, y)];
      poly(line, null, "#496378", 6);
      poly(line, null, "#0c1723", 4);
      poly(line, null, "#b78854", 0.8);
    }
  }
  for (const t of towers.sort((a, b) => a.sy - b.sy)) {
    let { a, b, height: z, size: r, depth: d, shade } = t;
    seed = t.seed;
    const corners = [
      [-r, -d],
      [r, -d],
      [r, d],
      [-r, d],
    ].map(([x, y]) => [x + a, y + b]);
    const top = corners.map(([x, y]) => p(x, y, z)),
      bottom = corners.map(([x, y]) => p(x, y));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        A = bottom[i],
        B = bottom[j],
        C = top[j],
        D = top[i];
      if ((B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]) >= 0)
        continue;
      poly([A, B, C, D], i % 2 ? "#0c2033" : "#163149", "#40627a", 0.55);
      const rows = Math.floor(z / 4);
      for (let k = 1; k < rows; k++) {
        const s = k / rows;
        for (let col = 0; col < 6; col++) {
          const v = random();
          if (v < 0.45) continue;
          const x = A[0] + ((B[0] - A[0]) * col) / 6,
            y = A[1] + ((B[1] - A[1]) * col) / 6 + s * (D[1] - A[1]);
          poly(
            [
              [x, y],
              [x + (B[0] - A[0]) * 0.12, y + (B[1] - A[1]) * 0.12],
            ],
            null,
            v > 0.92 ? "#ffd698" : v > 0.76 ? "#88c6e2" : "#2b5978",
            0.95,
          );
        }
      }
    }
    poly(
      top,
      shade > 0.8 ? "#45617a" : shade > 0.4 ? "#2c485f" : "#203c54",
      z > 65 ? "#77d4f2" : "#55798d",
      0.75,
    );
    if (z > 26)
      poly(
        corners.map(([x, y]) => p((x + a) / 2, (y + b) / 2, z + 1)),
        "#172e41",
        "#557484",
        0.75,
      );
    if (z > 70) {
      poly([p(a, b, z), p(a, b, z + 13)], null, "#94adbd");
      poly([p(a, b, z + 13), p(a + 1, b, z + 13)], null, "#ff6268", 2);
    }
  }
}
export default function City({
  frame,
  next,
  duration,
  links,
  route,
  layer,
  select,
  flat,
  setFlat,
  labels,
}) {
  const ref = useRef(),
    api = useRef(),
    props = useRef();
  props.current = { frame, next, duration, links, route, layer, labels };
  useEffect(() => {
    const el = ref.current,
      [base, live] = el.querySelectorAll("canvas"),
      ctx = base.getContext("2d"),
      c = live.getContext("2d");
    const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 6000),
      control = new OrbitControls(camera, live);
    control.maxPolarAngle = 1.18;
    control.minZoom = 0.62;
    control.maxZoom = 4;
    control.enableRotate = !flat;
    let w,
      h,
      p,
      raf,
      animation,
      started = 0,
      previous,
      targets = new Map();
    const reset = () => {
      control.target.set(w > 760 ? 290 : 400, 0, -290);
      camera.position
        .copy(control.target)
        .add(flat ? new Vector3(0, 1500, 0.01) : new Vector3(740, 1220, 1060));
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      control.update();
      draw();
    };
    function paint() {
      if (!p) return;
      const { links, frame, next, duration, route, layer, labels } =
        props.current;
      cancelAnimationFrame(animation);
      if (previous !== frame || targets.source !== next) {
        previous = frame;
        started = performance.now();
        targets = new Map(next?.cars.map((v) => [v[0], v]) || []);
        targets.source = next;
      }
      const fraction = next
        ? Math.min(1, (performance.now() - started) / duration)
        : 0;
      if (next && fraction < 1) animation = requestAnimationFrame(paint);
      c.clearRect(0, 0, w, h);
      c.lineCap = "round";
      const stroke = (a, b, color, width, blur = 0) => {
        c.beginPath();
        c.moveTo(...a);
        c.lineTo(...b);
        c.lineWidth = width;
        c.strokeStyle = color;
        c.shadowColor = color;
        c.shadowBlur = blur;
        c.stroke();
        c.shadowBlur = 0;
      };
      for (const l of links) {
        const a = p(l.x, l.y),
          b = p(l.u, l.v);
        const value =
          layer === "Carbon"
            ? l.co2 / 28
            : layer === "Queues"
              ? l.queue / 6
              : l.delay;
        const color =
          l.blocked === "closure"
            ? "#ff4079"
            : l.blocked === "flood"
              ? "#468aff"
              : value > 0.62
                ? "#ff534c"
                : value > 0.28
                  ? "#ffb43c"
                  : "#21e3bc";
        stroke(a, b, "#07121d", 10);
        stroke(a, b, color + "55", 9, 12);
        stroke(a, b, color, 4, 7);
        stroke(a, b, "#ffffff70", 0.8);
      }
      for (const [id, x, y, s] of frame?.cars || []) {
        const target = targets.get(id);
        const a = target
          ? p(x + (target[1] - x) * fraction, y + (target[2] - y) * fraction, 1)
          : p(x, y, 1);
        stroke(a, [a[0] + 1, a[1]], s < 0.1 ? "#fff2a9" : "#fff", 2.8, 4);
      }
      if (route)
        route.slice(1).forEach((n, i) => {
          const a = p(...position(route[i])),
            b = p(...position(n));
          stroke(a, b, "#6554ff", 10, 12);
          stroke(a, b, "white", 3);
        });
      el.querySelectorAll(".pin").forEach((m, i) => {
        const n = nodes[i],
          [x, y] = p(...position(n));
        m.style.left = x + "px";
        m.style.top = y + "px";
        m.hidden = route
          ? !route.includes(n)
          : !labels || !["A1", "B2", "C0", "C1"].includes(n);
      });
    }
    function draw() {
      if (!w) return;
      camera.updateMatrixWorld();
      const origin = new Vector3().project(camera),
        vec = (x, y, z) => new Vector3(x, z, -y).project(camera).sub(origin);
      const a = vec(1, 0, 0),
        b = vec(0, 1, 0),
        d = vec(0, 0, 1);
      p = (x, y, z = 0) => [
        ((1 + origin.x + x * a.x + y * b.x + z * d.x) * w) / 2,
        ((1 - origin.y - x * a.y - y * b.y - z * d.y) * h) / 2,
      ];
      skyline(ctx, p, w, h);
      paint();
    }
    const resize = new ResizeObserver(() => {
      w = el.clientWidth;
      h = el.clientHeight;
      const ratio = Math.min(window.devicePixelRatio, 1.5),
        k = Math.max((w > 760 ? 1300 : 1000) / w, 1040 / h);
      for (const cv of [base, live]) {
        cv.width = w * ratio;
        cv.height = h * ratio;
        cv.getContext("2d").scale(ratio, ratio);
      }
      Object.assign(camera, {
        left: (-w * k) / 2,
        right: (w * k) / 2,
        top: (h * k) / 2,
        bottom: (-h * k) / 2,
      });
      reset();
    });
    resize.observe(el);
    control.addEventListener("change", () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    });
    api.current = {
      reset,
      paint,
      zoom: (f) => {
        camera.zoom = Math.max(0.62, Math.min(4, camera.zoom * f));
        camera.updateProjectionMatrix();
        draw();
      },
    };
    return () => {
      cancelAnimationFrame(animation);
      resize.disconnect();
      control.dispose();
      cancelAnimationFrame(raf);
    };
  }, [flat]);
  useEffect(
    () => api.current.paint(),
    [frame, next, duration, layer, route, labels],
  );
  return (
    <>
      <div className="city" ref={ref}>
        <canvas />
        <canvas />
        {nodes.map((n) => (
          <button hidden key={n} className="pin" onClick={() => select(n)}>
            {n === "C1" ? <Hospital /> : <MapPin />}
            {n}
            {!route &&
              {
                A1: " · Fort",
                B2: " · Pettah",
                C0: " · Union Pl",
                C1: " · Hospital",
              }[n]}
          </button>
        ))}
      </div>
      <div className="tools glass">
        {[
          [
            flat ? Box : MapIcon,
            flat ? "3D view" : "Top view",
            () => setFlat(!flat),
          ],
          [Plus, "Zoom in", () => api.current.zoom(1.25)],
          [Minus, "Zoom out", () => api.current.zoom(0.8)],
          [Scan, "Reset camera", () => api.current.reset()],
        ].map(([Icon, label, fn]) => (
          <button key={label} title={label} aria-label={label} onClick={fn}>
            <Icon />
          </button>
        ))}
      </div>
    </>
  );
}
