"""Residual control on SUMO actuated phases and an on-policy clipped actor-critic."""

from collections import defaultdict, Counter
from xml.etree import ElementTree as ET
import numpy as np
import traci.constants as tc


class PPO:
    """Linear Bernoulli actor and separate linear critic. Feature 0 is the bias."""

    def __init__(self, seed, state=None):
        self.rng = np.random.default_rng(seed)
        self.actor = self.rng.normal(0, 0.08, 10)
        self.actor[0] = -0.08
        self.actor[1] = 0.45
        self.actor[2] = -0.35
        self.actor[7] = 0.35
        self.critic = np.zeros(10)
        if state:
            self.rng.bit_generator.state = state["rng"]
            self.actor = np.array(state["actor"])
            self.critic = np.array(state["critic"])

    def dump(self):
        return dict(
            actor=self.actor.tolist(),
            critic=self.critic.tolist(),
            rng=self.rng.bit_generator.state,
        )

    def prob(self, x):
        return 1 / (1 + np.exp(-np.clip(x @ self.actor, -20, 20)))

    def update(self, paths):
        batch = []
        for path in paths:
            gae = next_value = 0.0
            for x, a, p, r, dt in reversed(path):
                discount = 0.96 ** (dt / 15)
                value = x @ self.critic
                gae = r + discount * next_value - value + discount * 0.95 * gae
                batch.append((x, a, p, gae, gae + value))
                next_value = value
        if not batch:
            return 0.0
        x, a, p, adv, y = map(np.asarray, zip(*batch))
        if adv.std() > 1e-6:
            adv = (adv - adv.mean()) / (adv.std() + 1e-8)
        old = np.where(a, p, 1 - p)
        for _ in range(5):
            for ids in np.array_split(
                self.rng.permutation(len(a)), int(np.ceil(len(a) / 64))
            ):
                z = x[ids]
                q = self.prob(z)
                ratio = np.where(a[ids], q, 1 - q) / old[ids]
                gain = np.where(
                    (ratio - 1) * np.sign(adv[ids]) > 0.2, 0, adv[ids] * ratio
                )
                grad = gain * (a[ids] - q) + 0.01 * q * (1 - q) * np.log((1 - q) / q)
                self.actor += 0.06 * z.T @ grad / len(ids)
                self.critic += (
                    0.045 * z.T @ np.clip(y[ids] - z @ self.critic, -3, 3) / len(ids)
                )
        return float(np.mean((x @ self.critic - y) ** 2))


def topology(folder):
    root = ET.parse(folder / "adaptive.xml")
    capacities = {
        l.get("id"): max(1, int(float(l.get("length")) / 7.5))
        for l in root.iter("lane")
    }
    moves = defaultdict(list)
    for m in root.iter("connection"):
        if m.get("tl") and int(m.get("linkIndex", "-1")) >= 0:
            moves[m.get("tl")].append(
                (
                    int(m.get("linkIndex")),
                    m.get("from") + "_" + m.get("fromLane"),
                    m.get("to") + "_" + m.get("toLane"),
                )
            )
    phases = {
        p.get("id"): [
            (s.get("state"), float(s.get("maxDur", s.get("duration"))))
            for s in p.findall("phase")
        ]
        for p in root.iter("tlLogic")
    }
    return capacities, moves, phases


def green(state):
    return "y" not in state.lower() and "g" in state.lower()


def pressure(moves, state, stops):
    # Equal turn fractions among served movements from each lane.
    outs = defaultdict(set)
    for i, src, dst in moves:
        if i < len(state) and state[i] in "gG":
            outs[src].add(dst)
    return sum(
        stops[l] - sum(stops[d] for d in dest) / len(dest) for l, dest in outs.items()
    )


