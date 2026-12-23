/* What the native tabs, lists and settings show (ios/App/Screens.swift draws it).
 *
 * A screen is { title, sections: [{ title, footer, rows }], menu, refresh, empty }.
 * A row is { id, kind, title, ... }, see `Row` in ScreenModel.swift; values are strings.
 * app.js still draws the cache page and the log form into its own hidden sheet, and
 * they are read and operated there: one set of rules for drafts, sending and errors.
 * While a native screen is visible it is rebuilt every second and sent if it changed,
 * so whatever app.js does in the meantime shows up without extra wiring.
 */
window.GCUI = function createUI(call) {
  'use strict';

  let isNative = false;         // false in tests of the web screens
  let tab = 'tab-map';
  let presented = null;         // 'live' or 'filter', shown over the map
  let cacheOpen = false;        // the page of a cache, or the form to change a sent log
  let path = [];                // pages opened from it: 'cache-log', 'cache-logs', …
  let licenses = '';
  let card = null;              // the cache tapped on the map
  let mine = null;              // the user's own logs on that cache: { wp, logs, error }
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

  /* ---- cache page ---- */

  const ENTRY_TYPES = ['found_it', 'didnt_find_it', 'note'];
  const plain = (id) => { const n = $(id).cloneNode(true); n.querySelectorAll('details').forEach((x) => x.remove()); return n.textContent.trim(); };
  const isError = (id) => !!$(id).querySelector('details, .error-text');

  // The log form of app.js: `log` for a new one, `edit` for one already sent.
  function formRows(form, type) {
    const status = plain(`${form}-status`);
    const send = $(form === 'log' ? 'log-submit' : 'edit-save');
    return [
      { id: 'type', kind: 'segments', title: '', value: type, options: ENTRY_TYPES.map((t) => ({ value: t, label: t === 'didnt_find_it' ? 'DNF' : T(t) })) },
      { id: 'date', kind: 'date', title: T('date'), value: $(`${form}-date`).value },
      { id: 'text', kind: 'editor', title: form === 'log' ? 'TFTC!' : '', value: $(`${form}-text`).value },
      button('send', send.textContent, { isProminent: true, isDisabled: send.disabled }),
      ...(status ? [{ id: 'status', kind: 'text', title: status, isDanger: isError(`${form}-status`) }] : []),
    ];
  }
  function changeForm(form, id, value) {
    if (id === 'type') document.querySelector(`.log-form [data-t="${value}"]`).onclick();
    else {
      const field = $(`${form}-${id}`);
      field.value = value;
      const changed = field.oninput || field.onchange;
      if (changed) changed({ target: field });
    }
  }

  function logEntry(log, id, more) {
    const { g, c, label } = logInfo(log.type);
    return { id, kind: 'log', title: log.author || label, subtitle: [log.author && label, log.date].filter(Boolean).join(' · '),
      badge: { text: g, color: c }, text: htmlToText(log.text || ''), ...(log.images && log.images.length && { images: log.images }), ...more };
  }

  const point = (p) => gcCoords(p.lat, p.lon);

  function cachePage({ d, flags }) {
    const t = typeInfo(d.type);
    const here = d.lat != null && herePos();
    const link = (id, title, trailing) => ({ id, kind: 'link', title, ...(trailing && { trailing }) });
    const unfinished = !!savedForm(d.wp);
    const facts = [[T('difficulty'), d.difficulty], [T('terrain'), d.terrain], [T('size'), d.size], ['♥', d.favorites ?? 0], ['☺', d.logCounts && d.logCounts.found_it]];
    return { title: d.wp, sections: [
      { rows: [
        { id: 'head', kind: 'header', title: d.name || d.wp, badge: { text: d.found ? '☺' : t.glyph, color: d.found ? '#f9a825' : t.color },
          subtitle: [typeLabel(d.type), d.author && `${T('placed_by')} ${d.author}`, d.hidden].filter(Boolean).join(' · '),
          note: [d.status && d.status !== 'enabled' && `⚠ ${T(d.status === 'archived' ? 'st_archived' : 'st_disabled')}`, flags.offline && T('offline_copy'), flags.partial && plain('d-updating').replace(/^· /, '')].filter(Boolean).join(' · '),
          options: facts.filter(([, v]) => v != null && v !== '').map(([label, value]) => ({ label, value: String(value) })) },
        ...(d.lat != null ? [{ id: 'coords', kind: 'item', title: point(d), subtitle: T('tap_to_copy'),
          ...(here && { trailing: fmtDist(distanceM(here, d)), detail: T('directions').split(' ')[Math.round(bearingTo(here, d) / 45) % 8] }) }] : []),
      ] },
      { rows: [
        button('cache-log', unfinished ? T('log_unfinished') : T('log_geocache'), { isProminent: true }),
        ...(d.lat != null ? [{ id: 'go', kind: 'actions', title: '', options: [['compass', T('compass')], ['mapy', T('mapy_go')], ['mapy-show', T('mapy_see')]].map(([value, label]) => ({ value, label })) }] : []),
      ] },
      { rows: [
        ...(d.hint ? [{ id: 'hint', kind: 'reveal', title: T('hint'), text: d.hint }] : []),
        ...(descriptionHTML(d) ? [link('cache-desc', T('description'))] : [{ id: 'nodesc', kind: 'text', title: T(flags.partial && !flags.failed ? 'loading' : 'no_desc') }]),
        link('cache-logs', T('recent_logs'), d.recentLogs && d.recentLogs.length ? `${logInfo(d.recentLogs[0].type).g} ${d.recentLogs[0].date || ''}` : ''),
        link('cache-mine', T('my_log')),
        ...((d.waypoints || []).length ? [link('cache-points', T('waypoints'), String(d.waypoints.length))] : []),
      ] },
      { rows: [
        button('save', flags.saved ? T('remove_offline') : T('save_offline'), { isDanger: !!flags.saved, isDisabled: !!flags.partial && !flags.saved }),
        button('web', T('open_gc')),
      ] },
    ] };
  }

  // Pages below the cache page show nothing for the moment when another cache is being opened.
  const page = (title, build) => () => ({ title: T(title), ...(state.detail ? build(state.detail) : { sections: [] }) });
  const listOr = (rows, empty) => ({ sections: [{ rows }], empty });

  /* ---- over the map ---- */

  function mapCard(wp) {
    const c = state.cacheData.get(wp);
    if (!c) return undefined;
    const { id, title, badge, trailing } = cacheRow(c, herePos());
    return { id, kind: 'item', title, badge, note: c.status && c.status !== 'enabled' ? `⚠ ${T(c.status === 'archived' ? 'st_archived' : 'st_disabled')}` : '',
      options: [[T('distance'), trailing], ['D', c.difficulty], ['T', c.terrain], [T('size'), c.size], ['♥', c.favorites ?? 0]]
        .filter(([, v]) => v != null && v !== '').map(([label, value]) => ({ label, value: String(value) })) };
  }

  const screens = {
    map: () => ({
      texts: { search: T('search_ph'), clear: T('map_clear'), list: T('seg_list'), filters: T('filters'), more: T('map_more'), locate: T('map_locate'),
        nearest: T('map_nearest'), radar: 'Radar', live: T('map_live'), save: T('map_save'), close: T('close') },
      filterCount: activeFilterCount(),
      isRadarOn: state.radar.on, isLive: state.live, isFollowing: !!state.follow,
      ...(shown('search-spinner') && { busy: $('search-spinner').textContent.trim() }),
      ...(shown('radar-alert') && { alert: [...$('radar-alert').childNodes].map((x) => x.textContent.trim()).join(' – ') }),
      ...(state.navTarget && { target: { name: state.navTarget.name, distance: $('nav-chip-dist').textContent } }),
      places: shown('search-results') ? [...document.querySelectorAll('#search-results li')].map((li, i) => ({ id: li.dataset.i ? String(i) : '',
        title: (li.firstElementChild || li).textContent, ...(li.children[1] && { subtitle: li.children[1].textContent }) })) : [],
      ...(card && { card: mapCard(card) }),
    }),

    licenses: () => ({ title: T('licenses'), sections: [], html: `<pre style="white-space:pre-wrap;font:-apple-system-footnote">${esc(licenses)}</pre>` }),

    cache() {
      const code = $('sheet-code').textContent;
      if (state.detail) return cachePage(state.detail);
      if ($('edit-text')) return { title: T('edit_log_title'), sections: [{ title: `${$('sheet-content').querySelector('h2').textContent} · ${code}`, rows: formRows('edit', editType) }] };
      return { title: code, sections: [], empty: plain('sheet-content') };        // loading, or why it failed
    },
    'cache-log': page('log_geocache', ({ d }) => ({ sections: $('log-text') ? [{ title: d.name, rows: formRows('log', logFormType) }] : [] })),
    'cache-desc': page('description', ({ d }) => ({ sections: [], html: descriptionHTML(d) })),
    'cache-logs': page('recent_logs', ({ d }) => listOr((d.recentLogs || []).map((l, i) => logEntry(l, `l${i}`)), d.recentLogs ? T('no_logs') : plain('body-logs'))),
    'cache-mine': page('my_log', ({ d }) => {
      const known = mine && mine.wp === d.wp ? mine : {};
      return listOr((known.logs || []).map((l, i) => logEntry({ ...l, author: '' }, `m${i}`, l.ref && { trailing: T('edit') })), known.error || T(known.logs ? 'my_log_none' : 'loading'));
    }),
    'cache-points': page('waypoints', ({ d }) => ({ sections: d.waypoints.map((w, i) => ({
      title: `${w.id} · ${w.type || ''}`, footer: w.note || '',
      rows: w.location ? [{ id: `copy${i}`, kind: 'item', title: point(w.location), subtitle: T('tap_to_copy') }, button(`go${i}`, T('compass'))] : [{ id: `none${i}`, kind: 'text', title: '—' }],
    })) })),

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
          { rows: [picker('lang-select', 'language', localStorage.getItem('lang') || 'auto'), ...(window.GCNative.map.isOn() ? [button('licenses', T('licenses'))] : [])] },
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
    await (name === 'map' ? call('mapScreen', { json: text }) : call('uiScreen', { name, json: text }));
  }
  const visible = () => (cacheOpen ? path[path.length - 1] || 'cache' : presented || (tab !== 'tab-map' ? tab : window.GCNative.map.isOn() ? 'map' : null));
  async function update() {
    const name = isNative && visible();
    if (!name) return;
    await send(name);
    if (path.length && cacheOpen) await send('cache');       // seen while swiping back
  }
  const updateSoon = () => update().catch(() => {});

  /* ---- taps and changes ---- */

  async function pendingLog(id) { return (await DB.pendingLogs()).find((p) => `p${p.id}` === id); }

  async function openPage(name) {
    if (path[path.length - 1] === name) return;       // a double tap
    path = [...path, name];
    delete sent[name];
    await send(name);
    await call('uiPath', { path });
  }

  async function loadMine(wp) {
    if (mine && mine.wp === wp && mine.logs) return;
    mine = { wp };
    try { mine.logs = (await api(`/api/cache/${wp}/mylogs`)).logs || []; } catch (e) { mine.error = friendlyError(e); }
  }

  const actions = {
    async cache(id, event, value) {
      if (!state.detail) {
        if (id === 'send') return press('edit-save');
        return event === 'change' ? changeForm('edit', id, value) : undefined;
      }
      const { d, flags } = state.detail;
      switch (id) {
        case 'cache-log':
          if (!$('log-text')) toggleLogForm(d);
          return openPage(id);
        case 'cache-logs':
          await openPage(id);
          return $('body-logs').dataset.loaded ? undefined : loadLogs(d, flags);
        case 'cache-mine':
          await openPage(id);
          return loadMine(d.wp);
        case 'cache-desc': case 'cache-points': return openPage(id);
        case 'coords': return press('d-coords');
        case 'go': return press(`d-${value}`);
        case 'save': return press('d-save');
        case 'web': return window.open(d.url, '_blank');
        default: return undefined;
      }
    },
    'cache-log'(id, event, value) {
      if (id === 'send') return press('log-submit');
      return event === 'change' ? changeForm('log', id, value) : undefined;
    },
    'cache-mine'(id) {
      const log = mine.logs[Number(id.slice(1))];
      if (log.ref) openLogEditor({ ...log, name: state.detail.d.name, wp: mine.wp });
    },
    'cache-points'(id) {
      const { d } = state.detail;
      const w = d.waypoints[Number(id.replace(/\D/g, ''))];
      if (id.startsWith('copy')) return copyCoords(w.location.lat, w.location.lon);
      closeSheet();
      return openCompass({ name: `${d.wp} ${w.id}`, lat: w.location.lat, lon: w.location.lon });
    },

    live: (id) => openDetail(id),

    map(id, event, value) {
      const input = $('search-input');
      if (id === 'search') {
        input.value = value;
        return event === 'submit' ? input.onkeydown({ key: 'Enter' }) : input.oninput();
      }
      if (id === 'card') return openDetail(card);
      if (id === 'uncard') { card = null; return undefined; }
      if (id === 'list') return setView('list');
      if (id === 'busy') { const stop = $('search-spinner').onclick; return stop && stop(); }
      if (id === 'place') { const found = document.querySelector(`#search-results li[data-i="${Number(value)}"]`); return found && found.onclick(); }
      const buttons = { clear: 'search-clear', filter: 'btn-filter', locate: 'btn-locate', nearest: 'btn-nearest', radar: 'btn-radar', live: 'btn-live', save: 'btn-savearea',
        target: 'nav-chip-open', untarget: 'nav-chip-clear', alert: 'radar-alert' };
      press(buttons[id]);          // some run for minutes: not waited for
      return undefined;
    },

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
      if (id === 'licenses') { licenses = await call('mapLicenses'); return window.GCNative.ui.present('licenses'); }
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
      if (shown('map-banner')) this.say($('map-banner').textContent);
      if (!$('sheet').classList.contains('hidden')) this.sheet(true);        // from a tapped notification
      if (answer.tab !== 'tab-map') document.querySelector(`[data-tab="${answer.tab}"]`).click();      // after a reload
    },
    tabbed(id) {
      if (tab !== id) { delete ranks.saved; tab = id; }
      if (isNative) { call('uiTab', { id }).catch(() => {}); updateSoon(); }
    },
    isOn: () => isNative,
    sheet(open) {
      if (!isNative) return;
      if (open) { path = []; delete sent.cache; mine = null; }       // also when one page replaces another
      cacheOpen = open;
      const form = open && !!state.draftEdit && state.draftEdit.wp === $('sheet-code').textContent;
      setTimeout(async () => {                      // app.js fills the page right after opening it
        if (cacheOpen !== open) return;
        if (open) await send('cache');
        await call('uiCache', { open });
        if (form && state.detail && $('log-text')) await openPage('cache-log');
      }, 0);
    },
    changed: updateSoon,
    mapTapped({ wp, place }) {
      if (place) removeSearchPin();
      else card = wp || null;
      updateSoon();
    },
    // The compass opens next: nothing may be in its way.
    leave() { if (isNative && presented) { presented = null; call('uiPresent', { name: '' }).catch(() => {}); } },
    // Returns whether the app shows it itself.
    present(name) {
      if (!isNative) return false;
      presented = name;
      delete ranks.live;
      delete sent[name];
      send(name).then(() => call('uiPresent', { name })).catch(() => {});
      return true;
    },
    say(text, ms) { if (isNative && visible()) call('uiSay', { text, seconds: (ms || 4000) / 1000 }).catch(() => {}); },

    // The radar's own alert is over the map already.
    sayElsewhere(text, ms) { if (visible() !== 'map') this.say(text, ms); },

    /* called by Swift */
    cacheClosed() { if (cacheOpen) closeSheet(); },
    pathChanged(names) { path = names; updateSoon(); },
    dismissed(name) { if (presented === name) presented = null; updateSoon(); },
    async act(name, id, event, value) {
      try {
        const work = actions[name](id, event, value);
        updateSoon();         // shows that something is going on
        await work;
      } finally { delete sent[name]; updateSoon(); }
    },
  };
};
