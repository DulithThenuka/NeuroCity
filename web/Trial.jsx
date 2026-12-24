import React, { useMemo, useState, useEffect } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Download,
  X,
  Ambulance,
  TrafficCone,
} from "lucide-react";
import { network, between } from "./trial.js";
import "./trial.css";

export default function Trial({ raw, map, view, active, close }) {
  const graph = useMemo(() => network(raw, map), [raw, map]);
  const choices = useMemo(() => {
    const ids = new Set(graph.roads.map((w) => w.id));
    return map.roads
      .filter((w) => ids.has(w.id))
      .sort((a, b) => Number(b.major) - Number(a.major) || b.length - a.length);
  }, [graph, map]);
  const [params, change] = useState({
    seed: 42,
    peak: true,
    event: "clear",
    way: choices[0]?.id || 0,
    priority: true,
  });
  const [busy, working] = useState(false),
    [error, warn] = useState(""),
    [data, store] = useState(null);
  const [policy, choose] = useState("adaptive"),
    [time, seek] = useState(0),
    [playing, play] = useState(false),
    [rate, speed] = useState(1);
  const run = data?.[policy],
    frames = run?.frames,
    second = Math.floor(time),
    frame = frames?.[second];
  function patch(key, value) {
    change({ ...params, [key]: value });
    store(null);
    play(false);
    warn("");
  }
  async function simulate() {
    working(true);
    warn("");
    play(false);
    store(null);
    try {
      const r = await fetch("/api/colombo/experiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...params, ...graph }),
      });
      const result = await r.json();
      if (!r.ok)
        throw Error(
          typeof result.detail === "string"
            ? result.detail
            : "Invalid road data. Import an Overpass snapshot with node IDs.",
        );
      store(result);
      seek(0);
      play(true);
    } catch (e) {
      warn(e.message);
    } finally {
      working(false);
    }
  }
  useEffect(() => {
    if (!active || !playing || !frames) return;
    let start = performance.now(),
      id;
    function step(now) {
      const t = Math.min(
        frames.length - 1,
        time + (Math.max(0, now - start) * rate) / 1000,
      );
      seek(t);
      if (t < frames.length - 1) id = requestAnimationFrame(step);
      else play(false);
    }
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [active, playing, rate, frames]);
  useEffect(() => {
    if (!active || !frame) return;
    view.current?.fleet(
      between(frame.cars, frames[second + 1]?.cars || [], time - second),
    );
  }, [active, frame, frames, time, second]);
  useEffect(() => {
    const atlas = view.current;
    if (active && frames) return () => atlas?.fleet(null);
  }, [active, frames]);
  function download() {
    const { fixed, adaptive, ...meta } = data;
    const { frames: f, ...a } = fixed,
      { frames: g, ...b } = adaptive;
    const blob = new Blob(
      [
        JSON.stringify({
          engine: "0.4.0",
          sumo: "1.24.0",
          source:
            "© OpenStreetMap contributors • ODbL • https://www.openstreetmap.org/copyright",
          request: { ...graph, ...params },
          ...meta,
          fixed: a,
          adaptive: b,
        }),
      ],
      { type: "application/json" },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "colombo-" + params.seed + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  }
  if (!active) return null;
  const rescue = frame?.cars.find((c) => c[0] === 0);
  return (
    <>
      {frame && (
        <div className="glass tr-strip">
          <div>
            <strong>SUMO · {policy === "fixed" ? "Fixed" : "Adaptive"}</strong>
            <span>{second} s / 300 s</span>
            <b>{frame.kg.toFixed(2)} kg CO₂</b>
          </div>
          <svg
            viewBox="0 0 300 32"
            role="img"
            aria-label="Number of stopped vehicles over the full run with playback cursor"
          >
            <polyline
              fill="none"
              stroke="#ff9270"
              strokeWidth="1.4"
              points={frames
                .map(
                  (f, i) =>
                    i + "," + (30 - (28 * f.queue) / Math.max(1, run.peak)),
                )
                .join(" ")}
            />
            <line x1={second} x2={second} y1="0" y2="32" stroke="#53ffdc" />
            <circle
              cx={second}
              cy={30 - (28 * frame.queue) / Math.max(1, run.peak)}
              r="2.5"
              fill="#53ffdc"
            />
          </svg>
          <div>
            <span>Stopped vehicles</span>
            <span>Peak {run.peak}</span>
          </div>
        </div>
      )}
      <aside className="glass cc-pane trial">
        <div className="row">
          <h2>Traffic engine</h2>
          <button onClick={close} aria-label="Close engine">
            <X />
          </button>
        </div>
        <small>
          SUMO 1.24 · {graph.roads.length.toLocaleString()} OSM ways · Simulated
        </small>
        <a href="#research" style={{ color: "#57e8c4", fontWeight: 600 }}>
          Open AI Research Lab →
        </a>
        <fieldset disabled={busy}>
          <div className="cc-tabs">
            {["Normal", "Rush hour"].map((x, i) => (
              <button
                key={x}
                aria-pressed={params.peak === !!i}
                onClick={() => patch("peak", !!i)}
              >
                {x}
              </button>
            ))}
          </div>
          <div className="tr-pair">
            <label>
              Scenario
              <select
                value={params.event}
                onChange={(e) => patch("event", e.target.value)}
              >
                <option value="clear">Clear roads</option>
                <option value="closure">Closure</option>
                <option value="crash">Crash · 10 km/h</option>
              </select>
            </label>
            <label>
              Seed
              <input
                type="number"
                min="0"
                max="99999"
                value={params.seed}
                onChange={(e) =>
                  patch(
                    "seed",
                    Math.max(0, Math.min(99999, Math.floor(+e.target.value))),
                  )
                }
              />
            </label>
          </div>
          {params.event !== "clear" && (
            <label>
              Affected road
              <select
                value={params.way}
                onChange={(e) => patch("way", +e.target.value)}
              >
                {choices.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name || w.kind} · {w.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="tr-priority">
            <input
              type="checkbox"
              checked={params.priority}
              onChange={(e) => patch("priority", e.target.checked)}
            />{" "}
            Ambulance priority
          </label>
          <button
            className="tr-go"
            disabled={!choices.length || busy}
            onClick={simulate}
          >
            <TrafficCone />
            {busy ? "Running both policies…" : "Run comparison"}
          </button>
        </fieldset>
        {!choices.length && <p>Import raw Overpass JSON with road node IDs.</p>}
        {error && <p role="alert">{error}</p>}
        {!data && !busy && (
          <p>
            Compare two signal plans over five simulated minutes. Rush hour adds
            a demand surge from 30 to 90 seconds. Both runs use identical trips.
          </p>
        )}
        {data && (
          <>
            <small>
              {data.links} links · {data.lights} signals · {data.scheduled}{" "}
              trips
            </small>
            {!data.lights && (
              <p role="alert">
                No signal controllers found. Signal effects cannot be evaluated.
              </p>
            )}
            <div className="cc-tabs">
              {["fixed", "adaptive"].map((m) => (
                <button
                  key={m}
                  aria-pressed={m === policy}
                  onClick={() => choose(m)}
                >
                  {m === "fixed" ? "Fixed" : "Adaptive"}
                </button>
              ))}
            </div>
            <div className="tr-live">
              <b>{frame.cars.length} active</b>
              <span>{frame.queue} stopped</span>
            </div>
            <input
              aria-label="Replay time"
              type="range"
              min="0"
              max={frames.length - 1}
              value={second}
              onChange={(e) => {
                play(false);
                seek(+e.target.value);
              }}
            />
            <div className="tr-controls">
              <button
                title="Restart"
                onClick={() => {
                  play(false);
                  seek(0);
                }}
              >
                <RotateCcw />
              </button>
              <button
                title={playing ? "Pause" : "Play"}
                onClick={() => {
                  if (second === frames.length - 1) seek(0);
                  play(!playing);
                }}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <b>{second} s</b>
              <select
                aria-label="Playback rate"
                value={rate}
                onChange={(e) => speed(+e.target.value)}
              >
                {[0.5, 1, 2, 4, 8].map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
              <button
                title="Locate ambulance"
                disabled={!rescue}
                onClick={() => view.current?.focusCar(rescue)}
              >
                <Ambulance />
              </button>
            </div>
            <small>Teal · moving　 Coral · stopped　 Blue · rescue</small>
            <table>
              <caption>Full run · 300 s</caption>
              <thead>
                <tr>
                  <th>Measure</th>
                  <th>Fixed</th>
                  <th>Adaptive</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["wait", "Mean stop (s)"],
                  ["peak", "Peak stopped"],
                  ["entered", "Entered"],
                  ["completed", "Arrived"],
                  ["kg", "CO₂ (kg)"],
                  ["rescue", "Rescue (s)"],
                ].map(([key, label]) => (
                  <tr key={key}>
                    <td>{label}</td>
                    <td>{data.fixed[key] ?? "—"}</td>
                    <td>{data.adaptive[key] ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="tr-save" onClick={download}>
              <Download /> Export experiment
            </button>
            <p>
              Mean stop counts seconds below 0.1 m/s per entered vehicle. Check
              arrivals alongside delay. A dash means the ambulance did not
              arrive by 300 s. Closing this panel restores the previous map
              layers.
            </p>
          </>
        )}
      </aside>
    </>
  );
}
