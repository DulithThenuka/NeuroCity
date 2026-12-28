"""Masked neural actor-critic and matched actuated cost traces."""

from collections import defaultdict
from xml.etree import ElementTree as ET
import numpy as np
import traci.constants as tc
from .signals import green, topology


def entropy(p):
    return -(p * np.log(np.maximum(p, 1e-12))).sum(axis=-1)


def deploy(p, threshold):
    a = int(np.argmax(p))
    return a if p[a] >= threshold else 0


class Neural:
    def __init__(self, seed, state=None):
        self.rng = np.random.default_rng(seed)
        self.beta = 0.025
        self.w = []
        for n in [3, 1]:
            self.w.extend(
                [
                    self.rng.normal(0, 0.32, (10, 24)),
                    np.zeros(24),
                    self.rng.normal(0, 0.1, (24, n)),
                    np.zeros(n),
                ]
            )
        if state:
            self.w = [np.array(a) for a in state["weights"]]
            self.beta = state["beta"]
            self.rng.bit_generator.state = state["rng"]

    def dump(self):
        return dict(
            weights=[w.tolist() for w in self.w],
            beta=self.beta,
            rng=self.rng.bit_generator.state,
        )

    def forward(self, x, m):
        w = self.w
        h = np.tanh(x @ w[0] + w[1])
        logits = np.where(m, h @ w[2] + w[3], -1e9)
        p = np.exp(logits - logits.max(axis=-1, keepdims=True))
        p /= p.sum(axis=-1, keepdims=True)
        c = np.tanh(x @ w[4] + w[5])
        return h, p, c, (c @ w[6] + w[7])[..., 0]

    def train(self, paths):
        batch = []
        for path in paths:
            gae = nxt = 0.0
            for x, mask, a, p, v, reward, dt in reversed(path):
                gamma = 0.96 ** (dt / 15)
                gae = reward + gamma * nxt - v + gamma * 0.95 * gae
                batch.append((x, mask, a, p[a], gae, gae + v))
                nxt = v
        if not batch:
            return None
        x, m, a, old, adv, y = map(np.asarray, zip(*batch))
        if adv.std() > 1e-7:
            adv = (adv - adv.mean()) / adv.std()
        w = self.w
        for _ in range(4):
            for ids in np.array_split(
                self.rng.permutation(len(a)), int(np.ceil(len(a) / 64))
            ):
                z = x[ids]
                h, p, c, v = self.forward(z, m[ids])
                ratio = p[np.arange(len(ids)), a[ids]] / old[ids]
                g = np.where((ratio - 1) * np.sign(adv[ids]) > 0.2, 0, ratio * adv[ids])
                actor = (np.eye(3)[a[ids]] - p) * g[:, None] - self.beta * p * (
                    np.log(np.maximum(p, 1e-12)) + entropy(p)[:, None]
                )
                for i, hidden, delta, rate in [
                    (0, h, actor, 0.025),
                    (4, c, np.clip(y[ids] - v, -2, 2)[:, None], 0.02),
                ]:
                    dh = (delta @ w[i + 2].T) * (1 - hidden**2)
                    for j, grad in enumerate(
                        (z.T @ dh, dh.sum(0), hidden.T @ delta, delta.sum(0))
                    ):
                        w[i + j] += rate * grad / len(ids)
        _, p, _, v = self.forward(x, m)
        relative = np.mean(entropy(p) / np.log(m.sum(axis=1)))
        self.beta = float(
            np.clip(self.beta * np.exp(0.5 * (0.85 - relative)), 0.005, 0.25)
        )
        return float(np.mean((v - y) ** 2))


def layout(folder):
    caps, moves, _ = topology(folder)
    phases = {
        p.get("id"): [
            (
                float(s.get("minDur", s.get("duration"))),
                float(s.get("maxDur", s.get("duration"))),
            )
            for s in p.findall("phase")
        ]
        for p in ET.parse(folder / "adaptive.xml").iter("tlLogic")
    }
    zones = {k: sorted({l for _, l, _ in m}) for k, m in moves.items()}
    return caps, moves, phases, zones


class Shadow:
    def __init__(self, top, weight):
        self.cap, self.moves, self.phases, self.zones = top
        self.weight = weight
        self.owner = {lane: k for k, lanes in self.zones.items() for lane in lanes}
        self.trace = []

    def subscribe(self, c):
        pass

    def costs(self, stops, mg):
        cost = defaultdict(float)
        for lane in sorted(mg):
            if lane in self.owner:
                cost[self.owner[lane]] += stops[lane] + self.weight * mg[lane] / 10000
        return dict(cost)

    def step(self, c, t, counts, stops, mg):
        self.trace.append(self.costs(stops, mg))


