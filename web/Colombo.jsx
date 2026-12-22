import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Layers,
  ArrowLeft,
  Download,
  Upload,
  MapPin,
  PanelLeft,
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
    [panel, toggle] = useState(true);
  const [settings, set] = useState({
    Buildings: true,
    Roads: true,
    Water: true,
    Parks: true,
    Junctions: false,
    Flow: false,
    demand: 100,
    paused: false,
  });
  const view = useRef(),
    host = useRef(),
    input = useRef();
  const map = dataset?.map;
  function install(raw, source) {
    const map = parseMap(raw);
    setData({ raw, map, source });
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
    if (f.pts) view.current?.select(f, true);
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
        <div className="atlas-host" ref={host} />
        {map && (
          <>
            <button
              className="atlas-toggle glass"
              aria-label="Toggle layers"
              onClick={() => toggle(!panel)}
            >
              <PanelLeft />
              Map layers
            </button>
            <div className="tools glass">
              {controls.map(([Icon, label, action]) => (
                <button key={label} title={label} onClick={action}>
                  <Icon />
                </button>
              ))}
            </div>
          </>
        )}
        <aside className="glass" hidden={map && !panel}>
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
              {[
                "Buildings",
                "Roads",
                "Water",
                "Parks",
                "Junctions",
                "Flow",
              ].map((k) => (
                <label className="row switch" key={k}>
                  {k === "Flow"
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
        {settings.Flow && map && (
          <strong className="glass atlas-status">
            Illustrative flow · no live feed
          </strong>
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
                OSM way {selected.id} · {selected.kind}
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
