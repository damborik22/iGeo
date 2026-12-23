"""Builds an offline vector map of Czechia (OpenStreetMap data, Protomaps
basemap schema) as a single PMTiles file on the machine running the server.

How: download the official `pmtiles` CLI (protomaps/go-pmtiles) for this OS,
find the newest daily planet build on build.protomaps.com, and run
`pmtiles extract` with the Czech bounding box. The CLI fetches only the byte
ranges it needs, so the download is roughly the size of the result.

Run standalone (also used by CI):  python -m server.offline_map [out_dir]
Add --release to also prepare the files the iPhone app downloads
(.github/workflows/offline-map.yml publishes them).
"""

import datetime
import hashlib
import io
import json
import logging
import os
import platform
import stat
import subprocess
import sys
import tarfile
import threading
import time
import urllib.request
import zipfile
from pathlib import Path

log = logging.getLogger("offline_map")

CZ_BBOX = "12.09,48.55,18.87,51.06"
MAX_ZOOM = int(os.environ.get("OFFLINE_MAX_ZOOM", "13"))   # 13 ≈ 470 MB, 14 ≈ 880 MB
FILE_NAME = "cz.pmtiles"
UA = {"User-Agent": "cgeo-web offline map builder"}

_state = {"state": "idle", "message": "", "started": None}
_lock = threading.Lock()


def _get(url, timeout=60):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _asset_matches(name):
    n = name.lower()
    sysname = platform.system().lower()          # windows / linux / darwin
    machine = platform.machine().lower()
    arm = machine in ("arm64", "aarch64")
    if sysname not in n:
        return False
    if arm:
        return "arm64" in n or "aarch64" in n
    return "x86_64" in n or "amd64" in n


def _release_assets():
    """[(name, url)] of the latest go-pmtiles release. Uses the GitHub API
    (with GITHUB_TOKEN if set); if that is rate-limited, falls back to the
    public releases page, which has no API limit."""
    headers = dict(UA)
    if os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {os.environ['GITHUB_TOKEN']}"
    try:
        if os.environ.get("PMTILES_NO_API"):          # test hook: force the fallback
            raise RuntimeError("API skipped")
        req = urllib.request.Request(
            "https://api.github.com/repos/protomaps/go-pmtiles/releases/latest", headers=headers)
        with urllib.request.urlopen(req, timeout=60) as r:
            rel = json.loads(r.read())
        return [(a["name"], a["browser_download_url"]) for a in rel.get("assets", [])]
    except Exception as e:  # noqa: BLE001
        log.warning("GitHub API unavailable (%s), using the releases page", e)
    req = urllib.request.Request("https://github.com/protomaps/go-pmtiles/releases/latest", headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        tag = r.geturl().rstrip("/").rsplit("/", 1)[-1]          # e.g. v1.31.2
    ver = tag.lstrip("v")
    base = f"https://github.com/protomaps/go-pmtiles/releases/download/{tag}"
    names = []
    for osname in ("Windows", "Linux", "Darwin"):
        for arch in ("x86_64", "arm64"):
            for ext in (".zip", ".tar.gz"):
                for sep in ("_", "-"):
                    names.append(f"go-pmtiles{sep}{ver}_{osname}_{arch}{ext}")
    return [(n, f"{base}/{n}") for n in names]


def ensure_cli(bin_dir: Path) -> Path:
    exe = bin_dir / ("pmtiles.exe" if platform.system() == "Windows" else "pmtiles")
    if exe.exists():
        return exe
    bin_dir.mkdir(parents=True, exist_ok=True)
    candidates = [(n, u) for n, u in _release_assets()
                  if _asset_matches(n) and n.endswith((".zip", ".tar.gz"))]
    blob = name = None
    for n, u in candidates:               # releases-page names are guesses: try each
        try:
            blob = _get(u, timeout=300)
            name = n
            break
        except Exception:  # noqa: BLE001
            continue
    if blob is None:
        raise RuntimeError(f"No pmtiles CLI build for {platform.system()} {platform.machine()}")
    log.info("Downloaded %s", name)
    want = exe.name
    if name.endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(blob)) as z:
            member = next(m for m in z.namelist() if m.split("/")[-1] == want)
            exe.write_bytes(z.read(member))
    else:
        with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as t:
            member = next(m for m in t.getmembers() if m.name.split("/")[-1] == want)
            exe.write_bytes(t.extractfile(member).read())
    exe.chmod(exe.stat().st_mode | stat.S_IEXEC)
    return exe


