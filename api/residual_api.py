"""Single-worker residual API. Checkpoints stay on disk, never in poll responses."""

import io, threading, uuid, zipfile
from pathlib import Path
from fastapi import APIRouter, HTTPException, Response
from . import lab
from .residual import Config, run

router = APIRouter(prefix="/api/residual")
root = Path(".neurocity/residual")
active = None


def status(folder):
    if (folder / "result.json").exists():
        return {"state": "complete"}
    info = lab.read(folder / "status.json")
    if info["state"] == "running" and active != folder.name:
        info.update(state="paused", label="Interrupted. Resume from last checkpoint.")
    return info


def worker(folder, cfg):
    global active
    info = dict(state="running", done=0, total=cfg.total(), records=[])

    def update(done, total, label, records):
        info.update(
            done=done,
            total=total,
            label=label,
            records=[
                {k: v for k, v in r.items() if k not in ("queue", "trips", "sites")}
                for r in records
            ],
        )
        if (folder / "pause").exists():
            raise InterruptedError("Paused at episode boundary.")
        lab.write(folder / "status.json", info)

    try:
        result = run(cfg, folder, update)
        lab.write(folder / "result.json", result)
        lab.write(
            folder / "status.json",
            dict(
                state="complete", done=cfg.total(), total=cfg.total(), label="Complete"
            ),
        )
    except Exception as e:
        info.update(
            state="paused" if isinstance(e, InterruptedError) else "failed",
            label=str(e)[:480] or type(e).__name__,
        )
        lab.write(folder / "status.json", info)
    finally:
        active = None
        lab.gate.release()


def launch(folder, cfg, new):
    global active
    if not lab.gate.acquire(False):
        raise HTTPException(409, "A study is already running.")
    try:
        if new:
            folder.mkdir(parents=True)
            lab.write(folder / "spec.json", cfg.model_dump())
        if (folder / "result.json").exists():
            raise HTTPException(409, "Study already complete.")
        (folder / "pause").unlink(missing_ok=True)
        chk = folder / "checkpoint.json"
        done = len(lab.read(chk)["records"]) if chk.exists() else 0
        active = folder.name
        lab.write(
            folder / "status.json",
            dict(
                state="running",
                done=done,
                total=cfg.total(),
                label="Building SUMO network",
                records=[],
            ),
        )
        threading.Thread(target=worker, args=(folder, cfg), daemon=True).start()
        return {"id": folder.name}
    except Exception:
        active = None
        lab.gate.release()
        raise


@router.post("", status_code=202)
def start(cfg: Config):
    return launch(root / uuid.uuid4().hex, cfg, True)


@router.get("")
def listing():
    return [
        dict(id=p.parent.name, state=status(p.parent)["state"])
        for p in sorted(
            root.glob("*/status.json"), key=lambda p: p.stat().st_mtime, reverse=True
        )
    ]


@router.get("/{key}")
def detail(key: lab.Id):
    folder = root / key
    info = status(folder)
    cfg = lab.read(folder / "spec.json")
    trial = cfg.pop("trial")
    if info["state"] == "complete":
        info.update(lab.read(folder / "result.json"))
    return dict(**info, id=key, config=cfg, peak=trial["peak"], event=trial["event"])


@router.post("/{key}/resume", status_code=202)
def resume(key: lab.Id):
    folder = root / key
    return launch(folder, Config.model_validate(lab.read(folder / "spec.json")), False)


@router.post("/{key}/pause")
def pause(key: lab.Id):
    if active != key:
        raise HTTPException(409, "Study is not active.")
    (root / key / "pause").touch()
    return {"pausing": True}


@router.get("/{key}/export")
def export(key: lab.Id):
    folder = root / key
    result = lab.read(folder / "result.json")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name in ["spec", "status", "selection", "result", "model"]:
            z.write(folder / (name + ".json"), name + ".json")
        z.writestr("signals.csv", lab.csvtext([
            dict(stage=r["stage"], seed=r["seed"], repeat=r["repeat"], epoch=r["epoch"],
                 margin=r["threshold"], signal=k, decisions=v[0], hold=v[1], extend=v[2],
                 shorten=v[3], can_extend=v[4], can_shorten=v[5])
            for r in result["records"] for k, v in r.get("sites", {}).items()
        ]))
        records = result["records"]
        keys = dict.fromkeys(k for row in records for k in row if k != "sites")
        z.writestr("episodes.csv", lab.csvtext([
            {k: row.get(k) for k in keys} for row in records
        ]))
        z.writestr("paired.csv", lab.csvtext(result["stats"]))
        z.writestr("seed-means.csv", lab.csvtext(result["paired"]))
        z.writestr(
            "SOURCE.txt",
            "NeuroCity 0.5.4 · SUMO 1.24.0 · simulated demand · © OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright",
        )
    return Response(
        buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename=residual-{key[:8]}.zip"},
    )
