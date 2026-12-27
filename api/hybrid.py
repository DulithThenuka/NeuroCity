"""Paired, repeated training with a frozen suite of evaluation policies."""

from pathlib import Path
import tempfile, hashlib, json
from statistics import mean
from pydantic import BaseModel, Field, model_validator
from .engine import Trial, network, demand
from .study import episode, digest
from .signals import Controller, PPO, topology
from .learning import inference
from . import lab

BASES = ("Fixed", "Actuated", "Pressure")
MODES = ("Hybrid", "Ungated", "Local")
METRICS = ("wait", "kg", "arrived")
FIELDS = (
    *METRICS,
    "burden",
    "scheduled",
    "entered",
    "overrides",
    "decisions",
    "seconds",
    "blocked",
    "gated",
    "peak",
)


class Config(BaseModel):
    trial: Trial
    train: int = Field(2, ge=1, le=150)
    repeats: int = Field(2, ge=2, le=5)
    test: int = Field(3, ge=3, le=100)
    train_start: int = Field(11000, ge=10000, le=99000)
    test_start: int = Field(17000, ge=10000, le=99000)
    weight: float = Field(1, ge=0, le=5)

    @model_validator(mode="after")
    def split(self):
        a, b = self.train_start, self.test_start
        if a < b + self.test and b < a + self.train * self.repeats:
            raise ValueError("Overlapping traffic seed ranges")
        return self

    def total(self):
        return self.train * self.repeats + self.test * (3 + 3 * self.repeats)


def summarize(rows):
    groups = {}
    for r in rows:
        if r["stage"] == "test":
            groups.setdefault((r["policy"], r["seed"]), []).append(r)
    paired = [
        dict(policy=p, seed=s, **{k: mean(r[k] for r in g) for k in FIELDS})
        for (p, s), g in groups.items()
    ]
    stats = inference(paired, ("Hybrid",), METRICS, BASES + ("Ungated", "Local"))
    return paired, stats


def run(cfg, out, notify):
    key = hashlib.sha256(
        json.dumps(cfg.model_dump(), sort_keys=True).encode()
    ).hexdigest()
    ck = out / "checkpoint.json"
    state = (
        lab.read(ck)
        if ck.exists()
        else dict(version="0.5.2", key=key, models={}, records=[])
    )
    if state["key"] != key or state["version"] != "0.5.2":
        raise ValueError("Study settings changed")
    models = state["models"]
    rows = state["records"]
    agents = [
        PPO(cfg.train_start + i * cfg.train, models.get(str(i)))
        for i in range(cfg.repeats)
    ]
    schedule = [
        ("train", cfg.train_start + i * cfg.train + j, [("Hybrid", i)])
        for i in range(cfg.repeats)
        for j in range(cfg.train)
    ]
    test = [(p, -1) for p in BASES] + [
        (p, i) for i in range(cfg.repeats) for p in MODES
    ]
    schedule.extend(("test", cfg.test_start + j, test) for j in range(cfg.test))
    count = 0
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        folder = Path(tmp)
        net, lights = network(folder, cfg.trial)
        if not lights:
            raise ValueError("This network has no usable signals")
        top = topology(folder)
        for stage, seed, policies in schedule:
            if count + len(policies) <= len(rows):
                count += len(policies)
                continue
            demand(folder, net, cfg.trial.model_copy(update={"seed": seed}))
            trips = digest(folder / "trips.xml")
            for name, i in policies:
                count += 1
                if count <= len(rows):
                    prev = rows[count - 1]
                    if (prev["trips"], prev["policy"], prev["repeat"]) != (
                        trips,
                        name,
                        i + 1,
                    ):
                        raise ValueError("Checkpoint differs from experiment")
                    continue
                notify(
                    count - 1,
                    cfg.total(),
                    f"{stage.title()} · {name} · seed {seed}"
                    + (f" · rep {i+1}" if i >= 0 else ""),
                    rows,
                )
                training = stage == "train"
                c = (
                    None
                    if name in ("Fixed", "Actuated")
                    else Controller(
                        top, name, agents[i] if i >= 0 else None, training, cfg.weight
                    )
                )
                row = episode(folder, seed, name, controller=c)
                row.pop("heat")
                row.pop("queue")
                row.update(
                    stage=stage,
                    repeat=i + 1,
                    trips=trips,
                    seconds=0,
                    blocked=0,
                    gated=0,
                    loss=None,
                )
                if c:
                    row.update(c.finish())
                if training:
                    models[str(i)] = agents[i].dump()
                rows.append(row)
                lab.write(ck, state)
        if all(
            r["decisions"] == r["blocked"] + r["gated"]
            for r in rows
            if r["stage"] == "train"
        ):
            raise ValueError("No eligible PPO actions in training")
        paired, stats = summarize(rows)
        lab.write(out / "model.json", dict(version="0.5.2", key=key, models=models))
        return dict(
            records=rows,
            paired=paired,
            stats=stats,
            lights=lights,
            links=len(net.getEdges()),
        )
