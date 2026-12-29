import React, { useState, useEffect, useRef } from "react";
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
  presets,
  budget,
  overlaps,
  names,
  metrics,
  mean,
  select,
  diff,
} from "./hybrid.js";
import "./research.css";
import "./optimize.css";
import "./hybrid.css";
const colors = [
  "#55ebc7",
  "#60baff",
  "#f4be69",
  "#9baac0",
  "#c7a6ff",
  "#ff9487",
];
const url = "/api/hybrid";
const fmt = (n) => (n == null ? "—" : n.toFixed(2));
const signed = (n) => (n > 0 ? "+" : "") + fmt(n);
function save(ref, name) {
  const svg = ref.current.cloneNode(true);
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg
    .querySelectorAll("[data-ink]")
    .forEach((t) => t.setAttribute("fill", "#162b3c"));
  svg
    .querySelectorAll("[data-line]")
    .forEach((t) => t.setAttribute("stroke", "#c8d6de"));
  svg
    .querySelectorAll("[data-group]")
    .forEach((t) =>
      t.setAttribute("fill", t.dataset.group === "1" ? "#075c80" : "#aa4020"),
    );
  svg.setAttribute("style", "background:white");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(svg)], {
      type: "image/svg+xml",
    }),
  );
  a.download = name + ".svg";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Plot({ study, metric, base, forest = false }) {
  const ref = useRef(null);
  const pts = diff(study.paired, base, metric);
  const rows = study.stats.filter((s) => s.metric === metric);
  const span =
    Math.max(
      0.01,
      ...(forest ? rows.flatMap((r) => r.ci) : pts.map((p) => p.value)).map(
        Math.abs,
      ),
    ) * 1.12;
  const X = (n) => 430 + (240 * n) / span,
    Y = (n) => 164 - (94 * n) / span;
  const down = metric !== "arrived";
  const ink = { "data-ink": "", fill: "#c8ddea" };
  const line = { "data-line": "", stroke: "#32495e" };
  const tone = (n) => ({
    "data-group": n < 0 === down ? "1" : "0",
    fill: n === 0 ? "#99afbf" : n < 0 === down ? "#52e5c1" : "#ff9973",
  });
  return (
    <div className="rl-box hy-fig">
      <div className="rl-between">
        <h2>{forest ? "Paired effects" : "Difference by traffic seed"}</h2>
        <button
          onClick={() =>
            save(
              ref,
              [study.id.slice(0, 8), metric, forest ? "intervals" : base].join(
                "-",
              ),
            )
          }
        >
          <Download /> SVG
        </button>
      </div>
      <svg
        ref={ref}
        width="730"
        height="326"
        viewBox="0 0 730 326"
        fontFamily="Arial, sans-serif"
        fontSize="14"
        role="img"
        aria-label={metrics[metric] + " paired differences"}
      >
        <title>
          Hybrid PPO minus {forest ? "comparison controllers" : names[base]}
        </title>
        <text x="16" y="24" {...ink} fontSize="17" fontWeight="bold">
          {metrics[metric]} · Hybrid PPO −{" "}
          {forest ? "each controller" : names[base]}
        </text>
        <text x="16" y="48" {...ink}>
          SUMO · {study.peak ? "Peak" : "Normal"} demand · {pts.length} test
          seeds · {study.config.repeats} training repetitions ·{" "}
          {down ? "Negative" : "Positive"} favors PPO
        </text>
        {forest ? (
          <>
            {[-1, -0.5, 0, 0.5, 1].map((n) => (
              <g key={n}>
                <line
                  x1={X(n * span)}
                  x2={X(n * span)}
                  y1="66"
                  y2="257"
                  {...line}
                  strokeWidth={n ? 1 : 2}
                />
                <text x={X(n * span)} y="278" textAnchor="middle" {...ink}>
                  {fmt(n * span)}
                </text>
              </g>
            ))}
            {rows.map((r, i) => (
              <g key={r.base} transform={"translate(0 " + (84 + i * 39) + ")"}>
                <text x="16" y="5" {...ink}>
                  {names[r.base]}
                </text>
                <rect
                  x={X(r.ci[0])}
                  width={Math.max(1, X(r.ci[1]) - X(r.ci[0]))}
                  y="-2"
                  height="4"
                  {...tone(r.delta)}
                />
                <circle cx={X(r.delta)} r="6" {...tone(r.delta)}>
                  <title>{r.ci.map(fmt).join(" to ")}</title>
                </circle>
              </g>
            ))}
          </>
        ) : (
          <>
            {[-1, -0.5, 0, 0.5, 1].map((n) => (
              <g key={n}>
                <line
                  x1="72"
                  x2="710"
                  y1={Y(n * span)}
                  y2={Y(n * span)}
                  {...line}
                  strokeWidth={n ? 1 : 2}
                />
                <text x="63" y={Y(n * span) + 5} {...ink} textAnchor="end">
                  {fmt(n * span)}
                </text>
              </g>
            ))}
            {pts.map(({ seed, value }, i) => {
              const w = 638 / pts.length,
                x = 72 + (i + 0.5) * w;
              return (
                <g key={seed}>
                  <rect
                    x={x - Math.min(w * 0.33, 30)}
                    y={Math.min(164, Y(value))}
                    width={Math.min(w * 0.66, 60)}
                    height={Math.max(1, Math.abs(Y(value) - 164))}
                    rx="2"
                    {...tone(value)}
                  >
                    <title>
                      Seed {seed} · {signed(value)}
                    </title>
                  </rect>
                  {i % Math.ceil(pts.length / 8) === 0 && (
                    <text x={x} y="281" textAnchor="middle" {...ink}>
                      {seed}
                    </text>
                  )}
                </g>
              );
            })}
          </>
        )}
        <text x="16" y="312" {...ink}>
          {forest
            ? "Point estimates and 95% paired bootstrap intervals"
            : "Test seed · Mean difference " + signed(mean(pts, "value"))}{" "}
          · Study {study.id.slice(0, 8)}
        </text>
      </svg>
    </div>
  );
}
export function Table({ heads, rows }) {
  return (
    <div className="rl-scroll">
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Log({ rows }) {
  return (
    <div className="rl-box">
      <h2>Episode log</h2>
      <Table
        heads={[
          "Stage",
          "Policy",
          "Rep",
          "Seed",
          "Stop (s)",
          "CO₂ (kg)",
          "Arrivals",
          "Extensions",
          "Value MSE",
        ]}
        rows={rows
          .slice()
          .reverse()
          .map((r) => [
            r.stage,
            names[r.policy],
            r.repeat || "—",
            r.seed,
            fmt(r.wait),
            fmt(r.kg),
            r.arrived,
            r.overrides,
            fmt(r.loss),
          ])}
      />
    </div>
  );
}
function Results({ study }) {
  const [metric, M] = useState("wait"),
    [base, B] = useState("Actuated"),
    [tab, T] = useState("Overview");
  const c = study.config,
    data = study.paired,
    h = select(data, "Hybrid"),
    avg = (k) => mean(h, k),
    d = (k) => avg(k) - mean(select(data, base), k);
  const fields = Object.keys(metrics).slice(0, 3);
  return (
    <>
      <div className="rl-between">
        <div>
          <small>HELD-OUT STUDY　/　{study.id.slice(0, 8)}</small>
          <h1>Hybrid signal intelligence</h1>
        </div>
        <a className="primary" href={url + "/" + study.id + "/export"}>
          <Download />
          Export study
        </a>
      </div>
      <p>
        {study.peak ? "Rush hour" : "Normal demand"} · {study.event} ·{" "}
        {study.lights} signals · {c.repeats} × {c.train} training seeds · Test{" "}
        {c.test_start}–{c.test_start + c.test - 1} · CO₂ weight {c.weight}
      </p>
      <div className="rl-tabs">
        {["Overview", "Paired tests", "Interventions", "Episodes"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => T(t)}>
            {t}
          </button>
        ))}
      </div>
      {c.test < 10 && (
        <p className="rl-alert">
          Exploratory pilot · {c.test} test seeds. Use fresh seeds for
          confirmatory evaluation.
        </p>
      )}
      {tab === "Episodes" ? (
        <Log rows={study.records} />
      ) : tab === "Interventions" ? (
        <>
          <div className="rl-box">
            <h2>Interventions per 300-second run</h2>
            <Table
              heads={[
                "Policy",
                "Eligible windows¹",
                "Blocked",
                "Gated",
                "Extensions",
                "Added seconds",
              ]}
              rows={["Hybrid", "Ungated", "Local", "Pressure"].map((p) => [
                names[p],
                ...[
                  "decisions",
                  "blocked",
                  "gated",
                  "overrides",
                  "seconds",
                ].map((k) => fmt(mean(select(data, p), k))),
              ])}
            />
            <p>
              ¹ Occupied windows with extension headroom. All variants retain
              downstream spillback blocking. Gate off removes the demand filter.
              Local only masks coordination features and neighbor timing. Both
              use the frozen hybrid weights.
            </p>
          </div>
          <div className="rl-box">
            <h2>Training repetitions · Hybrid PPO</h2>
            <Table
              heads={[
                "Rep",
                "Training seeds",
                "Test stop (s)",
                "CO₂ (kg)",
                "Arrivals",
                "Extensions",
              ]}
              rows={Array.from({ length: c.repeats }, (_, i) => [
                i + 1,
                c.train_start +
                  c.train * i +
                  "–" +
                  (c.train_start + c.train * (i + 1) - 1),
                ...[...fields, "overrides"].map((k) =>
                  fmt(
                    mean(
                      study.records.filter(
                        (r) =>
                          r.policy === "Hybrid" &&
                          r.stage === "test" &&
                          r.repeat === i + 1,
                      ),
                      k,
                    ),
                  ),
                ),
              ])}
            />
          </div>
        </>
      ) : (
        <>
          <div className="rl-between hy-pick">
            <select
              aria-label="Metric"
              value={metric}
              onChange={(e) => M(e.target.value)}
            >
              {fields.map((k) => (
                <option key={k} value={k}>
                  {metrics[k]}
                </option>
              ))}
            </select>
            {tab === "Overview" && (
              <label>
                Compare with　
                <select
                  aria-label="Baseline"
                  value={base}
                  onChange={(e) => B(e.target.value)}
                >
                  {Object.keys(names)
                    .slice(1)
                    .map((k) => (
                      <option key={k} value={k}>
                        {names[k]}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
          {tab === "Overview" ? (
            <>
              <div className="rl-cards">
                {Object.keys(names)
                  .slice(0, 4)
                  .map((p, i) => {
                    const g = select(data, p);
                    return (
                      <button
                        key={p}
                        style={{ "--tone": colors[i] }}
                        aria-pressed={p === base}
                        onClick={() =>
                          p === "Hybrid" ? T("Interventions") : B(p)
                        }
                      >
                        <span>
                          <em />
                          {names[p]}
                        </span>
                        <br />
                        <strong>{fmt(mean(g, metric))}</strong>{" "}
                        {metric === "wait"
                          ? "s"
                          : metric === "kg"
                            ? "kg"
                            : "trips"}
                        {fields
                          .filter((k) => k !== metric)
                          .map((k) => (
                            <div key={k}>
                              {metrics[k]}
                              <b>{fmt(mean(g, k))}</b>
                            </div>
                          ))}
                      </button>
                    );
                  })}
              </div>
              <div className="op-delta">
                <b>Hybrid PPO − {names[base]}</b>
                <span>{signed(d("wait"))} s stopped</span>
                <span>{signed(d("kg"))} kg CO₂</span>
                <span>{signed(d("arrived"))} arrivals</span>
              </div>
              <div className="op-grid">
                <Plot {...{ study, metric, base }} />
                <div className="rl-box">
                  <h2>Extension decisions</h2>
                  <small>Hybrid PPO · mean per run</small>
                  {["blocked", "gated", "delegate", "overrides"].map((k, i) => {
                    const n =
                      k === "delegate"
                        ? avg("decisions") -
                          avg("gated") -
                          avg("blocked") -
                          avg("overrides")
                        : avg(k);
                    return (
                      <div className="op-bar" key={k}>
                        <div className="rl-between">
                          {
                            [
                              "Spillback block",
                              "Demand gate",
                              "PPO delegates",
                              "PPO extends",
                            ][i]
                          }
                          <b>{fmt(n)}</b>
                        </div>
                        <div>
                          <i
                            style={{
                              width:
                                (100 * n) / Math.max(1, avg("decisions")) + "%",
                              background: colors[3 - i],
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  <p>
                    {fmt(avg("seconds"))} s added across {study.lights} signals.
                  </p>
                </div>
              </div>
              <div className="op-targets">
                {["Stop < 19 s", "CO₂ ≤ 64 kg", "Trips ≥ 50"].map((s, i) => (
                  <div key={s}>
                    {s}
                    <b>
                      {[
                        avg("wait") < 19,
                        avg("kg") <= 64,
                        avg("arrived") >= 50,
                      ][i]
                        ? "Met"
                        : "Unmet"}
                    </b>
                  </div>
                ))}
                <small>Descriptive targets for normal demand</small>
              </div>
            </>
          ) : (
            <>
              <Plot {...{ study, metric, base }} forest />
              <div className="rl-box">
                <Table
                  heads={[
                    "Hybrid PPO minus",
                    "Delta",
                    "95% interval",
                    "Holm p",
                  ]}
                  rows={study.stats
                    .filter((s) => s.metric === metric)
                    .map((r) => [
                      names[r.base],
                      signed(r.delta),
                      r.ci.map(fmt).join(" to "),
                      r.adjusted.toPrecision(3),
                    ])}
                />
                <p>
                  Repetitions averaged within each traffic seed. Paired sign
                  flips with Holm adjustment over 15 comparisons. Intervals
                  describe traffic variation conditional on trained policies.
                </p>
              </div>
            </>
          )}
          <small>
            ¹ Max pressure uses cyclic green extensions. Demand is simulated.
            Compare arrivals alongside total emissions.
          </small>
        </>
      )}
    </>
  );
}
async function request(url, path = "", body) {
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
export default function Hybrid() {
  return <StudyPage {...{ url, presets, budget, overlaps, Results, Log }} />;
}
export function StudyPage({
  url,
  presets,
  budget,
  overlaps,
  Results,
  Log,
  neural = false,
  residual = false,
  timing = false,
}) {
  const call = (path, body) => request(url, path, body);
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
  const overlap = trial && overlaps(plan);
  return (
    <div className="rl op hy">
      <div className="rl-top">
        <a className="brand" href="#lab">
          <Layers />
          NeuroCity
        </a>
        <span>
          <Activity />
          {timing ? "Signal timing" : residual ? "Residual RL" : neural ? "PPO recovery" : "Hybrid control"}
        </span>
        {residual ? <a href="#recovery">PPO recovery</a> : neural ? <a href="#residual">Residual RL</a> : null}
        {timing ? <a href="#residual">Residual RL</a> : residual ? <a href="#timing">Signal timing</a> : neural ? (
          <a href="#hybrid">Hybrid control</a>
        ) : (
          <a href="#recovery">PPO recovery</a>
        )}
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
                  <small>
                    Actuated base
                    <br />
                    300 s per run
                  </small>
                </div>
              </>
            ) : (
              <small>
                Load cached roads or import a Phase 04 export or a study’s
                spec.json.
              </small>
            )}
            <div className="rl-cols">
              {["Pilot", timing ? "10 seeds" : "Full study"].map((t, i) => (
                <button key={t} type="button" onClick={() => set(presets[i])}>
                  {t}
                </button>
              ))}
            </div>
            {timing ? <>
              <div className="rl-cols">
                {field("First seed","start",80000,99000)}
                {field("Seeds","seeds",1,20)}
              </div>
              <small>Three runs per seed · actuated, extend only and shorten only</small>
            </> : <>
            <div className="rl-cols">
              {field("Seeds per rep", "train", neural ? 2 : 1, 150)}
              {field("Repetitions", "repeats", neural ? 1 : 2, 5)}
              {field(
                "Train start",
                "train_start",
                residual ? 60000 : neural ? 40000 : 10000,
                99000,
              )}
              {neural && field("Validation seeds", "validation", 2, 30)}
              {neural && field("Validation start", "valid_start", residual ? 60000 : 40000, 99000)}
              {field("Test start", "test_start", residual ? 60000 : neural ? 40000 : 10000, 99000)}
              {field("Test seeds", "test", 3, 100)}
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
            </>}
            {overlap && (
              <small className="rl-alert">
                Choose non-overlapping seed ranges.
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
              Start experiment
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
                  store(null);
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
                  ? "Running experiment"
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
          ) : timing ? (
            <div className="rl-intro">
              <Activity />
              <h1>When can a green phase change?</h1>
              <p>Load the local map or import a study’s spec.json. Run matched trips to check phase limits, arrival forecasts and actual green durations.</p>
              <p>Start with two seeds · six simulations · no model training</p>
            </div>
          ) : residual ? (
            <div className="rl-intro">
              <FlaskConical />
              <h1>When is a timing change worth it?</h1>
              <p>Load Colombo to compare small green adjustments with the same trips under actuated control.</p>
              <div className="rc-grid">
                {[
                  ["01 · Learn", "Explore legal actions and measure the next 12 seconds of queue and emissions costs."],
                  ["02 · Validate", "Compare two checkpoints and two gain margins. Keep actuated timing if none improves cost."],
                  ["03 · Test", "Freeze each selection and compare delay, CO₂ and arrivals on fresh traffic seeds."]
                ].map(([title, desc]) => <div key={title} className="rl-box"><h2>{title}</h2><p>{desc}</p></div>)}
              </div>
              <p>Pilot · 22 runs　 Full study · 930 runs</p>
            </div>
          ) : neural ? (
            <div className="rl-intro">
              <FlaskConical />
              <h1>Can PPO improve actuated timing?</h1>
              <p>
                Load Colombo or import a study specification. Each training
                episode has an actuated replay. Validation selects the
                checkpoint and confidence threshold before testing.
              </p>
              <p>Pilot · 22 runs　 Full study · 930 runs</p>
            </div>
          ) : (
            <div className="rl-intro">
              <FlaskConical />
              <h1>When should PPO extend a green?</h1>
              <p>
                Train independent PPO controllers on a Colombo road snapshot.
                Compare frozen policies with fixed, actuated and cyclic pressure
                control using matched trips.
              </p>
              <div className="rl-cards">
                {["Train", "Repeat", "Freeze", "Compare"].map((s, i) => (
                  <div key={s} className="rl-box">
                    <small>0{i + 1}</small>
                    <h2 style={{ color: colors[i] }}>{s}</h2>
                    <p>
                      {
                        [
                          "Clipped PPO",
                          "Independent starts",
                          "Lock weights",
                          "Matched seeds",
                        ][i]
                      }
                    </p>
                  </div>
                ))}
              </div>
              <p>
                Choose Pilot for a short check. Full study runs 900 episodes on
                your CPU. Pause between episodes and resume from History.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
