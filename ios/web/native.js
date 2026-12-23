/* Glue between the shared web UI and the iPhone app (loaded before app.js).
 *
 * `call(name, args)` reaches Swift (Bridge.swift) and resolves with its reply.
 * Browser features WKWebView lacks on a custom scheme are supplied natively:
 * location, heading, wake lock, clipboard, sharing, and offline map tiles.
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
    watch: (radius, caches) => call('radarWatch', { radius, title: T('radar_near'), caches: caches.map(({ wp, name, lat, lon }) => ({ wp, name, lat, lon })) }),
    stop: () => call('radarStop'),
    alerted: (wp, time) => call('radarAlerted', { wp, time }),
    askNotifications: () => call('radarAskNotifications'),
    state: () => call('radarState'),
  };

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
      sign_in: 'Sign in to geocaching.com', sign_out: 'Sign out',
      mapy_key: 'Mapy.com API key', mapy_save: 'Save key', mapy_get: 'Free key: developer.mapy.com',
      radar_on: 'Radar on – alerts within {0} m, even with the phone locked.',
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
      sign_in: 'Přihlásit ke geocaching.com', sign_out: 'Odhlásit',
      mapy_key: 'API klíč Mapy.com', mapy_save: 'Uložit klíč', mapy_get: 'Klíč zdarma: developer.mapy.com',
      radar_on: 'Radar zapnut – upozorní do {0} m, i při zamčeném telefonu.',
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

  window.GCNative = {
    api: gc.api,
    strings,
    radar,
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
