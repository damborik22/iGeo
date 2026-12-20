"""Bridge between the HTTP API and pycaching.

All geocaching.com traffic goes through one instance guarded by a lock, so
requests are serialized (polite to gc.com) and the requests.Session is never
shared across threads concurrently.
"""

import datetime
import json
import logging
import os
import pickle
import re
import threading
import time

import pycaching
from pycaching import errors
from pycaching.cache import Size as CacheSize
from pycaching.cache import Status as CacheStatus
from pycaching.cache import Type as CacheType
from pycaching.log import Type as LogType

log = logging.getLogger("gcbridge")

GC_BASE = "https://www.geocaching.com"

# The user's find count sits in the header JSON embedded in every logged-in
# gc.com page (same pattern c:geo greps, GCConstants.PATTERN_FINDCOUNT).
FIND_COUNT_RE = re.compile(r'"findCount":\s*([0-9]+)')

# Log types the UI is allowed to post. Everything else (reviewer/owner actions)
# is intentionally unreachable from this app.
ALLOWED_LOG_TYPES = {
    "found_it": LogType.found_it,
    "didnt_find_it": LogType.didnt_find_it,
    "note": LogType.note,
    "will_attend": LogType.will_attend,
    "attended": LogType.attended,
    "needs_maintenance": LogType.needs_maintenance,
}


class GCError(Exception):
    def __init__(self, status: int, code: str, message: str, retry_after: int = 0):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.retry_after = retry_after


def _rate_limit_error(e):
    wait = max(int(getattr(e, "rate_limit_reset", 0) or 0) + 5, 15)
    return GCError(429, "rate_limited",
                   f"geocaching.com rate limit - retry in ~{wait} s", retry_after=wait)


def _point_dict(point):
    if point is None:
        return None
    return {"lat": point.latitude, "lon": point.longitude}


def _enum_name(value):
    return getattr(value, "name", None) if value is not None else None


def _summary_dict(cache):
    """Serialize a cache coming from search_rect WITHOUT touching lazy
    properties: reading an unset property triggers a full page load per cache.
    Only fields set by Cache._from_api_record are read, via their private
    storage."""
    loc = getattr(cache, "_location", None)
    hidden = getattr(cache, "_hidden", None)
    return {
        "wp": getattr(cache, "_wp", None),
        "name": getattr(cache, "_name", None),
        "lat": loc.latitude if loc else None,
        "lon": loc.longitude if loc else None,
        "type": _enum_name(getattr(cache, "_type", None)),
        "size": _enum_name(getattr(cache, "_size", None)),
        "status": _enum_name(getattr(cache, "_status", None)),
        "difficulty": getattr(cache, "_difficulty", None),
        "terrain": getattr(cache, "_terrain", None),
        "author": getattr(cache, "_author", None),
        "hidden": str(hidden) if hidden else None,
        "favorites": getattr(cache, "_favorites", None),
        "pmOnly": getattr(cache, "_pm_only", None),
        "found": getattr(cache, "_found", None),
    }