class Controller:
    def __init__(self, top, policy, agent, train, weight):
        self.cap, self.moves, self.phases = top
        self.name = policy
        self.agent = agent
        self.train = train
        self.weight = weight
        self.last = {}
        self.done = set()
        self.pending = {}
        self.paths = defaultdict(list)
        self.start = {}
        self.blocked = self.gated = self.extended = self.seconds = self.decisions = 0

    def subscribe(self, c):
        for k in sorted(self.moves):
            c.trafficlight.subscribe(
                k,
                [tc.TL_CURRENT_PHASE, tc.TL_RED_YELLOW_GREEN_STATE, tc.TL_NEXT_SWITCH],
            )

    def close(self, k, t):
        if k in self.pending:
            x, a, p, start, cost = self.pending.pop(k)
            self.paths[k].append((x, a, p, -cost / 25, t - start))

    def step(self, c, t, counts, stops, mg):
        for k, item in self.pending.items():
            own, near = self.zones[k]
            item[-1] += sum(stops[l] + self.weight * mg[l] / 10000 for l in own)
            if self.name != "Local":
                item[-1] += 0.25 * sum(stops[d] for d in near)
        states = c.trafficlight.getAllSubscriptionResults()
        if not hasattr(self, "zones"):
            self.zones = {
                k: ({l for _, l, d in m}, {d for _, l, d in m})
                for k, m in self.moves.items()
            }
            self.owners = {l: k for k, (own, _) in self.zones.items() for l in own}
        for k, s in sorted(states.items()):
            idx = s[tc.TL_CURRENT_PHASE]
            if self.last.get(k) != idx:
                self.done.discard(k)
                self.last[k] = idx
                self.start[k] = t
            state = s[tc.TL_RED_YELLOW_GREEN_STATE]
            if k in self.done or not green(state):
                continue
            age = t - self.start[k]
            left = s[tc.TL_NEXT_SWITCH] - (t + 1)
            if age < 3 or left > 2:
                continue
            self.done.add(k)
            own, near = self.zones[k]
            if not any(counts[l] for l in own):
                continue
            m = self.moves[k]
            served = {(l, d) for i, l, d in m if i < len(state) and state[i] in "gG"}
            lanes = {l for l, d in served}
            dest = {d for l, d in served if counts[l]}
            free = int(self.phases[k][idx][1] - age - 1 - max(0, left))
            if free < 1:
                continue
            self.decisions += 1
            q = sum(stops[l] for l in lanes)
            waiting = sum(stops[l] for l in own - lanes)
            load = sum(counts[l] for l in lanes)
            spill = any(counts[d] >= 0.8 * self.cap[d] and stops[d] for d in dest)
            if spill:
                self.blocked += 1
                continue
            score = pressure(m, state, stops)
            best = max(pressure(m, a, stops) for a, _ in self.phases[k] if green(a))
            receiving = 0
            for d in sorted(dest):
                neighbor = self.owners.get(d)
                if neighbor in states and neighbor != k:
                    colors = states[neighbor][tc.TL_RED_YELLOW_GREEN_STATE]
                    receiving += int(
                        any(
                            l == d and i < len(colors) and colors[i] in "gG"
                            for i, l, _ in self.moves[neighbor]
                        )
                    )
            if self.name == "Local":
                receiving = 0
            if self.name == "Pressure":
                act = score > 0 and score >= best
            else:
                if self.name != "Ungated" and (
                    not load
                    or waiting > q + 2
                    or (q == 0 and load < 2 and not receiving)
                ):
                    self.gated += 1
                    continue
                x = np.array(
                    [
                        1,
                        q / 6,
                        waiting / 6,
                        load / 8,
                        age / 40,
                        score / 8,
                        (best - score) / 8,
                        receiving / 3,
                        sum(stops[d] for d in dest) / 6 if self.name != "Local" else 0,
                        sum(mg[l] for l in own) / 5000,
                    ]
                ).clip(-2, 2)
                if self.name == "Local":
                    x[5:7] = 0
                p = self.agent.prob(x)
                act = bool(self.agent.rng.random() < p if self.train else p >= 0.5)
                if self.train:
                    self.close(k, t)
                    self.pending[k] = [x, int(act), p, t, 0.25 * act]
            if act:
                add = min(
                    free, 5, 2 + q + int(receiving > 0 and self.name != "Pressure")
                )
                c.trafficlight.setPhaseDuration(k, max(left, 0) + add)
                self.extended += 1
                self.seconds += add

    def finish(self):
        for k in list(self.pending):
            self.close(k, 300)
        return dict(
            decisions=self.decisions,
            overrides=self.extended,
            seconds=self.seconds,
            blocked=self.blocked,
            gated=self.gated,
            loss=self.agent.update(self.paths.values()) if self.train else None,
        )
