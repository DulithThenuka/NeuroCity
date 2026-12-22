"""Reproducible paired microsimulation on a synthetic 800 m square."""

import heapq
import json
from statistics import mean
import random
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

from pydantic import BaseModel, Field
from typing import Literal


class Scenario(BaseModel):
    demand: int = Field(100, ge=40, le=180)
    seed: int = Field(42, ge=0, le=99999)
    incident: Literal["clear", "flood", "closure"] = "clear"


def corridors():
    for i, letter in enumerate("ABC"):
        yield [f"left{i}", f"A{i}", f"B{i}", f"C{i}", f"right{i}"]
        yield [f"bottom{i}", letter + "0", letter + "1", letter + "2", f"top{i}"]


def speed(a, b, incident):
    if {a, b} == {"A1", "B1"}:
        return {"closure": 0, "flood": 3, "clear": 13.89}[incident]
    return 13.89


def route(start, end, incident):
    graph = {}
    for line in corridors():
        for a, b in zip(line, line[1:]):
            limit = speed(a, b, incident)
            if limit:
                graph.setdefault(a, {})[b] = graph.setdefault(b, {})[a] = 200 / limit
    queue = [(0, [start])]
    seen = set()
    while queue:
        cost, path = heapq.heappop(queue)
        node = path[-1]
        if node == end:
            return path
        if node not in seen:
            seen.add(node)
            for dest, weight in graph[node].items():
                heapq.heappush(queue, (cost + weight, path + [dest]))
    raise ValueError("Disconnected network")


def demand(s):
    rng = random.Random(s.seed)
    routes = ET.Element("routes")
    for i, line in enumerate(corridors()):
        if s.incident == "closure" and line[0] == "left1":
            line = route(line[0], line[-1], s.incident)
        for j, nodes in enumerate((line, line[::-1])):
            ET.SubElement(
                routes,
                "route",
                id=str(2 * i + j),
                edges=" ".join(a + b for a, b in zip(nodes, nodes[1:])),
            )
    for t in range(240):
        for k in range(12):
            if rng.random() < (0.16 if k % 4 < 2 else 0.08) * s.demand / 100:
                ET.SubElement(
                    routes, "vehicle", id=str(t * 12 + k), depart=str(t), route=str(k)
                )
    return routes


def run(folder, policy, scenario):
    def execute(*args):
        subprocess.run(args, cwd=folder, capture_output=True, check=True, timeout=30)

    execute(
        "netgenerate",
        "--grid",
        "--grid.number",
        "3",
        "--grid.length",
        "200",
        "--grid.attach-length",
        "200",
        "--default-junction-type",
        "traffic_light",
        "--tls.default-type",
        policy if isinstance(policy, str) else "static",
        "-o",
        "net.xml",
    )
    net = ET.parse(folder / "net.xml")
    for edge in net.findall("edge"):
        if {edge.get("from"), edge.get("to")} == {
            "A1",
            "B1",
        } and scenario.incident == "flood":
            edge.find("lane").set("speed", "3")
    if isinstance(policy, int):
        for light in net.findall("tlLogic"):
            phases = light.findall("phase")
            if len(phases) == 4:
                phases[0].set("duration", str(policy))
                phases[2].set("duration", str(84 - policy))
    net.write(folder / "net.xml")
    execute(
        "sumo",
        "-n",
        "net.xml",
        "-r",
        "cars.xml",
        "--seed",
        str(scenario.seed),
        "--end",
        "900",
        "--time-to-teleport",
        "-1",
        "--emission-output", "emissions.xml",
        "--device.emissions.period", "2",
        "--tripinfo-output",
        "trips.xml",
        "--fcd-output",
        "frames.xml",
        "--device.fcd.period",
        "2",
    )
    trips = ET.parse(folder / "trips.xml").findall("tripinfo")
    frames = []
    emissions = {}
    for _, step in ET.iterparse(folder / "emissions.xml"):
        if step.tag == "timestep":
            t = int(float(step.get("time")))
            if t > 300:
                break
            emissions[t] = {int(v.get("id")): round(float(v.get("CO2")) / 1000, 3) for v in step}
            step.clear()
    for _, step in ET.iterparse(folder / "frames.xml"):
        if step.tag != "timestep":
            continue
        t = int(float(step.get("time")))
        if t > 300:
            break
        cars = [
            [
                int(v.get("id")),
                round(float(v.get("x")), 1),
                round(float(v.get("y")), 1),
                round(float(v.get("speed")), 1),
                emissions[t][int(v.get("id"))],
            ]
            for v in step
        ]
        frames.append(dict(t=t, cars=cars, stopped=sum(c[3] < 0.1 for c in cars)))
        step.clear()
    return dict(
        completed=len(trips),
        frames=frames,
        wait=(
            round(sum(float(v.get("waitingTime")) for v in trips) / len(trips), 2)
            if trips
            else None
        ),
    )


def predict(s):
    rows = json.loads(Path(__file__).with_name("training.json").read_text())
    context = min((60, 110, 160), key=lambda x: abs(x - s.demand))
    samples = [
        r for r in rows if r["incident"] == s.incident and r["demand"] == context
    ]
    actions = {a: [r for r in samples if r["action"] == a] for a in (24, 33, 42)}
    best = max(actions, key=lambda a: mean(r["reward"] for r in actions[a]))
    return dict(
        split=best, peak=round(mean(r["peak"] for r in actions[best])), context=context
    )


def compare(s):
    prediction = predict(s)
    with tempfile.TemporaryDirectory() as d:
        folder = Path(d)
        cars = demand(s)
        ET.ElementTree(cars).write(folder / "cars.xml")
        return dict(
            scenario=s.model_dump(),
            vehicles=len(cars.findall("vehicle")),
            emergency=route("A1", "C1", s.incident),
            prediction=prediction,
            learned=run(folder, prediction["split"], s),
            fixed=run(folder, "static", s),
            adaptive=run(folder, "actuated", s),
        )
