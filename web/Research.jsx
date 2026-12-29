import React, { useState, useMemo, useEffect } from "react";
import {
  Layers,
  BrainCircuit,
  MapPin,
  Download,
  History,
  SlidersHorizontal,
  Upload,
  Play,
  FlaskConical,
  RefreshCw,
} from "lucide-react";
import { network } from "./trial.js";
import { parseMap } from "./geography.js";
import { policies, colors, summary, score, selectedBin } from "./research.js";
import "./research.css";
const fmt = (n) => (n == null ? "—" : Number(n).toFixed(2));
const lab = "/api/studies";
async function api(path, body) {
  const res = await fetch(
    path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const json = await res.json();
  if (!res.ok)
    throw Error(
      typeof json.detail === "string"
        ? json.detail
        : json.detail?.[0]?.msg || "Request failed",
    );
  return json;
}
function Plot({ series, labels, palette, offset = 0, stride = 1, unit = "s" }) {
  const [hover, mark] = useState(null);
  const n = series[0].length,
    limit = Math.max(1, ...series.flat()),
    x = (i) => 10 + (480 * i) / Math.max(1, n - 1),
    y = (v) => 118 - (v * 107) / limit;
  const t = hover === null ? n - 1 : Math.min(hover, n - 1);
  return (
    <div className="rl-plot">
      <div className="rl-key">
        {labels.map((l, i) => (
          <span key={l} style={{ color: palette[i] }}>
            {l} <b>{fmt(series[i][t])}</b>
          </span>
        ))}
        <span>
          {offset + t * stride} {unit}
        </span>
      </div>
      <svg
        viewBox="0 0 500 130"
        preserveAspectRatio="none"
        role="img"
        aria-label={labels.join(" vs ")}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          mark(
            Math.max(
              0,
              Math.min(
                n - 1,
                Math.round(
                  ((((e.clientX - r.left) / r.width) * 500 - 10) / 480) *
                    (n - 1),
                ),
              ),
            ),
          );
        }}
        onPointerLeave={() => mark(null)}
      >
        {[12, 47, 82, 118].map((v) => (
          <path
            key={v}
            d={"M0 " + v + "H500"}
            stroke="#243c50"
            strokeDasharray="3 5"
          />
        ))}
        <path d={"M" + x(t) + " 5V122"} stroke="#72899a" />
        {series.map((s, i) => (
          <g key={i}>
            <polyline
              points={s.map((v, j) => x(j) + "," + y(v)).join(" ")}
              fill="none"
              stroke={palette[i]}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <circle cx={x(t)} cy={y(s[t])} r="4" fill={palette[i]} />
          </g>
        ))}
      </svg>
      <div className="rl-between">
        <small>
          {offset} {unit}
        </small>
        <small>High {fmt(limit)}</small>
        <small>
          {offset + (n - 1) * stride} {unit}
        </small>
      </div>
    </div>
  );
}
function Heat({ roads, run, max }) {
  const [cursor, pick] = useState(null);
  const paths = useMemo(
    () =>
      roads
        .map((w) => "M" + w.points.map(([x, y]) => x + "," + -y).join("L"))
        .join(""),
    [roads],
  );
  function inspect(e) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      e.currentTarget.getScreenCTM().inverse(),
    );
    pick([Math.floor(p.x / 125), Math.floor(-p.y / 125)]);
  }
  return (
    <div className="rl-box">
      <div className="rl-between">
        <h2>Congestion map</h2>
        <small>125 m cells</small>
      </div>
      <svg
        className="rl-map"
        viewBox="-2200 -2000 4400 4000"
        onPointerMove={inspect}
        onClick={inspect}
        onPointerLeave={() => pick(null)}
        aria-label="Colombo stopped vehicle-seconds"
      >
        <defs>
          <radialGradient id="rl-glow">
            <stop stopColor="#ffe892" />
            <stop offset=".43" stopColor="#ff8b4b" />
            <stop offset="1" stopColor="#ff4433" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d={paths} stroke="#34647f" strokeWidth="6" fill="none" />
        {run.heat.map(([x, y, v]) => (
          <circle
            key={x + "," + y}
            cx={125 * x + 62.5}
            cy={-125 * y - 62.5}
            r={56 + 138 * Math.sqrt(v / max)}
            opacity={0.28 + 0.72 * Math.pow(v / max, 0.3)}
            fill="url(#rl-glow)"
          />
        ))}
        {cursor && (
          <rect
            x={cursor[0] * 125}
            y={-125 * cursor[1] - 125}
            width={125}
            height={125}
            stroke="#61ffcb"
            strokeWidth="9"
            fill="none"
          />
        )}
      </svg>
      <div className="rl-between">
        <small>
          {cursor
            ? selectedBin(run.heat, cursor[0] * 125, cursor[1] * 125) +
              " stopped vehicle-s"
            : "Inspect a road cell"}
        </small>
        <small>
          0　 <i />　{max}
        </small>
      </div>
      <a className="rl-credit" href="https://www.openstreetmap.org/copyright">
        © OpenStreetMap contributors · ODbL
      </a>
    </div>
  );
}
function Training({ rows }) {
  const [metric, choose] = useState("wait");
  if (!rows.length)
    return (
      <p>
        Training metrics will appear here after the first episode. A reloaded
        model skips training.
      </p>
    );
  const groups = ["Q", "DQN"].map((p) => rows.filter((r) => r.policy === p));
  const n = Math.min(...groups.map((g) => g.length));
  return (
    <div className="rl-box">
      <div className="rl-between">
        <h2>Training episodes</h2>
        <select
          aria-label="Training metric"
          value={metric}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="wait">Stopped time · s</option>
          <option value="kg">CO₂ · kg</option>
          <option value="decisions">Decisions</option>
        </select>
      </div>
      {!!n && (
        <Plot
          series={groups.map((g) => g.slice(0, n).map((r) => r[metric]))}
          labels={["Q", "DQN"]}
          palette={colors.slice(2)}
          offset={1}
          unit="episode"
        />
      )}
      <div className="rl-scroll">
        <table>
          <thead>
            <tr>
              {[
                "Seed",
                "Agent",
                "Explore",
                "TD MSE",
                "Decisions",
                "Mean stop",
                "CO₂ kg",
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows
              .slice()
              .reverse()
              .map((r) => (
                <tr key={r.policy + r.seed}>
                  <td>{r.seed}</td>
                  <td>{r.policy}</td>
                  <td>{fmt(r.epsilon)}</td>
                  <td>{fmt(r.loss)}</td>
                  <td>{r.decisions}</td>
                  <td>{fmt(r.wait)} s</td>
                  <td>{fmt(r.kg)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <small>
        Each episode uses a different demand seed. Loss scales differ by
        algorithm.
      </small>
    </div>
  );
}
function Results({ data, reuse }) {
  const [policy, choose] = useState("DQN"),
    [seed, setSeed] = useState(data.test[0]),
    [tab, show] = useState("Evaluation");
  const rows = data.rows.filter((r) => r.seed === seed),
    run = rows.find((r) => r.policy === policy),
    a = summary(data.rows);
  const max = Math.max(1, ...rows.flatMap((r) => r.heat.map((c) => c[2])));
  return (
    <>
      <div className="rl-between">
        <div>
          <small>HELD-OUT STUDY　/　{data.id.slice(0, 8)}</small>
          <h1>Signal performance</h1>
        </div>
        <div className="rl-flex">
          <button onClick={() => reuse(data)}>
            <RefreshCw />
            Load model
          </button>
          <a className="primary" href={lab + "/" + data.id + "/dataset"}>
            <Download />
            Dataset
          </a>
        </div>
      </div>
      <p>
        {data.links.toLocaleString()} links · {data.lights} signals ·{" "}
        {data.spec.trial.peak ? "Rush hour" : "Normal demand"} ·{" "}
        {data.spec.trial.event} · Train {data.train[0]}–{data.train.at(-1)} ·
        Test {data.test[0]}–{data.test.at(-1)} · CO₂ weight {data.weight}
      </p>
      <div className="rl-tabs">
        {["Evaluation", "Training", "Paired tests"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => show(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Training" ? (
        <Training rows={data.history} />
      ) : tab === "Paired tests" ? (
        <div className="rl-box">
          <h2>Paired differences across seeds</h2>
          <p>
            AI minus baseline. Negative values indicate lower totals or delay.
            Intervals are unadjusted 95% percentile bootstrap estimates.
            Two-sided sign-flip p-values use Holm correction across eight
            comparisons.
          </p>
          {data.test.length < 10 && (
            <p className="rl-alert">
              Exploratory sample. Small seed counts give imprecise intervals and
              coarse p-values. At least three seeds are needed for inference.
            </p>
          )}
          <div className="rl-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Comparison",
                    "Metric",
                    "Mean Δ",
                    "95% CI",
                    "Raw p",
                    "Holm p",
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.stats.map((r) => (
                  <tr key={r.ai + r.base + r.metric}>
                    <td>
                      {r.ai} − {r.base}
                    </td>
                    <td>{r.metric === "wait" ? "Stop · s" : "CO₂ · kg"}</td>
                    <td>{fmt(r.delta)}</td>
                    <td>{r.ci ? r.ci.map(fmt).join(" to ") : "—"}</td>
                    <td>{r.p?.toPrecision(3) ?? "—"}</td>
                    <td>{r.adjusted?.toPrecision(3) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Conditional on this trained model and scenario. Repeat training with
            independent seeds to assess training variability.
          </p>
        </div>
      ) : (
        <>
          <div className="rl-cards">
            {policies.map((p, i) => (
              <button
                key={p}
                style={{ "--tone": colors[i] }}
                aria-pressed={p === policy}
                onClick={() => choose(p)}
              >
                <span>
                  <em />
                  {p === "Q" ? "Q-learning" : p}
                </span>
                <strong>
                  {fmt(a[i].wait)} <small>s</small>
                </strong>
                <small>Mean stopped time</small>
                <div>
                  CO₂ <b>{fmt(a[i].kg)} kg</b>
                </div>
                <div>
                  Arrived{" "}
                  <b>
                    {fmt(a[i].arrived)} / {a[i].scheduled}
                  </b>
                </div>
              </button>
            ))}
          </div>
          <div className="rl-between">
            <h2>{policy} · Single-seed view</h2>
            <select
              aria-label="Test seed"
              value={seed}
              onChange={(e) => setSeed(+e.target.value)}
            >
              {data.test.map((t) => (
                <option key={t} value={t}>
                  Seed {t}
                </option>
              ))}
            </select>
          </div>
          <div className="rl-grid">
            <Heat roads={data.spec.trial.roads} run={run} max={max} />
            <div className="rl-stack">
              <div className="rl-box">
                <h2>Stopped vehicles</h2>
                <Plot
                  labels={policies}
                  palette={colors}
                  series={rows.map((r) => r.queue)}
                />
              </div>
              <div className="rl-box">
                <h2>30-second queue forecast</h2>
                <Plot
                  labels={["Observed", "Predicted"]}
                  palette={["#57e5ca", "#ffb65b"]}
                  series={[2, 1].map((i) => run.forecast.map((r) => r[i]))}
                  offset={50}
                  stride={5}
                />
                <small>
                  MAE {fmt(score(run.forecast, 1))} vehicles · Persistence MAE{" "}
                  {fmt(score(run.forecast, 3))}
                </small>
              </div>
            </div>
          </div>
          <div className="rl-box">
            <h2>Demand accounting · seed {seed}</h2>
            <div className="rl-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Policy",
                      "Entered",
                      "Arrived",
                      "Peak stopped",
                      "Entry delay (s)",
                      "Combined (s/trip)",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.policy}>
                      <td>{r.policy}</td>
                      <td>{r.entered}</td>
                      <td>{r.arrived}</td>
                      <td>{r.peak}</td>
                      <td>{r.backlog}</td>
                      <td>{fmt(r.burden)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Cards average all test seeds. Stopped time excludes entry delay.
              Combined delay includes queued departures. Incomplete trips are
              censored at 300 s. Compare throughput before interpreting CO₂.
            </p>
          </div>
        </>
      )}
    </>
  );
}
export default function Research() {
  const [trial, setTrial] = useState(null),
    [name, fileName] = useState("Choose map"),
    [items, list] = useState([]),
    [data, store] = useState(null),
    [id, open] = useState(""),
    [err, warn] = useState(""),
    [busy, block] = useState(false),
    [plan, set] = useState({
      train: 3,
      first: 101,
      test: 3,
      weight: 1,
      parent: null,
    });
  const running = data?.state === "running";
  async function refresh(init = false) {
    try {
      const l = await api(lab);
      list(l);
      if (init && l.length) open(l[0].id);
    } catch (e) {
      warn(e.message);
    }
  }
  useEffect(() => {
    refresh(true);
  }, []);
  useEffect(() => {
    if (!id) return;
    let done = false,
      timer;
    async function poll() {
      try {
        const x = await api(lab + "/" + id);
        if (done) return;
        store(x);
        if (x.state === "running") timer = setTimeout(poll, 1800);
        else refresh();
      } catch (e) {
        if (!done) warn(e.message);
      }
    }
    poll();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [id]);
  function loadTrial(t, label) {
    if (!t?.roads?.length || !Array.isArray(t.signals))
      throw Error(
        "Expected a Phase 04 experiment export or raw Overpass JSON.",
      );
    setTrial(t);
    fileName(label);
    set({ ...plan, parent: null });
    warn("");
  }
  async function load(file) {
    try {
      const v = file
        ? JSON.parse(await file.text())
        : await api("/api/colombo/map");
      const t = v.request ??
        v.trial ?? {
          ...network(v, parseMap(v)),
          seed: 42,
          event: "clear",
          peak: false,
          priority: true,
          way: 0,
        };
      loadTrial(t, file?.name || "Colombo · local cache");
    } catch (e) {
      warn(e.message);
    }
  }
  function reuse(d) {
    setTrial(d.spec.trial);
    set({
      ...plan,
      parent: d.id,
      train: d.train.length,
      first: Math.max(...d.test, ...d.train) + 1,
      weight: d.weight,
    });
    fileName("Model " + d.id.slice(0, 8));
    warn("");
  }
  async function submit(e) {
    e.preventDefault();
    try {
      block(true);
      warn("");
      const r = await api(lab, { ...plan, trial });
      store(null);
      open(r.id);
      refresh();
    } catch (e) {
      warn(e.message);
    } finally {
      block(false);
    }
  }
  function field(label, key, min, max) {
    return (
      <label>
        {label}
        <input
          required
          type="number"
          min={min}
          max={max}
          value={plan[key]}
          disabled={!!plan.parent && key === "train"}
          onChange={(e) =>
            set({
              ...plan,
              [key]: e.target.value === "" ? "" : +e.target.value,
            })
          }
        />
      </label>
    );
  }
  return (
    <div className="rl">
      <div className="rl-top">
        <a className="brand" href="#lab">
          <Layers />
          NeuroCity
        </a>
        <span>
          <BrainCircuit /> AI Research Lab
        </span>
        <a href="#recovery">
          <BrainCircuit /> PPO recovery
        </a>
        <a href="#hybrid">
          <BrainCircuit /> Hybrid PPO
        </a>
        <a href="#optimize">
          <BrainCircuit /> Optimize signals
        </a>
        <a href="#colombo">
          <MapPin /> Colombo
        </a>
      </div>
      <div className="rl-body">
        <div className="rl-controls">
          <div className="rl-between">
            <h2>
              <SlidersHorizontal />
              Study setup
            </h2>
            <small>v0.5.4.1</small>
          </div>
          <form onSubmit={submit}>
            <div className="rl-flex">
              <button type="button" onClick={() => load()}>
                <MapPin />
                Local map
              </button>
              <label className="rl-upload">
                <Upload />
                Import JSON
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => {
                    if (e.target.files.length) load(e.target.files[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            {trial ? (
              <>
                <div className="rl-file">
                  {name}
                  <small>
                    {trial.roads.length.toLocaleString()} ways · {trial.event} ·{" "}
                    {trial.priority ? "Priority on" : "Priority off"}
                  </small>
                </div>
                {plan.parent ? (
                  <button
                    type="button"
                    onClick={() => loadTrial(trial, "Previous scenario")}
                  >
                    Switch to new training
                  </button>
                ) : (
                  <>
                    <div className="rl-cols">
                      <label>
                        Demand
                        <select
                          value={+trial.peak}
                          onChange={(e) =>
                            setTrial({ ...trial, peak: !!+e.target.value })
                          }
                        >
                          <option value={0}>Normal</option>
                          <option value={1}>Rush hour</option>
                        </select>
                      </label>
                      <label>
                        Start seed
                        <input
                          required
                          type="number"
                          min={0}
                          max={99999}
                          value={trial.seed}
                          onChange={(e) =>
                            setTrial({
                              ...trial,
                              seed:
                                e.target.value === "" ? "" : +e.target.value,
                            })
                          }
                        />
                      </label>
                    </div>
                    <label>
                      CO₂ weight · {plan.weight}
                      <input
                        type="range"
                        min="0"
                        max="5"
                        step=".25"
                        value={plan.weight}
                        onChange={(e) =>
                          set({ ...plan, weight: +e.target.value })
                        }
                      />
                    </label>
                  </>
                )}
              </>
            ) : (
              <small>
                Choose a cached Colombo map or import a Phase 04 experiment such
                as colombo-42.json.
              </small>
            )}
            <div className="rl-cols">
              {field("Training seeds", "train", 1, 80)}
              {field("Test seeds", "test", 1, 60)}
            </div>
            {field("First test seed", "first", 0, 99999)}
            <button className="primary" disabled={!trial || busy || running}>
              <Play />
              {plan.parent ? "Evaluate saved model" : "Train & evaluate"}
            </button>
            <small>
              {(plan.parent ? 0 : 2 * plan.train) + 4 * plan.test} SUMO runs ·
              300 simulated seconds each
            </small>
          </form>
          {err && (
            <p className="rl-alert" role="alert">
              {err}
            </p>
          )}
          <div className="rl-between">
            <h2>
              <History />
              History
            </h2>
            <button aria-label="Refresh history" onClick={() => refresh()}>
              <RefreshCw />
            </button>
          </div>
          <div className="rl-log">
            {items.map((x) => (
              <button
                key={x.id}
                aria-pressed={id === x.id}
                onClick={() => {
                  warn("");
                  open(x.id);
                }}
              >
                <span>
                  {new Date(x.created).toLocaleString()}
                  <small>{x.id.slice(0, 8)}</small>
                </span>
                <small>{x.state}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="rl-results">
          {running && (
            <>
              <h1>Study in progress</h1>
              <div className="rl-box">
                <div className="rl-between">
                  <b>{data.label}</b>
                  <span>
                    {data.done} / {data.total}
                  </span>
                </div>
                <progress max={data.total} value={data.done} />
                <button
                  onClick={async () => {
                    try {
                      await api(lab + "/" + data.id + "/stop", {});
                      warn("Stopping after the current episode.");
                    } catch (e) {
                      warn(e.message);
                    }
                  }}
                >
                  Stop after episode
                </button>
              </div>
              <Training rows={data.history} />
            </>
          )}
          {data?.state === "complete" && (
            <Results key={data.id} data={data} reuse={reuse} />
          )}
          {data && !running && data.state !== "complete" && (
            <p className="rl-alert">{data.label}</p>
          )}
          {!data && (
            <div className="rl-intro">
              <FlaskConical />
              <h1>Compare four signal policies</h1>
              <p>
                Train Q-learning and DQN agents on a Colombo road snapshot. Test
                both on unseen trips alongside fixed-time and actuated signals.
              </p>
              <div className="rl-cards">
                {policies.map((p, i) => (
                  <div className="rl-box" key={p}>
                    <h2 style={{ color: colors[i] }}>{p}</h2>
                    <p>
                      {
                        [
                          "Static phase schedule",
                          "Vehicle detectors",
                          "Tabular action values",
                          "Neural action values",
                        ][i]
                      }
                    </p>
                  </div>
                ))}
              </div>
              <p>
                Start with a small pilot. Increase the number of test seeds for
                paired comparisons. Studies are saved locally.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
