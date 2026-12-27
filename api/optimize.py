"""Seed-isolated training, tuning and paired evaluation with persistent episode boundaries."""

import json, tempfile, hashlib
from pathlib import Path
from statistics import mean
import numpy as np
from pydantic import BaseModel, Field, model_validator
from . import lab
from .engine import Trial, network, demand
from .study import episode, digest
from .learning import Agent, inference
from .dueling import Dueling, CONFIGS


class Config(BaseModel):
    trial: Trial
    train: int = Field(3, ge=1, le=100)
    validation: int = Field(2, ge=1, le=30)
    test: int = Field(4, ge=1, le=60)
    valid_start: int = Field(1000, ge=0, le=99999)
    test_start: int = Field(5000, ge=0, le=99999)
    candidates: int = Field(2, ge=2, le=3)
    weight: float = Field(1.0, ge=0, le=5)

    def splits(self):
        return [
            list(range(start, start + count))
            for start, count in [
                (self.trial.seed, self.train),
                (self.valid_start, self.validation),
                (self.test_start, self.test),
            ]
        ]

    @model_validator(mode="after")
    def separate(self):
        seeds = sum(self.splits(), [])
        if len(seeds) != len(set(seeds)) or max(seeds) > 99999:
            raise ValueError(
                "Training, validation and test seeds must be disjoint and within 0–99999."
            )
        return self

    def total(self):
        return (
            self.train * (1 + self.candidates)
            + self.validation * self.candidates
            + self.test * 4
        )


def score(r, weight):
    # Penalties apply equally to all contenders.
    return (
        r["burden"]
        + weight * 20 * r["kg"] / r["scheduled"]
        + 60 * (1 - r["arrived"] / r["scheduled"])
    )


def ranking(rows, configs):
    return sorted(
        [
            dict(
                **cfg,
                score=mean(
                    r["objective"] for r in rows if r["candidate"] == cfg["name"]
                ),
            )
            for cfg in configs
        ],
        key=lambda c: c["score"],
    )


def pack(a):
    return (
        a.dump()
        if isinstance(a, Dueling)
        else dict(
            weights=a.dump(),
            target=[w.tolist() for w in a.target],
            random=a.rng.bit_generator.state,
            steps=a.count,
            memory=list(a.buffer),
        )
    )


def old(seed, state):
    a = Agent("DQN", seed, state["weights"] if state else None)
    if state:
        a.target = [np.asarray(x) for x in state["target"]]
        a.count = state["steps"]
        a.rng.bit_generator.state = state["random"]
        a.buffer.extend(state["memory"])
    return a


def run(config, out, notify):
    trial = config.trial
    tr, va, te = config.splits()
    choices = CONFIGS[: config.candidates]
    key = hashlib.sha256(
        json.dumps(config.model_dump(), sort_keys=True).encode()
    ).hexdigest()
    ck = out / "checkpoint.json"
    state = (
        lab.read(ck)
        if ck.exists()
        else dict(version="0.5.1", key=key, records=[], models={})
    )
    if state["key"] != key or state["version"] != "0.5.1":
        raise ValueError("Checkpoint mismatch")
    records = state["records"]
    models = state["models"]
    agents = {"DQN": old(trial.seed, models.get("DQN"))}
    for cfg in choices:
        agents[cfg["name"]] = Dueling(trial.seed, cfg, models.get(cfg["name"]))
    count = 0
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        folder = Path(tmp)
        net, lights = network(folder, trial)
        if not lights:
            raise ValueError("No usable signals on the selected map")
        for stage, seeds in [("train", tr), ("validation", va), ("test", te)]:
            if stage == "train":
                names = list(agents)
            elif stage == "validation":
                if any(agents[c["name"]].steps < 32 for c in choices):
                    raise ValueError(
                        "Insufficient transitions. Increase training episodes."
                    )
                names = list(agents)[1:]
            else:
                leaderboard = ranking(
                    [r for r in records if r["stage"] == "validation"], choices
                )
                winner = leaderboard[0]["name"]
                names = ["Fixed", "Actuated", "DQN", winner]
                lab.write(
                    out / "selection.json", dict(winner=winner, ranking=leaderboard)
                )
            for j, seed in enumerate(seeds):
                if count + len(names) <= len(records):
                    count += len(names)
                    continue
                demand(folder, net, trial.model_copy(update={"seed": seed}))
                trips = digest(folder / "trips.xml")
                for name in names:
                    count += 1
                    if count <= len(records):
                        row = records[count - 1]
                        if (row["trips"], row["candidate"]) != (trips, name):
                            raise ValueError("Incompatible checkpoint trips")
                        continue
                    notify(
                        len(records),
                        config.total(),
                        f"{stage.title()} · {name} · seed {seed}",
                        records,
                    )
                    a = agents.get(name)
                    if a:
                        a.loss.clear()
                    eps = 0
                    if stage == "train":
                        eps = (
                            a.eps
                            if isinstance(a, Dueling)
                            else max(0.1, 0.75 * (1 - j / len(tr)))
                        )
                    policy = "Dueling" if isinstance(a, Dueling) else name
                    row = episode(folder, seed, policy, a, eps, config.weight)
                    row.pop("heat")
                    if stage != "test":
                        row.pop("queue")
                    row.update(
                        stage=stage,
                        candidate=name,
                        trips=trips,
                        objective=score(row, config.weight),
                        epsilon=eps,
                        loss=float(np.mean(a.loss)) if a and a.loss else None,
                    )
                    if stage == "train":
                        if isinstance(a, Dueling):
                            a.adapt(row["objective"])
                        models[name] = pack(a)
                    records.append(row)
                    lab.write(ck, state)
    test = [r for r in records if r["stage"] == "test"]
    stats = inference(test, ("DQN", "Dueling"), ("wait", "kg", "arrived"))
    lab.write(
        out / "model.json",
        dict(
            version="0.5.1",
            key=key,
            config=leaderboard[0],
            weights=models[winner]["weights"],
        ),
    )
    return dict(
        records=records,
        stats=stats,
        winner=winner,
        ranking=leaderboard,
        lights=lights,
        links=len(net.getEdges()),
        splits=[tr, va, te],
    )
