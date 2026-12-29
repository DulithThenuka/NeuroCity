import React, { useState, useEffect } from "react";
import {
  Layers,
  ArrowLeft,
  Play,
  Download,
  Activity,
  History,
  SlidersHorizontal,
  Upload,
  MapPin,
  FlaskConical,
  Pause,
  RotateCcw,
} from "lucide-react";
import { network } from "./trial.js";
import { parseMap } from "./geography.js";
import {
  labels,
  names,
  colors,
  metrics,
  aggregate,
  budget,
  overlaps,
} from "./compare.js";
import "./research.css";
import "./optimize.css";

const url = "/api/optimization";
const fmt = (v) => (v == null ? "—" : v.toFixed(2));
const signed = (v) => (v > 0 ? "+" : "") + fmt(v);
async function call(path = "", body) {
  const r = await fetch(
    url + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const x = await r.json();
  if (!r.ok)
    throw Error(
      typeof x.detail === "string"
        ? x.detail
        : x.detail?.[0]?.msg || "Request failed",
    );
  return x;
}
const presets = [
  {
    train: 3,
    validation: 2,
    test: 4,
    candidates: 2,
    valid_start: 1000,
    test_start: 5000,
    weight: 1,
  },
  {
    train: 50,
    validation: 10,
    test: 30,
    candidates: 3,
    valid_start: 2000,
    test_start: 6000,
    weight: 1,
  },
];
function Log({ rows }) {
  return (
    <div className="rl-box">
      <div className="rl-between">
        <h2>Episode log</h2>
        <small>Latest first</small>
      </div>
      <div className="rl-scroll">
        <table>
          <thead>
            <tr>
              {[
                "Stage",
                "Seed",
                "Controller",
                "Explore",
                "TD MSE",
                "Stop · s",
                "CO₂ · kg",
                "Arrivals",
                "Actions",
                "Score",
              ].map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((r, i) => (
              <tr key={i}>
                <td>{r.stage}</td>
                <td>{r.seed}</td>
                <td>{r.candidate}</td>
                <td>{fmt(r.epsilon)}</td>
                <td>{fmt(r.loss)}</td>
                <td>{fmt(r.wait)}</td>
                <td>{fmt(r.kg)}</td>
                <td>{r.arrived}</td>
                <td>
                  {r.overrides}/{r.decisions}
                </td>
                <td>{fmt(r.objective)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>
        Actions show timing overrides / decisions. Dueling DDQN can leave a
        green phase under detector control.
      </small>
    </div>
  );
}
function Chart({ rows, selected }) {
  const [cursor, point] = useState(120);
  const series = labels.map((p) => rows.find((r) => r.policy === p).queue);
  const cap = Math.max(1, ...series.flat());
  const y = (v) => 142 - (130 * v) / cap;
  return (
    <div className="rl-box op-chart">
      <div className="rl-between">
        <h2>Stopped vehicles</h2>
        <b>{cursor} s</b>
      </div>
      <div className="rl-key">
        {series.map((r, i) => (
          <span key={i} style={{ color: colors[i] }}>
            {names[i]} <b>{r[cursor]}</b>
          </span>
        ))}
      </div>
      <svg
        viewBox="0 0 598 150"
        preserveAspectRatio="none"
        aria-label="Stopped vehicles by second"
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          point(
            Math.max(
              0,
              Math.min(299, Math.round((299 * (e.clientX - b.left)) / b.width)),
            ),
          );
        }}
      >
        {[12, 45, 78, 110, 142].map((h) => (
          <path
            key={h}
            d={"M0 " + h + "H598"}
            stroke="#31495f"
            strokeDasharray="3 5"
          />
        ))}
        {series.map((row, i) => (
          <polyline
            key={i}
            fill="none"
            stroke={colors[i]}
            strokeWidth={i === selected ? 3 : 1.6}
            opacity={i === selected ? 1 : 0.7}
            points={row.map((v, j) => j * 2 + "," + y(v)).join(" ")}
          />
        ))}
        <path d={"M" + cursor * 2 + " 0V148"} stroke="#adccc9" />
        {series.map((row, i) => (
          <circle
            key={i}
            cx={cursor * 2}
            cy={y(row[cursor])}
            r="4"
            fill={colors[i]}
          />
        ))}
      </svg>
      <input
        type="range"
        aria-label="Simulation second"
        min="0"
        max="299"
        value={cursor}
        onChange={(e) => point(+e.target.value)}
      />
      <div className="rl-between">
        <small>0 s</small>
        <small>Peak {cap}</small>
        <small>299 s</small>
      </div>
    </div>
  );
}
function Results({ study }) {
  const [tab, setTab] = useState("Comparison"),
    [metric, select] = useState("wait"),
    [seed, pick] = useState(study.splits[2][0]),
    [selected, focus] = useState(3);
  const all = study.records.filter((r) => r.stage === "test"),
    av = aggregate(all),
    top = Math.max(...av.map((x) => x[metric]), 0.01);
  const current = av[selected],
    base = av[1],
    advanced = av[3];
  return (
    <>
      <div className="rl-between">
        <div>
          <small>FINAL EVALUATION　/　{study.id.slice(0, 8)}</small>
          <h1>Controller comparison</h1>
        </div>
        <a className="primary" href={url + "/" + study.id + "/export"}>
          <Download />
          Export study
        </a>
      </div>
      <p>
        {study.peak ? "Rush hour" : "Normal demand"} · {study.event} ·{" "}
        {study.lights} signals ·{" "}
        {study.splits.map((s, i) => (
          <span key={i}>
            {i > 0 ? " · " : ""}
            {["Train", "Validate", "Test"][i]} {s[0]}–{s.at(-1)}
          </span>
        ))}
      </p>
      <div className="rl-tabs">
        {["Comparison", "Model selection", "Paired tests", "Episodes"].map(
          (t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ),
        )}
      </div>
      {tab === "Episodes" ? (
        <Log rows={study.records} />
      ) : tab === "Model selection" ? (
        <>
          <div className="rl-box">
            <h2>Validation ranking</h2>
            <p>
              Lowest average score wins. The selected weights and settings were
              frozen before testing.
            </p>
            <div className="rl-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Candidate",
                      "Learning rate",
                      "Discount",
                      "Priority α",
                      "Mean score",
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {study.ranking.map((c, i) => (
                    <tr key={i}>
                      <td>
                        {c.name}
                        {!i ? " ✓" : ""}
                      </td>
                      <td>{c.lr}</td>
                      <td>{c.discount}</td>
                      <td>{c.alpha}</td>
                      <td>{fmt(c.score)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Score = combined delay per scheduled trip + 20 × CO₂ weight × kg
              per scheduled trip + 60 × unfinished fraction. CO₂ weight{" "}
              {study.config.weight}.
            </p>
          </div>
          <Log rows={study.records.filter((r) => r.stage !== "test")} />
        </>
      ) : tab === "Paired tests" ? (
        <div className="rl-box">
          <h2>Paired test results</h2>
          <p>
            Agent minus baseline across {study.splits[2].length} shared seeds.
            Lower delay and CO₂ are preferable. Higher arrivals are preferable.
            Holm correction covers 12 tests.
          </p>
          {study.splits[2].length < 10 && (
            <p className="rl-alert">
              Exploratory sample. Use more independent seeds before drawing
              conclusions.
            </p>
          )}
          <div className="rl-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Agent",
                    "Baseline",
                    "Measure",
                    "Mean Δ",
                    "95% bootstrap CI",
                    "Holm p",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {study.stats.map((r, i) => (
                  <tr key={i}>
                    <td>{r.ai}</td>
                    <td>{r.base}</td>
                    <td>{metrics[r.metric]}</td>
                    <td>{signed(r.delta)}</td>
                    <td>{r.ci?.map(fmt).join(" to ") || "—"}</td>
                    <td>{r.adjusted?.toPrecision(3) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          <div className="rl-cards">
            {av.map((r, i) => (
              <button
                key={i}
                style={{ "--tone": colors[i] }}
                aria-pressed={selected === i}
                onClick={() => focus(i)}
              >
                <span>
                  <em />
                  {names[i]}
                </span>
                <strong>
                  {fmt(r.wait)} <small>s</small>
                </strong>
                <small>Mean stopped time</small>
                <div>
                  CO₂ <b>{fmt(r.kg)} kg</b>
                </div>
                <div>
                  Arrived{" "}
                  <b>
                    {fmt(r.arrived)} / {r.scheduled}
                  </b>
                </div>
              </button>
            ))}
          </div>
          <div className="op-delta">
            <strong>{names[selected]} vs actuated</strong>
            <span>{signed(current.wait - base.wait)} s stopped</span>
            <span>{signed(current.kg - base.kg)} kg CO₂</span>
            <span>{signed(current.arrived - base.arrived)} arrivals</span>
          </div>
          <div className="rl-between">
            <h2>Policy diagnostics</h2>
            <select
              aria-label="Test seed"
              value={seed}
              onChange={(e) => pick(+e.target.value)}
            >
              {study.splits[2].map((s) => (
                <option key={s} value={s}>
                  Seed {s}
                </option>
              ))}
            </select>
          </div>
          <div className="op-grid">
            <Chart
              rows={all.filter((r) => r.seed === seed)}
              selected={selected}
            />
            <div className="rl-box">
              <div className="rl-between">
                <h2>Test means</h2>
                <select
                  aria-label="Outcome"
                  value={metric}
                  onChange={(e) => select(e.target.value)}
                >
                  {Object.entries(metrics).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              {av.map((r, i) => (
                <div className="op-bar" key={i}>
                  <div className="rl-between">
                    {names[i]}
                    <b>{fmt(r[metric])}</b>
                  </div>
                  <div>
                    <i
                      style={{
                        background: colors[i],
                        width: (r[metric] * 100) / top + "%",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="rl-box">
            <div className="rl-between">
              <h2>Research targets · Dueling DDQN</h2>
              <small>Selected on validation · {study.winner}</small>
            </div>
            <div className="op-targets">
              {[
                ["Stopped time", "< 20.38 s", advanced.wait < 20.38],
                ["CO₂", "≤ 63.49 kg", advanced.kg <= 63.49],
                ["Arrivals", "≥ 36", advanced.arrived >= 36],
              ].map(([title, target, pass]) => (
                <div key={title}>
                  <small>
                    {title} {target}
                  </small>
                  <b style={{ color: pass ? "#50ebc0" : "#ffbb70" }}>
                    {pass ? "Met" : "Unmet"}
                  </b>
                </div>
              ))}
            </div>
            <small>
              Historical targets apply to the normal-demand pilot. Use same-seed
              controls above for other scenarios. {fmt(advanced.overrides)} mean
              overrides in {fmt(advanced.decisions)} decisions. Mean stopped
              time excludes entry delay.
            </small>
          </div>
        </>
      )}
    </>
  );
}
export default function Optimize() {
  const [items, list] = useState([]),
    [id, open] = useState(""),
    [data, store] = useState(null),
    [trial, choose] = useState(null),
    [source, name] = useState(""),
    [plan, set] = useState(presets[0]),
    [error, warn] = useState(""),
    [busy, block] = useState(false),
    [tick, bump] = useState(0);
  async function refresh(initial = false) {
    try {
      const l = await call();
      list(l);
      if (initial && l.length) open(l[0].id);
    } catch (e) {
      warn(e.message);
    }
  }
  useEffect(() => {
    refresh(true);
  }, []);
  useEffect(() => {
    if (!id) return;
    let dead = false,
      timer;
    async function poll() {
      try {
        const r = await call("/" + id);
        if (dead) return;
        store(r);
        if (r.state === "running") timer = setTimeout(poll, 2000);
        else refresh();
      } catch (e) {
        if (!dead) warn(e.message);
      }
    }
    poll();
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [id, tick]);
  async function load(file) {
    try {
      let trial;
      if (file) {
        const json = JSON.parse(await file.text());
        trial = json.trial || json.request || mapTrial(json);
      } else {
        const response = await fetch("/api/colombo/map");
        if (!response.ok)
          throw Error(
            "Load Colombo first or import spec.json from a study ZIP.",
          );
        trial = mapTrial(await response.json());
      }
      if (!Array.isArray(trial.roads) || !trial.roads.length)
        throw Error("No usable roads found");
      choose(trial);
      name(file?.name || "Colombo · local map");
      warn("");
    } catch (e) {
      warn(e.message);
    }
  }
  function mapTrial(v) {
    return {
      ...network(v, parseMap(v)),
      seed: 42,
      peak: false,
      event: "clear",
      way: 0,
      priority: true,
    };
  }
  async function send(action) {
    block(true);
    warn("");
    try {
      const x = await call(
        action ? "/" + id + "/" + action : "",
        action ? {} : { trial, ...plan },
      );
      if (x.id) {
        store(null);
        open(x.id);
        bump((n) => n + 1);
        refresh();
      } else warn("Pausing at the next checkpoint.");
    } catch (e) {
      warn(e.message);
    } finally {
      block(false);
    }
  }
  function field(label, k, min, max) {
    const t = k === "seed" ? trial : plan;
    return (
      <label>
        {label}
        <input
          type="number"
          required
          min={min}
          max={max}
          value={t[k]}
          onChange={(e) =>
            (k === "seed" ? choose : set)({
              ...t,
              [k]: e.target.value === "" ? "" : Number(e.target.value),
            })
          }
        />
      </label>
    );
  }
  const overlap = trial && overlaps(plan, trial.seed);
  return (
    <div className="rl op">
      <div className="rl-top">
        <a className="brand" href="#lab">
          <Layers />
          NeuroCity
        </a>
        <span>
          <Activity />
          RL Optimization
        </span>
        <a href="#hybrid">
          <Activity /> Hybrid PPO
        </a>
        <a href="#research">
          <ArrowLeft />
          Research Lab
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
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send("");
            }}
          >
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
                  {source}
                  <small>
                    {trial.roads.length} ways · {trial.event}
                  </small>
                </div>
                <div className="rl-cols">
                  <label>
                    Demand
                    <select
                      value={+trial.peak}
                      onChange={(e) =>
                        choose({ ...trial, peak: !!+e.target.value })
                      }
                    >
                      <option value="0">Normal</option>
                      <option value="1">Rush hour</option>
                    </select>
                  </label>
                  {field("Start seed", "seed", 0, 99999)}
                </div>
              </>
            ) : (
              <small>
                Load cached roads or import a Phase 04 export or a study’s
                spec.json.
              </small>
            )}
            <div className="rl-cols">
              {["Pilot", "Full study"].map((t, i) => (
                <button key={t} type="button" onClick={() => set(presets[i])}>
                  {t}
                </button>
              ))}
            </div>
            <div className="rl-cols">
              {field("Train seeds", "train", 1, 100)}
              {field("Candidates", "candidates", 2, 3)}
              {field("Validation seeds", "validation", 1, 30)}
              {field("Start validation", "valid_start", 0, 99999)}
              {field("Test seeds", "test", 3, 60)}
              {field("Start test", "test_start", 0, 99999)}
            </div>
            <label>
              CO₂ weight · {plan.weight}
              <input
                type="range"
                min="0"
                max="5"
                step=".25"
                value={plan.weight}
                onChange={(e) => set({ ...plan, weight: +e.target.value })}
              />
            </label>
            {overlap && (
              <small className="rl-alert">
                Use non-overlapping seeds up to 99999.
              </small>
            )}
            <button
              className="primary"
              disabled={
                busy ||
                !trial ||
                !!overlap ||
                items.some((i) => i.state === "running")
              }
            >
              <Play />
              Start optimization
            </button>
            <small>{budget(plan)} episodes · 300 s each · Auto-save on</small>
          </form>
          {error && (
            <p role="alert" className="rl-alert">
              {error}
            </p>
          )}
          <div className="rl-between">
            <h2>
              <History />
              History
            </h2>
            <button onClick={() => refresh()} aria-label="Refresh history">
              <RotateCcw />
            </button>
          </div>
          <div className="rl-log">
            {items.map((x) => (
              <button
                key={x.id}
                onClick={() => {
                  open(x.id);
                  bump((n) => n + 1);
                  warn("");
                }}
                aria-pressed={id === x.id}
              >
                Run {x.id.slice(0, 8)}
                <small>{x.state}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="rl-results">
          {data?.state === "complete" ? (
            <Results key={id} study={data} />
          ) : data ? (
            <>
              <h1>
                {data.state === "running"
                  ? "Optimizing signals"
                  : data.state === "paused"
                    ? "Study paused"
                    : "Study interrupted"}
              </h1>
              <div className="rl-box">
                <div className="rl-between">
                  <b>{data.label}</b>
                  <span>
                    {data.done} / {data.total}
                  </span>
                </div>
                <progress max={data.total} value={data.done} />
                <button
                  disabled={busy}
                  onClick={() =>
                    send(data.state === "running" ? "pause" : "resume")
                  }
                >
                  {data.state === "running" ? (
                    <>
                      <Pause />
                      Pause after episode
                    </>
                  ) : (
                    <>
                      <Play />
                      Resume checkpoint
                    </>
                  )}
                </button>
              </div>
              <Log rows={data.records || []} />
            </>
          ) : (
            <div className="rl-intro">
              <FlaskConical />
              <h1>Optimize signal timing</h1>
              <p>
                Train the original DQN alongside dueling Double DQN candidates.
                Validation selects one model before the independent test begins.
              </p>
              <div className="rl-cards">
                {["Train", "Validate", "Freeze", "Compare"].map((s, i) => (
                  <div key={s} className="rl-box">
                    <small>0{i + 1}</small>
                    <h2 style={{ color: colors[i] }}>{s}</h2>
                    <p>
                      {
                        [
                          "Prioritized replay",
                          "Rank candidates",
                          "Lock weights",
                          "Matched seeds",
                        ][i]
                      }
                    </p>
                  </div>
                ))}
              </div>
              <p>
                Choose Pilot for a short check. Full study runs 350 episodes on
                your CPU. Pause between episodes and resume from History.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
