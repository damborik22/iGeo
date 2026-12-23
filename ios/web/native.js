/* Glue between the shared web UI and the iPhone app (loaded before app.js).
 *
 * `call(name, args)` reaches Swift (Bridge.swift) and resolves with its reply.
 * Browser features WKWebView lacks on a custom scheme are supplied natively:
 * location, heading, wake lock, clipboard, sharing, map tiles, and the offline map.
 */
(function () {
  'use strict';

  const call = (name, args = {}) => window.webkit.messageHandlers.native.postMessage({ name, args });

  /* ---- geocaching.com client ---- */

  async function http(req) {
    try {
      return await call('http', { ...req, headers: { 'User-Agent': navigator.userAgent, 'Accept-Language': 'en-US,en;q=0.9', ...req.headers } });
    } catch (e) {
      const err = new Error(String((e && e.message) || e));
      err.code = 'network';
      throw err;
    }
  }
  const gc = window.GC.create({
    http,
    storage: localStorage,
    config: () => ({ mapyApiKey: localStorage.getItem('mapyKey') || '', fake: false }),
  });

  /* ---- map tiles: same-origin URLs answered from the phone's tile store ---- */

  const TILE = /^https:\/\/(api\.mapy\.com\/v1\/maptiles\/|tile\.openstreetmap\.org\/)/;
  const localTile = (u) => (TILE.test(u) ? `/__tile/${u.slice('https://'.length)}` : u);
  const tileUrl = L.TileLayer.prototype.getTileUrl;
  L.TileLayer.prototype.getTileUrl = function (c) { return localTile(tileUrl.call(this, c)); };

  const webFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (TILE.test(url)) return webFetch(localTile(url), { ...init, mode: 'same-origin' });
    if (url.startsWith('https://api.mapy.com/')) {        // place search
      const r = await call('http', { url, method: 'GET', headers: {}, body: null });
      return new Response(r.body, { status: r.status });
    }
    return webFetch(input, init);
  };

  /* ---- location and compass ---- */

  const watchers = new Map();
  let nextWatch = 1;
  const geolocation = {
    watchPosition(ok, err) {
      const id = nextWatch++;
      watchers.set(id, { ok, err });
      if (watchers.size === 1) call('locationStart').catch(() => {});
      return id;
    },
    clearWatch(id) { watchers.delete(id); if (!watchers.size) call('locationStop').catch(() => {}); },
    getCurrentPosition(ok, err) {
      const id = this.watchPosition((p) => { this.clearWatch(id); ok(p); }, (e) => { this.clearWatch(id); if (err) err(e); });
    },
  };
  Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true });

  // No permission dialog of its own: iOS covers heading with the location permission.
  window.DeviceOrientationEvent = class extends Event {};

  /* ---- keep the screen on (radar and compass lock may both ask) ---- */

  let awake = 0;
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
    async request() {
      awake++;
      await call('keepAwake', { on: true });
      let held = true;
      return {
        addEventListener() {},
        async release() { if (held) { held = false; awake--; if (!awake) await call('keepAwake', { on: false }); } },
      };
    },
  } });

  /* ---- radar with the phone locked (Radar.swift) ---- */

  const radar = {
    watch: (radius, caches) => call('radarWatch', { radius, title: T('radar_near'), directions: T('directions').split(' '), caches: caches.map(({ wp, name, lat, lon }) => ({ wp, name, lat, lon })) }),
    stop: () => call('radarStop'),
    alerted: (wp, time) => call('radarAlerted', { wp, time }),
    chime: () => call('radarChime'),
    askNotifications: () => call('radarAskNotifications'),
    state: () => call('radarState'),
  };

  /* ---- logs: kept and sent by LogQueue.swift, also with the app in the background ---- */

  const KEPT = ['myLogs', 'localFinds', 'unsentTexts'];
  const stored = (name) => { try { return JSON.parse(localStorage.getItem(name)) || {}; } catch { return {}; } };
  const logEntry = ({ wp, type, text, date, draft }) => ({ id: 0, wp, type, text: text || '', date: date || '', draft: !!draft });
  const failure = ({ code, status, message, retryAfter }) => Object.assign(new Error(message), { code, status, retryAfter });
  const reason = (e) => (e.errorCode ? friendlyError({ code: e.errorCode, status: 422, message: e.errorText }) : e.errorText);

  let keeping = Promise.resolve();       // one after another, or an older value could be written last
  const logs = {
    keep(name, value) {
      keeping = keeping.then(() => call('logsKeep', { name, value })).catch(() => {});
      return keeping;
    },

    // Before anything is drawn: fetch what the app keeps, and hand over once what older versions kept here.
    async open() {
      const { imported, kept } = await call('logsOpen');
      for (const name of KEPT) {
        if (kept[name] != null) localStorage.setItem(name, kept[name]);
        else if (localStorage.getItem(name)) await logs.keep(name, localStorage.getItem(name));
      }
      if (kept.userAgent !== navigator.userAgent) await logs.keep('userAgent', navigator.userAgent);
      if (imported) return;
      const old = (await webQueue.pendingLogs()) || [];
      await call('logsTakeOver', {
        entries: old.map((e) => ({ ...logEntry(e), id: e.id, ...(e.error && { errorText: e.error }) })),
        posted: stored('postedLogs'), unsure: stored('unsureLogs'),
      });
      for (const e of old) await webQueue.deletePending(e.id);
      ['postedLogs', 'unsureLogs'].forEach((name) => localStorage.removeItem(name));
    },

    async post(entry) {
      const { error, ref, repeated } = await call('logsPost', { entry: logEntry(entry) });
      if (error) throw failure(error);
      gc.forget(entry.wp);
      return { ok: true, wp: entry.wp, type: entry.type, date: entry.date, log: ref || null, deduped: repeated };
    },

    // Sends what waits, then shows what became of it, here or earlier in the background.
    async flush() {
      const { error, news } = await call('logsFlush');
      for (const { entry, outcome, ref } of news) {
        gc.forget(entry.wp);
        if (outcome === 'refused') showBanner(`${entry.wp}: ${reason(entry)} ${T('kept_as_draft')}`, 8000);
        else if (FOUND_TYPES.has(entry.type)) await markFoundLocally(entry.wp);
        if (outcome === 'sent') rememberMyLog(entry, { log: ref });
      }
      if (news.length) { await call('logsNewsShown', { count: news.length }); refreshLogsTab(); }
      if (error.code === 'login_failed') showBanner(T('queued_signin'), 6000);
    },
  };

  const webQueue = { pendingLogs: DB.pendingLogs, deletePending: DB.deletePending };
  DB.queueLog = (entry) => call('logsAdd', { entry: logEntry(entry) });
  DB.pendingLogs = async () => (await call('logsPending')).map((e) => ({ ...e, error: reason(e) }));
  DB.deletePending = (id) => call('logsDelete', { id });

  /* ---- compass (CompassScreen.swift) ---- */

  const COMPASS_TEXTS = ['map', 'lock', 'close', 'hold_unlock', 'coords_copied', 'coords_copied_mapy', 'bearing', 'gps_waiting', 'gps_stale',
    'compass_calibrate', 'no_heading', 'location_denied', 'quicklog_btn', 'quicklog_saved', 'log_not_saved', 'mapy_nav', 'mapy_show',
    'dir_n', 'dir_e', 'dir_s', 'dir_w'];
  async function compass({ wp, name, lat, lon }) {
    window.GCNative.ui.leave();
    startGeolocation();         // the map shows the way as well
    const texts = Object.fromEntries(COMPASS_TEXTS.map((k) => [k, T(k)]));
    const { result, draft } = await call('compass', { ...(wp && { wp }), name, lat, lon, texts });
    if (draft) { refreshPendingInfo(); refreshLogsTab(); }
    if (result === 'map') compassToMap();
  }

  /* ---- clipboard and sharing ---- */

  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => call('copy', { text }) } });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ files }) =>
    call('share', { name: files[0].name, text: await files[0].text() }) });

  /* ---- texts that differ from the server version ---- */

  const strings = {
    en: {
      err_network: 'No connection. Check your signal.',
      err_login: 'You are not signed in to geocaching.com. Sign in under Settings.',
      err_server: 'Something went wrong. Try again later.',
      server_unreachable: 'No connection to geocaching.com.',
      status_not_signed: 'You are not signed in to geocaching.com.',
      no_key_osm: 'No Mapy.com key in Settings – using OpenStreetMap.',
      osm_title: 'Offline map of Czechia',
      osm_server_missing: 'The offline map is not on this iPhone yet. Download it in Settings › Offline map of Czechia.',
      osm_dl: 'Download map (~{0} MB)', osm_dl_unknown: 'Download map', osm_dl_resume: 'Continue download',
      osm_dl_update: 'Download newer map (~{0} MB)',
      osm_dl_progress: 'Downloading… {0} % of {1} MB – tap to pause',
      osm_dl_done: 'The map is on your iPhone and works with no signal. Pick “OSM offline” in Map style.',
      osm_del: 'Delete map from iPhone', osm_del_part: 'Delete unfinished download',
      osm_del_confirm: 'Delete the offline map from this iPhone?',
      osm_phone_ready: 'On this iPhone: {0} MB, data from {1} ✓', osm_phone_partial: 'Downloaded: {0} %',
      osm_phone_none: 'Not downloaded yet. It works with no signal; Wi-Fi is best for the download.',
      osm_keep_open: 'Keep the app open. If you leave it, the download continues when you come back.',
      osm_newer: 'A newer map is available.',
      osm_err_network: 'The download was interrupted. Check your signal and continue; nothing is lost.',
      osm_err_missing: 'The map is not available for download right now. Try again later.',
      osm_err_space: 'Not enough space on this iPhone. Free up about {0} MB and try again.',
      osm_err_damaged: 'The downloaded map was damaged, so it was removed. Download it again.',
      osm_err_failed: 'The map could not be saved. Try again.',
      sign_in: 'Sign in to geocaching.com', sign_out: 'Sign out',
      mapy_key: 'Mapy.com API key', mapy_save: 'Save key', mapy_get: 'Free key: developer.mapy.com',
      radar_on: 'Radar on – alerts within {0} m, even with the phone locked.',
      gps_stale: 'No fresh GPS position for {0}', compass_calibrate: 'Compass is inaccurate – move the iPhone in a figure of eight.',
      no_heading: 'No compass, arrow relative to north', location_denied: 'Location is off. Allow it in iPhone Settings › iGeo.',
      distance: 'Distance', licenses: 'Licences', map_clear: 'Clear search', map_more: 'More', map_locate: 'My location', map_nearest: 'Compass to the nearest unfound cache', map_live: 'Load caches as you move the map', map_save: 'Save this area offline',
      tap_to_copy: 'Tap to copy', date: 'Date', log_unfinished: 'Finish your log', mapy_go: 'Navigate', mapy_see: 'Mapy.cz',
      remove: 'Delete', confirm_del_log: 'Delete this log? It has not been sent.', quicklog_saved: '✓ Draft saved — finish it in Logs',
      directions: 'N NE E SE S SW W NW',
      map: 'Map', dir_n: 'N', dir_e: 'E', dir_s: 'S', dir_w: 'W',
      radar_near: 'Geocache nearby',
      radar_no_notify: 'Radar works only with the app open. For alerts with the phone locked, allow notifications in iPhone Settings › iGeo.',
    },
    cs: {
      err_network: 'Bez připojení. Zkontroluj signál.',
      err_login: 'Nejsi přihlášený ke geocaching.com. Přihlas se v Nastavení.',
      err_server: 'Něco se pokazilo. Zkus to později.',
      server_unreachable: 'Bez spojení s geocaching.com.',
      status_not_signed: 'Nejsi přihlášený ke geocaching.com.',
      no_key_osm: 'V Nastavení chybí klíč Mapy.com – používám OpenStreetMap.',
      osm_title: 'Offline mapa ČR',
      osm_server_missing: 'Offline mapa ještě není v iPhonu. Stáhni ji v Nastavení › Offline mapa ČR.',
      osm_dl: 'Stáhnout mapu (~{0} MB)', osm_dl_unknown: 'Stáhnout mapu', osm_dl_resume: 'Pokračovat ve stahování',
      osm_dl_update: 'Stáhnout novější mapu (~{0} MB)',
      osm_dl_progress: 'Stahuji… {0} % z {1} MB – klepni pro pozastavení',
      osm_dl_done: 'Mapa je v iPhonu a funguje i bez signálu. Vyber „OSM offline“ ve Stylu mapy.',
      osm_del: 'Smazat mapu z iPhonu', osm_del_part: 'Smazat nedokončené stahování',
      osm_del_confirm: 'Smazat offline mapu z iPhonu?',
      osm_phone_ready: 'V iPhonu: {0} MB, data z {1} ✓', osm_phone_partial: 'Staženo: {0} %',
      osm_phone_none: 'Zatím nestaženo. Funguje i bez signálu; stahuj nejlépe přes Wi-Fi.',
      osm_keep_open: 'Nech aplikaci otevřenou. Když ji opustíš, stahování bude pokračovat po návratu.',
      osm_newer: 'Je k dispozici novější mapa.',
      osm_err_network: 'Stahování se přerušilo. Zkontroluj signál a pokračuj, nic se neztratilo.',
      osm_err_missing: 'Mapa teď není ke stažení. Zkus to později.',
      osm_err_space: 'V iPhonu není dost místa. Uvolni asi {0} MB a zkus to znovu.',
      osm_err_damaged: 'Stažená mapa byla poškozená, proto je smazaná. Stáhni ji znovu.',
      osm_err_failed: 'Mapu se nepodařilo uložit. Zkus to znovu.',
      sign_in: 'Přihlásit ke geocaching.com', sign_out: 'Odhlásit',
      mapy_key: 'API klíč Mapy.com', mapy_save: 'Uložit klíč', mapy_get: 'Klíč zdarma: developer.mapy.com',
      radar_on: 'Radar zapnut – upozorní do {0} m, i při zamčeném telefonu.',
      gps_stale: 'Poloha je stará {0}, GPS teď nemá signál', compass_calibrate: 'Kompas je nepřesný – zakruž iPhonem do osmičky.',
      no_heading: 'Bez kompasu, šipka vůči severu', location_denied: 'Poloha je vypnutá. Povol ji v Nastavení iPhonu › iGeo.',
      distance: 'Vzdálenost', licenses: 'Licence', map_clear: 'Smazat hledání', map_more: 'Další', map_locate: 'Moje poloha', map_nearest: 'Kompas k nejbližší nenalezené keši', map_live: 'Načítat keše při posunu mapy', map_save: 'Uložit tuto oblast offline',
      tap_to_copy: 'Klepnutím zkopíruješ', date: 'Datum', log_unfinished: 'Dokončit log', mapy_go: 'Navigovat', mapy_see: 'Mapy.cz',
      remove: 'Smazat', confirm_del_log: 'Smazat tento log? Ještě nebyl odeslaný.', quicklog_saved: '✓ Koncept uložen — dokončíš v Logách',
      directions: 'S SV V JV J JZ Z SZ',
      map: 'Mapa', dir_n: 'S', dir_e: 'V', dir_s: 'J', dir_w: 'Z',
      radar_near: 'Keš poblízku',
      radar_no_notify: 'Radar funguje jen s otevřenou aplikací. Pro upozornění při zamčeném telefonu povol oznámení v Nastavení iPhonu › iGeo.',
    },
  };

  /* ---- account + map key, shown in the Settings status card ---- */

  async function renderSettings(card) {
    const t = (k) => T(k);
    const signedIn = await call('isSignedIn');
    const info = await call('appInfo');
    const box = document.createElement('div');
    box.innerHTML = `
      <button class="btn ${signedIn ? 'secondary' : ''}" id="nat-account">${t(signedIn ? 'sign_out' : 'sign_in')}</button>
      <label for="nat-key" style="margin-top:14px">${t('mapy_key')}</label>
      <input id="nat-key" type="text" autocomplete="off" autocapitalize="off" spellcheck="false">
      <button class="btn secondary" id="nat-key-save">${t('mapy_save')}</button>
      <div class="note">${t('mapy_get')} · v${info.version} (${info.build})</div>`;
    card.querySelectorAll('.nat').forEach((n) => n.remove());
    box.className = 'nat';
    card.append(box);
    const key = box.querySelector('#nat-key');
    key.value = localStorage.getItem('mapyKey') || '';
    box.querySelector('#nat-key-save').onclick = () => {
      localStorage.setItem('mapyKey', key.value.trim());
      location.reload();
    };
    box.querySelector('#nat-account').onclick = async () => {
      if (signedIn) await call('signOut');
      else if (!(await call('signIn'))) return;
      gc.reset();
      location.reload();
    };
  }

  /* ---- offline map of Czechia: one file on the phone (OfflineMap.swift) ---- */

  const offlineMap = (function () {
    const MB = (bytes) => Math.round(bytes / 1e6);
    let latest = null;        // the published map, once known
    let timer = null;
    let screenLock = null;
    let running = false;

    // app.js reads the stored map's details from offmapMeta (see osmLayer).
    // Returns true when the stored map has changed.
    function remember(installed) {
      const before = offmapVersion();
      if (installed) localStorage.setItem('offmapMeta', JSON.stringify({ ...installed, complete: true }));
      else localStorage.removeItem('offmapMeta');
      return before !== offmapVersion();
    }
    function offmapVersion() {
      try { return JSON.parse(localStorage.getItem('offmapMeta')).version; } catch { return undefined; }
    }

    async function keepScreenOn(on) {
      if (on && !screenLock) screenLock = navigator.wakeLock.request();
      else if (!on && screenLock) { const lock = screenLock; screenLock = null; await (await lock).release(); }
    }

    function show(st) {
      const { installed, part } = st;
      const busy = st.state === 'downloading';
      const newer = installed && latest && latest.version !== installed.version;
      const lines = [];
      if (installed) lines.push(T('osm_phone_ready', MB(installed.size), installed.builtAt));
      if (part && !busy) lines.push(T('osm_phone_partial', Math.floor((part.have / part.size) * 100)));
      if (!installed && !part && !busy) lines.push(T('osm_phone_none'));
      if (busy) lines.push(T('osm_keep_open'));
      else if (st.problem) lines.push(`<span class="error-text">${T(`osm_err_${st.problem}`, MB(st.needed || 0))}</span>`);
      else if (newer && !part) lines.push(T('osm_newer'));
      $('osm-status').innerHTML = lines.join('<br>');

      const dl = $('btn-osm-dl');
      dl.classList.toggle('hidden', !!installed && !newer && !part && !busy);
      if (busy) dl.textContent = part ? T('osm_dl_progress', Math.floor((part.have / part.size) * 100), MB(part.size)) : '…';
      else if (part) dl.textContent = T('osm_dl_resume');
      else if (latest) dl.textContent = T(installed ? 'osm_dl_update' : 'osm_dl', MB(latest.size));
      else dl.textContent = T('osm_dl_unknown');
      const del = $('btn-osm-del');
      del.classList.toggle('hidden', busy || !(installed || part));
      del.textContent = T(installed ? 'osm_del' : 'osm_del_part');
    }

    async function update() {
      const st = await call('offlineStatus');
      const busy = st.state === 'downloading';
      const changed = remember(st.installed);
      if (changed) latest = null;             // may be older than what was just stored
      show(st);
      keepScreenOn(busy).catch(() => {});
      if (changed && state.mapset === 'osm') reloadBaseLayer();
      if (changed && running && st.installed) showBanner(T('osm_dl_done'), 5000);
      running = busy;
      clearTimeout(timer);
      if (busy) timer = setTimeout(() => update().catch(() => {}), 500);
      return st;
    }

    return {
      update,
      // before the map is created: a restored backup has settings but not the map file
      async sync() { remember((await call('offlineStatus')).installed); },
      url: () => `/offline/cz.pmtiles?v=${encodeURIComponent(offmapVersion())}`,
      async render() {
        const st = await update();
        if (st.state === 'downloading') return;
        try { latest = await call('offlineLatest'); } catch { return; }      // no signal: size unknown
        await update();
      },
      async toggleDownload() {
        const st = await call('offlineStatus');
        await call(st.state === 'downloading' ? 'offlinePause' : 'offlineDownload');
        await update();
      },
      async remove() {
        if (!window.confirm(T('osm_del_confirm'))) return;
        await call('offlineDelete');
        await update();
      },
    };
  }());

  async function api(path, opts) {
    if (path === '/api/config') await Promise.all([offlineMap.sync(), logs.open(), window.GCNative.map.open()].map((p) => p.catch(() => {})));
    if (path === '/api/log') return logs.post(JSON.parse(opts.body));
    return gc.api(path, opts);
  }

  window.GCNative = {
    api,
    ui: window.GCUI(call),
    map: window.GCMap(call),
    offlineMap,
    strings,
    radar,
    logs,
    compass: (target) => compass(target).catch(() => {}),
    renderSettings,
    clearTiles: () => call('clearTiles'),
    // called by Swift
    onLocation(p) {
      const pos = { timestamp: p.t, coords: { latitude: p.lat, longitude: p.lon, accuracy: p.acc, altitude: p.alt, heading: null, speed: null } };
      [...watchers.values()].forEach((w) => w.ok(pos));
    },
    onRadar(s) {
      if (!state.map) return false;       // still starting: boot() asks for it
      radarRestore(s);
      return true;
    },
    onLocationError(message) { [...watchers.values()].forEach((w) => w.err && w.err({ code: 1, message })); },
    onHeading(deg) {
      const e = new Event('deviceorientation');
      e.webkitCompassHeading = deg;
      window.dispatchEvent(e);
    },
  };
}());
