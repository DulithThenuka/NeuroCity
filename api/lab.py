"""Local, single-worker research queue. Artifacts are plain JSON and CSV."""

from datetime import datetime, timezone
import time
import csv, io, json, threading, uuid, zipfile
from pathlib import Path
from typing import Annotated
from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field
from .engine import Trial
from .study import run

router = APIRouter(prefix="/api/studies")
root = Path(".neurocity/studies")
gate = threading.Lock()
active = None
Id = Annotated[str, Field(pattern=r"^[a-f0-9]{32}$")]


class Plan(BaseModel):
    trial: Trial
    train: int = Field(3, ge=1, le=80)
    test: int = Field(3, ge=1, le=60)
    first: int = Field(101, ge=0, le=99999)
    weight: float = Field(1, ge=0, le=5)
    parent: Id | None = None


def write(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, allow_nan=False), encoding="utf8")
    for attempt in range(6):
        try:
            tmp.replace(path)
            return
        except PermissionError:
            if attempt == 5:
                raise
            time.sleep(0.05 * (attempt + 1))


def read(path):
    if not path.is_file():
        raise HTTPException(404, "Study file unavailable.")
    return json.loads(path.read_text(encoding="utf8"))


def worker(folder, spec, model):
    global active

    def progress(i, n, label, history):
        if (folder / "cancel").exists():
            raise InterruptedError("Stopped between simulation runs.")
        write(
            folder / "status.json",
            dict(state="running", done=i, total=n, label=label, history=history),
        )

    try:
        result = run(spec, folder, progress, model)
        if (folder / "cancel").exists():
            raise InterruptedError("Stopped.")
        write(folder / "result.json", result)
    except Exception as e:
        write(
            folder / "status.json",
            dict(
                state="stopped" if isinstance(e, InterruptedError) else "failed",
                label=str(e)[:420] or type(e).__name__,
            ),
        )
    finally:
        active = None
        gate.release()


@router.post("", status_code=202)
def submit(plan: Plan):
    global active
    model = None
    if plan.parent:
        base = root / plan.parent
        if not (base / "result.json").exists():
            raise HTTPException(404, "Choose a completed model.")
        model = read(base / "model.json")
        plan.trial = Trial.model_validate(read(base / "spec.json")["trial"])
        plan.weight = model["weight"]
    seeds = (
        model["train"]
        if model
        else list(range(plan.trial.seed, plan.trial.seed + plan.train))
    )
    if (
        max(seeds) > 99999
        or plan.first + plan.test > 100000
        or set(seeds) & set(range(plan.first, plan.first + plan.test))
    ):
        raise HTTPException(
            422, "Keep training and test seeds distinct and within 0–99999."
        )
    if not gate.acquire(False):
        raise HTTPException(409, "A study is running. Open it in history.")
    try:
        active = uuid.uuid4().hex
        folder = root / active
        folder.mkdir(parents=True)
        spec = plan.model_dump()
        write(folder / "spec.json", spec)
        write(
            folder / "status.json",
            dict(
                state="running",
                label="Converting OSM roads",
                done=0,
                total=4 * plan.test + (0 if model else 2 * plan.train),
                history=[],
            ),
        )
        threading.Thread(target=worker, args=(folder, spec, model), daemon=True).start()
        return {"id": folder.name}
    except Exception:
        active = None
        gate.release()
        raise


def status(folder):
    if (folder / "result.json").exists():
        return {"state": "complete"}
    item = read(folder / "status.json")
    if item["state"] == "running" and folder.name != active:
        return dict(state="stopped", label="Server restarted. Submit a new study.")
    return item


@router.get("")
def listing():
    files = sorted(
        root.glob("*/spec.json"), key=lambda p: p.stat().st_mtime, reverse=True
    )
    return [
        dict(
            id=f.parent.name,
            created=datetime.fromtimestamp(f.stat().st_mtime, timezone.utc).isoformat(),
            state=status(f.parent)["state"],
        )
        for f in files
        if (f.parent / "status.json").exists() or (f.parent / "result.json").exists()
    ]


@router.get("/{key}")
def detail(key: Id):
    folder = root / key
    st = status(folder)
    spec = read(folder / "spec.json")
    if st["state"] == "complete":
        st.update(read(folder / "result.json"))
    return dict(id=key, spec=spec, **st)


@router.post("/{key}/stop")
def stop(key: Id):
    if key != active:
        raise HTTPException(409, "No active study with this ID.")
    (root / key / "cancel").touch()
    return {"stopping": True}


def csvtext(rows):
    buf = io.StringIO()
    if rows:
        writer = csv.DictWriter(buf, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    return buf.getvalue()


@router.get("/{key}/dataset")
def dataset(key: Id):
    folder = root / key
    result = read(folder / "result.json")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for f in ["result.json", "spec.json", "model.json"]:
            z.write(folder / f, f)
        z.writestr(
            "SOURCE.txt",
            "Colombo simulation · NeuroCity 0.5.0 · SUMO 1.24.0 · Map data © OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright",
        )
        z.writestr("training.csv", csvtext(result["history"]))
        z.writestr(
            "evaluation.csv",
            csvtext(
                [
                    {
                        k: v
                        for k, v in r.items()
                        if k not in ("queue", "heat", "forecast")
                    }
                    for r in result["rows"]
                ]
            ),
        )
        z.writestr(
            "paired.csv",
            csvtext([{**s, "ci": json.dumps(s["ci"])} for s in result["stats"]]),
        )
        z.writestr(
            "forecast.csv",
            csvtext(
                [
                    dict(
                        seed=r["seed"],
                        policy=r["policy"],
                        second=t,
                        predicted=p,
                        observed=y,
                        persistence=b,
                    )
                    for r in result["rows"]
                    for t, p, y, b in r["forecast"]
                ]
            ),
        )
    return Response(
        buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename=study-{key[:8]}.zip"},
    )
