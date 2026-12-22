import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Boxes,
  SlidersHorizontal,
  MapPin,
  History,
  Play,
  Pause,
  Activity,
  Download,
  X,
  ArrowRight,
  Layers,
  RefreshCw,
} from "lucide-react";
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
async function request(url, input) {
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
  const [form, F] = useState(initial),
    [data, D] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [policy, P] = useState("adaptive"),
    [index, I] = useState(60),
    [playing, T] = useState(false),
    [history, H] = useState(null),
    [show, S] = useState(false),
    [speed, V] = useState(2),
    [forecast, A] = useState(null);
  async function run(s) {
    B(true);
    T(false);
    E("");
    H(null);
    F(s);
    try {
      const r = await request("run", s);
      D(r);
      I(60);
      T(true);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    run(initial);
  }, []);
  useEffect(() => {
    let ignore = false;
    A(null);
    let id = setTimeout(
      () =>
        request("forecast", form)
          .then((r) => {
            if (!ignore) A(r);
          })
          .catch(() => {}),
      180,
    );
    return () => {
      ignore = true;
      clearTimeout(id);
    };
  }, [form]);
  const frames = data?.[policy].frames,
    frame = frames?.[index];
  useEffect(() => {
    if (playing) {
      const id = setInterval(
        () => I((i) => (i + 1) % frames.length),
        2000 / speed,
      );
      return () => clearInterval(id);
    }
  }, [playing, speed, frames]);
  const keys = Object.keys(policies),
    best =
      data &&
      keys
        .filter((k) => data[k].completed === data.vehicles)
        .sort((a, b) => data[a].wait - data[b].wait)[0];
  const max = Math.max(...(frames || []).map((f) => f.stopped), 1);
  return (
    <>
      <header>
        <b className="brand">
          <Boxes />
          NeuroCity
        </b>
        <span className="tag">SIMULATION LAB</span>
        <div className="spacer" />
        <button
          onClick={async () => {
            try {
              H(await request("history"));
              T(false);
            } catch (e) {
              E(e.message);
            }
          }}
        >
          <History />
          History
        </button>
        <a
          className="export"
          href={
            data
              ? "data:application/json;charset=utf-8," +
                encodeURIComponent(JSON.stringify(data))
              : undefined
          }
          download="neurocity-run.json"
        >
          <Download />
          Export run
        </a>
      </header>
      <main>
        <aside>
          <h2>
            <SlidersHorizontal />
            Scenario setup
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(form);
            }}
          >
            <label>
              Road conditions
              <select
                value={form.incident}
                onChange={(e) => F({ ...form, incident: e.target.value })}
              >
                {Object.entries(conditions).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {form.incident !== "clear" && (
              <small>
                A1–B1 ·{" "}
                {form.incident === "closure"
                  ? "Traffic diverted"
                  : "Speed limited to 3 m/s"}
              </small>
            )}
            <label>
              Traffic demand <strong>{form.demand}%</strong>
              <input
                type="range"
                min="40"
                max="180"
                step="5"
                value={form.demand}
                onChange={(e) => F({ ...form, demand: +e.target.value })}
              />
            </label>
            <label>
              Random seed
              <input
                required
                type="number"
                min="0"
                max="99999"
                value={form.seed}
                onChange={(e) =>
                  F({
                    ...form,
                    seed: e.target.value === "" ? "" : +e.target.value,
                  })
                }
              />
            </label>
            <small>
              Learned split forecast ·{" "}
              {forecast ? "~" + forecast.peak + " stopped at peak" : "—"}
            </small>
            <button className="primary" disabled={busy}>
              {busy ? (
                <>
                  <RefreshCw className="spin" />
                  Simulating…
                </>
              ) : (
                <>
                  Run comparison
                  <ArrowRight />
                </>
              )}
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
          {data && (
            <section>
              <h2>
                <Activity />
                Mean wait <small>seconds / trip</small>
              </h2>
              <small>
                {conditions[data.scenario.incident]} · {data.scenario.demand}% ·
                Seed {data.scenario.seed}
              </small>
              {keys.map((k) => (
                <button
                  className={"row " + (policy === k ? "active" : "")}
                  key={k}
                  onClick={() => P(k)}
                >
                  <span>{policies[k]}</span>
                  <b>{data[k].wait?.toFixed(1) ?? "—"} s</b>
                  <i
                    style={{
                      width:
                        (95 * data[k].wait) /
                          Math.max(1, ...keys.map((k) => data[k].wait)) +
                        "%",
                    }}
                  />
                </button>
              ))}
              <small>
                {data[policy].completed} / {data.vehicles} trips finished ·{" "}
                {policy === "learned"
                  ? data.prediction.split + " s N–S green"
                  : "900 s limit"}
              </small>
              <p>
                {best
                  ? policies[best] +
                    " had the shortest mean wait among complete runs."
                  : "Incomplete runs. Compare completion counts first."}{" "}
                {data.scenario.seed >= 90001 && data.scenario.seed <= 90002
                  ? "Training seed."
                  : ""}
              </p>
            </section>
          )}
        </aside>
        <article>
          <City frame={frame} result={data} show={show} setShow={S} />
          <div className="place">
            <MapPin />
            Colombo <span> / Synthetic grid</span>
          </div>
          <div className="layer">
            <Layers />
            {policies[policy]}
          </div>
          {show && data && (
            <div className="route">
              Emergency path · {data.emergency.join(" → ")}
              <br />
              Free-flow estimate
            </div>
          )}
          {frame && (
            <div className="playback">
              <div className="line">
                <b>Traffic replay</b>
                <span className="spacer" />
                <em />
                {frame.cars.length - frame.stopped} moving
                <em className="orange" />
                {frame.stopped} stopped
              </div>
              <svg
                viewBox="0 0 600 34"
                preserveAspectRatio="none"
                aria-label="Stopped vehicles over time"
              >
                <polygon
                  points={
                    "0,34 " +
                    frames
                      .map(
                        (f, i) =>
                          (600 * i) / (frames.length - 1) +
                          "," +
                          (33 - (31 * f.stopped) / max),
                      )
                      .join(" ") +
                    " 600,34"
                  }
                  fill="#38dcc640"
                  stroke="#38dcc6"
                />
              </svg>
              <div className="line">
                <button
                  aria-label={playing ? "Pause" : "Play"}
                  onClick={() => T(!playing)}
                >
                  {playing ? <Pause /> : <Play />}
                </button>
                {stamp(frame.t)}
                <input
                  aria-label="Replay time"
                  type="range"
                  value={index}
                  max={frames.length - 1}
                  onChange={(e) => {
                    T(false);
                    I(+e.target.value);
                  }}
                />
                {stamp(frames.at(-1).t)}
                <button onClick={() => V(speed === 8 ? 1 : speed * 2)}>
                  {speed}×
                </button>
              </div>
            </div>
          )}
        </article>
      </main>
      {history && (
        <div className="back">
          <div className="dialog">
            <h2>
              Run history
              <button aria-label="Close" onClick={() => H(null)}>
                <X />
              </button>
            </h2>
            <small>
              Choose a scenario to rerun it. Times shown in local time.
            </small>
            {!history.length && <p>No runs yet.</p>}
            {history.map((r) => (
              <button
                key={r.time}
                disabled={busy}
                onClick={() => run(r.scenario)}
              >
                {new Date(r.time).toLocaleString()} ·{" "}
                {conditions[r.scenario.incident]} · {r.scenario.demand}% · #
                {r.scenario.seed}
                <RefreshCw />
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
