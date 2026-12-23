"""Bounded paired SUMO experiment on the currently displayed OSM snapshot."""

import hashlib
import json
import math
import random
import subprocess
import tempfile
from pathlib import Path
from threading import Lock
from typing import Literal
from xml.etree import ElementTree as ET

import sumolib
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter()
slot = Lock()


class Road(BaseModel):
    id: int = Field(gt=0)
    nodes: list[int] = Field(min_length=2, max_length=5000)
    points: list[tuple[float, float]] = Field(min_length=2, max_length=5000)
    lanes: int = Field(ge=1, le=8)
    one: bool
    speed: float = Field(ge=2, le=35)


class Trial(BaseModel):
    roads: list[Road] = Field(min_length=1, max_length=5000)
    signals: list[int] = Field(max_length=3000)
    seed: int = Field(default=42, ge=0, le=99999)
    peak: bool = True
    event: Literal["clear", "closure", "crash"] = "clear"
    way: int = 0
    priority: bool = True


def invoke(folder, *args):
    result = subprocess.run(args, cwd=folder, capture_output=True, timeout=90)
    if result.returncode:
        raise ValueError(
            result.stderr.decode(errors="replace")[:450] or "SUMO conversion failed."
        )


def network(folder, s):
    if sum(len(w.nodes) for w in s.roads) > 80000:
        raise ValueError("Use a smaller snapshot.")
    nodes, edges = ET.Element("nodes"), ET.Element("edges")
    coords = {}
    signals = set(s.signals)
    used = set()
    ids = set()
    affected = 0
    for w in s.roads:
        if len(w.nodes) != len(w.points) or w.id in ids:
            raise ValueError("Invalid OSM way.")
        ids.add(w.id)
        if s.event == "closure" and w.id == s.way:
            affected += 1
            continue
        speed = w.speed
        if s.event == "crash" and w.id == s.way:
            affected += 1
            speed = min(speed, 2.78)
        for i, (a, b) in enumerate(zip(w.nodes, w.nodes[1:])):
            p, q = w.points[i : i + 2]
            if (
                a == b
                or math.dist(p, q) < 0.5
                or not all(abs(v) < 2300 for v in (*p, *q))
            ):
                continue
            for k, (x, y) in ((a, p), (b, q)):
                if k <= 0:
                    raise ValueError("Expected positive OSM node IDs.")
                coords.setdefault(k, (x, y))
            for start, end in ([(a, b)] if w.one else [(a, b), (b, a)]):
                if (start, end) in used:
                    continue
                used.add((start, end))
                ET.SubElement(
                    edges,
                    "edge",
                    id=f"w{w.id}_{i}_{start}",
                    attrib={"from": str(start), "to": str(end)},
                    speed=str(speed),
                    numLanes=str(w.lanes),
                    priority=str(round(w.speed)),
                )
    if s.event != "clear" and not affected:
        raise ValueError("Choose an incident road.")
    if not used:
        raise ValueError("No usable road segments.")
    for k, (x, y) in coords.items():
        ET.SubElement(
            nodes,
            "node",
            id=str(k),
            x=str(x),
            y=str(y),
            type="traffic_light" if k in signals else "priority",
        )
    ET.ElementTree(nodes).write(folder / "nodes.xml")
    ET.ElementTree(edges).write(folder / "edges.xml")
    invoke(
        folder,
        "netconvert",
        "-n",
        "nodes.xml",
        "-e",
        "edges.xml",
        "--lefthand",
        "--offset.disable-normalization",
        "--geometry.remove",
        "--no-turnarounds",
        "--tls.guess",
        "--tls.default-type",
        "actuated",
        "--tls.cycle.time",
        "80",
        "-o",
        "adaptive.xml",
    )
    xml = ET.parse(folder / "adaptive.xml")
    lights = xml.findall("tlLogic")
    for program in lights:
        program.set("type", "static")
        for phase in program.findall("phase"):
            for key in ("minDur", "maxDur"):
                phase.attrib.pop(key, None)
    xml.write(folder / "fixed.xml", encoding="utf-8")
    return sumolib.net.readNet(str(folder / "adaptive.xml")), len(lights)


