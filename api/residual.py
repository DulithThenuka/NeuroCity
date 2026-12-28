"""Short-horizon residual control over SUMO's actuated signal program."""
from collections import Counter
import numpy as np
from pydantic import Field
from . import recovery
from .neural import Recovery, green, tc

MARGINS = (0.0, 0.5)
HORIZON = 12


class Config(recovery.Config):
    train_start: int = Field(61000, ge=60000, le=99000)
    valid_start: int = Field(63000, ge=60000, le=99000)
    test_start: int = Field(65000, ge=60000, le=99000)


class Advantage:
    """Separate ridge estimates of local return for keep, extend and shorten."""
    def __init__(self, seed, state=None):
        self.rng = np.random.default_rng(seed)
        self.gram = np.stack([np.eye(11) * 8 for _ in range(3)])
        self.targets = np.zeros((3, 11))
        self.samples = np.zeros(3, dtype=int)
        if state:
            self.rng.bit_generator.state = state["rng"]
            for key in ("gram", "targets", "samples"):
                setattr(self, key, np.asarray(state[key]))
        self.fit()

    def fit(self):
        self.w = np.stack([np.linalg.solve(g, y) for g, y in zip(self.gram, self.targets)])

    def dump(self):
        return dict(gram=self.gram.tolist(), targets=self.targets.tolist(),
                    samples=self.samples.tolist(), rng=self.rng.bit_generator.state)

    def update(self, x, a, gain):
        loss = (gain - self.w[a] @ x) ** 2
        self.gram[a] += np.outer(x, x)
        self.targets[a] += x * gain
        self.samples[a] += 1
        return float(loss)

    def choose(self, x, legal, margin):
        if margin < 0 or self.samples[0] < 8:
            return 0
        gains = (self.w[1:] - self.w[0]) @ x
        allowed = np.asarray(legal) & (self.samples[1:] >= 8) & (gains > margin)
        return int(np.argmax(np.where(allowed, gains, -np.inf))) + 1 if allowed.any() else 0


def windows(age, left, low, high, t, load, red, spill):
    add = min(2, int(high - age - left), int(299 - t - left))
    cut = min(2, int(left - 1), int(age + left - low))
    return max(0, add) if load and not spill else 0, max(0, cut) if red else 0


class Residual(Recovery):
    def __init__(self, *args):
        super().__init__(*args)
        self.count = Counter()
        self.locations = {}
        self.errors = []

    def step(self, c, t, counts, stops, mg):
        training = self.baseline is not None
        if training:
            costs = self.costs(stops, mg)
            for k, rec in list(self.pending.items()):
                rec[3] += self.baseline[t].get(k, 0) - costs.get(k, 0)
                if t - rec[0] == HORIZON:
                    _, x, a, gain = self.pending.pop(k)
                    self.errors.append(self.agent.update(x, a, gain))
        if t + HORIZON >= 300:
            return
        for k, sub in sorted(c.trafficlight.getAllSubscriptionResults().items()):
            phase = sub[tc.TL_CURRENT_PHASE]
            if self.last.get(k) != phase:
                self.done.discard(k)
                self.last[k] = phase
            state = sub[tc.TL_RED_YELLOW_GREEN_STATE]
            left = sub[tc.TL_NEXT_SWITCH] - (t + 1)
            if k in self.done or not green(state) or not 0 < left <= 8:
                continue
            own = self.zones[k]
            if not any(counts[l] for l in own):
                continue
            moves = [(l, d) for i, l, d in self.moves[k] if i < len(state) and state[i] in "gG"]
            lanes = {l for l, _ in moves}
            dest = {d for l, d in moves if counts[l]}
            q = sum(stops[l] for l in lanes)
            red = sum(stops[l] for l in own if l not in lanes)
            load = sum(counts[l] for l in lanes)
            spill = any(counts[d] >= .8 * self.cap[d] and stops[d] for d in dest)
            low, high = self.phases[k][phase]
            age = float(c.trafficlight.getSpentDuration(k))
            add, cut = windows(age, left, low, high, t, load, red, spill)
            self.count["checks"] += 1
            if spill:
                self.count["blocked"] += 1
            if not red:
                self.count["no_red"] += 1
            elif left < 2:
                self.count["too_late"] += 1
            elif not cut:
                self.count["minimum"] += 1
            # Let actuated logic run until the final two seconds for extensions.
            if left > 2:
                add = 0
            if not (add or cut):
                continue
            if self.locations.get(k, {}).get("last", -HORIZON) + HORIZON > t:
                continue
            self.done.add(k)
            loc = self.locations.setdefault(k, Counter())
            loc["last"] = t
            x = np.array([1, q/4, red/4, load/6, age/35, left/8, float(spill),
                          sum(stops[d] for d in dest)/5, add/2, cut/2, float(q == 0)]).clip(0, 3)
            legal = [bool(add), bool(cut)]
            if training:
                a = int(self.agent.rng.choice([0] + [j for j in (1, 2) if legal[j-1]]))
                self.pending[k] = [t, x, a, 0.]
            else:
                a = self.agent.choose(x, legal, self.threshold)
            for counter in (loc, self.count):
                counter["decisions"] += 1
                counter["can_extend"] += int(bool(add))
                counter["can_shorten"] += int(bool(cut))
                counter[("hold", "extend", "shorten")[a]] += 1
            if a:
                c.trafficlight.setPhaseDuration(k, left + (add if a == 1 else -cut))
                self.count["added" if a == 1 else "removed"] += add if a == 1 else cut

    def finish(self):
        if self.baseline is not None:
            self.agent.fit()
        keys = ("decisions", "hold", "extend", "shorten", "can_extend", "can_shorten")
        row = {k: self.count[k] for k in (*keys, "added", "removed", "blocked",
                                         "checks", "minimum", "too_late", "no_red")}
        return dict(**row, overrides=row["extend"] + row["shorten"],
                    loss=float(np.mean(self.errors)) if self.errors else None,
                    sites={k: [v[j] for j in keys] for k, v in self.locations.items()})


def select(rows, i, policy):
    ranked = recovery.rank(rows, i, policy)
    # A zero-cost no-op is always available. Require strict validation improvement.
    if ranked[0]["score"] >= 0:
        ranked.insert(0, dict(epoch=ranked[0]["epoch"], threshold=-1,
                              score=0., delta=0., changes=0))
    return ranked


def run(cfg, out, notify):
    return recovery.run(cfg, out, notify, model=Advantage, controller=Residual,
                        policy="Residual", version="0.5.4", thresholds=MARGINS, selector=select)
