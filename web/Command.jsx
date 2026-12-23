import Trial from "./Trial.jsx";
import { TrafficCone } from "lucide-react";
import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  X,
  TriangleAlert,
  Wind,
  ChartSpline,
  Bell,
  Layers,
  Maximize,
  Minimize,
  Clapperboard,
  ChevronRight,
  ChevronLeft,
  Pause,
  Play,
  Check,
  MapPin,
  Download,
  Upload,
} from "lucide-react";
import {
  heavy,
  samples,
  sweep,
  stops,
  watchlist,
  example,
} from "./telemetry.js";
import { trafficStats } from "./cinematic.js";
import "./command.css";
const metricNames = {
  pm25: "PM2.5 · µg/m³",
  temperature: "Temperature · °C",
  humidity: "Humidity · %",
  speed: "Speed · km/h",
  heavy: "Heavy roads · %",
};
function Plot({ rows, metric, caption, index, choose }) {
  const values = rows.map((r) => r[metric]),
    lo = Math.min(0, ...values),
    hi = Math.max(lo + 1, ...values);
  const coords = values.map((v, i) => [
    (272 * i) / Math.max(1, values.length - 1),
    96 - (86 * (v - lo)) / (hi - lo),
  ]);
  const [x, y] = coords[index];
  return (
    <div className="cc-plot">
      <div className="row">
        <small>{metricNames[metric]}</small>
        <b>{values[index].toFixed(1)}</b>
      </div>
      <div className="cc-graph">
        <svg
          viewBox="0 0 272 104"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {[10, 38, 67, 96].map((y) => (
            <path
              key={y}
              d={"M0 " + y + "h272"}
              stroke="#304459"
              strokeDasharray="3 4"
            />
          ))}
          <polygon
            points={"0,96 " + coords.join(" ") + " 272,96"}
            fill="#38dfbc20"
          />
          <polyline
            points={coords.join(" ")}
            stroke="#4ce2c4"
            fill="none"
            strokeWidth="2"
          />
          <path d={"M" + x + " 0V104"} stroke="#baeae3" />
          <circle cx={x} cy={y} r="4" fill="#fff" />
        </svg>
        <input
          aria-label={caption}
          type="range"
          value={index}
          max={rows.length - 1}
          onChange={(e) => choose(+e.target.value)}
        />
      </div>
      <small>{caption}</small>
    </div>
  );
}
function Mobility({ map, settings, set }) {
  const [metric, change] = useState("heavy");
  const rows = useMemo(() => sweep(map.roads), [map]);
  const s = trafficStats(map.roads, settings.demand);
  const rate = heavy(s);
  return (
    <>
      <small>Illustrative traffic · length weighted</small>
      <div className="cc-gauge" style={{ "--value": rate + "%" }}>
        <div>
          <b>{rate.toFixed(1)}%</b>
          <small>Heavy roads</small>
        </div>
      </div>
      <div className="row">
        <span>Mean speed</span>
        <strong>{s.mean.toFixed(1)} km/h</strong>
      </div>
      <p>Demand comparison</p>
      <div className="cc-tabs">
        {["heavy", "speed"].map((m) => (
          <button
            key={m}
            className={metric === m ? "active" : ""}
            onClick={() => change(m)}
          >
            {m === "heavy" ? "Congestion" : "Speed"}
          </button>
        ))}
      </div>
      <Plot
        rows={rows}
        metric={metric}
        index={Math.round((settings.demand - 20) / 10)}
        choose={(i) => set({ ...settings, demand: rows[i].load, Flow: true })}
        caption={
          "Demo demand · " +
          (20 + 10 * Math.round((settings.demand - 20) / 10)) +
          "%"
        }
      />
      <small>
        Drag the chart to test 20–160% demand. Each point represents a different
        load on this map.
      </small>
    </>
  );
}
function Environment({ series, store }) {
  const [metric, change] = useState("pm25"),
    [error, warn] = useState("");
  const { rows, index, name } = series;
  const active = rows[index];
  return (
    <>
      <small>{name}</small>
      {Object.keys(metricNames)
        .slice(0, 3)
        .map((m) => (
          <button
            key={m}
            className={"cc-reading " + (metric === m ? "active" : "")}
            onClick={() => change(m)}
          >
            {metricNames[m]} <b>{active[m]}</b>
          </button>
        ))}
      <Plot
        metric={metric}
        rows={rows}
        index={index}
        choose={(i) => store({ ...series, index: i })}
        caption={
          new Date(active.time).toLocaleString("en-GB", {
            timeZone: "Asia/Colombo",
          }) + " · Colombo time"
        }
      />
      <small>
        One station per file. Select a metric and scrub the chart. Imported
        readings stay in this tab.
      </small>
      <label className="cc-file">
        <Upload />
        Load station CSV
        <input
          type="file"
          accept=".csv"
          onChange={async (e) => {
            const file = e.target.files[0];
            e.target.value = "";
            if (!file) return;
            try {
              if (file.size > 1500000)
                throw Error("Choose a file under 1.5 MB.");
              const text = await file.text(),
                rows = samples(text);
              store({
                rows,
                index: rows.length - 1,
                name:
                  text.trim() === example
                    ? "Example readings · simulated"
                    : "Imported · " + file.name,
              });
              warn("");
            } catch (e) {
              warn(e.message);
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <a
        href={"data:text/csv;charset=utf-8," + encodeURIComponent(example)}
        download="neurocity-example.csv"
      >
        <Download />
        Example CSV
      </a>
    </>
  );
}
export default function Command({
  raw,
  map,
  settings,
  set,
  view,
  places,
  panel,
  toggle,
  selected,
}) {
  const [tour, move] = useState(-1),
    [paused, hold] = useState(false),
    [full, show] = useState(false);
  const [series, store] = useState(() => ({
    name: "Example readings · simulated",
    rows: samples(example),
    index: 23,
  }));
  const [seen, ack] = useState([]),
    [reports, report] = useState([]);
  const route = useMemo(() => stops(map, places), [map, places]);
  const alerts = useMemo(
    () => watchlist(map.roads, settings.demand),
    [map, settings.demand],
  );
  const items = [
    ...reports,
    ...alerts.map((r) => ({
      key: "way" + r.id,
      name: r.name || "Way " + r.id,
      note: "Demo slowdown · " + Math.round(r.length) + " m",
      target: r,
    })),
  ];
  const unread = items.filter((a) => !seen.includes(a.key)).length;
  const tourRef = useRef();
  function stop() {
    move(-1);
    hold(false);
    view.current?.cancelFlight();
  }
  function begin() {
    toggle(false);
    view.current?.select(null);
    hold(false);
    move(0);
  }
  useEffect(() => {
    if (tour < 0) return;
    view.current?.fly(route[tour], tour);
  }, [tour, route]);
  useEffect(() => {
    if (tour < 0 || paused) return;
    const timer = setTimeout(() => move((i) => (i + 1) % route.length), 7500);
    return () => clearTimeout(timer);
  }, [tour, paused, route]);
  useEffect(() => {
    const host = tourRef.current.closest(".atlas").querySelector(".atlas-host");
    const cancel = () => {
      move(-1);
      hold(false);
    };
    host.addEventListener("pointerdown", cancel);
    host.addEventListener("wheel", cancel);
    return () => {
      host.removeEventListener("pointerdown", cancel);
      host.removeEventListener("wheel", cancel);
    };
  }, []);
  useEffect(() => {
    const root = tourRef.current.closest(".atlas");
    const sync = () => show(document.fullscreenElement === root);
    const key = (e) => {
      if (e.key === "Escape") {
        show(false);
        stop();
      }
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("keydown", key);
    };
  }, []);
  async function present() {
    const root = tourRef.current.closest(".atlas");
    if (full) {
      if (document.fullscreenElement === root) await document.exitFullscreen();
      show(false);
      return;
    }
    toggle(false);
    view.current?.select(null);
    show(true);
    try {
      await root.requestFullscreen();
    } catch {
      /* CSS presentation view remains available. */
    }
  }
  const pages = [
    ["Traffic", ChartSpline],
    ["Traffic engine", TrafficCone],
    ["Environment", Wind],
    ["Incidents", Bell],
    ["Layers", Layers],
  ];
  return (
    <>
      <div
        ref={tourRef}
        className={"cc-rail glass atlas-toggle " + (full ? "present" : "")}
      >
        {pages.map(([name, Icon]) => (
          <button
            key={name}
            title={name}
            aria-label={name}
            aria-pressed={panel === name}
            onClick={() => {
              stop();
              toggle(panel === name ? false : name);
            }}
          >
            <Icon />
            {name === "Incidents" && unread > 0 && <sup>{unread}</sup>}
          </button>
        ))}
        <button
          title="City tour"
          aria-label="City tour"
          aria-pressed={tour >= 0}
          onClick={tour >= 0 ? stop : begin}
        >
          <Clapperboard />
        </button>
        <button
          title={full ? "Exit presentation" : "Presentation"}
          aria-label={full ? "Exit presentation" : "Presentation"}
          onClick={present}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <Trial
        raw={raw}
        map={map}
        view={view}
        active={panel === "Traffic engine"}
        close={() => toggle(false)}
      />
      {panel && panel !== "Layers" && panel !== "Traffic engine" && (
        <aside className="glass cc-pane">
          <div className="row">
            <h2>{panel}</h2>
            <button onClick={() => toggle(false)} aria-label="Collapse sidebar">
              <X />
            </button>
          </div>
          {panel === "Traffic" && <Mobility {...{ map, settings, set }} />}
          {panel === "Environment" && <Environment {...{ series, store }} />}
          {panel === "Incidents" && (
            <>
              <small role="status">{unread} unread · local session</small>
              <p>Select a map point or building to flag it for review.</p>
              <button
                className="primary"
                disabled={!selected}
                onClick={() => {
                  report([
                    {
                      key: "local" + Date.now(),
                      name: selected.name || "Building " + selected.id,
                      note: "Local flag · " + new Date().toLocaleTimeString(),
                      target: selected,
                    },
                    ...reports,
                  ]);
                }}
              >
                <MapPin />
                Flag selected location
              </button>
              <button onClick={() => ack(items.map((x) => x.key))}>
                <Check />
                Acknowledge all
              </button>
              <small>
                Includes up to eight longest road segments with heavy
                illustrative traffic. No live alerts.
              </small>
              {items.map((item) => (
                <div key={item.key} className="cc-alert">
                  <button
                    onClick={() => {
                      if (item.target.pts)
                        view.current?.select(item.target, true);
                      else view.current?.locate(item.target);
                      ack((prev) => [...new Set([...prev, item.key])]);
                      if (innerWidth < 800) toggle(false);
                    }}
                  >
                    <TriangleAlert
                      color={seen.includes(item.key) ? "#89a1b3" : "#ffc078"}
                    />
                    <span>
                      {item.name}
                      <small>{item.note}</small>
                    </span>
                  </button>
                  {item.key.startsWith("local") && (
                    <button
                      title="Resolve flag"
                      onClick={() =>
                        report(reports.filter((r) => r.key !== item.key))
                      }
                    >
                      <Check />
                    </button>
                  )}
                </div>
              ))}
              {!items.length && <p>No active alerts</p>}
            </>
          )}
        </aside>
      )}
      {tour >= 0 && (
        <div className="glass cc-tour">
          <button
            title="Previous"
            onClick={() => move((tour + route.length - 1) % route.length)}
          >
            <ChevronLeft />
          </button>
          <div>
            <small>
              COLOMBO TOUR · {tour + 1} / {route.length}
            </small>
            <strong>{route[tour].name || "Building " + route[tour].id}</strong>
          </div>
          <button
            title={paused ? "Resume tour" : "Pause tour"}
            onClick={() => {
              if (!paused) view.current?.cancelFlight();
              else view.current?.fly(route[tour], tour);
              hold(!paused);
            }}
          >
            {paused ? <Play /> : <Pause />}
          </button>
          <button title="Next" onClick={() => move((tour + 1) % route.length)}>
            <ChevronRight />
          </button>
          <button title="Stop tour" onClick={stop}>
            <X />
          </button>
        </div>
      )}
    </>
  );
}
