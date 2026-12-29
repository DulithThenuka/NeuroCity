"""SUMO closed-loop policy benchmark. One simulator connection per episode."""

from collections import defaultdict, Counter
import json, subprocess, time, hashlib, tempfile
from pathlib import Path
from xml.etree import ElementTree as ET
import numpy as np
import traci
import traci.constants as tc
from sumolib.miscutils import getFreeSocketPort
from .dueling import Dueling, DURATIONS
from .engine import Trial, network, demand
from .learning import ACTIONS, Agent, inference, train_forecast, predict


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def episode(folder, seed, policy, agent=None, epsilon=0, weight=1, controller=None):
    mode = "adaptive" if controller or policy in ("Actuated", "Dueling") else "fixed"
    port = getFreeSocketPort()
    cmd = [
        "sumo",
        "-n",
        mode + ".xml",
        "-r",
        "trips.xml",
        "--seed",
        str(seed),
        "--remote-port",
        str(port),
        "--time-to-teleport",
        "-1",
        "--no-step-log",
        "--no-warnings",
    ]
    proc = subprocess.Popen(cmd, cwd=folder, stdout=subprocess.DEVNULL)
    c = None
    try:
        c = traci.connect(port, proc=proc, numRetries=50, waitBetweenRetries=0.1)
        return observe(c, folder, seed, policy, agent, epsilon, weight, controller)
    finally:
        if c is not None:
            try:
                c.close(False)
            except Exception:
                pass
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=10)


