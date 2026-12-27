"""Shared policies for green duration. No direct red/green state overrides."""

from collections import deque
from itertools import product
import numpy as np

ACTIONS = (10, 20, 35)
GAMMA = 0.90


class Agent:
    def __init__(self, name, seed, weights=None):
        self.name = name
        self.rng = np.random.default_rng(seed)
        self.buffer = deque(maxlen=6000)
        self.count = 0
        self.loss = []
        self.weights = (
            [np.asarray(x, dtype=float) for x in weights]
            if weights is not None
            else (
                [np.zeros((256, 3))]
                if name == "Q"
                else [
                    self.rng.normal(0, 0.3, (4, 32)),
                    np.zeros(32),
                    self.rng.normal(0, 0.15, (32, 16)),
                    np.zeros(16),
                    self.rng.normal(0, 0.1, (16, 3)),
                    np.zeros(3),
                ]
            )
        )
        self.sync()

    def sync(self):
        self.target = [a.copy() for a in self.weights]

    def dump(self):
        return [x.tolist() for x in self.weights]

    @staticmethod
    def key(s):
        return sum(min(3, int(v * 4)) * 4**i for i, v in enumerate(s))

    def values(self, s):
        if self.name == "Q":
            return self.weights[0][self.key(s)]
        return self.forward(np.array(s), self.weights)[2]

    @staticmethod
    def forward(x, w):
        h = np.maximum(0, x @ w[0] + w[1])
        z = np.maximum(0, h @ w[2] + w[3])
        return h, z, z @ w[4] + w[5]

    def act(self, s, epsilon):
        if epsilon > 0 and self.rng.random() < epsilon:
            return int(self.rng.integers(3))
        q = self.values(s)
        return 1 if np.ptp(q) < 1e-10 else int(q.argmax())

    def learn(self, s, a, r, n, elapsed):
        self.count += 1
        discount = 0 if n is None else GAMMA ** (elapsed / 20)
        if self.name == "Q":
            row = self.values(s)
            delta = (
                r + (discount * self.values(n).max() if n is not None else 0) - row[a]
            )
            row[a] += 0.15 * delta
            self.loss.append(float(delta**2))
            return
        self.buffer.append((s, a, r, n if n is not None else s, discount))
        if len(self.buffer) < 32 or self.count % 4:
            return
        x, action, reward, nxt, g = map(
            np.asarray,
            zip(
                *(self.buffer[i] for i in self.rng.integers(len(self.buffer), size=32))
            ),
        )
        w = self.weights
        h, z, p = self.forward(x, w)
        y = reward + g * self.forward(nxt, self.target)[2].max(axis=1)
        idx = np.arange(len(x))
        err = p[idx, action] - y
        self.loss.append(float(np.mean(err**2)))
        d = np.zeros_like(p)
        d[idx, action] = np.clip(err, -1, 1) / len(x)
        dz = (d @ w[4].T) * (z > 0)
        dh = (dz @ w[2].T) * (h > 0)
        for param, grad in zip(
            w, [x.T @ dh, dh.sum(0), h.T @ dz, dz.sum(0), z.T @ d, d.sum(0)]
        ):
            param -= 0.008 * grad
        if self.count % 200 == 0:
            self.sync()


def features(series, t):
    q = series[t]
    return [1, q, series[t - 10], series[t - 20], t / 300, max(0, t - 120) / 300]


def train_forecast(series):
    rows = [
        (features(q, t), q[t + 30]) for q in series for t in range(20, len(q) - 30, 5)
    ]
    x, y = map(np.asarray, zip(*rows))
    return np.linalg.solve(x.T @ x + np.eye(x.shape[1]), x.T @ y).tolist()


def predict(q, w):
    return [
        [t + 30, round(max(0, float(np.dot(features(q, t), w))), 2), q[t + 30], q[t]]
        for t in range(20, len(q) - 30, 5)
    ]


def inference(
    rows, agents=("Q", "DQN"), metrics=("wait", "kg"), bases=("Fixed", "Actuated")
):
    """Two-sided paired randomization, percentile bootstrap and Holm family."""
    rng = np.random.default_rng(502)
    groups = {r["seed"]: {} for r in rows}
    for row in rows:
        groups[row["seed"]][row["policy"]] = row
    out = []
    for ai, base, metric in product(agents, bases, metrics):
        d = np.asarray([p[ai][metric] - p[base][metric] for p in groups.values()])
        n = len(d)
        item = dict(
            ai=ai,
            base=base,
            metric=metric,
            n=n,
            delta=float(d.mean()),
            ci=None,
            p=None,
            adjusted=None,
        )
        if n >= 3:
            samples = rng.choice(d, (10000, n)).mean(axis=1)
            item["ci"] = np.quantile(samples, [0.025, 0.975]).tolist()
            exact = n <= 14
            signs = (
                np.array(list(product([-1, 1], repeat=n)))
                if exact
                else rng.choice([-1, 1], (20000, n))
            )
            hits = int((np.abs((signs * d).sum(axis=1)) >= abs(d.sum()) - 1e-9).sum())
            item["p"] = hits / len(signs) if exact else (hits + 1) / (len(signs) + 1)
        out.append(item)
    last = 0
    for i, x in enumerate(sorted(out, key=lambda v: v["p"] or 1)):
        if x["p"] is not None:
            last = max(last, min(1.0, (len(out) - i) * x["p"]))
            x["adjusted"] = last
    return out
