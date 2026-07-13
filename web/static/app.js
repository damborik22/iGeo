/* cgeo web – single-file app logic.
 * Tabs: map (Leaflet + Mapy.com tiles), saved (offline caches), settings.
 * Detail sheet with hint / waypoints / log form; compass overlay; offline
 * log queue in IndexedDB flushed when connectivity returns.
 */

'use strict';

const state = {
  config: { mapyApiKey: '', fake: false },
  map: null,
  tileLayer: null,
  mapset: localStorage.getItem('mapset') || 'outdoor',
  markers: new Map(),      // wp -> L.Marker
  wpMarkers: [],           // waypoint markers for the open cache
  searchTimer: null,
  lastBboxKey: '',
  posMarker: null,
  accCircle: null,
  watchId: null,
  follow: false,
  lastPosition: null,      // GeolocationPosition
  compassTarget: null,     // {name, lat, lon}
  heading: null,
  flushing: false,
  currentDetail: null,
};

const $ = (id) => document.getElementById(id);
const esc = (s) => (s == null ? '' : String(s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;'));

async function api(path, opts) {
  const res = await fetch(path, opts);
  let body = null;
  try { body = await res.json(); } catch { /* non-JSON error page */ }
  if (!res.ok) {
    const msg = body && body.detail && (body.detail.message || body.detail.code)
      ? (body.detail.message || body.detail.code)
      : `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return body;
}

/* ---------------- map ---------------- */

function tileLayerFor(mapset, key) {
  if (key) {
    return L.tileLayer(
      `https://api.mapy.com/v1/maptiles/${mapset}/256/{z}/{x}/{y}?apikey=${key}`,
      {
        maxZoom: 19,
        attribution: '<a href="https://mapy.com/" target="_blank">Mapy.com</a> &copy; Seznam.cz, a.s. and others',
      });
  }
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
  });
}

function initMap() {
  const last = JSON.parse(localStorage.getItem('lastView') || 'null');
  state.map = L.map('map', { zoomControl: false })
    .setView(last ? [last.lat, last.lon] : [50.083, 14.417], last ? last.z : 14);

  state.tileLayer = tileLayerFor(state.mapset, state.config.mapyApiKey).addTo(state.map);
  if (!state.config.mapyApiKey) {
    showBanner('No MAPY_API_KEY configured – using OpenStreetMap tiles.', 6000);
    $('mapset').disabled = true;
  }

  state.map.on('moveend', () => {
    const c = state.map.getCenter();
    localStorage.setItem('lastView', JSON.stringify({ lat: c.lat, lon: c.lng, z: state.map.getZoom() }));
    scheduleSearch();
  });
  state.map.on('dragstart', () => setFollow(false));
  scheduleSearch();
}

function showBanner(text, ms) {
  const el = $('map-banner');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  if (ms) el._t = setTimeout(() => el.classList.add('hidden'), ms);
}

function scheduleSearch() {
  clearTimeout(state.searchTimer);
  state.searchTimer = setTimeout(runSearch, 800);
}

async function runSearch() {
  if (state.map.getZoom() < 12) {
    showBanner('Zoom in to load caches', 2500);
    return;
  }
  const b = state.map.getBounds();
  const key = [b.getNorth(), b.getEast(), b.getSouth(), b.getWest()]
    .map((v) => v.toFixed(4)).join(',');
  if (key === state.lastBboxKey) return;
  state.lastBboxKey = key;

  $('search-spinner').classList.remove('hidden');
  try {
    const data = await api(`/api/caches?ne_lat=${b.getNorth()}&ne_lon=${b.getEast()}` +
      `&sw_lat=${b.getSouth()}&sw_lon=${b.getWest()}&limit=200`);
    renderCaches(data.caches);
    if (data.rateLimited) showBanner('geocaching.com rate limit – some results missing', 4000);
  } catch (e) {
    state.lastBboxKey = '';
    showBanner(`Search failed: ${e.message}`, 4000);
  } finally {
    $('search-spinner').classList.add('hidden');
  }
}

const TYPE_GLYPHS = {
  traditional: '📦', multicache: '🧭', mystery: '❓', letterbox: '✉️',
  earthcache: '🌍', virtual: '👻', webcam: '📷', wherigo: '🎮',
  event: '🎪', mega_event: '🎪', giga_event: '🎪', cito: '🗑',
};