def observe(c, folder, seed, policy, agent, epsilon, weight, controller):
    start = time.monotonic()
    lane_owner = {}
    signals = {}
    last = {}
    pending = {}
    cost = defaultdict(float)
    advanced = isinstance(agent, Dueling)
    overrides = 0
    previous = {}
    age = {}
    updates = 0
    if agent:
        for k in sorted(c.trafficlight.getIDList()):
            lanes = c.trafficlight.getControlledLanes(k)
            for lane in lanes:
                lane_owner[lane] = k
            signals[k] = lanes
            c.trafficlight.subscribe(
                k, [tc.TL_CURRENT_PHASE, tc.TL_RED_YELLOW_GREEN_STATE]
            )
    if controller:
        controller.subscribe(c)
    anchor = c.junction.getIDList()[0]
    c.junction.subscribeContext(
        anchor,
        tc.CMD_GET_VEHICLE_VARIABLE,
        10000,
        [tc.VAR_SPEED, tc.VAR_CO2EMISSION, tc.VAR_LANE_ID, tc.VAR_POSITION]
        + ([tc.VAR_LANEPOSITION] if hasattr(controller, "observe_cars") else []),
    )
    departures = Counter(
        int(v.get("depart")) for v in ET.parse(folder / "trips.xml").findall("vehicle")
    )
    scheduled = sum(departures.values())
    due = arrived = wait = backlog = 0
    seen = set()
    q = []
    emissions = 0.0
    heat = Counter()
    for t in range(300):
        if time.monotonic() - start > 180:
            raise TimeoutError("Episode exceeded three minutes.")
        c.simulationStep()
        due += departures[t]
        arrived += c.simulation.getArrivedNumber()
        cars = c.junction.getContextSubscriptionResults(anchor) or {}
        seen.update(cars)
        counts = Counter()
        stopped = Counter()
        total = 0
        lane_mg = Counter()
        current = {}
        oldest = Counter()
        for vehicle, v in cars.items():
            lane = v[tc.VAR_LANE_ID]
            halt = v[tc.VAR_SPEED] < 0.1
            mg = v[tc.VAR_CO2EMISSION]
            emissions += mg
            total += halt
            if halt:
                x, y = v[tc.VAR_POSITION]
                heat[int(x // 125), int(y // 125)] += 1
            if controller:
                counts[lane] += 1
                stopped[lane] += halt
                lane_mg[lane] += mg
            if lane in lane_owner:
                counts[lane] += 1
                stopped[lane] += halt
                cost[lane_owner[lane]] += halt + weight * mg / 10000
                if advanced:
                    current[vehicle] = lane_owner[lane]
                    age[vehicle] = age.get(vehicle, 0) + 1 if halt else 0
                    oldest[lane] = max(oldest[lane], age[vehicle])
        if advanced:
            for vehicle, owner in previous.items():
                if current.get(vehicle) != owner:
                    cost[owner] -= 2
                    age.pop(vehicle, None)
            previous = current
        q.append(total)
        wait += total
        backlog += max(0, due - len(seen))
        if controller:
            if hasattr(controller, "observe_cars"):
                controller.observe_cars(cars)
            controller.step(c, t, counts, stopped, lane_mg)
        if not agent:
            continue
        for k, sub in sorted(c.trafficlight.getAllSubscriptionResults().items()):
            phase = sub[tc.TL_CURRENT_PHASE]
            if last.get(k) == phase:
                continue
            last[k] = phase
            colors = sub[tc.TL_RED_YELLOW_GREEN_STATE]
            if "y" in colors.lower() or "g" not in colors.lower():
                continue
            green = {lane for lane, color in zip(signals[k], colors) if color in "gG"}
            red = set(signals[k]) - green
            s = tuple(
                min(1, sum(values[l] for l in group) / 12)
                for values in (stopped, counts)
                for group in (green, red)
            )
            occupied = any(s)
            if advanced:
                s += tuple(
                    min(1, max((oldest[l] for l in group), default=0) / 60)
                    for group in (green, red)
                )
                s += (s[0] - s[1], s[2] - s[3], min(len(green) / 8, 1), t / 300)
            if k in pending and epsilon:
                state, a, then = pending.pop(k)
                agent.learn(
                    state,
                    a,
                    -cost[k] / 100,
                    None if advanced and not occupied else s,
                    t - then,
                )
            cost[k] = 0
            if not occupied:
                continue
            a = agent.act(s, epsilon)
            duration = DURATIONS[a] if advanced else ACTIONS[a]
            if duration is not None:
                c.trafficlight.setPhaseDuration(k, duration)
                overrides += 1
            updates += 1
            if epsilon:
                pending[k] = (s, a, t)
    for k, (state, a, then) in sorted(pending.items()):
        agent.learn(state, a, -cost[k] / 100, None, 300 - then)
    if not seen:
        raise ValueError("No vehicles entered this network.")
    return dict(
        policy=policy,
        seed=seed,
        wait=round(wait / len(seen), 4),
        kg=round(emissions / 1e6, 5),
        peak=max(q),
        entered=len(seen),
        arrived=arrived,
        scheduled=scheduled,
        backlog=backlog,
        burden=round((wait + backlog) / scheduled, 4),
        decisions=updates,
        overrides=overrides,
        queue=q,
        heat=[[x, y, n] for (x, y), n in sorted(heat.items())],
    )


def run(spec, output, progress, model=None):
    trial = Trial.model_validate(spec["trial"])
    start = trial.seed
    train = [] if model else list(range(start, start + spec["train"]))
    test = list(range(spec["first"], spec["first"] + spec["test"]))
    if set(test) & set(train):
        raise ValueError("Use separate evaluation seeds.")
    parameters = trial.model_dump(exclude={"seed"})
    snapshot = hashlib.sha256(
        json.dumps(parameters, sort_keys=True).encode()
    ).hexdigest()
    if model and (snapshot != model["snapshot"] or set(test) & set(model["train"])):
        raise ValueError("Use the original scenario and unseen seeds.")
    agents = {
        name: Agent(name, start, model[name] if model else None)
        for name in ["Q", "DQN"]
    }
    rows = []
    history = []
    queues = []
    total = len(train) * 2 + len(test) * 4
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        folder = Path(d)
        net, lights = network(folder, trial)
        if not lights:
            raise ValueError("No signals on this network.")
        for i, seed in enumerate(train):
            demand(folder, net, trial.model_copy(update={"seed": seed}))
            eps = max(0.10, 0.75 * (1 - i / len(train)))
            for name, agent in agents.items():
                progress(len(history), total, f"Train {name} · {seed}", history)
                agent.loss.clear()
                result = episode(folder, seed, name, agent, eps, spec["weight"])
                queues.append(result.pop("queue"))
                result.pop("heat")
                history.append(
                    dict(
                        **result,
                        epsilon=eps,
                        loss=float(np.mean(agent.loss)) if agent.loss else None,
                    )
                )
        if not model:
            if not all(a.count for a in agents.values()) or agents["DQN"].count < 32:
                raise ValueError(
                    "Too few signal decisions. Increase training seeds or map size."
                )
            model = dict(
                version="0.5.0",
                snapshot=snapshot,
                train=train,
                weight=spec["weight"],
                forecast=train_forecast(queues),
                **{name: a.dump() for name, a in agents.items()},
            )
        (output / "model.json").write_text(json.dumps(model))
        for seed in test:
            demand(folder, net, trial.model_copy(update={"seed": seed}))
            trips = digest(folder / "trips.xml")
            for name in ["Fixed", "Actuated", "Q", "DQN"]:
                progress(
                    len(history) + len(rows), total, f"Test {name} · {seed}", history
                )
                result = episode(folder, seed, name, agents.get(name))
                result["trips"] = trips
                result["forecast"] = predict(result["queue"], model["forecast"])
                rows.append(result)
        return dict(
            snapshot=snapshot,
            train=model["train"],
            weight=model["weight"],
            test=test,
            history=history,
            rows=rows,
            stats=inference(rows),
            lights=lights,
            links=len(net.getEdges()),
        )
