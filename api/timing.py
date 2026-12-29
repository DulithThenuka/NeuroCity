"""Matched timing probes. No model fitting, no changes to the actuated program."""
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
import hashlib
import json

from pydantic import BaseModel, Field
from . import lab
from .engine import Trial, network, demand
from .neural import layout, tc
from .signals import green
from .study import episode, digest

POLICIES = ("Actuated", "Extend", "Shorten")


class Config(BaseModel):
    trial: Trial
    start: int = Field(81000, ge=80000, le=99000)
    seeds: int = Field(2, ge=1, le=20)

    def total(self):
        return len(POLICIES) * self.seeds


def bounds(age, left, low, high):
    """One-second simulation steps. Preserve at least one future green second."""
    return max(0, min(2, int(high - age - left))), max(
        0, min(2, int(left - 1), int(age + left - low))
    )


def forecast(cars, lengths):
    """Moving vehicles projected to reach their lane end within four seconds."""
    soon = Counter()
    for v in cars.values():
        lane = v[tc.VAR_LANE_ID]
        speed = v[tc.VAR_SPEED]
        if lane in lengths and speed >= 1:
            distance = lengths[lane] - v[tc.VAR_LANEPOSITION]
            if 0 <= distance <= 4 * speed:
                soon[lane] += 1
    return soon


def complete(event, end):
    event["actual"] = end - event["start"]
    event["error"] = event["actual"] - event["requested"]
    event["outcome"] = "matched" if abs(event["error"]) < .01 else "different"


class Audit:
    def __init__(self, top, lengths, policy):
        self.cap, self.moves, self.phases, self.zones = top
        self.lengths, self.policy = lengths, policy
        self.last, self.pending, self.events = {}, {}, []
        fields = "checks early spill approach no_queue late minimum approaching cut add due requests".split()
        self.sites = {k: Counter(dict.fromkeys(fields, 0)) for k in self.moves}
        self.soon = Counter()

    def subscribe(self, c):
        for k in sorted(self.moves):
            c.trafficlight.subscribe(k, [tc.TL_CURRENT_PHASE,
                tc.TL_RED_YELLOW_GREEN_STATE, tc.TL_NEXT_SWITCH])

    def observe_cars(self, cars):
        self.soon = forecast(cars, self.lengths)

    def step(self, c, t, counts, stops, mg):
        now = t + 1
        tls = c.trafficlight
        for k, s in sorted(tls.getAllSubscriptionResults().items()):
            phase = s[tc.TL_CURRENT_PHASE]
            site = self.sites[k]
            if phase != self.last.get(k):
                if k in self.pending:
                    complete(self.pending.pop(k), now - tls.getSpentDuration(k))
                self.last[k] = phase
            state = s[tc.TL_RED_YELLOW_GREEN_STATE]
            if not green(state) or k in self.pending:
                continue
            left = s[tc.TL_NEXT_SWITCH] - now
            if left <= 0:
                site["due"] += 1
                continue
            if left > 12 or not any(counts[l] for l in self.zones[k]):
                continue
            served = [(l, d) for i,l,d in self.moves[k]
                      if i < len(state) and state[i] in "gG"]
            lanes = {l for l, _ in served}
            red = set(self.zones[k]) - lanes
            queue = sum(stops[l] for l in red)
            arrivals = sum(self.soon[l] for l in lanes)
            load = sum(counts[l] for l in lanes)
            spill = any(counts[l] and stops[d] and counts[d] >= .8*self.cap[d]
                        for l,d in served)
            age = tls.getSpentDuration(k)
            low, high = self.phases[k][phase]
            add, cut = bounds(age, left, low, high)
            site["checks"] += 1
            site["early"] += int(left > 2)
            site["spill"] += int(spill)
            site["approach"] += int(arrivals > 0)
            reason = ("no_queue" if not queue else "late" if left < 2 else
                      "minimum" if not cut else "approaching" if arrivals else "cut")
            site[reason] += 1
            can_add = bool(load and add and not spill and (arrivals or any(stops[l] for l in lanes)))
            site["add"] += int(can_add)
            change = 0
            if self.policy == "Extend" and can_add and left <= 4:
                change = add
            elif self.policy == "Shorten" and reason == "cut":
                change = -cut
            if not change or now + left + change >= 300:
                continue
            target = age + left + change
            if not low <= target <= high:
                raise ValueError("Request outside phase bounds")
            tls.setPhaseDuration(k, left + change)
            site["requests"] += 1
            event = dict(signal=k, phase=phase, time=now, start=now-age,
                         age=age, remaining=left, minimum=low, maximum=high,
                         scheduled=age+left, change=change, requested=target,
                         actual=None, error=None, outcome="censored",
                         red_queue=queue, predicted_arrivals=arrivals, spill=bool(spill))
            self.pending[k] = event
            self.events.append(event)


def run(cfg, out, notify):
    key = hashlib.sha256(json.dumps(cfg.model_dump(),sort_keys=True).encode()).hexdigest()
    ck = out / "checkpoint.json"
    state = lab.read(ck) if ck.exists() else dict(key=key, records=[])
    if state["key"] != key:
        raise ValueError("Study settings changed")
    rows = state["records"]
    with TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        f = Path(tmp)
        net, lights = network(f, cfg.trial)
        top = layout(f)
        if not top[1]:
            raise ValueError("No controlled movements")
        root = ET.parse(f/"adaptive.xml")
        lengths = {l.get("id"):float(l.get("length")) for l in root.iter("lane")}
        points = {j.get("id"):[float(j.get("x")),float(j.get("y"))]
                  for j in root.iter("junction") if j.get("id") in top[1]}
        for n in range(cfg.seeds):
            seed = cfg.start + n
            if len(rows) >= (n+1)*3:
                continue
            demand(f, net, cfg.trial.model_copy(update={"seed":seed}))
            trips = digest(f/"trips.xml")
            for i, name in enumerate(POLICIES):
                if len(rows) > 3*n+i:
                    prev = rows[3*n+i]
                    if (prev["trips"],prev["policy"],prev["seed"]) != (trips,name,seed):
                        raise ValueError("Incompatible checkpoint")
                    continue
                notify(len(rows), cfg.total(), f"{name} · {seed}", rows)
                ctl = Audit(top, lengths, name)
                r = episode(f, seed, name, controller=ctl)
                for field in ("heat","queue","decisions","overrides"):
                    r.pop(field)
                r.update(trips=trips, sites=ctl.sites, events=ctl.events,
                         requests=len(ctl.events),
                         matched=sum(e["outcome"]=="matched" for e in ctl.events),
                         censored=len(ctl.pending))
                rows.append(r)
                lab.write(ck, state)
    return dict(records=rows, points=points, lights=lights)