def latest_planet_url() -> str:
    try:
        builds = json.loads(_get("https://build-metadata.protomaps.dev/builds.json"))
        keys = sorted(b["key"] for b in builds if str(b.get("key", "")).endswith(".pmtiles"))
        if keys:
            return f"https://build.protomaps.com/{keys[-1]}"
    except Exception as e:  # noqa: BLE001 - fall back to probing dates
        log.warning("builds.json unavailable (%s), probing recent dates", e)
    today = datetime.date.today()
    for back in range(0, 21):
        key = (today - datetime.timedelta(days=back)).strftime("%Y%m%d") + ".pmtiles"
        url = f"https://build.protomaps.com/{key}"
        try:
            req = urllib.request.Request(url, method="HEAD", headers=UA)
            with urllib.request.urlopen(req, timeout=20) as r:
                if r.status == 200:
                    return url
        except Exception:  # noqa: BLE001
            continue
    raise RuntimeError("Could not find a recent Protomaps planet build")


def build(out_dir: Path, on_progress=None) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    cli = ensure_cli(out_dir / "bin")
    src = latest_planet_url()
    tmp = out_dir / (FILE_NAME + ".tmp")
    final = out_dir / FILE_NAME
    if tmp.exists():
        tmp.unlink()
    cmd = [str(cli), "extract", src, str(tmp), f"--bbox={CZ_BBOX}", f"--maxzoom={MAX_ZOOM}"]
    log.info("Running: %s", " ".join(cmd))
    # Output goes to a log file, NOT a pipe: the tool prints a progress bar,
    # and an unread pipe fills up (4 KB on Windows) and deadlocks the build.
    log_path = out_dir / "offline_build.log"
    with open(log_path, "w", encoding="utf-8", errors="replace") as logf:
        proc = subprocess.Popen(cmd, stdout=logf, stderr=subprocess.STDOUT,
                                stdin=subprocess.DEVNULL)
        while proc.poll() is None:
            if on_progress and tmp.exists():
                on_progress(tmp.stat().st_size)
            time.sleep(2)
    output = log_path.read_text(encoding="utf-8", errors="replace")
    if proc.returncode != 0 or not tmp.exists():
        raise RuntimeError(f"pmtiles extract failed ({proc.returncode}): {output[-400:]}")
    os.replace(tmp, final)
    (out_dir / "cz.source.txt").write_text(src)
    return final


def release_files(out_dir: Path) -> dict:
    """Prepares out_dir/release for the iPhone app: the map under a name that
    changes with its content, and cz.json, which describes the current map."""
    src = out_dir / FILE_NAME
    digest = hashlib.sha256()
    with open(src, "rb") as f:
        header = f.read(127)
        f.seek(0)
        while block := f.read(1 << 20):
            digest.update(block)
    if header[:7] != b"PMTiles":
        raise RuntimeError("not a PMTiles file")
    note = out_dir / "cz.source.txt"                # …/20261223.pmtiles
    day = note.read_text().rsplit("/", 1)[-1][:8] if note.exists() else ""
    if not day.isdigit():
        day = datetime.date.today().strftime("%Y%m%d")
    version = f"{day}-{digest.hexdigest()[:8]}"
    info = {
        "version": version,
        "file": f"cz-{version}.pmtiles",
        "size": src.stat().st_size,
        "sha256": digest.hexdigest(),
        "maxZoom": header[101],
        "builtAt": f"{day[:4]}-{day[4:6]}-{day[6:]}",
    }
    release = out_dir / "release"
    release.mkdir(exist_ok=True)
    os.replace(src, release / info["file"])
    (release / "cz.json").write_text(json.dumps(info, indent=2) + "\n")
    return info


def status(out_dir: Path) -> dict:
    f = out_dir / FILE_NAME
    with _lock:
        st = dict(_state)
    st["ready"] = f.exists()
    if f.exists():
        s = f.stat()
        st["size"] = s.st_size
        st["version"] = int(s.st_mtime)
        st["builtAt"] = datetime.datetime.fromtimestamp(s.st_mtime).strftime("%Y-%m-%d")
    st["maxZoom"] = MAX_ZOOM
    return st


def start_build(out_dir: Path) -> dict:
    with _lock:
        if _state["state"] == "building":
            return dict(_state)
        _state.update(state="building", message="Starting…", started=time.time())

    def progress(n):
        with _lock:
            _state["message"] = f"{n / 1e6:.0f} MB downloaded"

    def run():
        try:
            build(out_dir, progress)
            with _lock:
                _state.update(state="idle", message="")
        except Exception as e:  # noqa: BLE001
            log.exception("Offline map build failed")
            with _lock:
                _state.update(state="error", message=str(e)[:300])

    threading.Thread(target=run, daemon=True).start()
    with _lock:
        return dict(_state)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    args = [a for a in sys.argv[1:] if a != "--release"]
    out = Path(args[0]) if args else Path("data")
    path = build(out, lambda n: print(f"  {n / 1e6:.0f} MB", flush=True))
    print(f"OK {path} {path.stat().st_size / 1e6:.1f} MB")
    if "--release" in sys.argv:
        print(json.dumps(release_files(out)))