class Recovery(Shadow):
    def __init__(self, top, weight, agent, threshold, trace=None):
        super().__init__(top, weight)
        self.agent, self.threshold, self.baseline = agent, threshold, trace
        self.last = {}
        self.done = set()
        self.pending = {}
        self.paths = defaultdict(list)
        self.probs = []
        self.holds = self.plus = self.minus = self.added = self.removed = (
            self.blocked
        ) = 0

    def subscribe(self, c):
        for k in sorted(self.moves):
            c.trafficlight.subscribe(
                k,
                [tc.TL_CURRENT_PHASE, tc.TL_RED_YELLOW_GREEN_STATE, tc.TL_NEXT_SWITCH],
            )

    def close(self, k, t):
        if k in self.pending:
            x, mask, a, p, v, start, gain = self.pending.pop(k)
            self.paths[k].append((x, mask, a, p, v, gain / 20, t - start))

    def step(self, c, t, counts, stops, mg):
        if self.baseline is not None:
            actual = self.costs(stops, mg)
            for k, rec in self.pending.items():
                rec[-1] += self.baseline[t].get(k, 0) - actual.get(k, 0)
        for k, s in sorted(c.trafficlight.getAllSubscriptionResults().items()):
            phase = s[tc.TL_CURRENT_PHASE]
            if self.last.get(k) != phase:
                self.done.discard(k)
                self.last[k] = phase
            state = s[tc.TL_RED_YELLOW_GREEN_STATE]
            if k in self.done or not green(state):
                continue
            left = s[tc.TL_NEXT_SWITCH] - t - 1
            if not 0 < left <= 4 or t >= 298:
                continue
            own = self.zones[k]
            if not any(counts[l] for l in own):
                continue
            moves = [
                (l, d)
                for i, l, d in self.moves[k]
                if i < len(state) and state[i] in "gG"
            ]
            lanes = {l for l, d in moves}
            dest = {d for l, d in moves if counts[l]}
            q = sum(stops[l] for l in lanes)
            red = sum(stops[l] for l in own if l not in lanes)
            load = sum(counts[l] for l in lanes)
            competing = sum(counts[l] for l in own if l not in lanes)
            spill = any(counts[d] >= 0.8 * self.cap[d] and stops[d] for d in dest)
            low, high = self.phases[k][phase]
            age = float(c.trafficlight.getSpentDuration(k))
            add = max(0, int(min(2 + q, 5, high - age - left, 299 - t - left)))
            cut = max(0, int(min(1 + red, 3, left - 1, age + left - low)))
            mask = np.array(
                [True, load > 0 and not spill and add > 0, red > 0 and cut > 0]
            )
            if not mask[1:].any():
                if spill:
                    self.blocked += 1
                    self.done.add(k)
                continue
            self.done.add(k)
            x = np.array(
                [
                    q / 5,
                    red / 5,
                    load / 7,
                    competing / 7,
                    (q - red) / 5,
                    age / 35,
                    left / 4,
                    sum(stops[d] for d in dest) / 5,
                    sum(mg[l] for l in own) / 5000,
                    float(spill),
                ]
            ).clip(-2, 2)
            _, p, _, v = self.agent.forward(x, mask)
            self.probs.append(p)
            if self.baseline is not None:
                self.close(k, t)
                a = int(self.agent.rng.choice(3, p=p))
                self.pending[k] = [x, mask, a, p, v, t, 0.0]
            else:
                a = deploy(p, self.threshold)
            if a == 1:
                c.trafficlight.setPhaseDuration(k, left + add)
                self.plus += 1
                self.added += add
            elif a == 2:
                c.trafficlight.setPhaseDuration(k, left - cut)
                self.minus += 1
                self.removed += cut
            else:
                self.holds += 1

    def finish(self):
        for k in list(self.pending):
            self.close(k, 300)
        p = np.array(self.probs).reshape(-1, 3)
        means = p.mean(0).tolist() if len(p) else [0.0, 0.0, 0.0]
        loss = (
            self.agent.train(self.paths.values()) if self.baseline is not None else None
        )
        return dict(
            decisions=len(p),
            overrides=self.plus + self.minus,
            extend=self.plus,
            shorten=self.minus,
            hold=self.holds,
            added=self.added,
            removed=self.removed,
            blocked=self.blocked,
            p_hold=means[0],
            p_extend=means[1],
            p_shorten=means[2],
            entropy=float(entropy(p).mean()) if len(p) else 0.0,
            beta=self.agent.beta,
            loss=loss,
        )