function cacheIcon(c) {
  const cls = ['cache-marker', `t-${c.type}`];
  if (c.found) cls.push('found');
  if (c.status && c.status !== 'enabled') cls.push('disabled');
  return L.divIcon({
    className: '',
    html: `<div class="${cls.join(' ')}">${TYPE_GLYPHS[c.type] || '📦'}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

function renderCaches(caches) {
  const seen = new Set();
  for (const c of caches) {
    if (!c.wp || c.lat == null) continue;
    seen.add(c.wp);
    const existing = state.markers.get(c.wp);
    if (existing) {
      existing.setLatLng([c.lat, c.lon]);
      existing.setIcon(cacheIcon(c));
    } else {
      const m = L.marker([c.lat, c.lon], { icon: cacheIcon(c) })
        .addTo(state.map)
        .on('click', () => openDetail(c.wp));
      state.markers.set(c.wp, m);
    }
  }
  // keep markers from other areas: they do no harm and help panning back
  if (state.markers.size > 800) {
    for (const [wp, m] of state.markers) {
      if (!seen.has(wp)) { state.map.removeLayer(m); state.markers.delete(wp); }
      if (state.markers.size <= 400) break;
    }
  }
}

/* ---------------- geolocation ---------------- */

function setFollow(on) {
  state.follow = on;
  $('btn-locate').classList.toggle('active', on);
}

function startGeolocation() {
  if (state.watchId != null || !('geolocation' in navigator)) return;
  state.watchId = navigator.geolocation.watchPosition(onPosition, (err) => {
    showBanner(`GPS: ${err.message}`, 4000);
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}

function onPosition(pos) {
  state.lastPosition = pos;
  const ll = [pos.coords.latitude, pos.coords.longitude];
  if (!state.posMarker) {
    state.posMarker = L.circleMarker(ll, {
      radius: 7, color: '#fff', weight: 2, fillColor: '#1d6ae5', fillOpacity: 1,
    }).addTo(state.map);
    state.accCircle = L.circle(ll, {
      radius: pos.coords.accuracy, weight: 0, fillColor: '#1d6ae5', fillOpacity: 0.12,
    }).addTo(state.map);
  } else {
    state.posMarker.setLatLng(ll);
    state.accCircle.setLatLng(ll).setRadius(pos.coords.accuracy);
  }
  if (state.follow) state.map.panTo(ll);
  if (state.compassTarget) updateCompass();
}

/* ---------------- detail sheet ---------------- */

async function openDetail(wp) {
  openSheet('<p class="note">Loading…</p>');
  let detail = null;
  let offline = false;
  try {
    detail = await api(`/api/cache/${wp}`);
  } catch (e) {
    detail = await DB.getCache(wp);
    offline = true;
    if (!detail) {
      $('sheet-content').innerHTML =
        `<p class="error-text">Could not load ${esc(wp)}: ${esc(e.message)}</p>`;
      return;
    }
  }
  state.currentDetail = detail;
  const saved = !!(await DB.getCache(wp));
  renderDetail(detail, { offline, saved });
}

function renderDetail(d, flags) {
  const el = $('sheet-content');
  const stars = (v) => (v == null ? '?' : v);
  el.innerHTML = `
    <h2>${esc(d.name)}</h2>
    <div class="meta">${esc(d.wp)} · by ${esc(d.author || '?')} · hidden ${esc(d.hidden || '?')}
      ${flags.offline ? ' · <b>offline copy</b>' : ''}</div>
    <div class="badges">
      <span class="badge">${esc(d.type || '?')}</span>
      <span class="badge">D ${stars(d.difficulty)}</span>
      <span class="badge">T ${stars(d.terrain)}</span>
      <span class="badge">${esc(d.size || '?')}</span>
      ${d.favorites != null ? `<span class="badge">♥ ${d.favorites}</span>` : ''}
      ${d.status && d.status !== 'enabled' ? `<span class="badge">⚠ ${esc(d.status)}</span>` : ''}
      ${d.found ? '<span class="badge">✓ found</span>' : ''}
    </div>
    <div class="actions">
      <button class="btn" id="d-compass">Navigate</button>
      <button class="btn secondary" id="d-save">${flags.saved ? 'Remove offline' : 'Save offline'}</button>
    </div>
    ${d.hint ? `
      <div class="hint-box" id="d-hint">
        <b>Hint</b> (tap to reveal)
        <div class="hint-text">${esc(d.hint)}</div>
      </div>` : ''}
    <div class="desc">${d.summaryHtml ? `<p><i>${d.summaryHtml}</i></p>` : ''}${d.descriptionHtml || ''}</div>
    ${(d.waypoints || []).length ? `<h3>Waypoints</h3>` +
      d.waypoints.map((w) => `
        <div class="wp-row"><b>${esc(w.id)}</b> ${esc(w.type || '')}
          ${w.location ? `· ${w.location.lat.toFixed(5)}, ${w.location.lon.toFixed(5)}` : ''}
          ${w.note ? `<br><span class="note">${esc(w.note)}</span>` : ''}</div>`).join('') : ''}
    <h3>Log this cache</h3>
    <div class="log-form">
      <select id="log-type">
        <option value="found_it">Found it</option>
        <option value="didnt_find_it">Didn't find it</option>
        <option value="note">Write note</option>
      </select>
      <input type="date" id="log-date" value="${new Date().toISOString().slice(0, 10)}">
      <textarea id="log-text" placeholder="TFTC!"></textarea>
      <button class="btn" id="log-submit">Submit log</button>
      <div class="note" id="log-status"></div>
    </div>
    <p class="note"><a href="${esc(d.url)}" target="_blank" rel="noopener">Open on geocaching.com ↗</a></p>
  `;

  const hint = $('d-hint');
  if (hint) hint.onclick = () => hint.classList.toggle('revealed');

  $('d-compass').onclick = () => {
    closeSheet();
    openCompass({ name: d.name, lat: d.lat, lon: d.lon });
  };

  $('d-save').onclick = async () => {
    if (flags.saved) {
      await DB.deleteCache(d.wp);
      flags.saved = false;
    } else {
      await DB.saveCache(d);
      flags.saved = true;
    }
    renderDetail(d, flags);
    refreshSaved();
  };

  $('log-submit').onclick = () => submitLog(d.wp);
}

async function submitLog(wp) {
  const entry = {
    wp,
    type: $('log-type').value,
    text: $('log-text').value.trim(),
    date: $('log-date').value,
  };
  const status = $('log-status');
  if (!entry.text) { status.textContent = 'Write some text first.'; return; }
  $('log-submit').disabled = true;
  try {
    await api('/api/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    status.textContent = 'Log posted ✓';
    $('log-text').value = '';
  } catch (e) {
    if (e.status && e.status < 500 && e.status !== 429) {
      status.textContent = `Rejected: ${e.message}`;
    } else {
      await DB.queueLog(entry);
      status.textContent = 'No connection – log queued, will retry automatically.';
      refreshPendingInfo();
    }
  } finally {
    $('log-submit').disabled = false;
  }
}

function openSheet(html) {
  $('sheet-content').innerHTML = html;
  $('sheet').classList.remove('hidden');
}
function closeSheet() { $('sheet').classList.add('hidden'); }

/* ---------------- pending log queue ---------------- */

async function flushPending() {
  if (state.flushing) return;
  state.flushing = true;
  try {
    const pending = await DB.pendingLogs();
    for (const entry of pending || []) {
      try {
        await api('/api/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wp: entry.wp, type: entry.type, text: entry.text, date: entry.date }),
        });
        await DB.deletePending(entry.id);
      } catch (e) {
        if (e.status && e.status < 500 && e.status !== 429) {
          // permanently rejected – drop it so it does not retry forever
          await DB.deletePending(entry.id);
          showBanner(`Queued log for ${entry.wp} rejected: ${e.message}`, 5000);
        }
        // network/5xx/429: keep and retry next flush
      }
    }
  } finally {
    state.flushing = false;
    refreshPendingInfo();
  }
}

async function refreshPendingInfo() {
  const pending = (await DB.pendingLogs()) || [];
  $('pending-info').textContent = pending.length
    ? `${pending.length} pending log(s) waiting for connection.`
    : 'No pending logs.';
}

/* ---------------- compass ---------------- */

function openCompass(target) {
  state.compassTarget = target;
  $('compass-name').textContent = target.name;
  $('compass').classList.remove('hidden');
  startGeolocation();

  if (typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then((p) => {
      if (p === 'granted') window.addEventListener('deviceorientation', onOrientation);
      else $('compass-sub').textContent = 'Compass permission denied – arrow shows bearing from north.';
    }).catch(() => {});
  } else {
    window.addEventListener('deviceorientationabsolute', onOrientation);
    window.addEventListener('deviceorientation', onOrientation);
  }
  updateCompass();
}

function closeCompass() {
  state.compassTarget = null;
  $('compass').classList.add('hidden');
  window.removeEventListener('deviceorientation', onOrientation);
  window.removeEventListener('deviceorientationabsolute', onOrientation);
}

function onOrientation(e) {
  if (typeof e.webkitCompassHeading === 'number') {
    state.heading = e.webkitCompassHeading;        // iOS: degrees from north, CW
  } else if (e.absolute && e.alpha != null) {
    state.heading = (360 - e.alpha) % 360;         // spec: alpha CCW from north
  }
  updateCompass();
}

function toRad(d) { return (d * Math.PI) / 180; }

function bearingTo(from, to) {
  const φ1 = toRad(from.lat); const φ2 = toRad(to.lat);
  const Δλ = toRad(to.lon - from.lon);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function distanceM(from, to) {
  const R = 6371000;
  const φ1 = toRad(from.lat); const φ2 = toRad(to.lat);
  const Δφ = toRad(to.lat - from.lat); const Δλ = toRad(to.lon - from.lon);
  const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function updateCompass() {
  const t = state.compassTarget;
  if (!t) return;
  if (!state.lastPosition) {
    $('compass-distance').textContent = '— m';
    $('compass-sub').textContent = 'Waiting for GPS…';
    return;
  }
  const here = {
    lat: state.lastPosition.coords.latitude,
    lon: state.lastPosition.coords.longitude,
  };
  const brg = bearingTo(here, t);
  const dist = distanceM(here, t);
  const heading = state.heading ?? 0;

  $('compass-arrow').style.transform = `rotate(${brg - heading - 90}deg)`;
  document.querySelector('#compass-dial').style.transform = `rotate(${-heading}deg)`;
  $('compass-distance').textContent =
    dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)} m`;
  $('compass-sub').textContent =
    `Bearing ${Math.round(brg)}° · GPS ±${Math.round(state.lastPosition.coords.accuracy)} m` +
    (state.heading == null ? ' · no compass, arrow relative to north' : '');
}

/* ---------------- saved tab ---------------- */

async function refreshSaved() {
  const caches = (await DB.allCaches()) || [];
  const list = $('saved-list');
  $('saved-empty').classList.toggle('hidden', caches.length > 0);
  const here = state.lastPosition
    ? { lat: state.lastPosition.coords.latitude, lon: state.lastPosition.coords.longitude }
    : null;
  caches.sort((a, b) => (here ? distanceM(here, a) - distanceM(here, b) : a.name.localeCompare(b.name)));
  list.innerHTML = caches.map((c) => `
    <li data-wp="${esc(c.wp)}">
      <div>
        <div class="l-name">${esc(c.name)}</div>
        <div class="l-sub">${esc(c.wp)} · ${esc(c.type || '')} · D${c.difficulty}/T${c.terrain}</div>
      </div>
      <div class="l-sub">${here && c.lat != null ? fmtDist(distanceM(here, c)) : ''}</div>
    </li>`).join('');
  list.querySelectorAll('li').forEach((li) => {
    li.onclick = () => openDetail(li.dataset.wp);
  });
}

function fmtDist(m) { return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`; }

/* ---------------- settings / status ---------------- */

async function refreshStatus() {
  const card = $('status-card');
  try {
    const s = await api('/api/status');
    card.innerHTML = s.fake
      ? '<b>FAKE MODE</b> – server is generating demo data (GC_FAKE=1).'
      : (s.loggedIn
        ? `Signed in to geocaching.com as <b>${esc(s.username)}</b>.`
        : `<span class="error-text">Not signed in: ${esc(s.error || 'unknown error')}</span>`);
  } catch (e) {
    card.innerHTML = `<span class="error-text">Server unreachable: ${esc(e.message)}</span>`;
  }
}

/* ---------------- boot ---------------- */

function initTabs() {
  document.querySelectorAll('#tabbar button').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('#tabbar button').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      btn.classList.add('active');
      $(btn.dataset.tab).classList.add('active');
      if (btn.dataset.tab === 'tab-saved') refreshSaved();
      if (btn.dataset.tab === 'tab-settings') { refreshStatus(); refreshPendingInfo(); }
      if (btn.dataset.tab === 'tab-map') setTimeout(() => state.map.invalidateSize(), 60);
    };
  });
}

async function boot() {
  try {
    state.config = await api('/api/config');
  } catch { /* offline start: map with OSM fallback still works from tile cache */ }

  initMap();
  initTabs();

  $('btn-locate').onclick = () => {
    startGeolocation();
    setFollow(true);
    if (state.lastPosition) {
      state.map.panTo([state.lastPosition.coords.latitude, state.lastPosition.coords.longitude]);
    }
  };
  $('sheet-backdrop').onclick = closeSheet;
  $('sheet-close').onclick = closeSheet;
  $('compass-close').onclick = closeCompass;
  $('mapset').value = state.mapset;
  $('mapset').onchange = (e) => {
    state.mapset = e.target.value;
    localStorage.setItem('mapset', state.mapset);
    state.map.removeLayer(state.tileLayer);
    state.tileLayer = tileLayerFor(state.mapset, state.config.mapyApiKey).addTo(state.map);
  };
  $('btn-flush').onclick = flushPending;
  $('btn-clear-tiles').onclick = async () => {
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'clear-tiles' });
      showBanner('Tile cache cleared', 2000);
    }
  };

  window.addEventListener('online', flushPending);
  flushPending();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
