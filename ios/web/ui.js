/* What the native tabs, lists and settings show (ios/App/Screens.swift draws it).
 *
 * A screen is { title, sections: [{ title, footer, rows }], menu, refresh, empty }.
 * A row is { id, kind, title, ... }, see `Row` in ScreenModel.swift; values are strings.
 * While a native screen is visible it is rebuilt every second and sent if it changed,
 * so whatever app.js does in the meantime shows up without extra wiring.
 */
window.GCUI = function createUI(call) {
  'use strict';

  let isNative = false;         // false in tests of the web screens
  let tab = 'tab-map';
  let presented = null;         // 'live' or 'filter', shown over the map
  let sheetOpen = false;        // a cache or log form of the web view is in front
  let backToList = false;       // the cache in front was opened from the list over the map
  const sent = {};
  const ranks = {};

  const lines = (html) => html.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]*>/g, '');
  const shown = (id) => !$(id).classList.contains('hidden');
  const button = (id, title, more) => ({ id, kind: 'button', title, ...more });
  const press = (id) => $(id).onclick();

  // Rows keep their place while the list is open, or it would jump under the finger as you walk.
  function inOrder(name, rows) {
    const old = ranks[name] || new Map();
    const place = (r) => old.get(r.id) ?? old.size;
    rows.sort((a, b) => place(a) - place(b) || a.dist - b.dist);
    ranks[name] = new Map(rows.map((r, i) => [r.id, i]));
    return rows.map(({ dist, ...row }) => row);
  }

  function cacheRow(c, here, isSaved) {
    const t = typeInfo(c.type);
    const known = here && c.lat != null;
    const age = isSaved ? [...new DOMParser().parseFromString(savedAgeHTML(c), 'text/html').querySelectorAll('span')].map((s) => s.textContent) : [];
    return {
      id: c.wp, kind: 'item', title: c.name || c.wp,
      subtitle: [c.wp, `D${c.difficulty ?? '?'} T${c.terrain ?? '?'}`, c.size, ...age].filter(Boolean).join(' · '),
      badge: { text: c.found ? '☺' : t.glyph, color: c.found ? '#f9a825' : t.color },
      ...(known && { trailing: fmtDist(distanceM(here, c)), detail: T('directions').split(' ')[Math.round(bearingTo(here, c) / 45) % 8] }),
      dist: known ? distanceM(here, c) : 1e12,
      ...(isSaved && { canDelete: true }),
    };
  }

  function logRow(log, id, more) {
    const known = state.cacheData.get(log.wp);
    const { g, c, label } = logInfo(log.type);
    return { id, kind: 'item', title: log.name || (known && known.name) || log.wp, badge: { text: g, color: c },
      subtitle: [label, log.date, (log.text || '').replace(/\s+/g, ' ').slice(0, 80)].filter(Boolean).join(' · '), ...more };
  }

  const screens = {
    live() {
      const here = herePos() || (({ lat, lng }) => ({ lat, lon: lng }))(state.map.getCenter());
      const rows = [...state.cacheData.values()].filter(matchesFilter).map((c) => cacheRow(c, here));
      const nearest = rows.sort((a, b) => a.dist - b.dist).slice(0, 150);
      return { title: T('seg_list'), sections: [{ rows: inOrder('live', nearest) }], empty: lines(T('live_empty')) };
    },

    'tab-saved'() {
      const caches = state.savedCaches || [];
      const here = herePos();
      const running = srefresh.running && $('btn-refresh-saved').textContent;
      return {
        title: T('saved_title'), empty: state.savedCaches ? lines(T('saved_empty')) : '',
        sections: [
          ...(running ? [{ rows: [button('refresh', running)] }] : []),
          { rows: inOrder('saved', caches.map((c) => cacheRow(c, here, true))) },
        ],
        menu: caches.length ? [
          button('refresh', T('refresh_all')), button('gpx', T('export_gpx')),
          ...(caches.some((c) => c.found) ? [button('delete-found', T('del_found'), { isDanger: true })] : []),
          button('delete-all', T('del_all'), { isDanger: true }),
        ] : [],
      };
    },

    async 'tab-logs'() {
      const pending = await DB.pendingLogs();
      const waiting = pending.map((p) => logRow(p, `p${p.id}`, {
        trailing: p.draft ? T('draft') : T('waiting'), canDelete: true, ...(p.error && { note: p.error }),
      }));
      if (pending.some((p) => !p.draft)) waiting.push(button('flush', T('retry_pending')));
      const logs = myLogs().map((l, i) => logRow(l, `s${i}-${l.ref || l.at}`));
      return {
        title: T('logs_title'), empty: lines(T('logs_empty')),
        sections: [
          ...(waiting.length ? [{ title: T('logs_waiting'), rows: waiting }] : []),
          ...(logs.length ? [{ title: T('logs_sent'), rows: logs }] : []),
        ],
      };
    },

    'tab-settings'() {
      const status = $('status-card').cloneNode(true);
      status.querySelectorAll('.nat').forEach((n) => n.remove());
      const account = $('nat-account');
      const about = document.querySelector('.nat .note');
      const picker = (id, title, value) => ({ id, kind: 'picker', title: T(title), value,
        options: [...$(id).options].map((o) => ({ value: o.value, label: o.textContent })) });
      return {
        title: T('settings_title'),
        sections: [
          { title: 'geocaching.com', rows: [
            { id: 'status', kind: 'text', title: status.textContent.trim() },
            ...(account ? [button('account', account.textContent)] : []),
          ] },
          { title: T('seg_map'), footer: about ? about.textContent : '', rows: [
            picker('mapset', 'map_style', state.mapset),
            { id: 'mapy-key', kind: 'field', title: T('mapy_key'), value: localStorage.getItem('mapyKey') || '' },
          ] },
          { title: T('osm_title'), footer: $('osm-status').innerText.trim(), rows: [
            ...(shown('btn-osm-dl') ? [button('btn-osm-dl', $('btn-osm-dl').textContent)] : []),
            ...(shown('btn-osm-del') ? [button('btn-osm-del', $('btn-osm-del').textContent, { isDanger: true })] : []),
          ] },
          { title: T('offline_maps'), rows: [
            button('btn-basemap', $('btn-basemap').textContent), button('btn-clear-tiles', T('clear_tiles')),
          ] },
          { title: 'Radar', rows: [
            picker('radar-radius', 'radar_dist', String(state.radar.radius)), button('btn-test-sound', T('test_sound')),
          ] },
          { rows: [picker('lang-select', 'language', localStorage.getItem('lang') || 'auto')] },
        ],
      };
    },

    filter() {
      const f = state.filters;
      const toggle = (id, title, on, badge) => ({ id, kind: 'toggle', title, value: on ? '1' : '0', badge });
      const slider = (id, title, value) => ({ id, kind: 'slider', title: T(title), value: String(value), min: 1, max: 5, step: 0.5 });
      return {
        title: T('filters'),
        sections: [
          { title: T('list_filters'), rows: [
            toggle('hideFound', T('hide_found'), f.hideFound), toggle('hideDisabled', T('hide_disabled'), f.hideDisabled),
            slider('maxD', 'max_d', f.maxD), slider('maxT', 'max_t', f.maxT),
          ] },
          { title: T('cache_types'), rows: [
            button('only-tradi', T('only_tradi')), button('all', T('everything')),
            ...FILTER_CHIP_TYPES.map((t) => toggle(`type-${t}`, typeLabel(t), f.types.includes(t), { text: typeInfo(t).glyph, color: typeInfo(t).color })),
          ] },
        ],
      };
    },
  };

  async function send(name) {
    const screen = await screens[name]();
    const text = JSON.stringify(screen);
    if (sent[name] === text) return;
    sent[name] = text;
    await call('uiScreen', { name, json: text });
  }
  const visible = () => presented || (sheetOpen || tab === 'tab-map' ? null : tab);
  async function update() {
    const name = isNative && visible();
    if (name) await send(name);
  }
  const updateSoon = () => update().catch(() => {});

  /* ---- taps and changes ---- */

  async function pendingLog(id) { return (await DB.pendingLogs()).find((p) => `p${p.id}` === id); }

  const actions = {
    live: (id) => openDetail(id),

    async 'tab-saved'(id, event) {
      if (event === 'delete') { await DB.deleteCache(id); return refreshSaved(); }
      const buttons = { refresh: refreshAllSaved, gpx: exportSavedGPX, 'delete-found': () => press('btn-del-found'), 'delete-all': () => press('btn-del-all') };
      if (id === 'refresh') { buttons.refresh(); return undefined; }        // runs for minutes: do not wait for it
      return buttons[id] ? buttons[id]() : openDetail(id);
    },

    async 'tab-logs'(id, event) {
      if (id === 'flush') return flushPending();
      if (id.startsWith('s')) {
        const log = myLogs()[Number.parseInt(id.slice(1), 10)];
        return log.ref ? openLogEditor(log) : openDetail(log.wp);
      }
      const log = await pendingLog(id);
      if (!log) return undefined;
      if (event === 'delete') return window.confirm(T('confirm_del_log')) ? deletePendingLog(log) : undefined;
      if (log.draft) state.draftEdit = log;
      return openDetail(log.wp);
    },

    async 'tab-settings'(id, event, value) {
      if (id === 'account') return press('nat-account');
      if (id === 'mapy-key') { localStorage.setItem('mapyKey', value.trim()); return location.reload(); }
      if (event !== 'change') { press(id); return undefined; }
      $(id).value = value;
      return $(id).onchange({ target: $(id) });
    },

    filter(id, event, value) {
      const f = state.filters;
      if (id === 'only-tradi') f.types = ['traditional'];
      else if (id === 'all') state.filters = { ...DEFAULT_FILTERS, types: [...FILTER_CHIP_TYPES], hideDisabled: false };
      else if (id.startsWith('type-')) {
        const type = id.slice(5);
        f.types = f.types.filter((t) => t !== type).concat(value === '1' ? type : []);
      } else f[id] = id.startsWith('max') ? Number(value) : value === '1';
      saveFilters(); applyFilters(); refreshChipLabel();
    },
  };

  setInterval(updateSoon, 1000);

  return {
    /* called by app.js */
    async start() {
      const tabs = ['map', 'logs', 'saved', 'settings'].map((t) => ({ id: `tab-${t}`, title: document.querySelector(`[data-tab="tab-${t}"] span`).textContent }));
      const answer = await call('uiReady', { tabs, done: T('done'), close: T('close'), remove: T('remove') });
      isNative = !!(answer && answer.tab);
      if (!isNative) return;
      document.documentElement.classList.add('native-ui');
      state.map.invalidateSize();
      if (answer.tab !== 'tab-map') document.querySelector(`[data-tab="${answer.tab}"]`).click();      // after a reload
    },
    tabbed(id) {
      if (tab !== id) { delete ranks.saved; tab = id; }
      if (isNative) { call('uiTab', { id }).catch(() => {}); updateSoon(); }
    },
    sheet(open) {
      if (sheetOpen === open) return;
      sheetOpen = open;
      if (!isNative) return;
      if (open) { backToList = presented === 'live'; presented = null; }
      call('uiSheet', { open }).catch(() => {});
      updateSoon();
      if (!open) setTimeout(() => { if (backToList && !sheetOpen) this.present('live', true); backToList = false; }, 50);
    },
    changed: updateSoon,
    // The compass opens next: nothing may be in its way.
    leave() { backToList = false; },
    // Returns whether the app shows it itself.
    present(name, again) {
      if (!isNative) return false;
      presented = name;
      if (!again) delete ranks.live;
      delete sent[name];
      send(name).then(() => call('uiPresent', { name })).catch(() => {});
      return true;
    },
    say(text, ms) { if (isNative && visible()) call('uiSay', { text, seconds: (ms || 4000) / 1000 }).catch(() => {}); },

    /* called by Swift */
    dismissed(name) { if (presented === name) presented = null; updateSoon(); },
    async act(name, id, event, value) {
      try { await actions[name](id, event, value); } finally { delete sent[name]; updateSoon(); }
    },
  };
};
