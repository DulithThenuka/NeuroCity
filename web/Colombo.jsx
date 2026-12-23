import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Sun,
  Sunset,
  Moon,
  Activity,
  LocateFixed,
  Building2,
  Layers,
  ArrowLeft,
  Download,
  Upload,
  MapPin,
  Scan,
  Map,
  Plus,
  Minus,
  Search,
  Pause,
  Play,
  X,
} from "lucide-react";
import { gps, xy, inside, parseMap } from "./geography";
import { createAtlas } from "./AtlasView";
import "./colombo.css";
import Command from "./Command";
import { landmarks, trafficStats, profiles } from "./cinematic.js";
const modes = [
  [Sun, "Day"],
  [Sunset, "Sunset"],
  [Moon, "Night"],
];
function preferred() {
  try {
    return JSON.parse(localStorage.getItem("nc.scene")) || {};
  } catch {
    return {};
  }
}
function Dashboard({ map, settings, set }) {
  const stats = useMemo(
    () => trafficStats(map.roads, settings.demand),
    [map, settings.demand],
  );
  return (
    <div className="nc-stats glass">
      <div className="row">
        <strong>
          <Activity />
          Illustrative traffic
        </strong>
        <small>No live feed</small>
        <button
          title={settings.paused ? "Resume motion" : "Pause motion"}
          onClick={() => set({ ...settings, paused: !settings.paused })}
        >
          {settings.paused ? <Play /> : <Pause />}
        </button>
      </div>
      {stats.total ? (
        <>
          <div className="nc-measures">
            <div>
              <b>{stats.mean.toFixed(1)}</b> km/h<small>Mean speed</small>
            </div>
            <div>
              <b>{(stats.total / 1000).toFixed(1)}</b> km
              <small>Major roads</small>
            </div>
            <div>
              <b>{map.junctions.length.toLocaleString()}</b>
              <small>Junctions</small>
            </div>
          </div>
          <div className="nc-strip">
            {stats.totals.map((n, i) => (
              <span key={i} style={{ flex: n }} />
            ))}
          </div>
          <div className="nc-key">
            {stats.totals.map((n, i) => (
              <small key={i}>
                {["Free", "Slower", "Heavy"][i]}{" "}
                {Math.round((n / stats.total) * 100)}%
              </small>
            ))}
          </div>
        </>
      ) : (
        <small>No major roads in this area</small>
      )}
    </div>
  );
}

const compact =
  '[out:json][timeout:30][bbox:6.925,79.845,6.935,79.856];(way["building"];way["highway"];way["natural"="water"];node["highway"="traffic_signals"];);out body geom;';
const backup =
  "https://overpass.private.coffee/api/interpreter?data=" +
  encodeURIComponent(compact);