def demand(folder, net, s):
    rng = random.Random(s.seed)
    edges = sorted(
        [e for e in net.getEdges() if e.getLength() > 15], key=lambda e: e.getID()
    )
    if len(edges) < 2:
        raise ValueError("Too few connected roads.")
    approaches = [
        e for e in edges if e.getToNode().getType().startswith("traffic_light")
    ]
    paths = []
    for _ in range(200):
        start = rng.choice(approaches or edges)
        dest = rng.choice(edges)
        if start == dest:
            continue
        path, cost = net.getFastestPath(start, dest, maxCost=250)
        if path and len(path) >= 2 and cost <= 250:
            paths.append((cost, " ".join(e.getID() for e in path)))
        if len(paths) == 32:
            break
    if not paths:
        raise ValueError(
            "No connected trips found. Try a larger map or another closure."
        )
    root = ET.Element("routes")
    ambulance = ET.SubElement(
        root,
        "vType",
        id="rescue",
        vClass="emergency",
        guiShape="emergency",
        speedFactor="1.1",
    )
    if s.priority:
        ET.SubElement(ambulance, "param", key="has.bluelight.device", value="true")
    # A two-minute release window followed by three minutes of clearance.
    departures = [(15, 0, min(paths)[1])]
    for t in range(120):
        rate = 4 if s.peak and 30 <= t < 90 else 1
        for _ in range(rate):
            departures.append((t, len(departures), rng.choice(paths)[1]))
    for t, index, route in sorted(departures):
        vehicle = ET.SubElement(
            root,
            "vehicle",
            id=str(index),
            depart=str(t),
            departLane="best",
            type="DEFAULT_VEHTYPE" if index else "rescue",
        )
        ET.SubElement(vehicle, "route", edges=route)
    ET.ElementTree(root).write(folder / "trips.xml")
    return len(departures), len(set(p for _, p in paths))


def replay(folder, mode, seed):
    invoke(
        folder,
        "sumo",
        "-n",
        mode + ".xml",
        "-r",
        "trips.xml",
        "--seed",
        str(seed),
        "--end",
        "300",
        "--time-to-teleport",
        "-1",
        "--no-step-log",
        "--emission-output",
        "trace.xml",
        "--tripinfo-output",
        "arrivals.xml",
    )
    frames = []
    seen = set()
    wait = co2 = 0
    for _, step in ET.iterparse(folder / "trace.xml"):
        if step.tag != "timestep":
            continue
        cars = []
        stopped = 0
        for v in step:
            k = int(v.get("id"))
            seen.add(k)
            halt = float(v.get("speed")) < 0.1
            stopped += halt
            co2 += float(v.get("CO2"))
            cars.append(
                [
                    k,
                    float(v.get("x")),
                    float(v.get("y")),
                    float(v.get("angle")),
                    int(halt),
                ]
            )
        wait += stopped
        frames.append(dict(cars=cars, queue=stopped, kg=round(co2 / 1e6, 3)))
        step.clear()
    arrivals = ET.parse(folder / "arrivals.xml").findall("tripinfo")
    return dict(
        frames=frames,
        entered=len(seen),
        completed=len(arrivals),
        wait=round(wait / max(1, len(seen)), 2),
        peak=max(f["queue"] for f in frames),
        kg=round(co2 / 1e6, 3),
        rescue=next(
            (float(t.get("arrival")) - 15 for t in arrivals if t.get("id") == "0"), None
        ),
    )


def compare(s):
    with tempfile.TemporaryDirectory() as d:
        folder = Path(d)
        net, lights = network(folder, s)
        count, paths = demand(folder, net, s)
        digest = lambda data: hashlib.sha256(data).hexdigest()
        return dict(
            scheduled=count,
            paths=paths,
            lights=lights,
            links=len(net.getEdges()),
            snapshot=digest(
                json.dumps(
                    [w.model_dump() for w in s.roads] + [s.signals], sort_keys=True
                ).encode()
            ),
            trips=digest((folder / "trips.xml").read_bytes()),
            **{mode: replay(folder, mode, s.seed) for mode in ("fixed", "adaptive")},
        )


@router.post("/api/colombo/experiment")
def experiment(s: Trial):
    if not slot.acquire(False):
        raise HTTPException(429, "Another SUMO run is in progress.")
    try:
        return compare(s)
    except subprocess.TimeoutExpired:
        raise HTTPException(408, "SUMO timed out. Try a smaller snapshot.")
    except (ValueError, OSError, ET.ParseError) as e:
        raise HTTPException(422, str(e))
    finally:
        slot.release()
