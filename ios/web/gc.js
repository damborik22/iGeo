/* geocaching.com client that runs inside the native app.
 *
 * Port of web/server (gcbridge.py + the pycaching parts it uses). All HTTP goes
 * through an injected `http({url, method, headers, body})` that resolves to
 * {status, url, headers, body}; in the app that is a native URLSession, in
 * tests a replay of recorded pages. Public surface: GC.create(opts).api(path, opts)
 * answers the same /api/... paths as the Python server.
 */
(function (root) {
  'use strict';

  const BASE = 'https://www.geocaching.com';
  const CACHE_TYPES = {
    2: 'traditional', 3: 'multicache', 8: 'mystery', 5: 'letterbox', 6: 'event', 453: 'mega_event',
    7005: 'giga_event', 137: 'earthcache', 13: 'cito', 11: 'webcam', 4: 'virtual', 1858: 'wherigo',
    3653: 'lost_and_found_event', 9: 'project_ape', 3773: 'geocaching_hq', 1304: 'gps_adventures_exhibit',
    4738: 'geocaching_hq_block_party', 12: 'locationless', 3774: 'hq_celebration',
  };
  const TYPE_FILES = { ape_32: 9, earthcache: 137, mega: 453, '10Years_32': 3653, HQ_32: 3773, giga: 7005 };
  const SIZES = { 1: 'not_chosen', 2: 'micro', 3: 'regular', 4: 'large', 5: 'virtual', 6: 'other', 8: 'small' };
  const STATUSES = ['enabled', 'disabled', 'archived', 'unpublished', 'locked'];
  const LOG_TYPES = {
    74: 'announcement', 5: 'archive', 6: 'archive', 10: 'attended', 3: 'didnt_find_it', 48: 'discovered_it',
    23: 'enable_listing', 2: 'found_it', 19: 'grabbed_it', 16: 'marked_missing', 7: 'needs_archive',
    45: 'needs_maintenance', 4: 'note', 83: 'oc_team_comment', 46: 'owner_maintenance', 14: 'placed_it',
    18: 'post_reviewer_note', 68: 'post_reviewer_note', 24: 'publish_listing', 1003: 'publish_listing',
    25: 'retract', 13: 'retrieved_it', 76: 'submit_for_review', 22: 'temp_disable_listing', 12: 'unarchive',
    1: 'unarchive', 47: 'update_coordinates', 75: 'visit', 1001: 'visit', 11: 'webcam_photo_taken', 9: 'will_attend',
  };
  const POSTABLE = { found_it: 2, didnt_find_it: 3, note: 4, will_attend: 9, attended: 10, needs_maintenance: 45 };
  const FOUND = new Set(['found_it', 'attended', 'webcam_photo_taken']);
  const DETAIL_TTL = 6 * 3600 * 1000;

  function fail(status, code, message, retryAfter) {
    const e = new Error(message);
    e.status = status; e.code = code; e.retryAfter = retryAfter || 0;
    return e;
  }

  /* ---- small parsers ---- */

  const fileStem = (src) => String(src || '').split('/').pop().split('?')[0].replace(/\.[^.]*$/, '');
  const num = (s) => { const n = parseFloat(s); return Number.isNaN(n) ? null : n; };
  const pad = (n) => String(n).padStart(2, '0');

  // Same formats, in the same order, as pycaching's parse_date.
  const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  function parseDate(raw) {
    const s = String(raw || '').trim();
    const mk = (y, m, d) => {
      y = Number(y); m = Number(m); d = Number(d);
      if (y < 100) y += y < 69 ? 2000 : 1900;
      return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null;
    };
    const mon = (t) => MONTHS.indexOf(t.toLowerCase()) + 1;
    let m;
    if ((m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/))) return mk(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.$/))) return mk(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return mk(m[3], m[1], m[2]) || mk(m[3], m[2], m[1]);
    if ((m = s.match(/^(\d{1,2})[-.]\s*(\d{1,2})[-.]\s*(\d{4}|\d{2})(\s*г\.)?$/))) return mk(m[3], m[2], m[1]);
    if ((m = s.match(/^(\d{1,2})[/. ]([A-Za-z]{3})[/. ](\d{4}|\d{2})$/)) && mon(m[2])) return mk(m[3], mon(m[2]), m[1]);
    if ((m = s.match(/^([A-Za-z]{3})\/(\d{1,2})\/(\d{4})$/)) && mon(m[1])) return mk(m[3], mon(m[1]), m[2]);
    return null;
  }

  function parseCoords(text) {
    const s = String(text || '').toUpperCase();
    const m = s.replace(/[NSEW+]/g, ' ')
      .match(/^\s*(\d+)\D+(\d+[.,]\d+)\D+(\d+)\D+(\d+[.,]\d+)/);
    if (!m) return null;
    const f = (x) => parseFloat(x.replace(',', '.'));
    let lat = f(m[1]) + f(m[2]) / 60;
    let lon = f(m[3]) + f(m[4]) / 60;
    if (s.includes('S')) lat = -lat;
    if (s.includes('W')) lon = -lon;
    return { lat, lon };
  }

  function rot13(text) {
    const r = (s) => s.replace(/[a-z]/gi, (c) => {
      const b = c <= 'Z' ? 65 : 97;
      return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b);
    });
    return r(text.replace(/\[.*?\]/g, r));      // text in [brackets] is not encrypted
  }

  function textLines(el) {                      // like bs4 get_text(separator="\n")
    const out = [];
    const walk = (n) => n.childNodes.forEach((c) => (c.nodeType === 3 ? out.push(c.data) : walk(c)));
    if (el) walk(el);
    return out.join('\n');
  }

  function parseDoc(html) { return new DOMParser().parseFromString(html, 'text/html'); }

  // Descriptions are written by strangers: keep formatting, drop anything active.
  function sanitize(el) {
    el.querySelectorAll('script,style,iframe,object,embed,form,input,button,link,meta,base,svg,math,template')
      .forEach((n) => n.remove());
    [el, ...el.querySelectorAll('*')].forEach((n) => [...n.attributes].forEach((a) => {
      const name = a.name.toLowerCase();
      const bad = name.startsWith('on') || name === 'srcdoc' || name === 'id' || name === 'class'
        || (/^(href|src|action|formaction|background|poster|xlink:href)$/.test(name) && !/^\s*(https?:|mailto:|\/|#)/i.test(a.value))
        || (name === 'style' && /url\(|position|expression|z-index/i.test(a.value));
      if (bad) n.removeAttribute(a.name);
    }));
    el.querySelectorAll('[src^="/"]').forEach((n) => n.setAttribute('src', BASE + n.getAttribute('src')));
    el.querySelectorAll('a[href]').forEach((n) => { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); });
    return el.innerHTML.trim();
  }

  function htmlToText(html) {
    if (!html || !html.includes('<')) return html;
    const doc = parseDoc(html);
    doc.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
    doc.querySelectorAll('p').forEach((p) => p.append('\n'));
    return doc.body.textContent.replace(/\n{3,}/g, '\n\n').trim();
  }

  function logCodeFromId(id) {
    const abc = '0123456789ABCDEFGHJKMNPQRTVWXYZ';
    let n = Number(id);
    if (n < 0x10000) return `GL${n.toString(16).toUpperCase()}`;
    n += 411120;
    let out = '';
    while (n > 0) { out = abc[n % 31] + out; n = Math.floor(n / 31); }
    return `GL${out}`;
  }

  /* ---- pages ---- */

  function parseSearchRecord(r) {
    const c = r.userCoordinates || r.postedCoordinates;
    return {
      wp: r.code, name: r.name, lat: c ? c.latitude : null, lon: c ? c.longitude : null,
      type: CACHE_TYPES[r.geocacheType] || null, size: SIZES[r.containerType] || null,
      status: STATUSES[r.cacheStatus] || null, difficulty: r.difficulty, terrain: r.terrain,
      author: (r.owner || {}).username, hidden: (r.placedDate || '').split('T')[0] || null,
      favorites: r.favoritePoints, pmOnly: r.premiumOnly,
      found: r.userFound === true, dnf: r.userDidNotFind === true,
    };
  }

  function parseCachePage(html) {
    const doc = parseDoc(html);
    const id = (x) => doc.getElementById(x);
    if (doc.querySelector('section.premium-upgrade-widget')) throw fail(403, 'premium_only', 'premium-only cache');
    const box = id('cacheDetails');
    const nameEl = id('ctl00_ContentBody_CacheName');
    if (!box || !nameEl) throw fail(502, 'load_failed', 'unexpected cache page layout');

    const use = box.querySelector('svg.cache-icon use');
    let typeId = use && (use.getAttribute('xlink:href') || use.getAttribute('href') || '');
    typeId = typeId ? typeId.split('#').pop().replace(/_/g, '-').split('-')[1] : null;
    const stars = [...doc.querySelectorAll('div.CacheStarLabels img')].map((i) => num(i.getAttribute('alt')));
    const sizeImg = doc.querySelector('div.CacheSize img');
    const links = box.querySelectorAll('a');
    const author = links[1] ? links[1].textContent : null;
    const minor = box.querySelector('div.minorCacheDetails');
    const hiddenEl = minor && minor.querySelectorAll('div')[1];
    const loc = parseCoords(id('uxLatLon') && id('uxLatLon').textContent);
    const logImg = id('ctl00_ContentBody_GeoNav_logTypeImage');
    const myLog = logImg ? LOG_TYPES[fileStem(logImg.getAttribute('src'))] : null;
    const hint = id('div_hint');
    const fav = doc.querySelector('span.favorite-value');
    const desc = id('ctl00_ContentBody_LongDescription');
    const summary = id('ctl00_ContentBody_ShortDescription');

    let status = 'enabled';
    if (id('ctl00_ContentBody_disabledMessage')) status = 'disabled';
    else if (id('ctl00_ContentBody_archivedMessage')) status = 'archived';
    else if (id('unpublishedMessage') || id('unpublishedReviewerNoteMessage')) status = 'unpublished';
    else if (id('ctl00_ContentBody_lockedMessage')) status = 'locked';

    const logCounts = {};
    const totals = id('ctl00_ContentBody_lblFindCounts');
    const ul = totals && totals.querySelector('ul');
    if (ul) {
      const counts = ul.textContent.split(/\s+/).filter(Boolean).map((v) => parseInt(v.replace(/[.,]/g, ''), 10));
      const imgs = [...ul.querySelectorAll('img')];
      if (counts.length === imgs.length) {
        imgs.forEach((im, i) => { const t = LOG_TYPES[fileStem(im.getAttribute('src'))]; if (t) logCounts[t] = counts[i]; });
      }
    }

    const waypoints = [];
    const table = id('ctl00_ContentBody_Waypoints');
    if (table) {
      const rows = [...table.querySelectorAll('tr')];
      for (let i = 1; i + 1 < rows.length; i += 2) {
        const td = [...rows[i].querySelectorAll('td'), ...rows[i + 1].querySelectorAll('td')];
        if (td.length < 6) continue;
        const img = td[1].querySelector('img');
        waypoints.push({
          id: td[3].textContent.trim(), type: img ? img.getAttribute('title') : null,
          location: parseCoords(td[5].textContent), note: td[8] ? td[8].textContent.trim() : null,
        });
      }
    }

    const token = html.match(/userToken\s*=\s*'([^']+)'/);
    const wp = (doc.title || '').trim().split(/\s+/)[0];
    return {
      token: token ? token[1] : null,
      detail: {
        wp, name: nameEl.textContent.trim(), lat: loc ? loc.lat : null, lon: loc ? loc.lon : null,
        type: CACHE_TYPES[TYPE_FILES[typeId] || typeId] || null,
        size: sizeImg ? fileStem(sizeImg.getAttribute('src')) : null,
        status, difficulty: stars[0] ?? null, terrain: stars[1] ?? null, author,
        hidden: hiddenEl ? parseDate(hiddenEl.textContent.split(':').pop()) : null,
        favorites: fav ? parseInt(fav.textContent.replace(/\D/g, ''), 10) || 0 : 0,
        pmOnly: false, found: FOUND.has(myLog) ? true : null,
        summaryHtml: summary ? sanitize(summary) : '', descriptionHtml: desc ? sanitize(desc) : '',
        hint: hint ? rot13(textLines(hint)).trim() : '', logCounts, waypoints,
        url: `${BASE}/geocache/${wp}`, fetchedAt: new Date().toISOString(),
      },
    };
  }

  function parseLog(ld) {
    return {
      type: LOG_TYPES[fileStem(ld.LogTypeImage)] || null,
      author: ld.UserName, date: parseDate(ld.Visited) || ld.Visited, text: htmlToText(ld.LogText),
      images: (ld.Images || []).filter((i) => i && i.FileName)
        .map((i) => `https://img.geocaching.com/cache/log/large/${i.FileName}`),
    };
  }

  function findKey(node, key) {
    if (!node || typeof node !== 'object') return null;
    if (!Array.isArray(node) && key in node) return node[key];
    for (const v of Object.values(node)) { const f = findKey(v, key); if (f != null) return f; }
    return null;
  }

  /* ---- client ---- */

  function create({ http, storage, config }) {
    const details = new Map();                  // wp -> {t, detail}
    const tokens = new Map();                   // wp -> logbook token
    let user = null;
    let finds = null;

    // Polite to geocaching.com: at most two calls at a time, one for what the user
    // tapped and one for map searches and bulk saves. So a tap never waits for those.
    const lanes = { user: { waiting: [], busy: false }, background: { waiting: [], busy: false } };
    function enqueue(name, kind, fn) {
      const lane = lanes[name];
      if (kind === 'search') {                  // the map has moved on: drop older searches
        lane.waiting = lane.waiting.filter((job) => {
          if (job.kind === 'search') job.reject(fail(0, 'superseded', 'replaced by a newer search'));
          return job.kind !== 'search';
        });
      }
      return new Promise((resolve, reject) => {
        lane.waiting.push({ kind, fn, resolve, reject });
        next(lane);
      });
    }
    async function next(lane) {
      if (lane.busy || !lane.waiting.length) return;
      lane.busy = true;
      const job = lane.waiting.shift();
      try { job.resolve(await job.fn()); } catch (e) { job.reject(e); }
      lane.busy = false;
      next(lane);
    }

    async function request(path, { query, method = 'GET', headers = {}, body } = {}) {
      const url = new URL(path, `${BASE}/`);
      Object.entries(query || {}).forEach(([k, v]) => url.searchParams.set(k, v));
      const res = await http({ url: url.href, method, headers, body: body ?? null });
      if (res.status === 429) {
        const wait = Math.max((parseInt((res.headers || {})['x-rate-limit-reset'], 10) || 0) + 5, 15);
        throw fail(429, 'rate_limited', `geocaching.com rate limit - retry in ~${wait} s`, wait);
      }
      if (/\/account\/signin/i.test(res.url || '') && !/\/account\/signin/i.test(url.href)) {
        user = null;
        throw fail(401, 'login_failed', 'not signed in to geocaching.com');
      }
      if (res.status === 401) { user = null; throw fail(401, 'login_failed', 'not signed in to geocaching.com'); }
      return res;
    }
    const ok = (res, code, what) => {
      if (res.status >= 400) throw fail(res.status === 404 ? 404 : 502, code, `${what}: HTTP ${res.status}`);
      return res;
    };
    const json = (res, code) => {
      try { return JSON.parse(res.body); } catch { throw fail(502, code, 'geocaching.com did not answer with JSON'); }
    };

    async function status() {
      const res = await request('/account/dashboard');
      const u = res.body.match(/"username"\s*:\s*"([^"]+)"/);
      const f = res.body.match(/"findCount":\s*([0-9]+)/);
      user = u ? u[1] : null;
      if (f) finds = Number(f[1]);
      if (!user) throw fail(401, 'login_failed', 'not signed in to geocaching.com');
      return { loggedIn: true, username: user, findCount: finds, fake: false };
    }

    async function search(q) {
      const [neLat, neLon, swLat, swLon] = ['ne_lat', 'ne_lon', 'sw_lat', 'sw_lon'].map((k) => Number(q.get(k)));
      const limit = Math.min(Number(q.get('limit')) || 200, 500);
      if (neLat - swLat > 1 || neLon - swLon > 2) throw fail(400, 'bbox_too_large', 'zoom in to search');
      const take = Math.min(limit, 200);
      const caches = [];
      let total = null;
      for (let skip = 0; skip < limit && (total == null || skip < total); skip += take) {
        let data;
        try {
          data = json(ok(await request('/api/proxy/web/search/v2', {
            query: { box: `${neLat},${swLon},${swLat},${neLon}`, asc: 'true', sort: 'datelastvisited', take, skip },
            headers: { Accept: 'application/json' },
          }), 'load_failed', 'search'), 'load_failed');
        } catch (e) {
          if (e.code === 'rate_limited') return { caches, rateLimited: true };
          throw e;
        }
        (data.results || []).map(parseSearchRecord).forEach((c) => { if (c.wp && c.lat != null) caches.push(c); });
        total = data.total || 0;
      }
      return { caches, rateLimited: false, total };
    }

    async function loadDetail(wp, fresh) {
      const hit = details.get(wp);
      if (!fresh && hit && Date.now() - hit.t < DETAIL_TTL) return hit.detail;
      const res = ok(await request('/seek/cache_details.aspx', { query: { wp } }), 'load_failed', wp);
      const page = parseCachePage(res.body);
      if (page.token) tokens.set(wp, page.token);
      details.set(wp, { t: Date.now(), detail: page.detail });
      if (details.size > 300) details.delete(details.keys().next().value);
      return page.detail;
    }

    async function logbook(wp, n, own) {
      for (let attempt = 0; ; attempt++) {
        const cached = tokens.has(wp);
        if (!cached) await loadDetail(wp, true);
        const query = { tkn: tokens.get(wp) || '', idx: 1, num: n, decrypt: 'true' };
        if (own) query.sp = 'true';
        const res = await request('/seek/geocache.logbook', { query });
        let data = null;
        try { data = JSON.parse(res.body); } catch { /* handled below */ }
        if (data && data.status === 'success') return data.data || [];
        tokens.delete(wp);                      // stale token: load a new one, once
        if (!cached || attempt) throw fail(502, 'logs_failed', (data && data.msg) || 'logbook error');
      }
    }

    async function sendLog(procedure, reference, wp, entry, beforeSend = () => {}) {
      if (!POSTABLE[entry.type]) throw fail(400, 'bad_log_type', `Unsupported log type ${entry.type}`);
      if (!entry.text || !entry.text.trim()) throw fail(400, 'empty_text', 'Log text must not be empty');
      if (!/^\d{4}-\d\d-\d\d$/.test(entry.date || '')) throw fail(400, 'bad_date', 'date must be YYYY-MM-DD');
      const referer = `${BASE}/live/geocache/${wp}/log`;
      const csrf = json(ok(await request('/api/auth/csrf', {
        headers: { Accept: 'application/json', Referer: referer },
      }), 'log_failed', 'csrf'), 'log_failed').csrfToken;
      if (!csrf) throw fail(502, 'log_failed', 'no CSRF token');
      beforeSend();
      const res = await request(`/api/live/v1/trpc/${procedure}`, {
        query: { batch: 1 }, method: 'POST',
        headers: { 'CSRF-Token': csrf, 'Content-Type': 'application/json', Accept: 'application/json', Origin: BASE, Referer: referer },
        body: JSON.stringify({ 0: { referenceCode: reference, body: {
          images: [], logDate: `${entry.date}T12:00:00`, logText: entry.text, logType: POSTABLE[entry.type],
          trackables: [], geocacheReferenceCode: '', usedFavoritePoint: false,
        } } }),
      });
      let data = null;
      try { data = JSON.parse(res.body); } catch { /* handled below */ }
      const ref = findKey(data, 'logReferenceCode');
      if (ref) return ref;
      const code = findKey(data, 'statusCode') || (res.status >= 400 ? res.status : null);
      const reason = String(findKey(data, 'errorMessage') || findKey(data, 'statusMessage') || '');
      if (/duplicate/i.test(reason) && /found\s*it/i.test(reason)) throw fail(409, 'already_found', reason);
      if (code >= 400 && code < 500 && reason) throw fail(422, 'log_rejected', reason.split(';').pop().trim().slice(0, 200));
      throw fail(502, 'log_failed', `unexpected answer (HTTP ${res.status}): ${String(res.body).slice(0, 200)}`);
    }

    // Identical logs are never sent twice, even if the queue retries them.
    // postedLogs: accepted by geocaching.com. unsureLogs: sent, but no clear answer came back.
    const logKeys = (name) => { try { return JSON.parse(storage.getItem(name)) || {}; } catch { return {}; } };
    function markLog(name, key, on) {
      const { [key]: _, ...rest } = logKeys(name);
      const keep = Object.entries(on ? { ...rest, [key]: Date.now() } : rest).filter(([, t]) => Date.now() - t < 30 * 86400000);
      storage.setItem(name, JSON.stringify(Object.fromEntries(keep.slice(-500))));
    }
    // Compare letters and digits only: geocaching.com turns Markdown into HTML,
    // which drops link targets and list numbers.
    const bare = (text) => String(text || '').replace(/\]\([^)]*\)/g, '').replace(/^\s*\d+[.)]\s+/gm, '').replace(/[^\p{L}\p{N}]/gu, '');
    async function findOwnLog(wp, entry) {
      const [y, m, d] = entry.date.split('-');
      const dates = [entry.date, `${y}-${d}-${m}`];       // the site may show day and month either way round
      const own = (await logbook(wp, 25, true)).map((l) => ({ ...parseLog(l), id: l.LogID }));
      return own.find((l) => l.type === entry.type && dates.includes(l.date) && bare(l.text) === bare(entry.text));
    }
    async function postLog(entry) {
      const wp = entry.wp.toUpperCase();
      const key = [wp, entry.type, (entry.text || '').trim(), entry.date].join('|');
      if (logKeys('postedLogs')[key]) return { ok: true, wp, type: entry.type, deduped: true };
      let ref = null;
      const earlier = logKeys('unsureLogs')[key] ? await findOwnLog(wp, entry) : null;
      if (earlier) {
        ref = earlier.id != null ? logCodeFromId(earlier.id) : null;
      } else {
        try {
          ref = await sendLog('web.logs.createGeocacheLog', wp, wp, entry, () => markLog('unsureLogs', key, true));
        } catch (e) {
          if (['already_found', 'log_rejected', 'rate_limited', 'login_failed'].includes(e.code)) markLog('unsureLogs', key, false);
          throw e;
        }
      }
      markLog('postedLogs', key, true);
      markLog('unsureLogs', key, false);
      details.delete(wp);
      return { ok: true, wp, type: entry.type, date: entry.date, log: ref };
    }

    async function api(path, opts = {}) {
      const url = new URL(path, 'http://app');
      const body = opts.body ? JSON.parse(opts.body) : null;
      if (url.pathname === '/api/config') return config();
      // asked only while no map is stored; the app's own map is GCNative.offlineMap
      if (url.pathname === '/api/offline') return { state: 'idle', message: '', ready: false };
      const m = url.pathname.match(/^\/api\/cache\/(GC[0-9A-Z]{1,12})(\/logs|\/mylogs)?$/i);
      const wp = m && m[1].toUpperCase();
      const isSearch = url.pathname === '/api/caches';
      return enqueue(isSearch || opts.background ? 'background' : 'user', isSearch ? 'search' : 'call', async () => {
        if (url.pathname === '/api/status') {
          try { return await status(); } catch (e) {
            if (e.code === 'login_failed') return { loggedIn: false, error: e.message, fake: false };
            throw e;
          }
        }
        if (isSearch) return search(url.searchParams);
        if (m && !m[2]) return structuredClone(await loadDetail(wp, url.searchParams.has('fresh')));
        if (m && m[2] === '/logs') {
          const n = Math.min(Number(url.searchParams.get('limit')) || 10, 40);
          return { wp, logs: (await logbook(wp, n)).slice(0, n).map(parseLog) };
        }
        if (m) {
          return { wp, logs: (await logbook(wp, 25, true))
            .map((l) => ({ ...parseLog(l), wp, ref: l.LogID != null ? logCodeFromId(l.LogID) : null })) };
        }
        if (url.pathname === '/api/log') return postLog(body);
        if (url.pathname === '/api/log/edit') {
          if (!/^GL/i.test(body.ref || '')) throw fail(400, 'bad_ref', 'expected a GL log code');
          const w = body.wp.toUpperCase();
          const ref = await sendLog('web.logs.updateGeocacheLog', body.ref.toUpperCase(), w, body);
          details.delete(w);
          return { ok: true, ref, wp: w, type: body.type, date: body.date };
        }
        throw fail(404, 'not_found', path);
      });
    }

    return { api, reset() { details.clear(); tokens.clear(); user = null; finds = null; } };
  }

  root.GC = { create, parseCachePage, parseSearchRecord, parseLog, parseDate, parseCoords, logCodeFromId, rot13 };
}(typeof window !== 'undefined' ? window : globalThis));
