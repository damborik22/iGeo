"""Compares ios/web/gc.js with the Python server on real recorded pages.

The recordings are pycaching's own test cassettes; they are downloaded from
PyPI into a temp dir, never stored in this repo.
Run: python3 ios/tests/parity.py   (needs web/requirements.txt, node + playwright)
"""
import base64, glob, gzip, json, os, subprocess, sys, tarfile, tempfile, zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "web"))
import bs4  # noqa: E402
import pycaching  # noqa: E402
from pycaching import errors  # noqa: E402
from server import gcbridge as gb  # noqa: E402

tmp = tempfile.mkdtemp()
subprocess.run([sys.executable, "-m", "pip", "download", "-q", "--no-deps", "--no-binary", ":all:",
                "-d", tmp, "pycaching==4.5.0"], check=True)
with tarfile.open(glob.glob(tmp + "/*.tar.gz")[0]) as t:
    t.extractall(tmp, filter="data")


def body_of(resp):
    b = resp["body"]
    raw = base64.b64decode(b["base64_string"]) if "base64_string" in b else b["string"].encode()
    enc = "".join(resp["headers"].get("Content-Encoding", []) or resp["headers"].get("content-encoding", []))
    for f in ((gzip.decompress,) if "gzip" in enc else ()) + ((zlib.decompress,) if "deflate" in enc else ()):
        try:
            raw = f(raw)
        except Exception:
            pass
    return raw.decode("utf-8", "replace")


cases, seen = [], set()
for f in sorted(glob.glob(tmp + "/pycaching-*/test/cassettes/*.json")):
    for i in json.load(open(f))["http_interactions"]:
        uri, r = i["request"]["uri"], i["response"]
        if r["status"]["code"] != 200:
            continue
        kind = ("detail" if "geocaching.com/geocache/GC" in uri else "search" if "search/v2" in uri
                else "logbook" if "geocache.logbook" in uri else None)
        body = body_of(r) if kind else ""
        if kind and body not in seen:
            seen.add(body)
            cases.append({"kind": kind, "file": os.path.basename(f), "body": body})


def expected(c):
    if c["kind"] == "search":
        return [gb._record_summary(r) for r in json.loads(c["body"])["results"]]
    if c["kind"] == "logbook":
        return [gb._raw_log_dict(r) for r in json.loads(c["body"])["data"]]
    g = pycaching.Geocaching()
    g._request = lambda *a, **k: bs4.BeautifulSoup(c["body"], "html.parser")
    cache = g.get_cache("GC1")
    try:
        cache.load()
    except errors.PMOnlyException:
        return {"error": "premium_only"}
    d = gb._detail_dict(cache)
    d["token"] = cache._logbook_token
    return d


for c in cases:
    c["expected"] = expected(c)
Path(tmp, "cases.json").write_text(json.dumps(cases, default=str))
if os.environ.get("CASES_OUT"):
    Path(os.environ["CASES_OUT"]).write_text(json.dumps(cases, default=str))
sys.exit(subprocess.run(["node", str(Path(__file__).with_name("parity.js")), tmp + "/cases.json"]).returncode)
