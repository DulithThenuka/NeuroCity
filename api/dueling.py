"""Small CPU dueling Double DQN with proportional prioritized replay."""

import numpy as np

# Action zero delegates this phase to the detector-based controller.
DURATIONS = (None, 5, 10, 18)
CONFIGS = [
    dict(name="Balanced", lr=0.003, discount=0.94, alpha=0.6),
    dict(name="Long horizon", lr=0.0015, discount=0.985, alpha=0.7),
    dict(name="Responsive", lr=0.005, discount=0.88, alpha=0.45),
]
CAP = 4096


def double_target(rewards, discounts, online, target):
    return rewards + discounts * target[np.arange(len(rewards)), online.argmax(axis=1)]


class Dueling:
    def __init__(self, seed, cfg, state=None):
        self.cfg = cfg
        self.rng = np.random.default_rng(seed)
        self.loss = []
        self.eps = 0.65
        self.best = None
        self.steps = 0
        self.memory = []
        self.priorities = np.zeros(CAP)
        self.w = []
        for n, m in [(10, 48), (48, 32), (32, 1), (32, 4)]:
            self.w.extend([self.rng.normal(0, np.sqrt(1 / n), (n, m)), np.zeros(m)])
        self.sync()
        if state:
            self.w = [np.array(v) for v in state["weights"]]
            self.target = [np.array(v) for v in state["target"]]
            self.steps = state["steps"]
            self.eps = state["eps"]
            self.best = state["best"]
            self.memory = state["memory"]
            self.priorities[: len(self.memory)] = state["priorities"]
            self.rng.bit_generator.state = state["random"]

    def dump(self):
        return dict(
            weights=[w.tolist() for w in self.w],
            target=[w.tolist() for w in self.target],
            steps=self.steps,
            eps=self.eps,
            best=self.best,
            memory=self.memory,
            priorities=self.priorities[: len(self.memory)].tolist(),
            random=self.rng.bit_generator.state,
        )

    def sync(self):
        self.target = [w.copy() for w in self.w]

    def adapt(self, score):
        improved = self.best is None or score < 0.99 * self.best
        self.eps = float(
            np.clip(
                self.eps * (0.8 if improved else 0.94) + (0 if improved else 0.015),
                0.055,
                0.7,
            )
        )
        if improved:
            self.best = score

    @staticmethod
    def forward(x, w):
        h = np.maximum(x @ w[0] + w[1], 0)
        z = np.maximum(h @ w[2] + w[3], 0)
        value = z @ w[4] + w[5]
        adv = z @ w[6] + w[7]
        return h, z, value + adv - adv.mean(axis=-1, keepdims=True)

    def act(self, s, epsilon):
        if epsilon and self.rng.random() < epsilon:
            return int(self.rng.integers(len(DURATIONS)))
        return int(self.forward(np.array(s), self.w)[2].argmax())

    def learn(self, s, a, r, n, elapsed):
        i = self.steps % CAP
        item = (
            s,
            a,
            r,
            n if n is not None else s,
            0 if n is None else self.cfg["discount"] ** (elapsed / 15),
        )
        if len(self.memory) < CAP:
            self.memory.append(item)
        else:
            self.memory[i] = item
        self.priorities[i] = max(1.0, self.priorities.max())
        self.steps += 1
        size = len(self.memory)
        if size < 32 or self.steps % 4:
            return
        prob = self.priorities[:size] ** self.cfg["alpha"]
        prob /= prob.sum()
        ids = self.rng.choice(size, size=32, p=prob)
        beta = min(1.0, 0.4 + self.steps * 0.00006)
        iw = (size * prob[ids]) ** (-beta)
        iw /= iw.max()
        x, action, rewards, nxt, g = map(
            np.asarray, zip(*(self.memory[i] for i in ids))
        )
        w = self.w
        h, z, q = self.forward(x, w)
        y = double_target(
            rewards, g, self.forward(nxt, w)[2], self.forward(nxt, self.target)[2]
        )
        rows = np.arange(len(x))
        td = q[rows, action] - y
        self.priorities[ids] = np.abs(td) + 1e-4
        self.loss.append(float(np.mean(td**2)))
        dq = np.zeros_like(q)
        dq[rows, action] = np.clip(td, -1, 1) * iw / len(x)
        dv = dq.sum(axis=1, keepdims=True)
        da = dq - dq.mean(axis=1, keepdims=True)
        dz = (dv @ w[4].T + da @ w[6].T) * (z > 0)
        dh = (dz @ w[2].T) * (h > 0)
        for p, grad in zip(
            w,
            [
                x.T @ dh,
                dh.sum(0),
                h.T @ dz,
                dz.sum(0),
                z.T @ dv,
                dv.sum(0),
                z.T @ da,
                da.sum(0),
            ],
        ):
            p -= self.cfg["lr"] * grad
        if self.steps % 160 == 0:
            self.sync()
