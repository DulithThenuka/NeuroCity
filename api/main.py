from .timing_api import router as timing_router
from .residual_api import router as residual_router
from .recovery_api import router as recovery_router
from .hybrid_api import router as hybrid_router
from .optimization_api import router as optimization_router
from .lab import router as lab_router
from .engine import router as engine_router
from .colombo import router as colombo_router
import json
import os
import sqlite3
from pathlib import Path
from threading import BoundedSemaphore

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.gzip import GZipMiddleware
from .model import Scenario, compare, predict

app = FastAPI(title="NeuroCity", version="0.5.4.1")
app.include_router(colombo_router)
app.include_router(engine_router)
app.include_router(optimization_router)
app.include_router(hybrid_router)
app.include_router(recovery_router)
app.include_router(residual_router)
app.include_router(timing_router)
app.include_router(lab_router)
app.add_middleware(GZipMiddleware, minimum_size=2048)
slots = BoundedSemaphore(2)


def history(record=None):
    url = os.getenv("DATABASE_URL")
    if url:
        import psycopg

        db = psycopg.connect(url, connect_timeout=5)
    else:
        db = sqlite3.connect("runs.sqlite3")
    try:
        with db:
            db.execute("CREATE TABLE IF NOT EXISTS experiments (data TEXT NOT NULL)")
            if record:
                db.execute(
                    "INSERT INTO experiments VALUES (" + ("%s" if url else "?") + ")",
                    (json.dumps(record),),
                )
            return [
                json.loads(row[0])
                for row in db.execute(
                    "SELECT data FROM experiments ORDER BY data DESC LIMIT 30"
                )
            ]
    finally:
        db.close()


@app.get("/api/history")
def recent():
    return history()


@app.post("/api/forecast")
def forecast(s: Scenario):
    return predict(s)


@app.post("/api/run")
def simulate(s: Scenario):
    from datetime import datetime, timezone

    if not slots.acquire(blocking=False):
        raise HTTPException(429, "Busy. Retry shortly.")
    try:
        result = compare(s)
        history(
            dict(
                time=datetime.now(timezone.utc).isoformat(),
                scenario=s.model_dump(),
                vehicles=result["vehicles"],
                **{
                    k: {m: result[k][m] for m in ("wait", "completed")}
                    for k in ("fixed", "adaptive", "learned")
                }
            )
        )
        return result
    finally:
        slots.release()


dist = Path(__file__).resolve().parents[1] / "web" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True))
