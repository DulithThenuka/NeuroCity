import React, { useState } from "react";
import { Download } from "lucide-react";
import { StudyPage, Table } from "./Hybrid.jsx";
import { policies, sites, paired, sum } from "./timing.js";
import "./recovery.css";
import "./timing.css";

const url = "/api/timing";
const fmt = (x) => (x == null ? "—" : x.toFixed(2));
const signed = (x) => (x > 0 ? "+" : "") + fmt(x);
const metricNames = {
  checks: "Green checks",
  minimum: "Minimum green blocks",
  late: "Insufficient time",
  cut: "Shortening opportunities",
  add: "Extension candidates",
  spill: "Spillback checks",
  approach: "Approaching vehicles · checks",
  requests: "Timing requests",
};
function Log({ rows }) {
  return (
    <section className="rl-box">
      <h2>Matched simulations</h2>
      <Table
        heads={[
          "Seed",
          "Mode",
          "Stop (s)",
          "Δ stop (s)",
          "CO₂ (kg)",
          "Arrivals",
          "Requests",
          "Matched",
        ]}
        rows={rows.map((r) => [
          r.seed,
          r.policy,
          fmt(r.wait),
          r.delta == null ? "—" : signed(r.delta),
          fmt(r.kg),
          r.arrived,
          r.requests,
          r.matched,
        ])}
      />
    </section>
  );
}
function MapView({ points, roads, data }) {
  const [metric, setMetric] = useState("checks"),
    [id, pick] = useState("");
  const sorted = [...data].sort((a, b) => (b[metric] || 0) - (a[metric] || 0));
  const max = sorted[0]?.[metric] || 1;
  const selected = sorted.find((s) => s.id === id) || sorted[0];
  const path = React.useMemo(
    () =>
      roads
        .map((line) => "M" + line.map(([x, y]) => x + "," + -y).join("L"))
        .join(""),
    [roads],
  );
  return (
    <div className="rl-box">
      <div className="rl-between">
        <h2>Intersection opportunities</h2>
        <select
          aria-label="Signal metric"
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          {Object.entries(metricNames).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <svg
        className="tm-map"
        viewBox="-2350 -2350 4700 4700"
        aria-label="Signal counts on the imported road network"
      >
        <path d={path} fill="none" stroke="#294859" strokeWidth="6" />
        {[...sorted].reverse().map((s) => {
          const p = points[s.id];
          if (!p) return null;
          const n = s[metric] || 0,
            r = 12 + 52 * Math.sqrt(n / max);
          return (
            <g
              key={s.id}
              onClick={() => pick(s.id)}
              style={{ cursor: "pointer" }}
            >
              <title>
                {s.id} · {n}
              </title>
              <circle
                cx={p[0]}
                cy={-p[1]}
                r={r}
                fill={n ? "#38e5c3" : "#91a7c0"}
                opacity=".68"
              />
              {s.id === selected.id && (
                <circle
                  cx={p[0]}
                  cy={-p[1]}
                  r={r + 13}
                  stroke="#ffb579"
                  strokeWidth="10"
                  fill="none"
                />
              )}
            </g>
          );
        })}
      </svg>
      <small>
        Mint circles scale with count · grey indicates zero · © OpenStreetMap
        contributors, ODbL
      </small>
      <div className="rl-between">
        <select
          aria-label="Signal"
          value={selected.id}
          onChange={(e) => pick(e.target.value)}
        >
          {sorted.map((s) => (
            <option key={s.id} value={s.id}>
              {s.id} · {s[metric] || 0}
            </option>
          ))}
        </select>
        <b>
          {selected[metric] || 0} · {metricNames[metric]}
        </b>
      </div>
      <p>
        Signal {selected.id} · {selected.checks || 0} checks ·{" "}
        {selected.minimum || 0} minimum green blocks · {selected.late || 0} too
        late · {selected.requests || 0} requests
      </p>
    </div>
  );
}
function Results({ study: s }) {
  const [mode, set] = useState("Actuated"),
    [tab, go] = useState("Opportunities"),
    [page, move] = useState(0);
  const all = paired(s.records),
    rows = all.filter((r) => r.policy === mode);
  const data = sites(rows),
    n = sum(data, "checks"),
    events = rows.flatMap((r) => r.events.map((e) => ({ ...e, seed: r.seed })));
  const closed = events.filter((e) => e.actual != null);
  const blocks = {
    no_queue: "No stopped red queue",
    late: "Under 2 seconds left",
    minimum: "Minimum green binds",
    approaching: "Vehicle approaching",
    cut: "Shortening possible",
  };
  return (
    <div className="rc">
      <div className="rl-between">
        <div>
          <small>TIMING AUDIT　/　{s.id.slice(0, 8)}</small>
          <h1>Green phase diagnostics</h1>
        </div>
        <a className="primary" href={url + "/" + s.id + "/export"}>
          <Download />
          Export audit
        </a>
      </div>
      <p>
        {s.lights} signals · {s.peak ? "Rush hour" : "Normal demand"} ·{" "}
        {s.event} · {s.config.seeds} matched seeds · 300 s per run
      </p>
      <div className="rl-tabs">
        {["Opportunities", "Durations", "Comparison"].map((k) => (
          <button
            key={k}
            aria-pressed={tab === k}
            onClick={() => {
              go(k);
              move(0);
              if (k === "Durations" && mode === "Actuated") set("Extend");
            }}
          >
            {k}
          </button>
        ))}
      </div>
      {tab === "Comparison" ? (
        <>
          <Log rows={all} />
          <p>
            Differences use the actuated run with identical trips. These probes
            test timing rules. They do not train a policy.
          </p>
        </>
      ) : (
        <>
          <div className="rl-between">
            <b>Simulation mode</b>
            <select
              aria-label="Simulation mode"
              value={mode}
              onChange={(e) => {
                set(e.target.value);
                move(0);
              }}
            >
              {policies.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="rc-grid">
            {[
              [
                "Mean stopped time",
                fmt(sum(rows, "wait") / rows.length) + " s",
              ],
              ["Requests", events.length],
              [
                "Matched durations",
                closed.length
                  ? sum(rows, "matched") + " / " + closed.length
                  : "—",
              ],
            ].map(([k, v]) => (
              <div className="rl-box" key={k}>
                <small>{k}</small>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          {tab === "Opportunities" ? (
            <div className="op-grid">
              <MapView points={s.points} roads={s.roads} data={data} />
              <div className="rl-box">
                <h2>Shortening checks</h2>
                <small>
                  {n} signal-seconds with demand · first blocking condition
                </small>
                {Object.entries(blocks).map(([k, v]) => (
                  <div className="op-bar" key={k}>
                    <div className="rl-between">
                      <span>{v}</span>
                      <b>{sum(data, k)}</b>
                    </div>
                    <div>
                      <i
                        style={{
                          background: k === "cut" ? "#38e5c3" : "#79bdfa",
                          width: (100 * sum(data, k)) / Math.max(n, 1) + "%",
                        }}
                      />
                    </div>
                  </div>
                ))}
                <p>
                  {sum(data, "early")} checks with more than two seconds left.{" "}
                  {sum(data, "spill")} checks flagged downstream spillback.
                </p>
                <p>
                  Arrival estimate assumes constant speed over four seconds.
                  Extension candidates include early observations. Requests
                  require four seconds or less remaining.
                </p>
              </div>
            </div>
          ) : (
            <div className="rl-box">
              <h2>Requested and observed green duration</h2>
              {!events.length ? (
                <p>No requests in this mode.</p>
              ) : (
                <>
                  <p>
                    {closed.length} completed · {events.length - closed.length}{" "}
                    still active at cutoff · all durations in seconds
                  </p>
                  <Table
                    heads={[
                      "Seed",
                      "Signal",
                      "Phase",
                      "Time",
                      "Min",
                      "Max",
                      "Scheduled",
                      "Requested",
                      "Actual",
                      "Error",
                    ]}
                    rows={events
                      .slice(page * 25, page * 25 + 25)
                      .map((e) => [
                        e.seed,
                        e.signal,
                        e.phase,
                        e.time,
                        e.minimum,
                        e.maximum,
                        e.scheduled,
                        e.requested,
                        e.actual ?? "—",
                        e.error ?? "—",
                      ])}
                  />
                  <div className="rl-between">
                    <button disabled={!page} onClick={() => move(page - 1)}>
                      Previous
                    </button>
                    <span>
                      {page + 1} / {Math.ceil(events.length / 25)}
                    </span>
                    <button
                      disabled={(page + 1) * 25 >= events.length}
                      onClick={() => move(page + 1)}
                    >
                      Next
                    </button>
                  </div>
                  <small>
                    Scheduled is SUMO's estimate before the request. Actual uses
                    the next observed phase start. A match alone cannot
                    establish a causal benefit.
                  </small>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
export default function Timing() {
  return (
    <StudyPage
      timing
      url={url}
      presets={[
        { start: 81000, seeds: 2 },
        { start: 82000, seeds: 10 },
      ]}
      budget={(p) => p.seeds * 3}
      overlaps={() => false}
      Results={Results}
      Log={Log}
    />
  );
}
