"""Separate training, checkpoint selection and held-out policy comparison."""

from pathlib import Path
import tempfile, hashlib, json
from statistics import mean
from pydantic import BaseModel, Field, model_validator
from .engine import Trial, network, demand
from .study import episode, digest
from .neural import Neural, Recovery, Shadow, layout
from .learning import inference
from . import lab

THRESHOLDS = (0.42, 0.56)
METRICS = ("wait", "kg", "arrived")


class Config(BaseModel):
    trial: Trial
    train: int = Field(2, ge=2, le=150)
    repeats: int = Field(1, ge=1, le=5)
    validation: int = Field(2, ge=2, le=30)
    test: int = Field(4, ge=3, le=100)
    train_start: int = Field(41000, ge=40000, le=99000)
    valid_start: int = Field(43000, ge=40000, le=99000)
    test_start: int = Field(45000, ge=40000, le=99000)
    weight: float = Field(1, ge=0, le=5)

    @model_validator(mode="after")
    def split(self):
        seeds = [
            s + j
            for s, n in [
                (self.train_start, self.train * self.repeats),
                (self.valid_start, self.validation),
                (self.test_start, self.test),
            ]
            for j in range(n)
        ]
        if len(seeds) != len(set(seeds)):
            raise ValueError("Training, validation and test seeds overlap")
        return self

    def total(self):
        return (
            2 * self.train * self.repeats
            + self.validation * (1 + 4 * self.repeats)
            + self.test * (1 + self.repeats)
        )


def rank(rows, i, policy="Neural"):
    groups = {}
    for r in rows:
        if r["stage"] == "validation" and r["repeat"] == i and r["policy"] == policy:
            groups.setdefault((r["epoch"], r["threshold"]), []).append(r)
    return sorted(
        [
            dict(
                epoch=e,
                threshold=t,
                score=mean(r["score"] for r in g),
                changes=sum(r["overrides"] for r in g),
                delta=mean(r["delta"] for r in g),
            )
            for (e, t), g in groups.items()
        ],
        key=lambda r: (r["score"], r["changes"]),
    )


def summarize(rows, policy="Neural"):
    groups = {}
    for r in rows:
        if r["stage"] == "test":
            groups.setdefault((r["policy"], r["seed"]), []).append(r)
    paired = [
        dict(
            policy=p,
            seed=s,
            **{
                k: mean(r[k] for r in g)
                for k in (*METRICS, "overrides", "decisions", "burden")
            },
        )
        for (p, s), g in groups.items()
    ]
    return paired, inference(paired, (policy,), METRICS, ("Actuated",))


def run(cfg, out, notify, *, model=Neural, controller=Recovery, policy="Neural",
        thresholds=THRESHOLDS, selector=rank, version="0.5.3"):
    key = hashlib.sha256(
        json.dumps(cfg.model_dump(), sort_keys=True).encode()
    ).hexdigest()
    ck = out / "checkpoint.json"
    state = (
        lab.read(ck)
        if ck.exists()
        else dict(version=version, key=key, models={}, records=[], snap={})
    )
    if state["key"] != key or state["version"] != version:
        raise ValueError("Study settings changed")
    rows = state["records"]
    models = state["models"]
    snap = state["snap"]
    reps = range(1, cfg.repeats + 1)
    agents = {
        i: model(cfg.train_start + (i - 1) * cfg.train, models.get(str(i)))
        for i in reps
    }
    epochs = (cfg.train // 2, cfg.train)
    schedule = [
        ("train", cfg.train_start + (i - 1) * cfg.train + j, [(i, j + 1, 0)])
        for i in reps
        for j in range(cfg.train)
    ]
    schedule.extend(
        (
            "validation",
            cfg.valid_start + j,
            [(i, e, t) for i in reps for e in epochs for t in thresholds],
        )
        for j in range(cfg.validation)
    )
    schedule.extend(("test", cfg.test_start + j, None) for j in range(cfg.test))
    count = 0
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        f = Path(tmp)
        net, lights = network(f, cfg.trial)
        if not lights:
            raise ValueError("No usable signals")
        top = layout(f)
        for stage, seed, policies in schedule:
            if stage == "test":
                if "selection" not in state:
                    state["selection"] = {str(i): selector(rows, i, policy) for i in reps}
                    lab.write(out / "selection.json", state["selection"])
                policies = [
                    (int(i), g[0]["epoch"], g[0]["threshold"])
                    for i, g in state["selection"].items()
                ]
            if count + 1 + len(policies) <= len(rows):
                count += 1 + len(policies)
                continue
            demand(f, net, cfg.trial.model_copy(update={"seed": seed}))
            trips = digest(f / "trips.xml")
            for i, e, t in [(0, 0, 0)] + policies:
                count += 1
                name = policy if i else "Actuated"
                if count <= len(rows):
                    r = rows[count - 1]
                    if (r["trips"], r["repeat"], r["epoch"], r["threshold"]) != (
                        trips,
                        i,
                        e,
                        t,
                    ):
                        raise ValueError("Incompatible resume")
                    if not i:
                        base = r
                    continue
                notify(
                    count - 1,
                    cfg.total(),
                    f"{stage.title()} · {name} · {seed}" + (f" · rep {i}" if i else ""),
                    rows,
                )
                train = stage == "train"
                if i:
                    a = agents[i] if train else model(0, snap[f"{i}-{e}"])
                    ctl = controller(
                        top, cfg.weight, a, t, state["trace"] if train else None
                    )
                else:
                    ctl = Shadow(top, cfg.weight) if train else None
                r = episode(f, seed, name, controller=ctl)
                r.pop("heat")
                r.pop("queue")
                if i:
                    r.update(ctl.finish())
                    if train:
                        state.pop("trace")
                        models[str(i)] = a.dump()
                        if e in epochs:
                            snap[f"{i}-{e}"] = a.dump()
                else:
                    if train:
                        state["trace"] = ctl.trace
                    r.update(
                        {
                            k: None
                            for k in [
                                "extend",
                                "shorten",
                                "hold",
                                "added",
                                "removed",
                                "blocked",
                                "p_hold",
                                "p_extend",
                                "p_shorten",
                                "entropy",
                                "beta",
                                "loss",
                            ]
                        }
                    )
                    base = r
                score = (
                    r["burden"]
                    - base["burden"]
                    + cfg.weight * (r["kg"] - base["kg"])
                    + 0.5 * (base["arrived"] - r["arrived"])
                )
                r.update(
                    stage=stage,
                    repeat=i,
                    epoch=e,
                    threshold=t,
                    trips=trips,
                    score=score,
                    delta=r["wait"] - base["wait"],
                )
                rows.append(r)
                lab.write(ck, state)
        paired, stats = summarize(rows, policy)
        lab.write(
            out / "model.json",
            dict(
                version=version,
                key=key,
                selected={
                    i: dict(config=g[0], agent=snap[i + "-" + str(g[0]["epoch"])])
                    for i, g in state["selection"].items()
                },
            ),
        )
        return dict(
            records=rows,
            paired=paired,
            stats=stats,
            selection=state["selection"],
            lights=lights,
            links=len(net.getEdges()),
        )
