"""FastAPI app: JSON API wrapping pycaching + static hosting for the PWA.

Run (development):   GC_FAKE=1 uvicorn server.main:app --reload
Run (Raspberry Pi):  uvicorn server.main:app --host 127.0.0.1 --port 8747
                     (exposed via `tailscale serve`, see web/README.md)
"""

import hashlib
import json
import logging
import os
import threading
import time
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

WEB_DIR = Path(__file__).resolve().parent.parent
load_dotenv(WEB_DIR / ".env")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("main")

DATA_DIR = Path(os.environ.get("DATA_DIR", WEB_DIR / "data"))
FAKE = os.environ.get("GC_FAKE", "") not in ("", "0", "false")
SERVER_VERSION = "0.1.13"

from .gcbridge import GCBridge, GCError  # noqa: E402
from .fakegc import FakeBridge  # noqa: E402
from . import offline_map  # noqa: E402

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
app.add_middleware(GZipMiddleware, minimum_size=1000)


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
        "serverVersion": SERVER_VERSION,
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


# Server-side cache of full cache details: reopening a cache within the TTL
# costs no geocaching.com request. ?fresh=1 bypasses it.
DETAIL_TTL = 6 * 3600
_detail_cache = {}
_detail_lock = threading.Lock()


@app.get("/api/cache/{wp}")
def cache_detail(wp: str, fresh: bool = False):
    if not wp or len(wp) > 16 or not wp.upper().startswith("GC"):
        raise HTTPException(400, detail={"code": "bad_wp", "message": "expected a GC code"})
    key = wp.upper()
    now = time.time()
    if not fresh:
        with _detail_lock:
            hit = _detail_cache.get(key)
        if hit and now - hit[0] < DETAIL_TTL:
            return hit[1]
    detail = _run(lambda: bridge.cache_detail(wp))
    with _detail_lock:
        _detail_cache[key] = (now, detail)
        if len(_detail_cache) > 2000:  # drop the oldest
            for k, _ in sorted(_detail_cache.items(), key=lambda kv: kv[1][0])[:500]:
                _detail_cache.pop(k, None)
    return detail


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


class _PostedLogStore:
    """Idempotency guard: identical logs (wp+type+text+date) posted again
    within the window are acknowledged without re-posting to geocaching.com.
    Protects against duplicate submissions piling up in the client queue."""

    WINDOW = 30 * 24 * 3600

    def __init__(self, path: Path):
        self._path = path
        self._lock = threading.Lock()
        try:
            self._seen = json.loads(path.read_text())
        except (OSError, ValueError):
            self._seen = {}

    @staticmethod
    def key(req: LogRequest) -> str:
        raw = f"{req.wp.upper()}|{req.type}|{req.text.strip()}|{req.date or ''}"
        return hashlib.sha256(raw.encode()).hexdigest()

    def seen(self, key: str) -> bool:
        now = time.time()
        with self._lock:
            self._seen = {k: t for k, t in self._seen.items() if now - t < self.WINDOW}
            return key in self._seen

    def record(self, key: str):
        with self._lock:
            self._seen[key] = time.time()
            try:
                self._path.parent.mkdir(parents=True, exist_ok=True)
                self._path.write_text(json.dumps(self._seen))
            except OSError as e:
                log.warning("Could not persist posted-log store: %s", e)


posted_logs = _PostedLogStore(DATA_DIR / "posted_logs.json")


@app.post("/api/log")
def post_log(req: LogRequest):
    key = posted_logs.key(req)
    if posted_logs.seen(key):
        log.info("Duplicate log for %s suppressed (idempotency window)", req.wp)
        return {"ok": True, "wp": req.wp.upper(), "type": req.type, "deduped": True}
    result = _run(lambda: bridge.post_log(req.wp, req.type, req.text, req.date))
    posted_logs.record(key)
    with _detail_lock:
        _detail_cache.pop(req.wp.upper(), None)
    return result


class LogEdit(BaseModel):
    ref: str            # GL code of the log
    wp: str
    type: str
    text: str
    date: Optional[str] = None


@app.post("/api/log/edit")
def edit_log(req: LogEdit):
    result = _run(lambda: bridge.edit_log(req.ref, req.wp, req.type, req.text, req.date))
    with _detail_lock:
        _detail_cache.pop(req.wp.upper(), None)
    return result


@app.get("/api/cache/{wp}/mylogs")
def my_cache_logs(wp: str):
    if not wp or len(wp) > 16 or not wp.upper().startswith("GC"):
        raise HTTPException(400, detail={"code": "bad_wp", "message": "expected a GC code"})
    return _run(lambda: bridge.my_cache_logs(wp))


# ---- offline OSM map of Czechia (PMTiles) ----

@app.get("/api/offline")
def offline_status():
    return offline_map.status(DATA_DIR)


@app.post("/api/offline/build")
def offline_build():
    return offline_map.start_build(DATA_DIR)


@app.get("/offline/cz.pmtiles")
def offline_file():
    f = DATA_DIR / offline_map.FILE_NAME
    if not f.exists():
        raise HTTPException(404, detail={"code": "no_offline_map", "message": "offline map not prepared"})
    # FileResponse serves HTTP Range requests, which PMTiles readers rely on
    return FileResponse(f, media_type="application/octet-stream",
                        headers={"Cache-Control": "no-store"})


@app.middleware("http")
async def no_stale_app_files(request, call_next):
    # App files must be revalidated on every load: without this header Safari
    # may reuse old copies, and the service worker then installs stale code.
    # (ETag keeps revalidation cheap: unchanged files answer 304.)
    response = await call_next(request)
    if not request.url.path.startswith(("/api/", "/offline/")):
        response.headers["Cache-Control"] = "no-cache"
    return response


app.mount("/", StaticFiles(directory=WEB_DIR / "static", html=True), name="static")
