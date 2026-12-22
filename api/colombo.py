"""One fixed Overpass study area. Never accept client-supplied query URLs."""
import json
import ssl
import socket
from http.client import HTTPException as ProtocolError
from urllib.error import HTTPError, URLError
import time
from pathlib import Path
from threading import Lock
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/colombo")
cache = Path(".neurocity/colombo-v1.json")
lock = Lock()
last_request = None
limit = 32 * 1024 * 1024
query = """[out:json][timeout:65][bbox:6.913,79.832,6.947,79.869];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|.*_link)$"];
  way["building"]["building"!="no"];
  way["natural"~"^(coastline|water)$"];
  relation["natural"="water"]["type"="multipolygon"];
  way["leisure"="park"];
  node["highway"="traffic_signals"];
);
out body geom;"""


def validate(raw):
    if len(raw) > limit:
        raise ValueError("Response too large")
    data = json.loads(raw)
    if not isinstance(data, dict) or data.get("remark"):
        raise ValueError("Incomplete response")
    ways = [w for w in data.get("elements", []) if w.get("type") == "way"
            and len(w.get("geometry", [])) > 1]
    for tag in ("building", "highway"):
        if not any(tag in w.get("tags", {}) and any(
            p and 6.913 <= p["lat"] <= 6.947 and 79.832 <= p["lon"] <= 79.869
            for p in w["geometry"]) for w in ways):
            raise ValueError("Missing Colombo features")
    return data


@router.get("/query")
def template():
    return {"query": query}


@router.get("/map")
def stored():
    if not cache.exists():
        raise HTTPException(404, "Download Colombo first.")
    try:
        return validate(cache.read_bytes())
    except (OSError, ValueError, AttributeError, KeyError, TypeError):
        raise HTTPException(422, "Invalid map cache. Refresh or import a new file.")


servers = ("overpass-api.de", "overpass.private.coffee")


def fetch_map(host):
    request = Request(
        f"https://{host}/api/interpreter",
        data=urlencode({"data": query}).encode(),
        headers={"User-Agent": "NeuroCity/0.3 (github.com/DulithThenuka/NeuroCity)"}
    )
    with urlopen(request, timeout=80) as response:
        raw = response.read(limit + 1)
    return validate(raw), raw


def explain(exc):
    if isinstance(exc, HTTPError):
        return f"HTTP {exc.code}"
    if isinstance(exc, URLError):
        exc = exc.reason
    if isinstance(exc, ssl.SSLCertVerificationError):
        return "TLS certificate verification failed"
    if isinstance(exc, socket.gaierror):
        return "DNS lookup failed"
    if isinstance(exc, TimeoutError):
        return "request timed out"
    if isinstance(exc, json.JSONDecodeError):
        return "invalid JSON response"
    if isinstance(exc, ValueError) and str(exc) in {
        "Response too large", "Incomplete response", "Missing Colombo features"
    }:
        return str(exc)
    return type(exc).__name__


@router.post("/map")
def download():
    global last_request
    if not lock.acquire(False):
        raise HTTPException(409, "Another map download is in progress.")
    try:
        now = time.monotonic()
        if last_request is not None and now - last_request < 90:
            wait = int(90 - (now - last_request)) + 1
            raise HTTPException(429, f"Retry in {wait} seconds or use the browser download.")
        last_request = now
        failures = []
        for host in servers:
            try:
                data, raw = fetch_map(host)
                break
            except (OSError, ProtocolError, ValueError, AttributeError, KeyError, TypeError) as exc:
                failures.append(f"{host} — {explain(exc)}")
        else:
            raise HTTPException(502, ". ".join(failures) + ". Try the smaller browser download.")
        try:
            cache.parent.mkdir(parents=True, exist_ok=True)
            tmp = cache.with_suffix(".tmp")
            tmp.write_bytes(raw)
            tmp.replace(cache)
        except OSError as exc:
            raise HTTPException(500, f"Map received but writing .neurocity failed ({type(exc).__name__}).") from exc
        return data
    finally:
        lock.release()
