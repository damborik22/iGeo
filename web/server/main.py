"""FastAPI app: JSON API wrapping pycaching + static hosting for the PWA.

Run (development):   GC_FAKE=1 uvicorn server.main:app --reload
Run (Raspberry Pi):  uvicorn server.main:app --host 127.0.0.1 --port 8747
                     (exposed via `tailscale serve`, see web/README.md)
"""

import logging
import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

WEB_DIR = Path(__file__).resolve().parent.parent
load_dotenv(WEB_DIR / ".env")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("main")

DATA_DIR = Path(os.environ.get("DATA_DIR", WEB_DIR / "data"))
FAKE = os.environ.get("GC_FAKE", "") not in ("", "0", "false")

from .gcbridge import GCBridge, GCError  # noqa: E402
from .fakegc import FakeBridge  # noqa: E402

if FAKE:
    log.warning("GC_FAKE is set - serving generated data, no geocaching.com traffic")
    bridge = FakeBridge(log_path=str(DATA_DIR / "fake_logs.jsonl"))
else:
    bridge = GCBridge(
        username=os.environ.get("GC_USERNAME", ""),
        password=os.environ.get("GC_PASSWORD", ""),
        cookie_path=str(DATA_DIR / "cookies.pkl"),
    )

app = FastAPI(title="cgeo-web", docs_url=None, redoc_url=None)


def _run(fn):
    try:
        return fn()
    except GCError as e:
        detail = {"code": e.code, "message": e.message}
        if e.retry_after:
            detail["retryAfter"] = e.retry_after
        raise HTTPException(status_code=e.status, detail=detail)


@app.get("/api/config")
def config():
    return {
        "mapyApiKey": os.environ.get("MAPY_API_KEY", ""),
        "fake": FAKE,
    }


@app.get("/api/status")
def status():
    return _run(bridge.status)


@app.get("/api/caches")
def caches(
    ne_lat: float = Query(..., ge=-90, le=90),
    ne_lon: float = Query(..., ge=-180, le=180),
    sw_lat: float = Query(..., ge=-90, le=90),
    sw_lon: float = Query(..., ge=-180, le=180),
    limit: int = Query(200, ge=1, le=500),
):
    if sw_lat >= ne_lat or sw_lon >= ne_lon:
        raise HTTPException(400, detail={"code": "bad_bbox", "message": "sw corner must be south-west of ne"})
    # Refuse country-sized boxes: they burn gc.com quota and the map would drown.
    if (ne_lat - sw_lat) > 1.0 or (ne_lon - sw_lon) > 2.0:
        raise HTTPException(400, detail={"code": "bbox_too_large", "message": "zoom in to search"})
    return _run(lambda: bridge.search(ne_lat, ne_lon, sw_lat, sw_lon, limit))


@app.get("/api/cache/{wp}")
def cache_detail(wp: str):
    if not wp or len(wp) > 16 or not wp.upper().startswith("GC"):
        raise HTTPException(400, detail={"code": "bad_wp", "message": "expected a GC code"})
    return _run(lambda: bridge.cache_detail(wp))


@app.get("/api/cache/{wp}/logs")
def cache_logs(wp: str, limit: int = Query(10, ge=1, le=40)):
    if not wp or len(wp) > 16 or not wp.upper().startswith("GC"):
        raise HTTPException(400, detail={"code": "bad_wp", "message": "expected a GC code"})
    return _run(lambda: bridge.logbook(wp, limit))


class LogRequest(BaseModel):
    wp: str
    type: str
    text: str
    date: Optional[str] = None  # YYYY-MM-DD, defaults to today


@app.post("/api/log")
def post_log(req: LogRequest):
    return _run(lambda: bridge.post_log(req.wp, req.type, req.text, req.date))


app.mount("/", StaticFiles(directory=WEB_DIR / "static", html=True), name="static")
