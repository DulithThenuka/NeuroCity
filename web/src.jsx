import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  Box,
  Route,
  Wind,
  ChartNoAxesCombined,
  History,
  Play,
  Pause,
  Download,
  X,
  SlidersHorizontal,
  MapPin,
  CarFront,
  Timer,
  Activity,
  ChevronRight,
  ArrowRight,
  BrainCircuit,
  Radio,
  ChevronDown,
  PanelLeft,
  LoaderCircle,
} from "lucide-react";
const Colombo = React.lazy(() => import("./Colombo"));
import City from "./City";
import "./style.css";
const policies = {
  fixed: "Fixed time",
  adaptive: "Actuated",
  learned: "Learned split",
};
const conditions = {
  clear: "Normal flow",
  flood: "Flood slowdown",
  closure: "Road closure",
};
const initial = { demand: 100, incident: "clear", seed: 42 };
const stamp = (t) =>
  String(Math.floor(t / 60)).padStart(2, "0") +
  ":" +
  String(t % 60).padStart(2, "0");
import { measure, routes, nodes, study } from "./network";
const demo = window.samples;
const recent = [];
async function request(url, input) {
  if (demo) {
    if (url === "history") return [...recent];
    const r = demo[input.incident];
    if (url === "forecast") return r.prediction;
    recent.unshift({ scenario: input, time: new Date().toISOString() });
    return r;
  }
  const res = await fetch(
    "/api/" + url,
    input
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        }
      : {},
  );
  if (!res.ok)
    throw Error(
      "Request failed (" + res.status + "). Check the API terminal and retry.",
    );
  return res.json();
}
function App() {
  const [atlas, showAtlas] = useState(location.hash === "#colombo");
  useEffect(() => {
    const sync = () => {
      showAtlas(location.hash === "#colombo");
      setPlaying(false);
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [form, setForm] = useState(initial),
    [data, setData] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [policy, setPolicy] = useState("adaptive"),
    [index, setIndex] = useState(60),
    [playing, setPlaying] = useState(false),
    [history, setHistory] = useState(null),
    [speed, setSpeed] = useState(2),
    [forecast, setForecast] = useState(null);
  const [prior, remember] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState();
  useEffect(() => {
    if (!data) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data)], { type: "application/json" }),
    );
    setDownloadUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [data]);
  async function run(s) {
    setBusy(true);
    setPlaying(false);
    setError("");
    setHistory(null);
    setForm(s);
    try {
      const r = await request("run", s);
      remember(data);
      setData(r);
      setIndex(60);
      setPlaying(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!atlas && !data && !busy) run(initial);
  }, [atlas]);
  useEffect(() => {
    if (atlas) return;
    let ignore = false;
    setForecast(null);
    let id = setTimeout(
      () =>
        request("forecast", form)
          .then((r) => {
            if (!ignore) setForecast(r);
          })
          .catch(() => {}),
      180,
    );
    return () => {
      ignore = true;
      clearTimeout(id);
    };
  }, [form, atlas]);
  const frames = data?.[policy].frames,
    frame = frames?.[index];
  useEffect(() => {
    if (playing && !atlas) {
      const id = setInterval(
        () => setIndex((i) => (i + 1) % frames.length),
        2000 / speed,
      );
      return () => clearInterval(id);
    }
  }, [playing, speed, frames, atlas]);
  const keys = Object.keys(policies),
    best =
      data &&
      keys
        .filter((k) => data[k].completed === data.vehicles)
        .sort((a, b) => data[a].wait - data[b].wait)[0];
  const [tab, go] = useState("Overview"),
    [modal, open] = useState(""),
    [flat, setFlat] = useState(false),
    [labels, setLabels] = useState(true),
    [layer, setLayer] = useState("Traffic"),
    [start, from] = useState("A1"),
    [end, to] = useState("C1"),
    [mode, choose] = useState("Balanced"),
    [panel, toggle] = useState(true);
  const links = frame ? measure(frame, data.scenario.incident) : [];
  const paths = frame ? routes(links, start, end) : null;
  const cars = frame?.cars || [],
    moving = cars.length - (frame?.stopped || 0);
  const co2 = (f) => f.cars.reduce((t, v) => t + v[4], 0);
  const speedKmh = (
    (3.6 * cars.reduce((t, v) => t + v[3], 0)) /
    Math.max(1, cars.length)
  ).toFixed(1);
  const hot = [...links]
    .filter((l) => l.queue)
    .sort((a, b) => b.queue - a.queue)
    .slice(0, 4);
  const title = (l) =>
    [
      [l.x, l.y],
      [l.u, l.v],
    ]
      .map(([x, y]) =>
        x === 0
          ? "West"
          : x === 800
            ? "East"
            : y === 0
              ? "South"
              : y === 800
                ? "North"
                : "ABC"[x / 200 - 1] + (y / 200 - 1),
      )
      .join(" – ");
  function navigate(t) {
    go(t);
    toggle(true);
    setLayer(t === "Emissions" ? "Carbon" : "Traffic");
    open("");
  }
  const tabs = [
    [Box, "Overview"],
    [Route, "Routes"],
    [Wind, "Emissions"],
    [ChartNoAxesCombined, "Research"],
  ];
  function exportStudy() {
    const url = URL.createObjectURL(
      new Blob([study(frames, data.scenario, policy, start, end)], {
        type: "text/csv",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "routes-" + start + "-" + end + "-" + policy + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const report = () => {
    setPlaying(false);
    open("Scenario setup");
  };
  const trend = frames?.map((f) =>
    layer === "Carbon" ? co2(f) : f.stopped,
  ) || [0];
  const peak = Math.max(...trend, 1);
  const points = trend
    .map((v, i) =>
      [(600 * i) / (trend.length - 1 || 1), 42 - (39 * v) / peak].join(","),
    )
    .join(" ");
  if (atlas)
    return (
      <React.Suspense fallback={<p>Opening Colombo…</p>}>
        <Colombo
          back={() => {
            location.hash = "lab";
          }}
        />
      </React.Suspense>
    );
  const baseline = data?.fixed.wait;
  return (
    <>
      <header>
        <b className="brand">
          <Layers />
          NeuroCity
        </b>
        <nav>
          {tabs.map(([Icon, t]) => (
            <button
              key={t}
              className={tab === t ? "active" : ""}
              onClick={() => navigate(t)}
            >
              <Icon />
              {t}
            </button>
          ))}
          <button
            className="geo-open"
            onClick={() => {
              location.hash = "colombo";
            }}
          >
            <MapPin />
            Colombo
          </button>
        </nav>
        <div className="actions">
          <a
            href="#research"
            title="AI Research Lab"
            aria-label="AI Research Lab"
          >
            <BrainCircuit />
          </a>
          <button
            title="Run history"
            aria-label="Run history"
            onClick={async () => {
              try {
                setHistory(await request("history"));
                setPlaying(false);
                open("Run history");
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            <History />
          </button>
          {downloadUrl && (
            <a
              title="Export JSON"
              aria-label="Export JSON"
              href={downloadUrl}
              download="neurocity-run.json"
            >
              <Download />
            </a>
          )}
          <button className="primary" onClick={report} disabled={busy}>
            <SlidersHorizontal />
            Scenario
          </button>
        </div>
      </header>
      <main>
        <City
          next={playing ? frames?.[index + 1] : null}
          duration={2000 / speed}
          {...{ frame, links, flat, setFlat, labels, layer }}
          route={tab === "Routes" ? paths?.[mode].path : null}
          select={(n) => {
            if (n === end) to(start);
            from(n);
            navigate("Routes");
          }}
        />
        <div className="location glass">
          <button title="Toggle panel" onClick={() => toggle(!panel)}>
            <PanelLeft />
          </button>
          <MapPin />
          Colombo, LK <small> / Synthetic district</small>
        </div>
        <div className="layers glass">
          <button onClick={() => open(modal === "Layers" ? "" : "Layers")}>
            <Layers />
            {layer === "Carbon" ? "CO₂" : layer}
            <ChevronDown />
          </button>
          {modal === "Layers" && (
            <div>
              {["Traffic", "Queues", "Carbon"].map((x) => (
                <button
                  className={layer === x ? "active" : ""}
                  key={x}
                  onClick={() => {
                    setLayer(x);
                    open("");
                  }}
                >
                  {x}
                </button>
              ))}
              <label>
                <input
                  type="checkbox"
                  checked={labels}
                  onChange={() => setLabels(!labels)}
                />{" "}
                Labels
              </label>
            </div>
          )}
        </div>
        {data && frame && panel && (
          <aside className="glass">
            <div className="row">
              <h2>
                {
                  {
                    Overview: "City overview",
                    Research: "Signal research",
                    Routes: "Route planner",
                    Emissions: "Emissions",
                  }[tab]
                }
              </h2>
              <button title="Hide panel" onClick={() => toggle(false)}>
                <X />
              </button>
            </div>
            <button className="scenario" onClick={report}>
              <i />
              {conditions[data.scenario.incident]} · {data.scenario.demand}%
              demand
              <ChevronRight />
            </button>
            {tab === "Overview" && (
              <>
                <div className="summary">
                  <div
                    className="donut"
                    style={{
                      "--pct": (100 * moving) / Math.max(cars.length, 1) + "%",
                    }}
                  >
                    <div>
                      <b>{cars.length}</b>
                      <small>Vehicles</small>
                    </div>
                  </div>
                  <div>
                    <p>
                      <i />
                      {moving} moving
                    </p>
                    <p>
                      <i className="amber" />
                      {frame.stopped} stopped
                    </p>
                  </div>
                </div>
                <div className="pair">
                  <div>
                    <small>
                      <CarFront />
                      Avg. speed
                    </small>
                    <b>{speedKmh}</b> km/h
                  </div>
                  <div>
                    <small>
                      <Timer />
                      Mean wait
                    </small>
                    <b>{data[policy].wait?.toFixed(1) ?? "—"}</b> s/trip
                  </div>
                </div>
                <div className="sub">
                  <Activity />
                  Queue hotspots
                </div>
                {hot.length ? (
                  hot.map((l) => (
                    <div className="entry" key={title(l)}>
                      <span>{title(l)}</span>
                      <div>
                        <div
                          style={{
                            width: (100 * l.queue) / hot[0].queue + "%",
                          }}
                        />
                      </div>
                      {l.queue}
                    </div>
                  ))
                ) : (
                  <small>No stopped vehicles</small>
                )}
                <button className="tip" onClick={() => navigate("Research")}>
                  <BrainCircuit />
                  <span>
                    Learned signal forecast
                    <small>~{data.prediction.peak} stopped at peak</small>
                  </span>
                  <ChevronRight />
                </button>
              </>
            )}
            {tab === "Routes" && (
              <>
                <div className="pair">
                  {[
                    ["From", start, from, end],
                    ["To", end, to, start],
                  ].map(([name, value, set, other]) => (
                    <label key={name}>
                      {name}
                      <select
                        value={value}
                        onChange={(e) => set(e.target.value)}
                      >
                        {nodes.map((n) => (
                          <option key={n} disabled={other === n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <small>Snapshot estimates · pause to compare</small>
                {Object.entries(paths).map(([k, v]) => (
                  <button
                    key={k}
                    className={"option " + (mode === k ? "active" : "")}
                    onClick={() => choose(k)}
                  >
                    <span>
                      {k}
                      <small>
                        {v.metres} m · {Math.round(v.exposure)} g proxy
                      </small>
                    </span>
                    {Math.round(v.seconds)} s
                  </button>
                ))}
                <p>{paths[mode].path.join(" → ")}</p>
                <button className="option" onClick={exportStudy}>
                  <Download />
                  Route study · CSV
                </button>
                <small>
                  Balanced weighs time and road emissions. Emergency assumes 35%
                  less delay for route selection. Times show ordinary traffic.
                  No signal preemption.
                </small>
              </>
            )}
            {tab === "Emissions" && (
              <>
                <h1>
                  {co2(frame).toFixed(1)} <small>g CO₂ / second</small>
                </h1>
                <small>SUMO tailpipe estimate across active vehicles</small>
                <div className="sub">
                  <Wind />
                  Highest emitting links
                </div>
                {[...links]
                  .sort((a, b) => b.co2 - a.co2)
                  .slice(0, 5)
                  .map((l) => (
                    <div className="row reading" key={title(l)}>
                      {title(l)}
                      <b>{l.co2.toFixed(1)} g/s</b>
                    </div>
                  ))}
                <p>5-minute total by controller</p>
                {keys.map((k) => (
                  <div key={k} className="row reading">
                    {policies[k]}
                    <b>
                      {(
                        data[k].frames
                          .slice(0, -1)
                          .reduce((t, f) => t + co2(f) * 2, 0) / 1000
                      ).toFixed(2)}{" "}
                      kg
                    </b>
                  </div>
                ))}
                <small>
                  Sampled every 2 seconds. This estimates emissions, not ambient
                  air quality.
                </small>
              </>
            )}
            {tab === "Research" && (
              <>
                <div className="sub">
                  <Timer />
                  Mean wait per completed trip
                </div>
                {keys.map((k) => (
                  <button
                    key={k}
                    className={"option " + (policy === k ? "active" : "")}
                    onClick={() => setPolicy(k)}
                  >
                    <span>
                      {policies[k]}
                      <small>
                        {data[k].completed} / {data.vehicles} trips
                      </small>
                    </span>
                    {data[k].wait?.toFixed(2) ?? "—"} s
                  </button>
                ))}
                <p>
                  {best
                    ? policies[best] +
                      " had the lowest wait among complete runs."
                    : "Incomplete runs. Check trip counts."}
                </p>
                <small>
                  Seed {data.scenario.seed} · 900 s cutoff{" "}
                  {[90001, 90002].includes(data.scenario.seed) &&
                    "· training seed"}
                </small>
                {prior && (
                  <>
                    <div className="sub">
                      <Activity />
                      What changed?
                    </div>
                    <small>
                      Previous · {conditions[prior.scenario.incident]} ·{" "}
                      {prior.scenario.demand}% · #{prior.scenario.seed}
                    </small>
                    <p>
                      {policies[policy]} · {prior[policy].wait ?? "—"} →{" "}
                      {data[policy].wait ?? "—"} s/trip
                    </p>
                    <small>
                      {prior.scenario.seed !== data.scenario.seed
                        ? "Different random seeds. Compare cautiously."
                        : prior.vehicles !== data.vehicles
                          ? "Demand changed between runs."
                          : "Same arrival schedule."}{" "}
                      Completed {prior[policy].completed} →{" "}
                      {data[policy].completed}.
                    </small>
                  </>
                )}
                <div className="sub">
                  <BrainCircuit />
                  Learned split
                </div>
                <p>
                  {data.prediction.split} s north–south ·{" "}
                  {84 - data.prediction.split} s east–west
                </p>
                <small>
                  Contextual bandit · nearest demand bucket{" "}
                  {data.prediction.context}%
                </small>
                <p>
                  {baseline &&
                  data.learned.completed === data.vehicles &&
                  data.fixed.completed === data.vehicles
                    ? ((data.learned.wait / baseline - 1) * 100).toFixed(1) +
                      "% wait change vs fixed time"
                    : "No paired comparison"}
                </p>
                <small>
                  Peak queue forecast {data.prediction.peak} · observed{" "}
                  {Math.max(...data.learned.frames.map((f) => f.stopped))}
                </small>
              </>
            )}
          </aside>
        )}
        <div className="legend glass">
          {layer === "Carbon"
            ? "CO₂ g/s"
            : layer === "Queues"
              ? "Stopped"
              : "Speed loss"}
          <i />
          {layer === "Traffic" ? "≤28%" : layer === "Queues" ? "0–1" : "≤7.8"}
          <i className="amber" />
          {layer === "Traffic" ? "≤62%" : layer === "Queues" ? "2–3" : "≤17.4"}
          <i className="red" />
          Higher
        </div>
        {frame && (
          <footer className="glass">
            <div className="row">
              <strong>
                <Radio />
                {demo ? "Offline replay" : "SUMO replay"}
              </strong>
              <small>
                {layer === "Carbon" ? "CO₂ g/s" : "Stopped vehicles"}
              </small>
              <select
                aria-label="Signal controller"
                value={policy}
                onChange={(e) => setPolicy(e.target.value)}
              >
                {keys.map((k) => (
                  <option key={k} value={k}>
                    {policies[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="row playback">
              <button
                className="play"
                aria-label={playing ? "Pause" : "Play"}
                onClick={() => setPlaying(!playing)}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              {stamp(frame.t)}
              <div className="timeline">
                <svg viewBox="0 0 600 44" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="fade" x2="0" y2="1">
                      <stop stopColor="#33ebcf" stopOpacity=".5" />
                      <stop offset="1" stopColor="#33ebcf" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <polygon
                    points={"0,44 " + points + " 600,44"}
                    fill="url(#fade)"
                  />
                  <polyline
                    points={points}
                    stroke="#36dbc3"
                    strokeWidth="1.6"
                    fill="none"
                  />
                </svg>
                <div
                  style={{ left: (index * 100) / (frames.length - 1) + "%" }}
                />
                <input
                  aria-label="Replay time"
                  type="range"
                  max={frames.length - 1}
                  value={index}
                  onChange={(e) => {
                    setPlaying(false);
                    setIndex(+e.target.value);
                  }}
                />
              </div>
              {stamp(frames.at(-1).t)}
              <button onClick={() => setSpeed(speed === 8 ? 1 : speed * 2)}>
                {speed}×
              </button>
            </div>
          </footer>
        )}
        {busy && (
          <div className="notice glass">
            <LoaderCircle />
            Running three SUMO simulations…
          </div>
        )}
        {error && (
          <button
            className="notice glass"
            onClick={() => {
              setError("");
              report();
            }}
          >
            {error} · Retry
          </button>
        )}
      </main>
      {modal && modal !== "Layers" && (
        <div className="back" onClick={() => open("")}>
          <section className="glass" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <h2>{modal}</h2>
              <button aria-label="Close" onClick={() => open("")}>
                <X />
              </button>
            </div>
            {modal === "Run history" ? (
              <>
                {!history.length && <p>No runs yet</p>}
                {history.map((r) => (
                  <button
                    className="option"
                    key={r.time}
                    onClick={() => {
                      open("");
                      run(r.scenario);
                    }}
                  >
                    <span>
                      {conditions[r.scenario.incident]} · {r.scenario.demand}% ·
                      #{r.scenario.seed}
                      <small>{new Date(r.time).toLocaleString()}</small>
                    </span>
                    <History />
                  </button>
                ))}
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  open("");
                  run(form);
                }}
              >
                {demo && (
                  <small>
                    Offline samples use demand 100% and seed 42. Run the full
                    project to change these settings.
                  </small>
                )}
                <label>
                  Road condition
                  <select
                    value={form.incident}
                    onChange={(e) =>
                      setForm({ ...form, incident: e.target.value })
                    }
                  >
                    {Object.entries(conditions).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                {form.incident !== "clear" && (
                  <small>
                    A1 – B1 ·{" "}
                    {form.incident === "closure"
                      ? "Link excluded in both directions"
                      : "Speed capped at 3 m/s"}
                  </small>
                )}
                <label>
                  Traffic demand · {form.demand}%
                  <input
                    disabled={!!demo}
                    type="range"
                    min="40"
                    max="180"
                    step="5"
                    value={form.demand}
                    onChange={(e) =>
                      setForm({ ...form, demand: +e.target.value })
                    }
                  />
                </label>
                <label>
                  Random seed
                  <input
                    disabled={!!demo}
                    type="number"
                    required
                    min="0"
                    max="99999"
                    value={form.seed}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        seed: e.target.value === "" ? "" : +e.target.value,
                      })
                    }
                  />
                </label>
                <p>Learned peak forecast · {forecast?.peak ?? "—"} stopped</p>
                <button className="primary" disabled={busy}>
                  Run comparison <ArrowRight />
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </>
  );
}
const Research = React.lazy(() => import("./Research.jsx"));
const Timing = React.lazy(() => import("./Timing.jsx"));
const Recovery = React.lazy(() => import("./Recovery.jsx"));
const Hybrid = React.lazy(() => import("./Hybrid.jsx"));
const Optimize = React.lazy(() => import("./Optimize.jsx"));
function Shell() {
  const [lab, setLab] = useState(location.hash);
  useEffect(() => {
    const sync = () => setLab(location.hash);
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return ["#research", "#optimize", "#hybrid", "#recovery", "#residual", "#timing"].includes(lab) ? (
    <React.Suspense fallback={<p>Opening research lab…</p>}>
      {lab === "#timing" ? <Timing /> : lab === "#residual" ? (
        <Recovery key="residual" residual />
      ) : lab === "#recovery" ? (
        <Recovery />
      ) : lab === "#hybrid" ? (
        <Hybrid />
      ) : lab === "#optimize" ? (
        <Optimize />
      ) : (
        <Research />
      )}
    </React.Suspense>
  ) : (
    <App />
  );
}
createRoot(document.getElementById("root")).render(<Shell />);
