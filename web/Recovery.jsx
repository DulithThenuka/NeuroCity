import React, { useState } from "react";
import { Download, Activity } from "lucide-react";
import { StudyPage, Table } from "./Hybrid.jsx";
import { mean, metrics } from "./hybrid.js";
import {
  presets,
  budget,
  overlaps,
  diagnose,
  probability,
  total,
} from "./recovery.js";
import "./recovery.css";
import { residualPlans, intersections } from "./residual.js";
const url = "/api/recovery";
const residualUrl = "/api/residual";
const fmt = (x) => (x == null ? "—" : x.toFixed(2));
const sign = (x) => (x > 0 ? "+" : "") + fmt(x);
const pct = (x) => (x == null ? "—" : (x * 100).toFixed(1) + "%");
const tones = ["#79bdfa", "#43ebbf", "#ffb47e"];
const keys = ["wait", "kg", "arrived"];
function Trace({ points, caption }) {
  const peak = Math.max(0.001, ...points.map(Math.abs)),
    w = 620 / points.length;
  return (
    <div className="rc-plot">
      <small>{caption}</small>
      <svg viewBox="0 0 640 170" role="img" aria-label={caption}>
        {[15, 50, 85, 120, 155].map((y) => (
          <path
            key={y}
            d={"M10 " + y + "h620"}
            stroke={y === 85 ? "#6c92a9" : "#1e394e"}
            strokeDasharray={y === 85 ? "" : "4 4"}
          />
        ))}
        {points.map((v, i) => {
          const h = (70 * v) / peak;
          return (
            <rect
              key={i}
              x={10 + w * (i + 0.5) - Math.min(32, w * 0.33)}
              y={Math.min(85, 85 - h)}
              width={Math.min(64, w * 0.66)}
              height={Math.max(1, Math.abs(h))}
              rx="2"
              fill={v === 0 ? "#9cafbd" : v < 0 ? tones[1] : tones[2]}
            >
              <title>
                {i + 1} · {sign(v)}
              </title>
            </rect>
          );
        })}
      </svg>
      <div className="rl-between">
        <small>1</small>
        <small>Range ±{fmt(peak)} · zero at center</small>
        <small>{points.length}</small>
      </div>
    </div>
  );
}
function Probs({ rows }) {
  return (
    <div className="rl-box">
      <h2>Action probabilities</h2>
      <small>Mean across eligible decisions · before threshold</small>
      {["hold", "extend", "shorten"].map((k, i) => {
        let p = probability(rows, "p_" + k);
        return (
          <div key={k} className="op-bar">
            <div className="rl-between">
              <span>
                {["Keep actuated", "Extend green", "Shorten green"][i]} ·{" "}
                {total(rows, k)} chosen
              </span>
              <b>{pct(p)}</b>
            </div>
            <div>
              <i style={{ background: tones[i], width: pct(p) || 0 }} />
            </div>
          </div>
        );
      })}
      <p>
        {diagnose(rows)} · {total(rows, "decisions")} opportunities
      </p>
      {["extend", "shorten"].map(
        (k) =>
          probability(rows, "p_" + k) === 0 && (
            <small key={k}>No {k} actions were available. </small>
          ),
      )}
    </div>
  );
}
function Log({ rows }) {
  const train = rows.filter((r) => r.stage === "train" && r.repeat);
  return (
    <>
      {train.length > 0 && (
        <div className="rl-box">
          <h2>Training progress</h2>
          <Trace
            caption="Stopped time vs matched actuated run · s"
            points={train.map((r) => r.delta)}
          />
        </div>
      )}
      <div className="rl-box">
        <h2>Episode log</h2>
        <Table
          heads={[
            "Stage",
            "Controller",
            "Seed",
            "Rep",
            "Stop (s)",
            "CO₂ (kg)",
            "Arrivals",
            "Changes",
          ]}
          rows={[...rows]
            .reverse()
            .map((r) => [
              r.stage,
              r.policy,
              r.seed,
              r.repeat || "—",
              fmt(r.wait),
              fmt(r.kg),
              r.arrived,
              r.overrides,
            ])}
        />
      </div>
    </>
  );
}
function Actions({rows}) {
  const n = total(rows,"decisions");
  return <div className="rl-box">
    <h2>Action availability</h2>
    <small>Chosen actions out of {n} decisions</small>
    {["hold","extend","shorten"].map((k,i) => {
      const count = total(rows,k);
      const legal = i ? total(rows, "can_"+k) : n;
      return <div className="op-bar" key={k}>
        <div className="rl-between"><span>{["Keep actuated","Extend","Shorten"][i]}</span>
        <b>{count} / {legal} legal</b></div>
        <div><i style={{background:tones[i],width:pct(legal ? count/legal : 0)}}/></div>
      </div>
    })}
    <p>{total(rows,"checks")} green checks · {total(rows,"blocked")} with spillback</p>
    <small>Shortening blocked on {total(rows,"no_red")} checks without a stopped red queue,
      {" "}{total(rows,"too_late")} with insufficient time and {total(rows,"minimum")} at minimum green.</small>
  </div>
}
function ResidualResults(props) { return <Results {...props} residual /> }
function Results({ study: s, residual = false }) {
  const PolicyChart = residual ? Actions : Probs;
  const label = residual ? "Residual" : "Neural PPO";
  const [tab, set] = useState("Overview"),
    [rep, R] = useState(1),
    [measure, M] = useState("delta");
  const c = s.config,
    test = s.records.filter((r) => r.stage === "test" && r.repeat),
    train = s.records.filter((r) => r.stage === "train" && r.repeat === rep);
  const p = s.paired.filter((r) => r.policy === (residual ? "Residual" : "Neural")),
    a = s.paired.filter((r) => r.policy === "Actuated");
  const changes = total(test, "overrides"),
    n = total(test, "decisions"),
    diff = p.map((r, i) => r.wait - a[i].wait);
  const options = Object.entries(s.selection);
  const fallback = residual ? options.filter(([,g]) => g[0].threshold < 0).length : 0;
  return (
    <div className="rc">
      <div className="rl-between">
        <div>
          <small>HELD-OUT EVALUATION　 /　 {s.id.slice(0, 8)}</small>
          <h1>{residual ? "Residual signal control" : "PPO policy recovery"}</h1>
        </div>
        <a className="primary" href={(residual ? residualUrl : url) + "/" + s.id + "/export"}>
          <Download />
          Export study
        </a>
      </div>
      <p>
        {s.peak ? "Peak" : "Normal"} demand · {s.event} · {s.lights} signals ·{" "}
        {c.repeats} × {c.train} training seeds · {c.validation} validation ·
        Test {c.test_start}–{c.test_start + c.test - 1}
      </p>
      <div className="rl-tabs">
        {["Overview", ...(residual ? ["Signals"] : []), "Training", "Selection", "Paired tests", "Episodes"].map(
          (k) => (
            <button key={k} onClick={() => set(k)} aria-pressed={tab === k}>
              {k}
            </button>
          ),
        )}
      </div>
      {c.test < 10 && (
        <p className="rl-alert">
          Pilot · {c.test} held-out seeds. Treat differences as exploratory.
        </p>
      )}
      {fallback > 0 && (
        <p className="rl-alert">
          Actuated fallback in {fallback} of {options.length} repetitions.
          No candidate in those repetitions lowered validation cost. See Selection for changes and scores.
        </p>
      )}
      {!changes && !fallback && (
        <p className="rl-alert">
          {diagnose(test)}. Check available actions and threshold selection
          before attributing performance to the learned policy.
        </p>
      )}
      {tab === "Overview" ? (
        <>
          <div className="rc-grid">
            {keys.map((k, i) => {
              const v = mean(p, k),
                b = mean(a, k);
              return (
                <div className="rl-box" key={k}>
                  <small>{metrics[k]}</small>
                  <strong>{fmt(v)}</strong>
                  <div className="rl-between">
                    <small>Actuated {fmt(b)}</small>
                    <b
                      style={{
                        color:
                          (v - b) * (i === 2 ? -1 : 1) > 0
                            ? tones[2]
                            : v === b
                              ? tones[0]
                              : tones[1],
                      }}
                    >
                      {sign(v - b)}
                    </b>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="op-delta">
            <b>
              <Activity /> {diagnose(test)}
            </b>
            <span>{n ? pct(changes / n) : "—"} changed</span>
            <span>+{total(test, "added")} s requested</span>
            <span>−{total(test, "removed")} s requested</span>
          </div>
          <div className="op-grid">
            <div className="rl-box">
              <h2>Stopped time by test seed</h2>
              <Trace
                caption={label + " minus actuated · seconds · lower is better"}
                points={diff}
              />
              <p>
                Lower on {diff.filter((v) => v < 0).length} seeds · Higher on{" "}
                {diff.filter((v) => v > 0).length} · Tied on{" "}
                {diff.filter((v) => !v).length}
              </p>
            </div>
            <PolicyChart rows={test} />
          </div>
          <div className="rl-box">
            <h2>Intervention effectiveness</h2>
            <Table
              heads={[
                "Training rep",
                "Status",
                "Extended",
                "Shortened",
                "Δ stop (s)",
                "Δ CO₂ (kg)",
                "Δ arrivals",
              ]}
              rows={options.map(([i]) => {
                const g = test.filter((r) => r.repeat === +i);
                return [
                  i,
                  diagnose(g),
                  total(g, "extend"),
                  total(g, "shorten"),
                  ...keys.map((k) => sign(mean(g, k) - mean(a, k))),
                ];
              })}
            />
            <small>
              Matched simulation outcomes measure the whole policy. A single
              action’s causal effect is unknown.
            </small>
          </div>
        </>
      ) : tab === "Signals" ? (
        <div className="rl-box">
          <h2>Intersection activity</h2>
          <p>Held-out decisions across repetitions, ordered by opportunity count. Only signals with eligible actions appear.</p>
          <Table heads={["SUMO ID","Decisions","Keep","Extend","Shorten","Legal +","Legal −"]} rows={intersections(test)} />
        </div>
      ) : tab === "Training" ? (
        <>
          <div className="rl-between">
            <select
              aria-label="Repetition"
              value={rep}
              onChange={(e) => R(+e.target.value)}
            >
              {options.map(([i]) => (
                <option key={i} value={i}>
                  Repetition {i}
                </option>
              ))}
            </select>
            <select
              aria-label="Training measure"
              value={measure}
              onChange={(e) => M(e.target.value)}
            >
              {Object.entries({
                delta: "Δ stop (s)",
                loss: residual ? "Return MSE" : "Critic MSE",
                ...(residual ? {overrides:"Changes"} : {
                entropy: "Entropy",
                beta: "Entropy coefficient"}),
                score: "Δ weighted cost",
              }).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="op-grid">
            <div className="rl-box">
              <h2>Training convergence</h2>
              <Trace
                caption="Episode order · hover for values"
                points={train.map((r) => r[measure] ?? 0)}
              />
            </div>
            <PolicyChart rows={train} />
          </div>
          <div className="rl-box">
            <Table
              heads={[
                "Epoch",
                "Seed",
                "Δ stop",
                ...(residual ? ["Legal +","Legal −","Return MSE"] : ["Entropy","β after update","Critic MSE"]),
                "Changes",
              ]}
              rows={train.map((r) => [
                r.epoch,
                r.seed,
                sign(r.delta),
                ...(residual ? [r.can_extend,r.can_shorten] : [fmt(r.entropy),r.beta.toFixed(4)]),
                fmt(r.loss),
                r.overrides,
              ])}
            />
          </div>
        </>
      ) : tab === "Selection" ? (
        <div className="rl-box">
          <h2>Validation leaderboard</h2>
          <p>
            Lowest average change in weighted cost wins within each repetition.
            Ties favor fewer changes. {residual && "A candidate must beat zero cost change or the controller keeps actuated timing."} Test outcomes are excluded.
          </p>
          <Table
            heads={[
              "Rep",
              "Checkpoint",
              residual ? "Gain margin" : "Threshold",
              "Δ cost",
              "Δ stop (s)",
              "Changes",
              "Decision",
            ]}
            rows={options.flatMap(([i, g]) =>
              g.map((r, j) => [
                i,
                residual && r.threshold < 0 ? "—" : r.epoch,
                residual ? (r.threshold < 0 ? "Actuated fallback" : fmt(r.threshold)) : pct(r.threshold),
                fmt(r.score),
                sign(r.delta),
                r.changes,
                j ? "—" : "Selected",
              ]),
            )}
          />
          <p>
            Score combines entry-inclusive delay, weighted CO₂ and a penalty for
            lost arrivals. Positive values indicate a higher cost than actuated
            control.
          </p>
        </div>
      ) : tab === "Paired tests" ? (
        <div className="rl-box">
          <h2>{label} − actuated</h2>
          <Table
            heads={[
              "Outcome",
              "Pairs",
              "Difference",
              "95% bootstrap CI",
              "Holm p",
            ]}
            rows={s.stats.map((r) => [
              metrics[r.metric],
              r.n,
              sign(r.delta),
              r.ci.map(fmt).join(" to "),
              r.adjusted.toPrecision(4),
            ])}
          />
          <p>
            Two-sided sign flips across matched traffic seeds, corrected over
            three outcomes. Repetitions are averaged per seed. Intervals are
            conditional on these trained models.
          </p>
          <Table
            heads={[
              "Seed",
              label + " (s)",
              "Actuated (s)",
              "Δ stop (s)",
              "Δ CO₂ (kg)",
              "Δ arrivals",
            ]}
            rows={p.map((r, i) => [
              r.seed,
              fmt(r.wait),
              fmt(a[i].wait),
              ...keys.map((k) => sign(r[k] - a[i][k])),
            ])}
          />
        </div>
      ) : (
        <Log rows={s.records} />
      )}
    </div>
  );
}
export default function Recovery({residual = false}) {
  if (residual) return <StudyPage neural residual url={residualUrl} presets={residualPlans}
    Results={ResidualResults} {...{budget, overlaps, Log}} />;
  return (
    <StudyPage neural {...{ url, presets, budget, overlaps, Results, Log }} />
  );
}