def _detail_dict(cache):
    """Serialize a fully loaded cache. load() sets all of these; still read
    private storage so a parser hiccup on one field can't cascade into extra
    page loads."""
    d = _summary_dict(cache)
    waypoints = []
    for identifier, wpt in (getattr(cache, "_waypoints", None) or {}).items():
        waypoints.append(
            {
                "id": identifier,
                "type": getattr(wpt, "_type", None),
                "location": _point_dict(getattr(wpt, "_location", None)),
                "note": getattr(wpt, "_note", None),
            }
        )
    d.update(
        {
            "summaryHtml": getattr(cache, "_summary", None),
            "descriptionHtml": getattr(cache, "_description_html", None),
            "hint": getattr(cache, "_hint", None),
            "attributes": getattr(cache, "_attributes", None),
            "logCounts": {
                _enum_name(k) or str(k): v
                for k, v in (getattr(cache, "_log_counts", None) or {}).items()
            },
            "waypoints": waypoints,
            "url": f"https://www.geocaching.com/geocache/{getattr(cache, '_wp', '')}",
            "fetchedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
    )
    return d


def _html_to_text(html):
    """Log texts arrive as HTML; render them as readable plain text."""
    if not html or "<" not in html:
        return html
    try:
        from bs4 import BeautifulSoup
        soup = BeautifulSoup(html, "html.parser")
        for br in soup.find_all("br"):
            br.replace_with("\n")
        for p in soup.find_all("p"):
            p.append("\n")
        return re.sub(r"\n{3,}", "\n\n", soup.get_text()).strip()
    except Exception:
        return html


def _raw_log_dict(ld):
    """Serialize one raw logbook JSON record (incl. attached photos)."""
    log_type = None
    try:
        img_filename = (ld.get("LogTypeImage") or "").rsplit(".", 1)[0]
        log_type = LogType.from_filename(img_filename).name
    except Exception:
        pass
    date = ld.get("Visited")
    try:
        from pycaching.util import parse_date
        date = str(parse_date(date))
    except Exception:
        pass
    images = []
    for im in ld.get("Images") or []:
        fn = im.get("FileName") if isinstance(im, dict) else None
        if fn:
            images.append(f"https://img.geocaching.com/cache/log/large/{fn}")
    return {
        "type": log_type,
        "author": ld.get("UserName"),
        "date": date,
        "text": _html_to_text(ld.get("LogText")),
        "images": images,
    }


def _find_key(node, key):
    """Depth-first search for a key anywhere in a nested JSON structure."""
    if isinstance(node, dict):
        if key in node:
            return node[key]
        for v in node.values():
            found = _find_key(v, key)
            if found is not None:
                return found
    elif isinstance(node, list):
        for v in node:
            found = _find_key(v, key)
            if found is not None:
                return found
    return None


def _post_log_api(gc, wp, log_type, text, date):
    """Create a log (web.logs.createGeocacheLog, referenceCode = GC code)."""
    return _trpc_log(gc, "web.logs.createGeocacheLog", wp, wp, log_type, text, date)


def _edit_log_api(gc, log_code, wp, log_type, text, date):
    """Edit a log (web.logs.updateGeocacheLog, referenceCode = GL code),
    same body as creating - ported from c:geo GCLogAPI.editLog."""
    return _trpc_log(gc, "web.logs.updateGeocacheLog", log_code, wp, log_type, text, date)


_GC_ALPHABET = "0123456789ABCDEFGHJKMNPQRTVWXYZ"


def log_code_from_id(log_id):
    """Numeric LogID -> GL reference code (the standard geocaching.com
    reference-code scheme: hex below 0x10000, else base-31 with offset)."""
    n = int(log_id)
    if n < 0x10000:
        return "GL" + format(n, "X")
    n += 411120
    out = ""
    while n:
        n, r = divmod(n, 31)
        out = _GC_ALPHABET[r] + out
    return "GL" + out


def _trpc_log(gc, procedure, reference_code, wp, log_type, text, date):
    """Shared tRPC call (what the website and current c:geo use):
    GET /api/auth/csrf for a token, then POST a batch-wrapped JSON body
    with a CSRF-Token header."""
    session = gc._session
    csrf_res = session.get(
        f"{GC_BASE}/api/auth/csrf",
        headers={"Accept": "application/json", "Referer": f"{GC_BASE}/live/geocache/{wp}/log"},
        timeout=30,
    )
    if csrf_res.status_code == 429:
        raise errors.TooManyRequestsError(
            csrf_res.url, rate_limit_reset=int(csrf_res.headers.get("x-rate-limit-reset", "0")))
    csrf_res.raise_for_status()
    token = (csrf_res.json() or {}).get("csrfToken")
    if not token:
        raise GCError(502, "log_failed", "Could not obtain a CSRF token from geocaching.com")

    body = {
        "0": {
            "referenceCode": reference_code,
            "body": {
                "images": [],
                "logDate": f"{date.isoformat()}T12:00:00",
                "logText": text,
                "logType": int(log_type.value),
                "trackables": [],
                "geocacheReferenceCode": "",
                "usedFavoritePoint": False,
            },
        }
    }
    res = session.post(
        f"{GC_BASE}/api/live/v1/trpc/{procedure}",
        params={"batch": "1"},
        data=json.dumps(body),
        headers={
            "CSRF-Token": token,
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Origin": GC_BASE,
            "Referer": f"{GC_BASE}/live/geocache/{wp}/log",
        },
        timeout=30,
    )
    if res.status_code == 429:
        raise errors.TooManyRequestsError(
            res.url, rate_limit_reset=int(res.headers.get("x-rate-limit-reset", "0")))
    if res.status_code >= 400:
        raise GCError(502, "log_failed",
                      f"geocaching.com rejected the log (HTTP {res.status_code}): {res.text[:200]}")
    try:
        payload = res.json()
    except ValueError as e:
        raise GCError(502, "log_failed", "Unexpected non-JSON response when posting log") from e
    ref = _find_key(payload, "logReferenceCode")
    if not ref:
        # gc.com answers HTTP 200 with the real status inside the tRPC payload
        status = _find_key(payload, "statusCode")
        reason = str(_find_key(payload, "errorMessage") or _find_key(payload, "statusMessage") or "")
        low = reason.lower()
        if "duplicate" in low and "found" in low.replace(" ", ""):
            raise GCError(409, "already_found", "Cache already logged as found")
        if isinstance(status, int) and 400 <= status < 500:
            clean = reason.split(";")[-1].strip() if ";" in reason else reason
            raise GCError(422, "log_rejected", clean[:200] or "Log rejected by geocaching.com")
        raise GCError(502, "log_failed",
                      f"No logReferenceCode in response: {json.dumps(payload)[:200]}")
    return {"ok": True, "wp": wp, "log": ref, "via": "api"}


def _record_summary(record):
    """Serialize a raw search/v2 record. Found/DNF read the boolean VALUES so
    both wire variants (key-only-when-true and always-present-bool) work."""
    coord = record.get("userCoordinates") or record.get("postedCoordinates")

    def enum_name(enum, key):
        try:
            return enum.from_number(record[key]).name
        except Exception:
            return None

    try:
        status = CacheStatus(record.get("cacheStatus")).name
    except Exception:
        status = None

    hidden = (record.get("placedDate") or "").split("T")[0] or None
    return {
        "wp": record.get("code"),
        "name": record.get("name"),
        "lat": coord.get("latitude") if coord else None,
        "lon": coord.get("longitude") if coord else None,
        "type": enum_name(CacheType, "geocacheType"),
        "size": enum_name(CacheSize, "containerType"),
        "status": status,
        "difficulty": record.get("difficulty"),
        "terrain": record.get("terrain"),
        "author": (record.get("owner") or {}).get("username"),
        "hidden": hidden,
        "favorites": record.get("favoritePoints"),
        "pmOnly": record.get("premiumOnly"),
        "found": record.get("userFound") is True,
        "dnf": record.get("userDidNotFind") is True,
    }


class GCBridge:
    def __init__(self, username: str, password: str, cookie_path: str):
        if not username or not password:
            raise RuntimeError("GC_USERNAME and GC_PASSWORD must be set (see .env.example)")
        self._username = username
        self._password = password
        self._cookie_path = cookie_path
        self._lock = threading.Lock()
        self._gc = None
        self._find_count = None
        self._find_count_ts = 0.0
        self._logbook_tokens = {}  # wp -> token captured from the last detail load

    # -- session handling ---------------------------------------------------

    def _restore_cookies(self, gc) -> bool:
        try:
            with open(self._cookie_path, "rb") as f:
                gc._session.cookies.update(pickle.load(f))
        except (OSError, pickle.PickleError):
            return False
        try:
            user = gc.get_logged_user()
        except Exception:
            return False
        if user:
            gc._logged_in = True
            gc._logged_username = user
            log.info("Restored gc.com session for %s from cookies", user)
            return True
        return False

    def _save_cookies(self, gc):
        try:
            os.makedirs(os.path.dirname(self._cookie_path), exist_ok=True)
            with open(self._cookie_path, "wb") as f:
                pickle.dump(gc._session.cookies, f)
        except OSError as e:
            log.warning("Could not persist cookies: %s", e)

    def _ensure_login(self):
        """Must be called with the lock held."""
        if self._gc is not None:
            return
        gc = pycaching.Geocaching()
        if not self._restore_cookies(gc):
            log.info("Logging in to geocaching.com as %s", self._username)
            try:
                gc.login(self._username, self._password)
            except errors.LoginFailedException as e:
                raise GCError(401, "login_failed", f"geocaching.com login failed: {e}") from e
            self._save_cookies(gc)
        self._gc = gc

    def _reset_session(self):
        self._gc = None
        try:
            os.remove(self._cookie_path)
        except OSError:
            pass

    def _call(self, fn):
        """Run fn(gc) with login, retrying once after a re-login if the
        session has expired server-side."""
        with self._lock:
            self._ensure_login()
            try:
                return fn(self._gc)
            except (errors.NotLoggedInException, errors.LoginFailedException):
                log.info("Session expired, re-logging in")
                self._reset_session()
                self._ensure_login()
                return fn(self._gc)

    # -- API ----------------------------------------------------------------

    def _get_find_count(self, gc):
        if time.time() - self._find_count_ts < 600 and self._find_count is not None:
            return self._find_count
        try:
            res = gc._session.get(f"{GC_BASE}/account/dashboard", timeout=30)
            m = FIND_COUNT_RE.search(res.text)
            if m:
                self._find_count = int(m.group(1))
                self._find_count_ts = time.time()
        except Exception as e:  # noqa: BLE001 - find count is best-effort
            log.warning("Could not fetch find count: %s", e)
        return self._find_count

    def status(self):
        try:
            def run(gc):
                return {
                    "loggedIn": True,
                    "username": gc._logged_username or self._username,
                    "findCount": self._get_find_count(gc),
                    "fake": False,
                }
            return self._call(run)
        except GCError as e:
            return {"loggedIn": False, "username": self._username, "fake": False, "error": e.message}

    def search(self, ne_lat, ne_lon, sw_lat, sw_lon, limit=200):
        # Talks to api/proxy/web/search/v2 directly (same endpoint pycaching's
        # search_rect uses) so found/DNF flags can be read from the boolean
        # VALUES. pycaching 4.5 marks found by key presence, which flips every
        # cache to "found" if the server sends userFound: false explicitly.
        params_base = {
            # box is upper-left (N,W) then lower-right (S,E) per gc.com/c:geo
            "box": f"{ne_lat},{sw_lon},{sw_lat},{ne_lon}",
            "asc": "true",
            "sort": "datelastvisited",
            # 'hf' (hide found) deliberately absent: found caches ARE included
        }

        def run(gc):
            results = []
            rate_limited = False
            total = None
            offset = 0
            take = min(limit, 200)
            while offset < limit and (total is None or offset < total):
                params = dict(params_base, take=take, skip=offset)
                try:
                    resp = gc._request(gc._urls["api_search"], params=params, expect="json")
                except errors.TooManyRequestsError:
                    rate_limited = True
                    break
                for record in resp.get("results", []):
                    s = _record_summary(record)
                    if s["wp"] and s["lat"] is not None:
                        results.append(s)
                total = resp.get("total") or 0
                offset += take
            return {"caches": results, "rateLimited": rate_limited}

        return self._call(run)

    def cache_detail(self, wp):
        def run(gc):
            try:
                cache = gc.get_cache(wp.upper())
                cache.load()
            except errors.PMOnlyException as e:
                raise GCError(403, "premium_only", f"{wp} is premium-only") from e
            except errors.TooManyRequestsError as e:
                raise _rate_limit_error(e) from e
            except errors.LoadError as e:
                raise GCError(502, "load_failed", f"Could not load {wp}: {e}") from e
            try:
                self._logbook_tokens[wp.upper()] = cache._logbook_token
            except Exception:  # noqa: BLE001 - token is an optimisation only
                pass
            return _detail_dict(cache)

        return self._call(run)

    def logbook(self, wp, limit=10):
        def run(gc):
            try:
                cache = gc.get_cache(wp.upper())
                # Reuse the token from the detail load: without it pycaching
                # re-downloads the whole cache page just to read the token.
                token = self._logbook_tokens.get(wp.upper())
                page = None
                if token:
                    cache._logbook_token = token
                    try:
                        page = cache._logbook_get_page(0, min(limit, 100))
                    except errors.TooManyRequestsError:
                        raise
                    except Exception:  # noqa: BLE001 - stale token: fall back
                        self._logbook_tokens.pop(wp.upper(), None)
                        cache = gc.get_cache(wp.upper())
                if page is None:
                    # raw logbook page instead of pycaching's Log objects so the
                    # attached photos (Images) are available too
                    page = cache._logbook_get_page(0, min(limit, 100))
                    try:
                        self._logbook_tokens[wp.upper()] = cache._logbook_token
                    except Exception:  # noqa: BLE001
                        pass
                logs = []
                for ld in page[:limit]:
                    logs.append(_raw_log_dict(ld))
                return {"wp": wp.upper(), "logs": logs}
            except errors.PMOnlyException as e:
                raise GCError(403, "premium_only", f"{wp} is premium-only") from e
            except errors.TooManyRequestsError as e:
                raise _rate_limit_error(e) from e
            except errors.LoadError as e:
                raise GCError(502, "logs_failed", f"Could not load logs for {wp}: {e}") from e

        return self._call(run)

    def my_cache_logs(self, wp):
        """The signed-in user's own logs on one cache (logbook with sp=true,
        as c:geo does), with GL codes so they can be edited."""
        def run(gc):
            try:
                cache = gc.get_cache(wp.upper())
                token = self._logbook_tokens.get(wp.upper())
                if token:
                    cache._logbook_token = token
                res = gc._request(cache._urls["logbook"], params={
                    "tkn": cache._logbook_token, "idx": 1, "num": 25, "decrypt": "true", "sp": "true",
                }, expect="json")
                try:
                    self._logbook_tokens[wp.upper()] = cache._logbook_token
                except Exception:  # noqa: BLE001
                    pass
            except errors.PMOnlyException as e:
                raise GCError(403, "premium_only", f"{wp} is premium-only") from e
            except errors.TooManyRequestsError as e:
                raise _rate_limit_error(e) from e
            except errors.LoadError as e:
                raise GCError(502, "logs_failed", f"Could not load logs for {wp}: {e}") from e
            if res.get("status") != "success":
                raise GCError(502, "logs_failed", str(res.get("msg") or "logbook error"))
            out = []
            for ld in res.get("data") or []:
                d = _raw_log_dict(ld)
                if ld.get("LogID") is not None:
                    d["ref"] = log_code_from_id(ld["LogID"])
                d["wp"] = wp.upper()
                out.append(d)
            return {"wp": wp.upper(), "logs": out}

        return self._call(run)

    def edit_log(self, ref, wp, log_type, text, date_str):
        if log_type not in ALLOWED_LOG_TYPES:
            raise GCError(400, "bad_log_type", f"Unsupported log type {log_type!r}")
        if not text or not text.strip():
            raise GCError(400, "empty_text", "Log text must not be empty")
        if not ref or not ref.upper().startswith("GL"):
            raise GCError(400, "bad_ref", "expected a GL log code")
        try:
            date = datetime.date.fromisoformat(date_str) if date_str else datetime.date.today()
        except ValueError as e:
            raise GCError(400, "bad_date", "date must be YYYY-MM-DD") from e

        def run(gc):
            try:
                r = _edit_log_api(gc, ref.upper(), wp.upper(), ALLOWED_LOG_TYPES[log_type], text, date)
            except errors.TooManyRequestsError as e:
                raise _rate_limit_error(e) from e
            return {"ok": True, "ref": r.get("log") or ref.upper(), "wp": wp.upper(),
                    "type": log_type, "date": str(date)}

        return self._call(run)

    def post_log(self, wp, log_type, text, date_str=None):
        if log_type not in ALLOWED_LOG_TYPES:
            raise GCError(400, "bad_log_type", f"Unsupported log type {log_type!r}")
        if not text or not text.strip():
            raise GCError(400, "empty_text", "Log text must not be empty")
        if date_str:
            try:
                date = datetime.date.fromisoformat(date_str)
            except ValueError as e:
                raise GCError(400, "bad_date", "date must be YYYY-MM-DD") from e
        else:
            date = datetime.date.today()

        def run(gc):
            # Primary: the modern JSON endpoint the gc.com website itself uses
            # (ported from c:geo's GCLogAPI). pycaching's legacy HTML-form
            # posting is the fallback in case the tRPC API changes.
            api_error = None
            try:
                return _post_log_api(gc, wp.upper(), ALLOWED_LOG_TYPES[log_type], text, date)
            except errors.TooManyRequestsError as e:
                raise _rate_limit_error(e) from e
            except GCError as e:
                if e.code in ("already_found", "log_rejected"):
                    raise                      # gc.com said no: don't try the old form path
                api_error = e.message
            except Exception as e:  # noqa: BLE001 - anything else falls back too
                api_error = str(e)
            log.warning("tRPC log post failed (%s); trying pycaching fallback", api_error)
            try:
                gc.post_log(wp.upper(), text, type=ALLOWED_LOG_TYPES[log_type], date=date)
            except errors.PMOnlyException as e:
                raise GCError(403, "premium_only", f"{wp} is premium-only") from e
            except errors.TooManyRequestsError as e:
                raise _rate_limit_error(e) from e
            except Exception as e:
                raise GCError(
                    502, "log_failed",
                    f"Posting log failed. API: {api_error} / form fallback: {e}") from e
            return {"ok": True, "wp": wp.upper(), "type": log_type, "date": str(date), "via": "form"}

        return self._call(run)