function save(text, file) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export default function Colombo({ back }) {
  const [dataset, setData] = useState(null),
    [error, warn] = useState(""),
    [busy, working] = useState(true),
    [selected, pick] = useState(null),
    [term, search] = useState(""),
    [panel, toggle] = useState(() =>
      window.innerWidth > 920 ? "Traffic" : false,
    );
  const prefs = useMemo(preferred, []);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [settings, set] = useState({
    Buildings: true,
    Shadows: true,
    sun: 35,
    Roads: true,
    Water: true,
    Parks: true,
    Junctions: false,
    Flow: true,
    labels: true,
    environment: modes.some(([, m]) => m === prefs.environment)
      ? prefs.environment
      : "Night",
    quality: Object.hasOwn(profiles, prefs.quality) ? prefs.quality : "Medium",
    smooth: !reduced,
    demand: 100,
    paused: reduced,
  });
  const view = useRef(),
    host = useRef(),
    input = useRef();
  const map = dataset?.map;
  const places = useMemo(() => (map ? landmarks(map.buildings) : []), [map]);
  useEffect(() => {
    const { quality, environment } = settings;
    try {
      localStorage.setItem(
        "nc.scene",
        JSON.stringify({ quality, environment }),
      );
    } catch {}
  }, [settings.quality, settings.environment]);
  function visit(place) {
    if (!settings.Buildings) set({ ...settings, Buildings: true });
    view.current?.select(place, true);
    if (window.innerWidth <= 920) toggle(false);
  }
  function install(raw, source) {
    const map = parseMap(raw);
    setData({ raw, map, source, id: Date.now() });
    if (window.innerWidth <= 920) toggle(false);
    pick(null);
    search("");
    warn("");
  }
  async function load(refresh = false) {
    working(true);
    warn("");
    try {
      const res = await fetch("/api/colombo/map", {
        method: refresh ? "POST" : "GET",
      });
      if (!refresh && res.status === 404) {
        try {
          const cached = await caches.match("/neurocity-compact-import-v1");
          if (cached) install(await cached.json(), "Browser import");
        } catch {
          /* Browser storage is optional. */
        }
        return;
      }
      const raw = await res.json();
      if (!res.ok) throw Error(raw.detail || "Map unavailable.");
      install(raw, refresh ? "Downloaded" : "Local cache");
    } catch (e) {
      toggle("Layers");
      warn(e.message);
    } finally {
      working(false);
    }
  }
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!map) return;
    try {
      view.current = createAtlas(host.current, map, pick, settings);
    } catch (e) {
      toggle("Layers");
      warn(
        "3D view unavailable. Enable WebGL 2 and hardware acceleration. " +
          e.message,
      );
    }
    return () => {
      view.current?.dispose();
      view.current = null;
    };
  }, [map]);
  useEffect(() => view.current?.update(settings), [settings]);
  const matches = useMemo(() => {
    const q = term.trim().toLowerCase();
    if (!map || !q) return [];
    const [lat, lon] = q.split(",").map(Number);
    if (inside({ lat, lon }))
      return [{ name: "Coordinates", center: xy({ lat, lon }) }];
    return [...map.buildings, ...map.roads]
      .filter((f) => f.name.toLowerCase().includes(q) || String(f.id) === q)
      .slice(0, 6);
  }, [term, map]);
  function focus(f) {
    if (f.pts) visit(f);
    else view.current?.locate(f);
    search("");
  }
  const controls = [
    [Plus, "Zoom in", () => view.current?.zoom(1.4)],
    [Minus, "Zoom out", () => view.current?.zoom(0.7)],
    [Map, "North up", () => view.current?.top()],
    [Scan, "Reset view", () => view.current?.reset()],
  ];
  return (
    <div className="atlas">
      <header>
        <b className="brand">
          <Layers />
          NeuroCity
        </b>
        <strong>
          <MapPin />
          Colombo Central
        </strong>
        <button onClick={back}>
          <ArrowLeft />
          Simulation lab
        </button>
      </header>
      <main>
        <div className="atlas-host" ref={host}>
          {places.map((f) => (
            <button
              className="nc-pin"
              hidden
              key={f.id}
              data-tower={f.id}
              data-x={f.center[0]}
              data-y={f.center[1]}
              data-h={f.height}
              title={f.name}
              onClick={() => visit(f)}
            >
              <MapPin />
              <span>{f.name}</span>
            </button>
          ))}
        </div>
        {map && (
          <div className="nc-modes glass">
            {modes.map(([Icon, mode]) => (
              <button
                aria-label={mode}
                aria-pressed={settings.environment === mode}
                key={mode}
                onClick={() => set({ ...settings, environment: mode })}
              >
                <Icon />
                <span>{mode}</span>
              </button>
            ))}
          </div>
        )}
        {map && (
          <select
            className="glass nc-quality"
            aria-label="Graphics quality"
            value={settings.quality}
            onChange={(e) => set({ ...settings, quality: e.target.value })}
          >
            {Object.keys(profiles).map((p) => (
              <option value={p} key={p}>
                {p}
              </option>
            ))}
          </select>
        )}
        {map && (
          <>
            <Command
              raw={dataset.raw}
              key={dataset.id}
              {...{ map, settings, set, view, places, panel, toggle, selected }}
            />
            <div className="tools glass">
              {controls.map(([Icon, label, action]) => (
                <button key={label} title={label} onClick={action}>
                  <Icon />
                </button>
              ))}
            </div>
          </>
        )}
        <aside className="glass" hidden={!!map && panel !== "Layers"}>
          <div className="row">
            <h2>{map ? "District layers" : "Colombo Central"}</h2>
            {map && (
              <button aria-label="Close layers" onClick={() => toggle(false)}>
                <X />
              </button>
            )}
          </div>
          {!map && (
            <p>
              Explore central Colombo from the waterfront to Beira Lake.
              Download a local OpenStreetMap snapshot to begin.
            </p>
          )}
          {map && (
            <>
              <small>
                {dataset.source} ·{" "}
                {dataset.raw.osm3s?.timestamp_osm_base?.slice(0, 10) ||
                  "Date unavailable"}
              </small>
              <div className="pair">
                <div>
                  <b>{map.buildings.length.toLocaleString()}</b>
                  <br />
                  Buildings
                </div>
                <div>
                  <b>{map.roads.length.toLocaleString()}</b>
                  <br />
                  Road ways
                </div>
              </div>
              <div className="row search">
                <Search />
                <input
                  placeholder="Name, way ID or lat, lon"
                  value={term}
                  onChange={(e) => search(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && matches.length) focus(matches[0]);
                  }}
                />
              </div>
              {term &&
                (!matches.length ? (
                  <small>No local results</small>
                ) : (
                  matches.map((f, i) => (
                    <button key={i} className="hit" onClick={() => focus(f)}>
                      {f.name} <small>{f.id}</small>
                    </button>
                  ))
                ))}
              {places.length > 0 && (
                <details className="nc-places">
                  <summary>
                    <LocateFixed />
                    Explore landmarks
                  </summary>
                  {places.map((place) => (
                    <button key={place.id} onClick={() => visit(place)}>
                      <Building2 />
                      {place.name}
                    </button>
                  ))}
                </details>
              )}
              {[
                "labels",
                "smooth",
                "Shadows",
                "Buildings",
                "Roads",
                "Water",
                "Parks",
                "Junctions",
                "Flow",
              ].map((k) => (
                <label className="row switch" key={k}>
                  {k === "labels"
                    ? "Landmark names"
                    : k === "smooth"
                      ? "Camera transitions"
                      : k === "Flow"
                        ? "Illustrative traffic"
                        : k === "Water"
                          ? "Water & coastline"
                          : k}
                  <input
                    type="checkbox"
                    checked={settings[k]}
                    onChange={() => set({ ...settings, [k]: !settings[k] })}
                  />
                </label>
              ))}
              {settings.Shadows && settings.Buildings && (
                <label className="cc-sun">
                  Light direction · {settings.sun}°
                  <input
                    aria-label="Light direction"
                    type="range"
                    min="0"
                    max="359"
                    value={settings.sun}
                    onChange={(e) => set({ ...settings, sun: +e.target.value })}
                  />
                </label>
              )}
              {settings.Junctions && (
                <small>
                  {map.junctions.length} junctions · {map.signals.length} signal
                  nodes in amber
                </small>
              )}
              {settings.Flow && (
                <div className="flow">
                  <div className="row">
                    Demo load · {settings.demand}%
                    <button
                      aria-label="Toggle motion"
                      onClick={() =>
                        set({ ...settings, paused: !settings.paused })
                      }
                    >
                      {settings.paused ? <Play /> : <Pause />}
                    </button>
                  </div>
                  <input
                    aria-label="Demo load"
                    type="range"
                    min="20"
                    max="160"
                    value={settings.demand}
                    onChange={(e) =>
                      set({ ...settings, demand: +e.target.value })
                    }
                  />
                  <small>Green 13 · Amber 7 · Red 2 m/s</small>
                </div>
              )}
              <p>
                <small>
                  Drag to rotate, right-drag to pan, scroll to zoom. Click a
                  building to inspect it.
                </small>
              </p>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button
            className="primary"
            disabled={busy}
            onClick={() => load(true)}
          >
            <Download />
            {busy
              ? "Loading map… up to two servers"
              : map
                ? "Refresh from OSM"
                : "Download Colombo"}
          </button>
          <input
            hidden
            ref={input}
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const file = e.target.files[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 32 * 1024 * 1024)
                  throw Error("Maximum file size is 32 MiB.");
                const raw = JSON.parse(await file.text());
                install(raw, "Imported JSON");
                try {
                  const local = await caches.open("neurocity-imports");
                  await local.put(
                    "/neurocity-compact-import-v1",
                    new Response(JSON.stringify(raw)),
                  );
                } catch {
                  warn(
                    "Map opened for this session. Browser storage unavailable.",
                  );
                }
              } catch (e) {
                warn(e.message);
              }
            }}
          />
          <div className="row">
            <button disabled={busy} onClick={() => input.current.click()}>
              <Upload />
              Import JSON
            </button>
            <button
              onClick={async () => {
                try {
                  const r = await fetch("/api/colombo/query");
                  save((await r.json()).query, "colombo.overpassql");
                } catch (e) {
                  warn(e.message);
                }
              }}
            >
              Get query
            </button>
          </div>
          {map && (
            <button
              onClick={() =>
                save(JSON.stringify(dataset.raw), "colombo-osm.json")
              }
            >
              Save snapshot
            </button>
          )}
          {!map && (
            <small>
              <a href={backup} rel="noreferrer" target="_blank">
                Open smaller map in browser ↗
              </a>
              Save the raw response as colombo.json, then use Import JSON. This
              covers a smaller central area. A full server snapshot takes
              priority on reload.
            </small>
          )}
        </aside>
        {settings.Flow &&
          map &&
          panel !== "Traffic" &&
          panel !== "Traffic engine" && (
            <Dashboard map={map} settings={settings} set={set} />
          )}
        {selected && (
          <div className="glass inspect">
            <div className="row">
              <strong>{selected.name || "Building " + selected.id}</strong>
              <button
                aria-label="Close details"
                onClick={() => view.current?.select(null)}
              >
                <X />
              </button>
            </div>
            <small>
              {gps(selected.center)
                .map((x) => x.toFixed(6))
                .join(", ")}
            </small>
            {selected.height && (
              <p>
                {selected.height.toFixed(1)} m · {selected.source}
              </p>
            )}
            {selected.id && (
              <a
                href={"https://www.openstreetmap.org/way/" + selected.id}
                target="_blank"
                rel="noreferrer"
              >
                OSM way {selected.id} ·{" "}
                {selected.kind === "yes" ? "building" : selected.kind}
              </a>
            )}
          </div>
        )}
        <a
          className="credit"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors · ODbL
        </a>
      </main>
    </div>
  );
}
