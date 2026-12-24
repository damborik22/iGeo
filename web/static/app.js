/* cgeo web – Cachly-inspired UI.
 * Live tab (map/list + filters), saved tab, settings.
 * Teardrop type-colored pins, callout cards, detail sheet with hint and
 * quick log on top, Mapy.cz navigation handoff, offline log queue,
 * radar mode with proximity alerts (screen must stay on – iOS PWA limit).
 */

'use strict';

const APP_VERSION = '0.1.15';

/* ---------------- i18n ---------------- */

const STR = {
  en: {
    seg_map: 'Map', seg_list: 'List', tab_live: 'Live', tab_saved: 'Saved', tab_settings: 'Settings',
    search_ph: 'GC code, place, or coordinates',
    filters: 'Filters', cache_types: 'Cache types', list_filters: 'List filters',
    only_tradi: 'Traditionals only', everything: 'Everything', done: 'Done',
    hide_found: 'Hide found', hide_disabled: 'Hide disabled',
    max_d: 'Max difficulty', max_t: 'Max terrain',
    saved_title: 'Saved', saved_empty: 'Nothing saved yet.<br>Open a cache and tap “Save offline”.',
    live_empty: 'No caches loaded here yet.<br>Pan the map to search this area.',
    settings_title: 'Settings', map_style: 'Map style', language: 'Language',
    radar_dist: 'Radar alert distance', test_sound: 'Test radar sound',
    no_pending: 'No pending logs.', pending_n: '{0} pending log(s):', retry_pending: 'Retry pending logs',
    offline_maps: 'Offline maps', clear_tiles: 'Clear cached map tiles',
    basemap_btn: 'Download Czechia base map (~60 MB)',
    basemap_done: 'Czechia base map: downloaded {0} — tap to refresh',
    basemap_needs_key: 'Base map needs the Mapy.com API key.',
    basemap_progress: 'Downloading… {0} tiles — tap to cancel',
    basemap_stored: 'Czechia base map stored ({0} tiles).',
    basemap_cancelled: 'Base map cancelled ({0} tiles kept).',
    tiles_cleared: 'Tile cache cleared',
    status_signed: 'Signed in to geocaching.com as <b>{0}</b>{1}.',
    status_fake: '<b>FAKE MODE</b> – server is generating demo data (GC_FAKE=1).{1}',
    status_not_signed: 'Not signed in: {0}', server_unreachable: 'Server unreachable: {0}',
    finds_suffix: ' · <b>☺ {0}</b> finds',
    difficulty: 'Difficulty', terrain: 'Terrain', size: 'Size',
    placed_by: 'Placed by', on_date: 'on',
    log_geocache: 'Log Geocache', found_it: 'Found it', note: 'Note', submit_log: 'Submit log',
    hint: 'Hint', description: 'Description', recent_logs: 'Recent logs', waypoints: 'Waypoints',
    save_offline: 'Save offline', remove_offline: 'Remove offline copy',
    open_gc: 'Open on geocaching.com ↗', offline_copy: 'offline copy',
    osm_style: 'OSM offline (ČR)',
    osm_title: 'Offline OSM map of Czechia', mapy_show: 'Show in Mapy.cz',
    osm_build: 'Prepare OSM map on server', osm_rebuild: 'Update OSM map on server',
    osm_dl: 'Download OSM map to phone (~{0} MB)', osm_dl_resume: 'Resume download to phone',
    osm_dl_progress: 'Downloading… {0} % of {1} MB — tap to pause',
    osm_dl_done: 'OSM map of Czechia stored on the phone — works with no signal.',
    osm_dl_failed: 'Map download interrupted ({0}) — tap again to resume.',
    osm_del: 'Delete OSM map from phone',
    osm_srv_building: 'Server: building the map… {0}', osm_srv_error: 'Server: build failed – {0}',
    osm_srv_ready: 'Server: ready ({0} MB, data from {1})', osm_srv_none: 'Server: not prepared yet',
    osm_phone_ready: 'Phone: stored ({0} MB, data from {1}) ✓', osm_phone_partial: 'Phone: {0} % downloaded',
    osm_phone_none: 'Phone: not downloaded', osm_newer: 'A newer map is ready on the server.',
    osm_server_missing: 'OSM map not prepared yet – Settings › Offline maps › Prepare.',
    osm_not_on_phone: 'OSM map is not stored on the phone and the server is unreachable.',
    lock: 'Lock', hold_unlock: 'Hold to unlock',
    locked_tip: 'Locked: the screen stays on and taps are ignored. Hold the button 2 s to unlock. Tip: iPhone Guided Access (triple-click the side button) also blocks the home swipe.',
    del_found: 'Delete found', del_all: 'Delete all',
    confirm_del_found: 'Delete {0} found caches from offline storage?',
    confirm_del_all: 'Delete all {0} saved caches from offline storage?',
    to_map: 'Map',
    refresh_all: 'Refresh all', refreshing_n: 'Refreshing {0}/{1} — tap to stop',
    refreshed_n: 'Refreshed {0} saved caches.', age_today: 'updated today',
    age_days: '{0} d old', age_months: '{0} mo old', st_archived: 'archived', st_disabled: 'disabled',
    app_ver: 'app', server_ver: 'server', ver_mismatch: 'versions differ – restart the app (close it fully and reopen)',
    tech_details: 'Technical details',
    err_network: 'No connection to your server. Check signal and that Tailscale is on.',
    err_already_found: 'You have already logged this cache as found on geocaching.com.',
    err_log_rejected: 'geocaching.com did not accept the log: {0}',
    err_rate_limited: 'geocaching.com is limiting requests right now. Try again in a minute.',
    err_premium: 'This is a Premium-only cache; it needs a Premium account.',
    err_login: 'Could not sign in to geocaching.com. Check the username and password in the server .env file.',
    err_gc_failed: 'geocaching.com did not answer as expected. Try again later.',
    err_server: 'Something went wrong on your server. Try again later.',
    err_generic: 'Something went wrong. Try again.',
    queued_server_friendly: 'The log could not be sent right now. It is saved and will be sent automatically.',
    tab_logs: 'Logs', logs_title: 'My logs', logs_waiting: 'Waiting to upload', logs_sent: 'Sent from this app',
    logs_empty: 'No logs sent from this app yet.<br>Older logs: open the cache › My log.',
    my_log: 'My log', my_log_none: 'You have no log on this cache yet.', waiting: 'waiting',
    edit_log_title: 'Edit log', save_changes: 'Save changes', log_saved: 'Changes saved on geocaching.com ✓',
    coords_copied: 'Coordinates copied:', coords_copied_mapy: 'Coordinates copied too – with no signal, paste them into Mapy search.',
    updating: 'updating…', loading: 'Loading…', no_desc: 'No description stored.', compass: 'Compass',
    navigate: 'Navigate', close: 'Close', mapy_nav: 'Navigate in Mapy.cz',
    gps_waiting: 'Waiting for GPS…', bearing: 'Bearing {0}°',
    no_compass_note: ' · no compass, arrow relative to north',
    compass_denied: 'Compass permission denied – arrow relative to north.',
    quicklog_btn: 'Found it! (save draft)', quicklog_saved: '✓ Draft saved — finish it in Settings',
    draft: 'Draft', edit: 'Edit',
    no_unfound_nearby: 'No unfound caches loaded nearby.',
    zoom_in: 'Zoom in to load caches', searching: 'Searching…',
    live_on: 'Live loading ON – caches load as you pan.',
    live_off: 'Live loading PAUSED – pan freely, no requests to geocaching.com.',
    radar_on: 'Radar on – alerts within {0} m. Keep the app open.', radar_off: 'Radar off',
    radar_away: '{0} m away · tap to open',
    rate_limited_some: 'geocaching.com rate limit – some results missing',
    search_failed: 'Search failed: {0}',
    throttling: 'geocaching.com is throttling requests right now.',
    retrying_in: 'Retrying automatically in <b id="rl-count">{0}</b> s…',
    saving_n: 'Saving {0}/{1} — tap to cancel',
    tiles_n: 'Map tiles {0}/{1} — tap to cancel',
    rate_pause: 'Rate limited — resuming in {0} s ({1}/{2})',
    throttle_stop: 'geocaching.com keeps throttling — stopping here. Retry later.',
    saved_n: 'Saved {0} caches for offline.', save_cancelled: 'Cancelled — {0} saved.',
    tiles_stored: ' {0} map tiles stored.', failed_n: ' {0} failed.', skipped_cap: ' {0} skipped (max {1} per run).',
    no_logs: 'No logs found.', logs_failed: 'Could not load logs: {0}',
    write_text_first: 'Write some text first.', log_posted: 'Log posted ✓',
    log_rejected: 'Rejected: {0}',
    already_queued: 'This log is already queued – it will upload automatically.',
    queued_busy: 'geocaching.com is busy – log queued, will upload automatically.',
    queued_server: 'Posting failed on the server – log queued for retry. ({0})',
    queued_offline: 'No connection – log queued, will retry automatically.',
    queued_rejected: 'Queued log for {0} rejected: {1}',
    nothing_to_export: 'No saved caches to export.', export_gpx: 'Export GPX',
    update_ready: 'New version ready — tap to update',
    no_key_osm: 'No MAPY_API_KEY configured – using OpenStreetMap tiles.',
    place_search_key: 'Place search needs the Mapy.com API key.',
    place_search_failed: 'Place search failed: {0}', no_places: 'No places found.',
    could_not_load: 'Could not load {0}: {1}', everything_saved: 'Everything in view is already saved.',
    no_match_filter: 'No caches in view match your filter.',
    queued_signin: 'You are signed out of geocaching.com. The log is saved and will be sent after you sign in.',
    kept_as_draft: 'The log is kept as a draft in Logs, so you can fix it.',
    log_not_saved: 'The log could not be saved for later. Your text stays here; try again.',
    too_many: 'Only 200 caches are shown here. Zoom in to see them all.',
    tiles_missing: ' {0} map tiles could not be stored.',
    basemap_failed: 'The base map is not complete ({0} tiles stored). Check your signal and the Mapy.com key, then try again.',
  },
  cs: {
    seg_map: 'Mapa', seg_list: 'Seznam', tab_live: 'Živě', tab_saved: 'Uloženo', tab_settings: 'Nastavení',
    search_ph: 'GC kód, místo nebo souřadnice',
    filters: 'Filtry', cache_types: 'Typy keší', list_filters: 'Filtry seznamu',
    only_tradi: 'Pouze tradiční', everything: 'Vše', done: 'Hotovo',
    hide_found: 'Skrýt nalezené', hide_disabled: 'Skrýt deaktivované',
    max_d: 'Max. obtížnost', max_t: 'Max. terén',
    saved_title: 'Uloženo', saved_empty: 'Zatím nic neuloženo.<br>Otevři keš a klepni na „Uložit offline“.',
    live_empty: 'Tady zatím nejsou načtené žádné keše.<br>Posuň mapu a oblast se prohledá.',
    settings_title: 'Nastavení', map_style: 'Styl mapy', language: 'Jazyk',
    radar_dist: 'Vzdálenost radarového upozornění', test_sound: 'Vyzkoušet zvuk radaru',
    no_pending: 'Žádné čekající logy.', pending_n: 'Čekající logy: {0}', retry_pending: 'Znovu odeslat čekající',
    offline_maps: 'Offline mapy', clear_tiles: 'Smazat uložené dlaždice',
    basemap_btn: 'Stáhnout základní mapu ČR (~60 MB)',
    basemap_done: 'Základní mapa ČR: staženo {0} — klepni pro obnovu',
    basemap_needs_key: 'Základní mapa vyžaduje Mapy.com API klíč.',
    basemap_progress: 'Stahuji… {0} dlaždic — klepni pro zrušení',
    basemap_stored: 'Základní mapa ČR uložena ({0} dlaždic).',
    basemap_cancelled: 'Stahování zrušeno ({0} dlaždic zůstává).',
    tiles_cleared: 'Mapové dlaždice smazány',
    status_signed: 'Přihlášen ke geocaching.com jako <b>{0}</b>{1}.',
    status_fake: '<b>FAKE REŽIM</b> – server generuje ukázková data (GC_FAKE=1).{1}',
    status_not_signed: 'Nepřihlášen: {0}', server_unreachable: 'Server nedostupný: {0}',
    finds_suffix: ' · <b>☺ {0}</b> nálezů',
    difficulty: 'Obtížnost', terrain: 'Terén', size: 'Velikost',
    placed_by: 'Založil', on_date: 'dne',
    log_geocache: 'Zalogovat keš', found_it: 'Nalezeno', note: 'Poznámka', submit_log: 'Odeslat log',
    hint: 'Nápověda', description: 'Popis', recent_logs: 'Poslední logy', waypoints: 'Trasové body',
    save_offline: 'Uložit offline', remove_offline: 'Odebrat offline kopii',
    open_gc: 'Otevřít na geocaching.com ↗', offline_copy: 'offline kopie',
    osm_style: 'OSM offline (ČR)',
    osm_title: 'Offline OSM mapa ČR', mapy_show: 'Ukázat v Mapy.cz',
    osm_build: 'Připravit OSM mapu na serveru', osm_rebuild: 'Aktualizovat OSM mapu na serveru',
    osm_dl: 'Stáhnout OSM mapu do telefonu (~{0} MB)', osm_dl_resume: 'Pokračovat ve stahování',
    osm_dl_progress: 'Stahuji… {0} % z {1} MB — klepni pro pozastavení',
    osm_dl_done: 'OSM mapa ČR uložena v telefonu — funguje i bez signálu.',
    osm_dl_failed: 'Stahování mapy přerušeno ({0}) — klepni znovu pro pokračování.',
    osm_del: 'Smazat OSM mapu z telefonu',
    osm_srv_building: 'Server: připravuji mapu… {0}', osm_srv_error: 'Server: příprava selhala – {0}',
    osm_srv_ready: 'Server: připraveno ({0} MB, data z {1})', osm_srv_none: 'Server: zatím nepřipraveno',
    osm_phone_ready: 'Telefon: uloženo ({0} MB, data z {1}) ✓', osm_phone_partial: 'Telefon: staženo {0} %',
    osm_phone_none: 'Telefon: nestaženo', osm_newer: 'Na serveru je novější mapa.',
    osm_server_missing: 'OSM mapa zatím není připravena – Nastavení › Offline mapy › Připravit.',
    osm_not_on_phone: 'OSM mapa není v telefonu a server je nedostupný.',
    lock: 'Zamknout', hold_unlock: 'Podrž pro odemčení',
    locked_tip: 'Zamčeno: displej nezhasne a klepnutí nic nedělají. Odemkneš podržením tlačítka 2 s. Tip: Asistovaný přístup v iPhonu (3× stisk bočního tlačítka) zablokuje i gesto domů.',
    del_found: 'Smazat nalezené', del_all: 'Smazat vše',
    confirm_del_found: 'Smazat {0} nalezených keší z offline úložiště?',
    confirm_del_all: 'Smazat všech {0} uložených keší z offline úložiště?',
    to_map: 'Mapa',
    refresh_all: 'Aktualizovat', refreshing_n: 'Aktualizuji {0}/{1} — klepni pro zastavení',
    refreshed_n: 'Aktualizováno {0} uložených keší.', age_today: 'aktuální',
    age_days: 'stáří {0} d', age_months: 'stáří {0} měs.', st_archived: 'archivována', st_disabled: 'deaktivována',
    app_ver: 'aplikace', server_ver: 'server', ver_mismatch: 'verze se liší – restartuj aplikaci (úplně zavřít a znovu otevřít)',
    tech_details: 'Technické podrobnosti',
    err_network: 'Bez spojení se serverem. Zkontroluj signál a zapnutý Tailscale.',
    err_already_found: 'Tuhle keš už máš na geocaching.com zalogovanou jako nalezenou.',
    err_log_rejected: 'geocaching.com log nepřijal: {0}',
    err_rate_limited: 'geocaching.com teď omezuje požadavky. Zkus to za chvíli.',
    err_premium: 'Tahle keš je jen pro Premium členy.',
    err_login: 'Přihlášení ke geocaching.com selhalo. Zkontroluj jméno a heslo v souboru .env na serveru.',
    err_gc_failed: 'geocaching.com neodpověděl, jak má. Zkus to později.',
    err_server: 'Na tvém serveru se něco pokazilo. Zkus to později.',
    err_generic: 'Něco se nepovedlo. Zkus to znovu.',
    queued_server_friendly: 'Log teď nešel odeslat. Je uložený a odešle se automaticky.',
    tab_logs: 'Logy', logs_title: 'Moje logy', logs_waiting: 'Čeká na odeslání', logs_sent: 'Odeslané z aplikace',
    logs_empty: 'Z aplikace zatím nebyl odeslán žádný log.<br>Starší logy: otevři keš › Můj log.',
    my_log: 'Můj log', my_log_none: 'U téhle keše zatím nemáš žádný log.', waiting: 'čeká',
    edit_log_title: 'Úprava logu', save_changes: 'Uložit změny', log_saved: 'Změny uloženy na geocaching.com ✓',
    coords_copied: 'Souřadnice zkopírovány:', coords_copied_mapy: 'Souřadnice jsou i ve schránce – bez signálu je vlož do hledání v Mapy.cz.',
    updating: 'aktualizuji…', loading: 'Načítám…', no_desc: 'Popis není uložen.', compass: 'Kompas',
    navigate: 'Navigace', close: 'Zavřít', mapy_nav: 'Navigovat v Mapy.cz',
    gps_waiting: 'Čekám na GPS…', bearing: 'Azimut {0}°',
    no_compass_note: ' · bez kompasu, šipka vůči severu',
    compass_denied: 'Přístup ke kompasu zamítnut – šipka vůči severu.',
    quicklog_btn: 'Nalezeno! (uložit koncept)', quicklog_saved: '✓ Koncept uložen — dokončíš v Nastavení',
    draft: 'Koncept', edit: 'Upravit',
    no_unfound_nearby: 'V okolí nejsou načtené žádné nenalezené keše.',
    zoom_in: 'Přibliž mapu pro načtení keší', searching: 'Hledám…',
    live_on: 'Živé načítání ZAPNUTO – keše se načítají při posunu mapy.',
    live_off: 'Živé načítání POZASTAVENO – posouvej mapu bez požadavků na geocaching.com.',
    radar_on: 'Radar zapnut – upozorní do {0} m. Nech aplikaci otevřenou.', radar_off: 'Radar vypnut',
    radar_away: '{0} m odsud · klepni pro otevření',
    rate_limited_some: 'geocaching.com omezuje požadavky – část výsledků chybí',
    search_failed: 'Hledání selhalo: {0}',
    throttling: 'geocaching.com právě omezuje požadavky.',
    retrying_in: 'Zkusím to znovu za <b id="rl-count">{0}</b> s…',
    saving_n: 'Ukládám {0}/{1} — klepni pro zrušení',
    tiles_n: 'Mapové dlaždice {0}/{1} — klepni pro zrušení',
    rate_pause: 'Omezeno — pokračuji za {0} s ({1}/{2})',
    throttle_stop: 'geocaching.com stále omezuje — končím. Zkus to později.',
    saved_n: 'Uloženo {0} keší pro offline.', save_cancelled: 'Zrušeno — {0} uloženo.',
    tiles_stored: ' {0} mapových dlaždic uloženo.', failed_n: ' {0} selhalo.', skipped_cap: ' {0} vynecháno (max {1} najednou).',
    no_logs: 'Žádné logy.', logs_failed: 'Logy se nepodařilo načíst: {0}',
    write_text_first: 'Nejdřív napiš text logu.', log_posted: 'Log odeslán ✓',
    log_rejected: 'Zamítnuto: {0}',
    already_queued: 'Tento log už je ve frontě – odešle se automaticky.',
    queued_busy: 'geocaching.com je zaneprázdněn – log ve frontě, odešle se automaticky.',
    queued_server: 'Odeslání selhalo na serveru – log ve frontě. ({0})',
    queued_offline: 'Bez připojení – log ve frontě, odešle se automaticky.',
    queued_rejected: 'Log z fronty pro {0} zamítnut: {1}',
    nothing_to_export: 'Žádné uložené keše k exportu.', export_gpx: 'Exportovat GPX',
    update_ready: 'Nová verze — klepni pro aktualizaci',
    no_key_osm: 'Chybí MAPY_API_KEY – používám OpenStreetMap dlaždice.',
    place_search_key: 'Hledání míst vyžaduje Mapy.com API klíč.',
    place_search_failed: 'Hledání místa selhalo: {0}', no_places: 'Nic nenalezeno.',
    could_not_load: '{0} se nepodařilo načíst: {1}', everything_saved: 'Vše v zobrazení už je uloženo.',
    no_match_filter: 'Žádné keše v zobrazení neodpovídají filtru.',
    queued_signin: 'Nejsi přihlášený ke geocaching.com. Log je uložený a odešle se po přihlášení.',
    kept_as_draft: 'Log zůstal jako koncept v Lozích, můžeš ho opravit.',
    log_not_saved: 'Log se nepodařilo uložit na později. Text tu zůstává, zkus to znovu.',
    too_many: 'Tady se zobrazuje jen 200 keší. Přibliž mapu a uvidíš všechny.',
    tiles_missing: ' {0} mapových dlaždic se nepodařilo uložit.',
    basemap_failed: 'Základní mapa není kompletní (uloženo {0} dlaždic). Zkontroluj signál a klíč Mapy.com a zkus to znovu.',
  },
};

const CS_TYPE_LABELS = { traditional: 'Tradiční', multicache: 'Multi', mystery: 'Mystery', letterbox: 'Letterbox', earthcache: 'Earth', virtual: 'Virtuální', webcam: 'Webcam', wherigo: 'Wherigo', event: 'Event', mega_event: 'Mega', giga_event: 'Giga', cito: 'CITO' };

const LANG = (() => {
  const saved = localStorage.getItem('lang');
  if (saved === 'en' || saved === 'cs') return saved;
  return (navigator.language || '').toLowerCase().startsWith('cs') ? 'cs' : 'en';
})();

function T(key, ...args) {
  const own = window.GCNative && window.GCNative.strings[LANG][key];
  let s = own ?? (STR[LANG] && STR[LANG][key]) ?? STR.en[key] ?? key;
  args.forEach((a, i) => { s = s.replaceAll(`{${i}}`, a); });
  return s;
}

function applyI18n() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.innerHTML = T(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = T(el.dataset.i18nPh); });
}

const TYPES = {
  traditional: { color: '#3d9948', glyph: 'T', label: 'Traditional' },
  multicache:  { color: '#f9a825', glyph: 'M', label: 'Multi' },
  mystery:     { color: '#26418f', glyph: '?', label: 'Mystery' },
  letterbox:   { color: '#00897b', glyph: 'L', label: 'Letterbox' },
  earthcache:  { color: '#6d4c41', glyph: 'E', label: 'Earth' },
  virtual:     { color: '#78909c', glyph: 'V', label: 'Virtual' },
  webcam:      { color: '#546e7a', glyph: 'W', label: 'Webcam' },
  wherigo:     { color: '#7b1fa2', glyph: 'G', label: 'Wherigo' },
  event:       { color: '#e53935', glyph: '★', label: 'Event' },
  mega_event:  { color: '#e53935', glyph: '★', label: 'Mega' },
  giga_event:  { color: '#e53935', glyph: '★', label: 'Giga' },
  cito:        { color: '#e53935', glyph: '♻', label: 'CITO' },
};
const LOG_TYPES = {
  found_it:            { g: '☺', c: '#3d9948', label: 'Found it' },
  attended:            { g: '☺', c: '#3d9948', label: 'Attended' },
  webcam_photo_taken:  { g: '☺', c: '#3d9948', label: 'Webcam photo' },
  didnt_find_it:       { g: '☹', c: '#e53935', label: "Didn't find it" },
  note:                { g: '✎', c: '#607d8b', label: 'Note' },
  needs_maintenance:   { g: '🔧', c: '#f9a825', label: 'Needs maintenance' },
  owner_maintenance:   { g: '🔧', c: '#3d9948', label: 'Owner maintenance' },
  needs_archive:       { g: '⚠', c: '#e53935', label: 'Needs archived' },
  temp_disable_listing:{ g: '✖', c: '#e53935', label: 'Disabled' },
  enable_listing:      { g: '✔', c: '#3d9948', label: 'Enabled' },
  publish_listing:     { g: '★', c: '#3d9948', label: 'Published' },
  will_attend:         { g: '📅', c: '#26418f', label: 'Will attend' },
};
function logInfo(t) {
  const i = LOG_TYPES[t] || { g: '•', c: '#9e9e9e', label: t || 'Log' };
  const tr = LANG === 'cs' && CS_LOG_LABELS[t];
  return tr ? { ...i, label: tr } : i;
}
const CS_LOG_LABELS = {
  found_it: 'Nalezeno', didnt_find_it: 'Nenalezeno', note: 'Poznámka', attended: 'Zúčastnil se',
  needs_maintenance: 'Potřebuje údržbu', owner_maintenance: 'Údržba vlastníkem', needs_archive: 'Archivovat',
  temp_disable_listing: 'Deaktivováno', enable_listing: 'Aktivováno', publish_listing: 'Publikováno',
  will_attend: 'Zúčastní se', webcam_photo_taken: 'Foto z webkamery',
};

const FILTER_CHIP_TYPES = ['traditional', 'multicache', 'mystery', 'letterbox', 'earthcache', 'virtual', 'wherigo', 'event'];
const EVENT_ALIASES = { mega_event: 'event', giga_event: 'event', cito: 'event' };

const DEFAULT_FILTERS = {
  types: ['traditional'],
  hideFound: false,
  hideDisabled: true,
  maxD: 5,
  maxT: 5,
};

const state = {
  config: { mapyApiKey: '', fake: false },
  map: null,
  tileLayer: null,
  mapset: localStorage.getItem('mapset') || 'outdoor',
  view: 'map',
  live: localStorage.getItem('liveLoad') !== '0',
  markers: new Map(),      // wp -> L.Marker
  cacheData: new Map(),    // wp -> summary dict (drives filters/list/radar)
  filters: loadFilters(),
  searchTimer: null,
  lastBboxKey: '',
  posMarker: null,
  accCircle: null,
  watchId: null,
  follow: false,
  lastPosition: null,
  compassTarget: null,
  heading: null,
  flushing: false,
  radar: {
    on: false,
    radius: Number(localStorage.getItem('radarRadius') || 100),
    alerted: new Map(),    // wp -> alert timestamp
    wakeLock: null,
    audioCtx: null,
  },
};

const $ = (id) => document.getElementById(id);
const esc = (s) => (s == null ? '' : String(s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;'));

function loadFilters() {
  let filters = { ...DEFAULT_FILTERS };
  try {
    const f = JSON.parse(localStorage.getItem('filters'));
    if (f && Array.isArray(f.types)) filters = { ...DEFAULT_FILTERS, ...f };
  } catch { /* fall through */ }
  // One-time reset: found caches must never be hidden unless re-enabled by hand.
  if (!localStorage.getItem('unhideFoundMigr')) {
    filters.hideFound = false;
    localStorage.setItem('unhideFoundMigr', '1');
    localStorage.setItem('filters', JSON.stringify(filters));
  }
  return filters;
}
function saveFilters() { localStorage.setItem('filters', JSON.stringify(state.filters)); }

/* One short, human sentence for any error; the raw text is kept for a
   collapsible "technical details" line. */
function friendlyError(e) {
  const c = e && e.code;
  const key = {
    network: 'err_network', already_found: 'err_already_found', log_rejected: 'err_log_rejected',
    rate_limited: 'err_rate_limited', premium_only: 'err_premium', login_failed: 'err_login',
    bbox_too_large: 'zoom_in', load_failed: 'err_gc_failed', log_failed: 'err_gc_failed',
    logs_failed: 'err_gc_failed', no_offline_map: 'osm_server_missing',
  }[c] || ((e && e.status >= 500) ? 'err_server' : 'err_generic');
  return T(key, e && e.message ? e.message : '');
}

function errorHTML(e) {
  return `${esc(friendlyError(e))}<details class="err-details"><summary>${T('tech_details')}</summary>${esc(e && e.message || '')}</details>`;
}

async function api(path, opts, timeoutMs = 20000) {
  if (window.GCNative) return window.GCNative.api(path, opts);   // iPhone app: no server
  // Abort instead of hanging: offline with the VPN toggled on, fetches can
  // otherwise stall for minutes and make the app look dead in the field.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(path, { ...opts, signal: ctrl.signal });
  } catch (e) {
    const err = new Error(e.name === 'AbortError' ? 'timeout' : (e.message || 'network error'));
    err.code = 'network';
    throw err;
  } finally {
    clearTimeout(timer);
  }
  let body = null;
  try { body = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok) {
    const msg = body && body.detail && (body.detail.message || body.detail.code)
      ? (body.detail.message || body.detail.code) : `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.retryAfter = (body && body.detail && body.detail.retryAfter) || 0;
    err.code = (body && body.detail && body.detail.code) || `http_${res.status}`;
    throw err;
  }
  return body;
}

/* ---------------- helpers ---------------- */

function toRad(d) { return (d * Math.PI) / 180; }

function bearingTo(from, to) {
  const f1 = toRad(from.lat); const f2 = toRad(to.lat);
  const dl = toRad(to.lon - from.lon);
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function distanceM(from, to) {
  const R = 6371000;
  const f1 = toRad(from.lat); const f2 = toRad(to.lat);
  const df = toRad(to.lat - from.lat); const dl = toRad(to.lon - from.lon);
  const a = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Today where the user is; toISOString() would give the UTC day.
function localDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fmtDist(m) {
  if (m == null) return '';
  return m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m)} m`;
}

function herePos() {
  if (!state.lastPosition) return null;
  return { lat: state.lastPosition.coords.latitude, lon: state.lastPosition.coords.longitude };
}

function typeInfo(t) { return TYPES[t] || { color: '#9e9e9e', glyph: '•', label: t || '?' }; }

function typeLabel(t) {
  return LANG === 'cs' ? (CS_TYPE_LABELS[t] || typeInfo(t).label) : typeInfo(t).label;
}

function ratingDots(v) {
  let html = '<span class="dots">';
  for (let i = 1; i <= 5; i++) {
    const f = Math.max(0, Math.min(1, (v ?? 0) - (i - 1))) * 100;
    html += `<span class="d" style="--f:${f}%"></span>`;
  }
  return html + '</span>';
}

function sizeDots(size) {
  const level = { micro: 1, small: 2, regular: 3, large: 4 }[size] || 0;
  let html = '<span class="dots size">';
  for (let i = 1; i <= 4; i++) {
    html += `<span class="d s${i} ${level >= i ? 'on' : ''}"></span>`;
  }
  if (!level) html += '<span class="q">?</span>';
  return html + '</span>';
}

/* ---- copy coordinates (works offline; paste into any map app's search) ---- */

function decCoords(lat, lon) { return `${lat.toFixed(6)}, ${lon.toFixed(6)}`; }

async function copyCoords(lat, lon, silent) {
  const text = decCoords(lat, lon);
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  if (!silent || ok) toast(ok ? `${T('coords_copied')} ${text}` : text);
  return ok;
}

// global, above every sheet/overlay
function toast(text, ms = 2600) {
  if (window.GCNative) window.GCNative.ui.say(text, ms);
  let el = $('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

// Mapy links need data to open in the Mapy app: copy the coordinates as well,
// so with no signal they can be pasted into Mapy's search instead.
function openInMapy(url, t) {
  copyCoords(t.lat, t.lon, true).then((ok) => { if (ok) toast(T('coords_copied_mapy'), 4000); });
  window.open(url, '_blank');
}

function mapyShowURL(target) {
  // pin on the map, no route or navigation
  return `https://mapy.com/fnc/v1/showmap?mapset=outdoor&center=${target.lon},${target.lat}&zoom=17&marker=true`;
}

function mapyRouteURL(target) {
  const here = herePos();
  let url = `https://mapy.com/fnc/v1/route?end=${target.lon},${target.lat}` +
            `&routeType=foot_fast&navigate=true&mapset=outdoor`;
  if (here) url += `&start=${here.lon},${here.lat}`;
  return url;
}

/* ---------------- map & pins ---------------- */

// The map of the iPhone app, drawn by Swift (ios/web/map.js); null everywhere else.
const nativeMap = () => (window.GCNative && window.GCNative.map.isOn() ? window.GCNative.map : null);

function tileLayerFor(mapset, key) {
  if (mapset === 'osm') {
    const osm = osmLayer();
    if (osm) return osm;
    mapset = 'outdoor';
  }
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

/* ---------------- offline OSM vector map (PMTiles) ----------------
   The server builds data/cz.pmtiles (OpenStreetMap, Protomaps schema). The
   phone either streams it from the server with HTTP range requests, or
   reads it from IndexedDB after "Download to phone" (fully offline).
   The iPhone app keeps the map in a file instead: GCNative.offlineMap. */

const OFFMAP_CHUNK = window.__offmapChunk || 4 * 1024 * 1024;   // test hook only

function offmapMeta() {
  try { return JSON.parse(localStorage.getItem('offmapMeta')) || null; } catch { return null; }
}
function setOffmapMeta(m) {
  if (m) localStorage.setItem('offmapMeta', JSON.stringify(m));
  else localStorage.removeItem('offmapMeta');
}
function offmapLocalReady() { const m = offmapMeta(); return !!(m && m.complete); }

class ChunkSource {
  constructor(meta) { this.meta = meta; this.blobs = new Map(); }
  getKey() { return `cz-local-${this.meta.version}`; }
  async chunk(i) {
    if (this.blobs.has(i)) return this.blobs.get(i);
    const b = await DB.getChunk(i);
    if (!b) throw new Error('offline map chunk missing');
    this.blobs.set(i, b);
    if (this.blobs.size > 64) this.blobs.delete(this.blobs.keys().next().value);
    return b;
  }
  async getBytes(offset, length) {
    const out = new Uint8Array(length);
    let pos = 0;
    while (pos < length) {
      const abs = offset + pos;
      const i = Math.floor(abs / OFFMAP_CHUNK);
      const within = abs - i * OFFMAP_CHUNK;
      const take = Math.min(OFFMAP_CHUNK - within, length - pos);
      const buf = await (await this.chunk(i)).slice(within, within + take).arrayBuffer();
      out.set(new Uint8Array(buf), pos);
      pos += buf.byteLength;
      if (!buf.byteLength) break;   // past end of file
    }
    return { data: out.buffer };
  }
}

function osmLayer() {
  if (typeof protomapsL === 'undefined' || typeof pmtiles === 'undefined') return null;
  const meta = offmapMeta();
  const local = meta && meta.complete;
  if (window.GCNative && !local) return null;      // no server to stream from
  return protomapsL.leafletLayer({
    // a local copy is read through the PMTiles reader straight from IndexedDB
    url: window.GCNative ? window.GCNative.offlineMap.url()
      : local ? new pmtiles.PMTiles(new ChunkSource(meta)) : '/offline/cz.pmtiles',
    maxZoom: 19,
    flavor: 'light',
    lang: LANG === 'cs' ? 'cs' : 'en',
    maxDataZoom: (meta && meta.maxZoom) || 15,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> · <a href="https://protomaps.com" target="_blank">Protomaps</a>',
  });
}

const offDl = { running: false, cancel: false };

async function downloadOfflineMap() {
  if (window.GCNative) { await window.GCNative.offlineMap.toggleDownload(); return; }
  if (offDl.running) { offDl.cancel = true; return; }
  let st;
  try { st = await api('/api/offline', {}, 8000); } catch (e) {
    showBanner(T('server_unreachable', e.message), 4000); return;
  }
  if (!st.ready) { showBanner(T('osm_server_missing'), 4000); return; }
  let meta = offmapMeta();
  if (!meta || meta.version !== st.version || meta.size !== st.size) {
    await DB.clearChunks();               // new or changed file: start over
    meta = { version: st.version, size: st.size, maxZoom: st.maxZoom, builtAt: st.builtAt, complete: false };
    setOffmapMeta(meta);
  }
  try { await navigator.storage?.persist?.(); } catch { /* best effort */ }
  const total = Math.ceil(st.size / OFFMAP_CHUNK);
  const have = new Set((await DB.chunkKeys()) || []);
  offDl.running = true; offDl.cancel = false;
  const btn = $('btn-osm-dl');
  let failed = null;
  try {
    for (let i = 0; i < total && !offDl.cancel; i++) {
      if (have.has(i)) continue;          // resume where we left off
      const from = i * OFFMAP_CHUNK;
      const to = Math.min(st.size, from + OFFMAP_CHUNK) - 1;
      const res = await fetch('/offline/cz.pmtiles', { headers: { Range: `bytes=${from}-${to}` } });
      if (res.status !== 206 && !(res.status === 200 && total === 1)) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (blob.size !== to - from + 1) throw new Error('short read');
      await DB.putChunk(i, blob);
      have.add(i);
      btn.textContent = T('osm_dl_progress', Math.round((have.size / total) * 100),
        Math.round(st.size / 1e6));
    }
  } catch (e) { failed = e.message; }
  offDl.running = false;
  if (!failed && !offDl.cancel && have.size >= total) {
    meta.complete = true; setOffmapMeta(meta);
    showBanner(T('osm_dl_done'), 4000);
    if (state.mapset === 'osm') reloadBaseLayer();
  } else if (failed) {
    showBanner(T('osm_dl_failed', failed), 5000);
  }
  refreshOsmStatus();
}

async function deleteOfflineMap() {
  if (window.GCNative) { await window.GCNative.offlineMap.remove(); return; }
  await DB.clearChunks();
  setOffmapMeta(null);
  if (state.mapset === 'osm') reloadBaseLayer();
  refreshOsmStatus();
}

function reloadBaseLayer() {
  if (nativeMap()) { nativeMap().style(state.mapset, state.config.mapyApiKey, offmapLocalReady()); return; }
  if (state.tileLayer) state.map.removeLayer(state.tileLayer);
  state.tileLayer = tileLayerFor(state.mapset, state.config.mapyApiKey).addTo(state.map);
  state.tileLayer.bringToBack?.();
}

let osmPoll = null;
async function refreshOsmStatus() {
  if (window.GCNative) { await window.GCNative.offlineMap.render(); return; }
  const meta = offmapMeta();
  const have = ((await DB.chunkKeys()) || []).length;
  let st = null;
  try { st = await api('/api/offline', {}, 5000); } catch { /* offline */ }
  const lines = [];
  if (st) {
    if (st.state === 'building') lines.push(T('osm_srv_building', st.message || ''));
    else if (st.state === 'error') lines.push(T('osm_srv_error', esc(st.message)));
    else if (st.ready) lines.push(T('osm_srv_ready', Math.round(st.size / 1e6), st.builtAt));
    else lines.push(T('osm_srv_none'));
  }
  if (meta && meta.complete) lines.push(T('osm_phone_ready', Math.round(meta.size / 1e6), meta.builtAt));
  else if (meta && have) lines.push(T('osm_phone_partial', Math.round((have * OFFMAP_CHUNK * 100) / meta.size)));
  else lines.push(T('osm_phone_none'));
  if (meta && meta.complete && st && st.ready && st.version !== meta.version) lines.push(T('osm_newer'));
  $('osm-status').innerHTML = lines.join('<br>');

  $('btn-osm-build').classList.toggle('hidden', !st || st.state === 'building');
  $('btn-osm-build').textContent = st && st.ready ? T('osm_rebuild') : T('osm_build');
  $('btn-osm-dl').classList.toggle('hidden', !st || !st.ready || (meta && meta.complete && st.version === meta.version));
  if (!offDl.running) $('btn-osm-dl').textContent = meta && have && !meta.complete ? T('osm_dl_resume') : T('osm_dl', st && st.ready ? Math.round(st.size / 1e6) : '?');
  $('btn-osm-del').classList.toggle('hidden', !(meta || have));

  clearTimeout(osmPoll);
  if (st && st.state === 'building' && $('tab-settings').classList.contains('active')) {
    osmPoll = setTimeout(refreshOsmStatus, 5000);
  }
}

async function buildOfflineMapOnServer() {
  try { await api('/api/offline/build', { method: 'POST' }, 10000); } catch (e) {
    showBanner(T('server_unreachable', e.message), 4000);
  }
  refreshOsmStatus();
}

const PIN_PATH = 'M14 1C7 1 1.5 6.6 1.5 13.5 1.5 23 14 37 14 37s12.5-14 12.5-23.5C26.5 6.6 21 1 14 1z';

function pinIcon(c) {
  const t = typeInfo(c.type);
  const disabled = c.status && c.status !== 'enabled';
  let fill = t.color;
  let glyph = t.glyph;
  let glyphStyle = '';
  if (c.found) {
    fill = '#fbc02d';
    glyph = '☺';
    glyphStyle = 'color:#5d4037;font-size:15px;';
  } else if (c.dnf) {
    fill = '#1e88e5';
    glyph = '☹';
    glyphStyle = 'font-size:15px;';
  }
  const html =
    `<div class="pin-wrap pin-pop ${disabled ? 'dim' : ''}">
      <svg width="28" height="38" viewBox="0 0 28 38">
        <path d="${PIN_PATH}" fill="${fill}" stroke="#fff" stroke-width="1.6"/>
        <circle cx="14" cy="13.5" r="8.6" fill="rgba(255,255,255,.22)"/>
      </svg>
      <span class="pin-glyph" style="${glyphStyle}">${glyph}</span>
    </div>`;
  return L.divIcon({ className: '', html, iconSize: [28, 38], iconAnchor: [14, 37], popupAnchor: [0, -34] });
}

// Handler sits on the element itself: iOS Safari does not deliver taps on
// plain elements to delegated (document-level) listeners.
function calloutElement(c) {
  const box = document.createElement('div');
  box.innerHTML = calloutHTML(c);
  const card = box.firstElementChild;
  card.onclick = () => { state.map.closePopup(); openDetail(c.wp); };
  return card;
}

function calloutHTML(c) {
  const t = typeInfo(c.type);
  const here = herePos();
  const dist = here && c.lat != null ? fmtDist(distanceM(here, c)) : null;
  return `
    <div class="callout-card" data-wp="${esc(c.wp)}">
      <div class="callout-head">
        <div class="co-name">${esc(c.name)}</div>
        <div class="co-type-badge" style="background:${t.color}">${c.found ? '☺' : t.glyph}</div>
      </div>
      <div class="co-meta">
        ${dist ? `<span>${dist}</span>` : ''}
        <span>♥ ${c.favorites ?? 0}</span>
        ${c.status && c.status !== 'enabled' ? `<span>⚠ ${esc(c.status)}</span>` : ''}
      </div>
      <div class="co-ratings">
        <div class="co-rate"><div class="lab">${T('difficulty')}</div>${ratingDots(c.difficulty)}</div>
        <div class="co-rate"><div class="lab">${T('terrain')}</div>${ratingDots(c.terrain)}</div>
        <div class="co-rate"><div class="lab">${T('size')}</div>${sizeDots(c.size)}</div>
        <div class="co-code">${esc(c.wp)}</div>
      </div>
    </div>`;
}

function initMap() {
  const last = JSON.parse(localStorage.getItem('lastView') || 'null') || { lat: 50.083, lon: 14.417, z: 14 };
  if (nativeMap()) state.map = nativeMap().create(last.lat, last.lon, last.z);
  else state.map = L.map('map', { zoomControl: false, maxZoom: 19 }).setView([last.lat, last.lon], last.z);

  reloadBaseLayer();
  if (!state.config.mapyApiKey) {
    showBanner(T('no_key_osm'), 6000);
    $('mapset').querySelectorAll('option:not([value="osm"])').forEach((o) => { o.disabled = true; });
  }

  if (!nativeMap()) initCluster();

  state.map.on('moveend', () => {
    const c = state.map.getCenter();
    localStorage.setItem('lastView', JSON.stringify({ lat: c.lat, lon: c.lng, z: state.map.getZoom() }));
    scheduleSearch();
  });
  state.map.on('dragstart', () => setFollow(false));
  if (!nativeMap()) installDoubleTapZoom();
  scheduleSearch();
}

function initCluster() {
  state.cluster = L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 46,
    disableClusteringAtZoom: 15,
    iconCreateFunction: (cluster) => {
      const n = cluster.getChildCount();
      const size = n < 10 ? 34 : n < 50 ? 40 : 46;
      return L.divIcon({
        html: `<div class="cluster-icon" style="width:${size}px;height:${size}px">${n}</div>`,
        className: '', iconSize: [size, size],
      });
    },
  });
  state.map.addLayer(state.cluster);
}

function installDoubleTapZoom() {
  // iOS Safari (especially installed PWAs) often never synthesizes dblclick
  // from touches, so Leaflet's doubleClickZoom silently does nothing there.
  // Detect the double tap ourselves and zoom around the tapped point.
  const el = state.map.getContainer();
  let lastTime = 0;
  let lastPt = null;
  el.addEventListener('touchend', (e) => {
    if (e.touches.length > 0 || e.changedTouches.length !== 1) return;   // pinch in progress
    if (e.target.closest('.pin-wrap, .cluster-icon, .leaflet-popup, .leaflet-control')) return;
    const touch = e.changedTouches[0];
    const now = Date.now();
    const pt = { x: touch.clientX, y: touch.clientY };
    if (now - lastTime < 350 && lastPt && Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) < 40) {
      e.preventDefault();  // also stops the browser from synthesizing clicks
      const latlng = state.map.mouseEventToLatLng(touch);
      state.map.setZoomAround(latlng, state.map.getZoom() + 1);
      lastTime = 0;
      lastPt = null;
    } else {
      lastTime = now;
      lastPt = pt;
    }
  }, { passive: false });
}

function showBanner(text, ms) {
  if (window.GCNative) window.GCNative.ui.say(text, ms);
  const el = $('map-banner');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  if (ms) el._t = setTimeout(() => el.classList.add('hidden'), ms);
}

function scheduleSearch() {
  clearTimeout(state.searchTimer);
  if (!state.live) return;
  state.searchTimer = setTimeout(runSearch, 800);
}

const LIVE_ICONS = {
  on: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M12 9a3 3 0 1 0 3 3 3 3 0 0 0-3-3zm-5.7 8.7a8 8 0 0 1 0-11.4L4.9 4.9a10 10 0 0 0 0 14.2zm11.4 0 1.4 1.4a10 10 0 0 0 0-14.2l-1.4 1.4a8 8 0 0 1 0 11.4zM8.5 15.5a5 5 0 0 1 0-7L7.1 7.1a7 7 0 0 0 0 9.8zm7 0 1.4 1.4a7 7 0 0 0 0-9.8l-1.4 1.4a5 5 0 0 1 0 7z"/></svg>',
  off: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M12 9a3 3 0 1 0 3 3 3 3 0 0 0-3-3zm-5.7 8.7a8 8 0 0 1 0-11.4L4.9 4.9a10 10 0 0 0 0 14.2zm11.4 0 1.4 1.4a10 10 0 0 0 0-14.2l-1.4 1.4a8 8 0 0 1 0 11.4z"/><path stroke="currentColor" stroke-width="2" d="M4 20 20 4"/></svg>',
};

function setLive(on, quiet) {
  state.live = on;
  localStorage.setItem('liveLoad', on ? '1' : '0');
  const btn = $('btn-live');
  btn.innerHTML = on ? LIVE_ICONS.on : LIVE_ICONS.off;
  btn.classList.toggle('active', on);
  if (!quiet) {
    showBanner(on ? T('live_on') : T('live_off'), 3000);
  }
  if (on) {
    state.lastBboxKey = '';
    state.covered = [];
    scheduleSearch();
  } else {
    clearTimeout(state.searchTimer);
  }
}

async function runSearch() {
  if (!state.live) return;
  if (state.map.getZoom() < 12) {
    showBanner(T('zoom_in'), 2500);
    return;
  }
  const b = state.map.getBounds();
  if (b.getNorth() === b.getSouth()) return;      // the map is not on screen yet
  const key = [b.getNorth(), b.getEast(), b.getSouth(), b.getWest()]
    .map((v) => v.toFixed(4)).join(',');
  if (key === state.lastBboxKey) return;
  // already covered by a recent complete search? then no request at all
  const now = Date.now();
  state.covered = (state.covered || []).filter((c) => now - c.t < 10 * 60 * 1000);
  if (state.covered.some((c) => c.b.contains(b))) return;
  state.lastBboxKey = key;
  const run = state.searchRun = (state.searchRun || 0) + 1;

  $('search-spinner').classList.remove('hidden');
  try {
    const data = await api(`/api/caches?ne_lat=${b.getNorth()}&ne_lon=${b.getEast()}` +
      `&sw_lat=${b.getSouth()}&sw_lon=${b.getWest()}&limit=200`);
    ingestCaches(data.caches);
    if (data.rateLimited) showBanner(T('rate_limited_some'), 4000);
    else if ((data.total > 200 || data.caches.length >= 200) && run === state.searchRun) showBanner(T('too_many'), 4000);
    // complete (not truncated, not throttled) result: remember the box as covered
    if (!data.rateLimited && data.caches.length < 200 && !(data.total > 200)) {
      state.covered.push({ b: L.latLngBounds(b.getSouthWest(), b.getNorthEast()), t: now });
      if (state.covered.length > 30) state.covered.shift();
    }
  } catch (e) {
    if (run !== state.searchRun) return;      // the map has moved on, a newer search is under way
    state.lastBboxKey = '';
    showBanner(T('search_failed', friendlyError(e)), 4000);
  } finally {
    if (run === state.searchRun && !bulk.running) $('search-spinner').classList.add('hidden');
  }
}

function matchesFilter(c) {
  const f = state.filters;
  const t = EVENT_ALIASES[c.type] || c.type;
  if (f.types.length && !f.types.includes(t)) return false;
  if (f.hideFound && c.found) return false;
  if (f.hideDisabled && c.status && c.status !== 'enabled') return false;
  if ((c.difficulty ?? 1) > f.maxD) return false;
  if ((c.terrain ?? 1) > f.maxT) return false;
  return true;
}

function ingestCaches(caches, persist = true) {
  const fresh = [];
  const lf = localFinds();   // logged on this phone: stays found even if gc.com lags or the log is queued
  for (const c of caches) {
    if (!c.wp || c.lat == null) continue;
    if (lf.has(c.wp) && !c.found) c.found = true;
    state.cacheData.set(c.wp, c);
    fresh.push({ ...c, seenAt: Date.now() });
  }
  applyFilters();
  if (persist && fresh.length) DB.putSummaries(fresh).catch(() => {});
}

const SUMMARY_LIMIT = 3000;

const FOUND_TYPES = new Set(['found_it', 'attended', 'webcam_photo_taken']);

/* ---- my logs: remembered when sent from this app (with the GL code
   geocaching.com returns), editable from the Logs tab ---- */

function myLogs() {
  try { return JSON.parse(localStorage.getItem('myLogs')) || []; } catch { return []; }
}
function saveMyLogs(list) { keepValue('myLogs', JSON.stringify(list.slice(0, 300))); }

// The iPhone app also keeps these in its own files: iOS may clear a web view's storage.
function keepValue(name, value) {
  localStorage.setItem(name, value);
  if (window.GCNative) window.GCNative.logs.keep(name, value);
}

function rememberMyLog(entry, res) {
  const ref = res && res.log;
  const c = state.cacheData.get(entry.wp);
  const list = myLogs().filter((l) => !(ref && l.ref === ref));
  list.unshift({
    ref: ref || null, wp: entry.wp, name: (c && c.name) || state.detailName || entry.wp,
    type: entry.type, date: entry.date, text: entry.text, at: Date.now(),
  });
  saveMyLogs(list);
}

/* Mark a cache found on the phone right away (like c:geo does when you
   log), instead of waiting for a later map search to notice. */
function localFinds() {
  try { return new Set(JSON.parse(localStorage.getItem('localFinds')) || []); } catch { return new Set(); }
}

async function markFoundLocally(wp) {
  const lf = localFinds();
  lf.add(wp);
  keepValue('localFinds', JSON.stringify([...lf].slice(-2000)));
  const c = state.cacheData.get(wp);
  if (c && !c.found) {
    c.found = true;
    c.dnf = false;
    applyFilters();
    DB.putSummaries([{ ...c, seenAt: Date.now() }]).catch(() => {});
  }
  const stored = await DB.getCache(wp).catch(() => null);
  if (stored && !stored.found) { stored.found = true; await DB.saveCache(stored).catch(() => {}); }
  state.covered = [];   // let the next search refresh this area from gc.com
}

async function restoreSummaries() {
  // map memory: areas already seen render instantly, with zero gc.com requests
  try {
    const all = (await DB.allSummaries()) || [];
    all.sort((a, b) => (b.seenAt || 0) - (a.seenAt || 0));
    if (all.length > SUMMARY_LIMIT) {
      DB.deleteSummaries(all.slice(SUMMARY_LIMIT).map((c) => c.wp)).catch(() => {});
    }
    // live search results that already arrived are newer: never overwrite them
    ingestCaches(all.slice(0, SUMMARY_LIMIT).filter((c) => !state.cacheData.has(c.wp)), false);
  } catch { /* first run */ }
}

function pinSig(c) {
  return `${c.type}|${c.found ? 1 : 0}|${c.dnf ? 1 : 0}|${c.status || ''}`;
}

function applyFilters() {
  if (nativeMap()) nativeMap().pins([...state.cacheData.values()].filter((c) => c.lat != null && matchesFilter(c)));
  else updateMarkers();
  // cap memory: drop offscreen-and-old data when it grows huge
  // (must stay above SUMMARY_LIMIT, or restored map memory gets thrown away)
  if (state.cacheData.size > 6000) {
    const b = state.map.getBounds();
    for (const [wp, c] of state.cacheData) {
      if (state.cacheData.size <= 4500) break;
      if (!b.contains([c.lat, c.lon])) {
        const m = state.markers.get(wp);
        if (m) { state.cluster.removeLayer(m); state.markers.delete(wp); }
        state.cacheData.delete(wp);
      }
    }
  }
  updateFilterBadge();
  if (state.view === 'list') renderLiveList();
  radarWatchSoon();
}

function updateMarkers() {
  for (const [wp, c] of state.cacheData) {
    const show = matchesFilter(c);
    const existing = state.markers.get(wp);
    if (show && !existing) {
      const m = L.marker([c.lat, c.lon], { icon: pinIcon(c) })
        // callout built lazily on open: always current, and no per-pan cost
        .bindPopup(() => calloutElement(state.cacheData.get(wp) || c),
          { className: 'callout', closeButton: false, maxWidth: 300 });
      m._sig = pinSig(c);
      m._ll = `${c.lat},${c.lon}`;
      state.cluster.addLayer(m);
      state.markers.set(wp, m);
    } else if (show && existing) {
      // only touch markers whose data actually changed
      const sig = pinSig(c);
      if (existing._sig !== sig) { existing.setIcon(pinIcon(c)); existing._sig = sig; }
      const ll = `${c.lat},${c.lon}`;
      if (existing._ll !== ll) { existing.setLatLng([c.lat, c.lon]); existing._ll = ll; }
    } else if (!show && existing) {
      state.cluster.removeLayer(existing);
      state.markers.delete(wp);
    }
  }
}

function activeFilterCount() {
  const f = state.filters;
  let n = 0;
  if (f.types.length && f.types.length < FILTER_CHIP_TYPES.length) n++;
  if (f.hideFound) n++;
  if (f.hideDisabled) n++;
  if (f.maxD < 5) n++;
  if (f.maxT < 5) n++;
  return n;
}

function updateFilterBadge() {
  const n = activeFilterCount();
  const el = $('filter-badge');
  el.textContent = n;
  el.classList.toggle('hidden', n === 0);
}

/* ---------------- search ---------------- */

function parseGCCode(q) {
  const m = q.toUpperCase().match(/^GC[0-9A-Z]{1,10}$/);
  return m ? m[0] : null;
}

function parseCoords(q) {
  let m = q.match(/^(-?\d{1,2}(?:[.,]\d+)?)[;,\s]+(-?\d{1,3}(?:[.,]\d+)?)$/);
  if (m) {
    const lat = parseFloat(m[1].replace(',', '.'));
    const lon = parseFloat(m[2].replace(',', '.'));
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat % 1 !== 0 || lon % 1 !== 0)) {
      return { lat, lon };
    }
  }
  m = q.match(/([NS])\s*(\d{1,2})[°\s]+(\d{1,2}(?:[.,]\d+)?)['\s,]*([EW])\s*(\d{1,3})[°\s]+(\d{1,2}(?:[.,]\d+)?)/i);
  if (m) {
    let lat = parseInt(m[2], 10) + parseFloat(m[3].replace(',', '.')) / 60;
    let lon = parseInt(m[5], 10) + parseFloat(m[6].replace(',', '.')) / 60;
    if (m[1].toUpperCase() === 'S') lat = -lat;
    if (m[4].toUpperCase() === 'W') lon = -lon;
    return { lat, lon };
  }
  return null;
}

function searchPinIcon() {
  return L.divIcon({
    className: '',
    html: `<div class="pin-wrap pin-pop">
      <svg width="28" height="38" viewBox="0 0 28 38">
        <path d="${PIN_PATH}" fill="#d81b60" stroke="#fff" stroke-width="1.6"/>
      </svg><span class="pin-glyph">⌖</span></div>`,
    iconSize: [28, 38], iconAnchor: [14, 37],
  });
}

function removeSearchPin() {
  if (nativeMap()) nativeMap().place(null);
  if (state.searchMarker) { state.map.removeLayer(state.searchMarker); state.searchMarker = null; }
}

function panWithPin(lat, lon, zoom) {
  removeSearchPin();
  if (nativeMap()) nativeMap().place({ lat, lon });
  else {
    state.searchMarker = L.marker([lat, lon], { icon: searchPinIcon(), zIndexOffset: 1000 })
      .addTo(state.map).on('click', removeSearchPin);
  }
  setFollow(false);
  state.map.setView([lat, lon], zoom ?? Math.max(state.map.getZoom(), 15));
}

function hideSearchResults() {
  $('search-results').classList.add('hidden');
  $('search-results').innerHTML = '';
}

async function openSearchedCache(code) {
  $('search-input').blur();
  hideSearchResults();
  const pill = $('search-spinner');
  pill.classList.remove('hidden');
  try {
    const detail = await api(`/api/cache/${code}`);
    if (detail.lat != null) {
      state.cacheData.set(detail.wp, detail);   // pin appears if it passes the filter
      applyFilters();
      panWithPin(detail.lat, detail.lon);
    }
    openDetail(code);
  } catch (e) {
    showBanner(`${code}: ${e.message}`, 4000);
  } finally {
    pill.classList.add('hidden');
  }
}

async function geocode(q, showList) {
  const key = state.config.mapyApiKey;
  if (!key) {
    if (showList) showBanner(T('place_search_key'), 3500);
    return;
  }
  let data;
  try {
    const res = await fetch(`https://api.mapy.com/v1/geocode?query=${encodeURIComponent(q)}` +
      `&apikey=${key}&limit=6&lang=cs`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (e) {
    if (showList) showBanner(T('place_search_failed', e.message), 3500);
    return;
  }
  const items = (data.items || []).map((it) => ({
    name: it.name || it.label || '?',
    sub: it.location
      || (Array.isArray(it.regionalStructure)
        ? it.regionalStructure.slice(1, 3).map((r) => r.name).join(', ') : ''),
    lat: it.position && (it.position.lat ?? it.position.latitude),
    lon: it.position && (it.position.lon ?? it.position.lng ?? it.position.longitude),
  })).filter((i) => i.lat != null && i.lon != null);

  const ul = $('search-results');
  if (!items.length) {
    ul.innerHTML = `<li><span class="sr-sub">${T('no_places')}</span></li>`;
    ul.classList.remove('hidden');
    return;
  }
  ul.innerHTML = items.map((i, idx) => `
    <li data-i="${idx}"><span>${esc(i.name)}</span>
      ${i.sub ? `<span class="sr-sub">${esc(i.sub)}</span>` : ''}</li>`).join('');
  ul.classList.remove('hidden');
  ul.querySelectorAll('li[data-i]').forEach((li) => {
    li.onclick = () => {
      const item = items[Number(li.dataset.i)];
      hideSearchResults();
      $('search-input').blur();
      panWithPin(item.lat, item.lon, 14);
    };
  });
}

function runTextSearch(q) {
  if (!q) return;
  const code = parseGCCode(q);
  if (code) { openSearchedCache(code); return; }
  const coords = parseCoords(q);
  if (coords) {
    hideSearchResults();
    $('search-input').blur();
    panWithPin(coords.lat, coords.lon);
    return;
  }
  geocode(q, true);
}

function initSearch() {
  const input = $('search-input');
  const clear = $('search-clear');
  let debounce = null;
  input.oninput = () => {
    clear.classList.toggle('hidden', !input.value);
    clearTimeout(debounce);
    const q = input.value.trim();
    if (q.length < 3 || parseGCCode(q) || parseCoords(q)) { hideSearchResults(); return; }
    debounce = setTimeout(() => geocode(q, false), 500);
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') { clearTimeout(debounce); runTextSearch(input.value.trim()); }
  };
  clear.onclick = () => {
    input.value = '';
    clear.classList.add('hidden');
    hideSearchResults();
    removeSearchPin();
  };
}

/* ---------------- live list view ---------------- */

function cardinal(brg) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(brg / 45) % 8];
}

function dirHTML(brg) {
  if (brg == null) return '';
  return `<div class="l-dir">
    <svg viewBox="0 0 24 24" width="11" height="11" style="transform:rotate(${Math.round(brg)}deg)">
      <path fill="currentColor" d="M12 1 20 10h-5.5v13h-5V10H4z"/></svg>${cardinal(brg)}</div>`;
}

const STALE_DAYS = 30;

function savedAgeHTML(c) {
  let html = '';
  if (c.status === 'archived') html += `<span class="l-warn">⚠ ${T('st_archived')}</span>`;
  else if (c.status && c.status !== 'enabled') html += `<span class="l-warn">⚠ ${T('st_disabled')}</span>`;
  const ts = Date.parse(c.fetchedAt || '');
  if (!Number.isNaN(ts)) {
    const days = Math.floor((Date.now() - ts) / 86400000);
    const txt = days < 1 ? T('age_today') : days < 60 ? T('age_days', days) : T('age_months', Math.floor(days / 30));
    html += `<span class="${days >= STALE_DAYS ? 'l-stale' : ''}">${txt}</span>`;
  }
  return html;
}

function listRowHTML(c, dist, brg, deletable) {
  const t = typeInfo(c.type);
  return `
    <li data-wp="${esc(c.wp)}">
      <div class="li-badge" style="background:${c.found ? '#fbc02d' : t.color}">${c.found ? '☺' : t.glyph}</div>
      <div class="li-main">
        <div class="l-name">${esc(c.name)}</div>
        <div class="l-sub">
          <span>${esc(c.wp)}</span>
          <span>D${c.difficulty ?? '?'} T${c.terrain ?? '?'}</span>
          <span>${esc(c.size || '')}</span>
          ${deletable ? savedAgeHTML(c) : ''}
        </div>
      </div>
      <div class="li-right">
        <div class="l-dist">${dist != null ? fmtDist(dist) : ''}</div>
        ${dirHTML(brg)}
      </div>
      ${deletable ? `<button class="li-del" data-wp="${esc(c.wp)}" title="Delete">✕</button>` : ''}
    </li>`;
}

function renderLiveList() {
  const here = herePos();
  const center = here || (() => { const c = state.map.getCenter(); return { lat: c.lat, lon: c.lng }; })();
  const rows = [...state.cacheData.values()]
    .filter(matchesFilter)
    .map((c) => ({ c, dist: distanceM(center, c), brg: bearingTo(center, c) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 150);
  $('live-empty').classList.toggle('hidden', rows.length > 0);
  const ul = $('live-list-ul');
  ul.innerHTML = rows.map((r) => listRowHTML(r.c, r.dist, r.brg)).join('');
  ul.querySelectorAll('li').forEach((li) => { li.onclick = () => openDetail(li.dataset.wp); });
}

function setView(view) {
  if (view === 'list' && window.GCNative && window.GCNative.ui.present('live')) return;
  state.view = view;
  document.querySelectorAll('#seg-view button').forEach((b) =>
    b.classList.toggle('active', b.dataset.view === view));
  $('live-list').classList.toggle('hidden', view !== 'list');
  if (view === 'list') renderLiveList();
  else setTimeout(() => state.map.invalidateSize(), 60);
}

/* ---------------- geolocation ---------------- */

function setFollow(on) {
  state.follow = on;
  $('btn-locate').classList.toggle('active', on);
  if (nativeMap()) nativeMap().follow(on);
}

function nearestUnfound() {
  startGeolocation();
  const here = herePos();
  if (!here) {
    state.nearestPending = true;
    showBanner(T('gps_waiting'), 3000);
    return;
  }
  const best = [...state.cacheData.values()]
    .filter((c) => matchesFilter(c) && !c.found
      && (!c.status || c.status === 'enabled') && c.lat != null)
    .map((c) => ({ c, d: distanceM(here, c) }))
    .sort((a, b) => a.d - b.d)[0];
  if (!best) {
    showBanner(T('no_unfound_nearby'), 3500);
    return;
  }
  openCompass({ wp: best.c.wp, name: best.c.name, lat: best.c.lat, lon: best.c.lon });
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
  if (nativeMap()) nativeMap().showPosition();      // draws and follows it itself
  else if (!state.posMarker) {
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
  if (state.follow && !nativeMap()) state.map.panTo(ll);
  if (state.compassTarget) updateCompass();
  if (state.navTarget) updateNavOverlay();
  if (state.radar.on) radarCheck();
  if (state.nearestPending) { state.nearestPending = false; nearestUnfound(); }
}

/* ---------------- radar mode ---------------- */

async function toggleRadar() {
  const r = state.radar;
  if (r.on) {
    r.on = false;
    r.alerted.clear();
    if (window.GCNative) window.GCNative.radar.stop();
    $('btn-radar').classList.remove('radar-on');
    $('radar-alert').classList.add('hidden');
    if (r.wakeLock) { try { await r.wakeLock.release(); } catch { /* ok */ } r.wakeLock = null; }
    showBanner(T('radar_off'), 1500);
    return;
  }
  r.on = true;
  $('btn-radar').classList.add('radar-on');
  startGeolocation();
  radarWatch();
  initAudio();          // user gesture: unlock audio now
  await acquireWakeLock();
  showBanner(T('radar_on', r.radius), 3500);
  radarCheck();
  if (window.GCNative && !(await window.GCNative.radar.askNotifications()) && r.on) showBanner(T('radar_no_notify'), 7000);
}

/* iPhone app only: with the phone locked this page is suspended, so the app
   watches the same caches itself (ios/App/Radar.swift). */
function radarWatch() {
  if (!window.GCNative || !state.radar.on) return;
  window.GCNative.radar.watch(state.radar.radius, [...state.cacheData.values()].filter(radarWants));
}
function radarWatchSoon() {
  if (!window.GCNative) return;
  clearTimeout(state.radar.watchTimer);
  state.radar.watchTimer = setTimeout(radarWatch, 400);
}

/* iPhone app only: back from the background, or the page was reloaded while
   radar was on. Takes over what was alerted meanwhile. */
function radarRestore(s) {
  const r = state.radar;
  if (s.on) {
    r.alerted = new Map(Object.entries(s.alerted));
    if (!r.on) {
      r.on = true;
      $('btn-radar').classList.add('radar-on');
      startGeolocation();
      initAudio();
      acquireWakeLock();
    }
  }
  if (s.open) openDetail(s.open);
}

async function acquireWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    state.radar.wakeLock = await navigator.wakeLock.request('screen');
    state.radar.wakeLock.addEventListener('release', () => { state.radar.wakeLock = null; });
  } catch { /* not fatal */ }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.radar.on && !state.radar.wakeLock) {
    acquireWakeLock();
  }
});

function initAudio() {
  if (window.GCNative) return;     // the iPhone app plays the sound itself
  const r = state.radar;
  if (!r.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) r.audioCtx = new Ctx();
  }
  if (r.audioCtx && r.audioCtx.state === 'suspended') r.audioCtx.resume();
}

function radarBeep() {
  if (window.GCNative) { window.GCNative.radar.chime().catch(() => {}); return; }
  const ctx = state.radar.audioCtx;
  if (!ctx) return;
  const t0 = ctx.currentTime;
  [[880, 0], [1320, 0.18], [880, 0.36], [1320, 0.54]].forEach(([freq, dt]) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.001, t0 + dt);
    gain.gain.exponentialRampToValueAtTime(0.5, t0 + dt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dt + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0 + dt);
    osc.stop(t0 + dt + 0.2);
  });
}

function radarWants(c) {
  return matchesFilter(c) && !c.found && (!c.status || c.status === 'enabled');
}

// The iPhone app repeats these rules in ios/App/Radar.swift: change both.
function radarCheck() {
  const r = state.radar;
  const here = herePos();
  if (!here) return;
  const now = Date.now();
  let nearest = null;

  for (const c of state.cacheData.values()) {
    if (!radarWants(c)) continue;
    const d = distanceM(here, c);
    // hysteresis: re-arm once clearly outside the radius, re-alert after 10 min
    const last = r.alerted.get(c.wp);
    if (last && (d > r.radius * 1.5 || now - last > 10 * 60 * 1000)) r.alerted.delete(c.wp);
    if (d <= r.radius && !r.alerted.get(c.wp)) {
      if (!nearest || d < nearest.d) nearest = { c, d };
    }
  }

  if (nearest) {
    r.alerted.set(nearest.c.wp, now);
    if (window.GCNative) window.GCNative.radar.alerted(nearest.c.wp, now);
    radarBeep();
    if (window.GCNative) window.GCNative.ui.sayElsewhere(`${nearest.c.name} – ${fmtDist(nearest.d)}`, 15000);
    const el = $('radar-alert');
    el.innerHTML = `<b>${esc(nearest.c.name)}</b>${T('radar_away', Math.round(nearest.d))}`;
    el.classList.remove('hidden');
    el.onclick = () => { el.classList.add('hidden'); openDetail(nearest.c.wp); };
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add('hidden'), 15000);
    notifyLocal(nearest.c, nearest.d);
  }
}

async function notifyLocal(c, dist) {
  // Best effort – iOS shows these only for installed PWAs with permission.
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      reg.showNotification('Geocache nearby', {
        body: `${c.name} – ${Math.round(dist)} m`,
        tag: `radar-${c.wp}`,
      });
    }
  } catch { /* unsupported – the in-app banner is the primary alert */ }
}

/* ---------------- detail sheet ---------------- */

async function openDetail(wp, isRetry) {
  const known = state.cacheData.get(wp);
  const stored = await DB.getCache(wp).catch(() => undefined);
  const saved = !!stored;
  // Show what we already have immediately (offline copy, or the map summary),
  // then refresh from the server in the background.
  if (stored && known && known.found) stored.found = true;
  const quick = stored || (known && { ...known, url: `https://www.geocaching.com/geocache/${wp}` });
  if (quick) {
    openSheet(wp, '');
    renderDetail(quick, { offline: !!stored, saved, partial: true });
  } else {
    openSheet(wp, `<p class="note" style="padding:16px">${T('loading')}</p>`);
  }

  let detail;
  try {
    detail = await api(`/api/cache/${wp}`);
  } catch (e) {
    if (quick) {                       // keep showing what we have
      if (!state.detail || state.detail.d.wp !== wp) return;
      state.detail.flags.failed = true;
      const el = $('d-updating');
      if (el) el.textContent = stored ? ` · ${T('offline_copy')}` : '';
      return;
    }
    if (e.status === 429 && !isRetry) return rateLimitRetry(wp, e.retryAfter || 30);
    $('sheet-content').innerHTML =
      `<p class="error-text" style="padding:16px">${esc(T('could_not_load', wp, ''))}<br>${errorHTML(e)}</p>`;
    return;
  }
  // user closed the sheet or opened another cache meanwhile
  if ($('sheet').classList.contains('hidden') || $('sheet-code').textContent !== wp) return;
  // The cache page does not expose found status reliably; the search result does.
  if (known && known.found) detail.found = true;
  if (stored && stored.found) detail.found = true;
  if (stored && stored.recentLogs && !detail.recentLogs) detail.recentLogs = stored.recentLogs;
  if (stored) DB.saveCache(detail).catch(() => {});   // keep the offline copy fresh
  rerenderDetailPreservingUI(detail, { offline: false, saved });
}

function rerenderDetailPreservingUI(d, flags) {
  const open = [...document.querySelectorAll('#sheet-content .drow.open')].map((r) => r.id);
  const holder = $('d-logform-holder');       // missing while the sheet still says "Loading"
  const form = $('log-text') ? {
    id: logFormDraftId, type: logFormType, text: $('log-text').value, date: $('log-date').value,
    status: $('log-status').innerHTML,
  } : null;
  const scroll = $('sheet-panel').scrollTop;
  if (!d.recentLogs && state.detail && state.detail.d.wp === d.wp) d.recentLogs = state.detail.d.recentLogs;
  renderDetail(d, flags);
  open.forEach((id) => { const r = $(id); if (r) r.click(); });
  if (form) { toggleLogForm(d, form); $('log-status').innerHTML = form.status; }
  else if (holder) $('d-logform-holder').innerHTML = '';     // it was closed: keep it closed
  $('sheet-panel').scrollTop = scroll;
}

async function rateLimitRetry(wp, wait) {
  $('sheet-content').innerHTML =
    `<div style="padding:16px"><p class="note">${T('throttling')}</p>
     <p class="note">${T('retrying_in', wait)}</p></div>`;
  let left = wait;
  const iv = setInterval(() => {
    left--;
    const el = $('rl-count');
    if (el) el.textContent = left;
  }, 1000);
  await new Promise((r) => setTimeout(r, wait * 1000));
  clearInterval(iv);
  if (!$('sheet').classList.contains('hidden') && $('sheet-code').textContent === wp) {
    openDetail(wp, true);
  }
}

function gcCoords(lat, lon) {
  const f = (v, isLat) => {
    const hemi = isLat ? (v >= 0 ? 'N' : 'S') : (v >= 0 ? 'E' : 'W');
    const a = Math.abs(v);
    const deg = Math.floor(a);
    const min = (a - deg) * 60;
    return `${hemi} ${String(deg).padStart(isLat ? 2 : 3, '0')}° ${min.toFixed(3)}'`;
  };
  return `${f(lat, true)} ${f(lon, false)}`;
}

const ICONS = {
  bulb: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2V18h6v-1.3c0-.7.4-1.5 1-2A7 7 0 0 0 12 2zM9 20a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9v1z"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm8 1.5V8h4.5L14 3.5zM8 12h8v1.6H8V12zm0 4h8v1.6H8V16z"/></svg>',
  pen: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.2V21h3.8L17.9 9.9l-3.8-3.8L3 17.2zM20.7 7.1a1 1 0 0 0 0-1.4l-2.4-2.4a1 1 0 0 0-1.4 0l-1.8 1.8 3.8 3.8 1.8-1.8z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 2v20h2v-8h10l-2.5-4L18 6H8V2H6z"/></svg>',
  compass: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm4.5 5.5-2.6 6.4-6.4 2.6 2.6-6.4 6.4-2.6z"/></svg>',
  mapShow: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15 4 9 6 3 4v16l6 2 6-2 6 2V6l-6-2zm-1 2.2v12.3l-4 1.3V7.5l4-1.3zM5 6.8l3 1v12.3l-3-1V6.8zm11 11.4V5.9l3 1v12.3l-3-1z"/></svg>',
  logs: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 5h16v2H4V5zm0 4h16v2H4V9zm0 4h10v2H4v-2zm0 4h10v2H4v-2z"/></svg>',
  mapy: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 14.5 9 2.5 2.5 0 0 1 12 11.5z"/></svg>',
};

function descriptionHTML(d) {
  return `${d.summaryHtml ? `<p><i>${d.summaryHtml}</i></p>` : ''}${d.descriptionHtml || ''}`;
}

function renderDetail(d, flags) {
  state.detail = { d, flags };
  state.detailName = d.name;
  const t = typeInfo(d.type);
  const here = herePos();
  const dist = here && d.lat != null ? fmtDist(distanceM(here, d)) : '';
  const founds = d.logCounts && d.logCounts.found_it != null ? d.logCounts.found_it : null;
  const el = $('sheet-content');

  el.innerHTML = `
    <div class="dhead">
      <div class="dh-top">
        <h2>${esc(d.name)}</h2>
        <div class="co-type-badge" style="background:${d.found ? '#fbc02d' : t.color}">${d.found ? '☺' : t.glyph}</div>
      </div>
      <div class="placed">${T('placed_by')} <b>${esc(d.author || '?')}</b>${d.hidden ? ` ${T('on_date')} ${esc(d.hidden)}` : ''}
        ${flags.offline ? ` · <b>${T('offline_copy')}</b>` : ''}
        <span id="d-updating">${flags.partial ? ` · ${T('updating')}` : ''}</span>
        ${d.status && d.status !== 'enabled' ? ` · ⚠ ${esc(d.status)}` : ''}</div>
      <div class="drates">
        <div><div class="lab">${T('difficulty')}</div>${ratingDots(d.difficulty)}</div>
        <div><div class="lab">${T('terrain')}</div>${ratingDots(d.terrain)}</div>
        <div><div class="lab">${T('size')}</div>${sizeDots(d.size)}</div>
      </div>
    </div>
    ${d.lat != null ? `<button class="dcoords" id="d-coords"><span>${gcCoords(d.lat, d.lon)} <span class="copy-ico">⧉</span></span><span class="dist">${dist}</span></button>` : ''}
    <div class="dstats">
      <div>♥ ${d.favorites ?? 0}</div>
      ${founds != null ? `<div>☺ ${founds}</div>` : ''}
      <div>${esc(typeLabel(d.type))}</div>
    </div>

    <div class="dactions">
      <button class="btn" id="d-log-btn">${T('log_geocache')}</button>
      <button class="btn secondary round" id="d-compass" title="${T('compass')}">${ICONS.compass}</button>
      <button class="btn secondary round" id="d-mapy" title="${T('mapy_nav')}">${ICONS.mapy}</button>
      <button class="btn secondary round" id="d-mapy-show" title="${T('mapy_show')}">${ICONS.mapShow}</button>
    </div>

    <div class="drows">
      <div id="d-logform-holder"></div>
      ${d.hint ? `
        <button class="drow" id="row-hint">
          <span class="ric">${ICONS.bulb}</span><span class="rlabel">${T('hint')}</span><span class="chev">›</span>
        </button>
        <div class="rbody hidden" id="body-hint"><div class="hint-text">${esc(d.hint)}</div></div>` : ''}
      <button class="drow" id="row-desc">
        <span class="ric">${ICONS.doc}</span><span class="rlabel">${T('description')}</span><span class="chev">›</span>
      </button>
      <div class="rbody hidden" id="body-desc">
        ${window.GCNative && window.GCNative.ui.isOn() ? '' : descriptionHTML(d) || `<p class="note">${T('no_desc')}</p>`}
      </div>
      <button class="drow" id="row-logs">
        <span class="ric" style="background:#546e7a">${ICONS.logs}</span>
        <span class="rlabel">${T('recent_logs')}</span>
        <span class="rmeta" id="logs-meta">${d.recentLogs ? logsSummary(d.recentLogs) : ''}</span>
        <span class="chev">›</span>
      </button>
      <div class="rbody hidden" id="body-logs"><p class="note">${T('loading')}</p></div>
      <button class="drow" id="row-mylog">
        <span class="ric" style="background:#f9a825">${ICONS.pen}</span>
        <span class="rlabel">${T('my_log')}</span><span class="chev">›</span>
      </button>
      <div class="rbody hidden" id="body-mylog"><p class="note">${T('loading')}</p></div>
      ${(d.waypoints || []).length ? `
        <button class="drow" id="row-wp">
          <span class="ric">${ICONS.flag}</span><span class="rlabel">${T('waypoints')}</span>
          <span class="rmeta">${d.waypoints.length}</span><span class="chev">›</span>
        </button>
        <div class="rbody hidden" id="body-wp">
          ${d.waypoints.map((w, i) => `
            <div class="wp-row"><b>${esc(w.id)}</b> ${esc(w.type || '')}
              ${w.location ? `· <button class="wp-copy" data-wpi="${i}">${gcCoords(w.location.lat, w.location.lon)} ⧉</button>` : ''}
              ${w.note ? `<br><span class="note">${esc(w.note)}</span>` : ''}
              ${w.location ? `<div class="wp-actions"><button data-wpi="${i}" class="wp-nav">${T('compass')}</button></div>` : ''}
            </div>`).join('')}
        </div>` : ''}
    </div>

    <div class="drows">
      <button class="drow" id="d-save">
        <span class="ric" style="background:${flags.saved ? '#e53935' : 'var(--green)'}">${ICONS.doc}</span>
        <span class="rlabel">${flags.saved ? T('remove_offline') : T('save_offline')}</span>
      </button>
    </div>
    <div class="link-row"><a href="${esc(d.url)}" target="_blank" rel="noopener">${T('open_gc')}</a></div>
  `;

  $('sheet-code').textContent = d.wp;

  const toggleRow = (rowId, bodyId) => {
    const row = $(rowId);
    if (!row) return;
    row.onclick = () => {
      row.classList.toggle('open');
      $(bodyId).classList.toggle('hidden');
    };
  };
  toggleRow('row-hint', 'body-hint');
  toggleRow('row-desc', 'body-desc');
  toggleRow('row-wp', 'body-wp');

  const myRow = $('row-mylog');
  myRow.onclick = async () => {
    myRow.classList.toggle('open');
    const body = $('body-mylog');
    body.classList.toggle('hidden');
    if (body.classList.contains('hidden') || body.dataset.loaded) return;
    try {
      const res = await api(`/api/cache/${d.wp}/mylogs`);
      body.dataset.loaded = '1';
      const logs = res.logs || [];
      if (!logs.length) { body.innerHTML = `<p class="note">${T('my_log_none')}</p>`; return; }
      body.innerHTML = logs.map((l, i) => myLogEntryHTML({ ...l, name: d.name }, i)).join('');
      body.querySelectorAll('.ml-edit').forEach((b) => {
        b.onclick = () => openLogEditor({ ...logs[Number(b.dataset.i)], name: d.name, wp: d.wp });
      });
    } catch (e) {
      body.innerHTML = `<p class="error-text">${errorHTML(e)}</p>`;
    }
  };

  const logsRow = $('row-logs');
  logsRow.onclick = () => {
    logsRow.classList.toggle('open');
    const body = $('body-logs');
    body.classList.toggle('hidden');
    if (!body.classList.contains('hidden') && !body.dataset.loaded) loadLogs(d, flags);
  };

  $('d-log-btn').onclick = () => toggleLogForm(d);
  $('d-compass').onclick = () => {
    closeSheet();
    openCompass({ wp: d.wp, name: d.name, lat: d.lat, lon: d.lon });
  };
  $('d-mapy').onclick = () => openInMapy(mapyRouteURL({ lat: d.lat, lon: d.lon }), d);
  $('d-mapy-show').onclick = () => openInMapy(mapyShowURL({ lat: d.lat, lon: d.lon }), d);
  if ($('d-coords')) $('d-coords').onclick = () => copyCoords(d.lat, d.lon);
  el.querySelectorAll('.wp-copy').forEach((b) => {
    b.onclick = () => { const w = d.waypoints[Number(b.dataset.wpi)]; copyCoords(w.location.lat, w.location.lon); };
  });

  el.querySelectorAll('.wp-nav').forEach((btn) => {
    btn.onclick = () => {
      const w = d.waypoints[Number(btn.dataset.wpi)];
      if (!w || !w.location) return;
      closeSheet();
      openCompass({ name: `${d.wp} ${w.id}`, lat: w.location.lat, lon: w.location.lon });
    };
  });

  $('d-save').onclick = async () => {
    // never store the quick preview: it lacks hint/description/waypoints
    if (flags.partial && !flags.saved) return;
    if (flags.saved) { await DB.deleteCache(d.wp); flags.saved = false; }
    else { await DB.saveCache(d); flags.saved = true; }
    renderDetail(d, flags);
    refreshSaved();
  };

  const unfinished = savedForm(d.wp);
  if (unfinished) toggleLogForm(d, unfinished);
}

function logsSummary(logs) {
  if (!logs || !logs.length) return '';
  const info = logInfo(logs[0].type);
  return `${info.g} ${esc(logs[0].date || '')}`;
}

function htmlToText(s) {
  // safety net for logs cached before the server started cleaning them
  if (!s || !s.includes('<')) return s || '';
  const doc = new DOMParser().parseFromString(
    s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n'), 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

function renderLogsInto(body, logs) {
  if (!logs || !logs.length) { body.innerHTML = `<p class="note">${T('no_logs')}</p>`; return; }
  body.innerHTML = logs.map((l) => {
    const info = logInfo(l.type);
    const txt = esc(htmlToText(l.text)).replace(/\r?\n/g, '<br>');
    const imgs = (l.images || []).map((u) =>
      `<a href="${esc(u)}" target="_blank" rel="noopener"><img class="log-img" src="${esc(u)}" loading="lazy" alt=""></a>`).join('');
    return `<div class="log-entry">
      <div class="log-head">
        <span class="log-glyph" style="background:${info.c}">${info.g}</span>
        <span class="log-auth">${esc(l.author || '?')}</span>
        <span class="log-date">${esc(l.date || '')}</span>
      </div>
      ${txt ? `<div class="log-text">${txt}</div>` : ''}
      ${imgs ? `<div class="log-imgs">${imgs}</div>` : ''}
    </div>`;
  }).join('');
}

async function loadLogs(d, flags) {
  const body = $('body-logs');
  if (d.recentLogs) {                       // from a saved offline copy or earlier fetch
    renderLogsInto(body, d.recentLogs);
    body.dataset.loaded = '1';
    return;
  }
  // The full page may have replaced the preview meanwhile, or the user went elsewhere.
  const isShown = () => state.detail && state.detail.d.wp === d.wp && $('body-logs');
  try {
    const res = await api(`/api/cache/${d.wp}/logs?limit=10`);
    if (!isShown()) return;
    const now = state.detail.d;
    now.recentLogs = res.logs || [];
    renderLogsInto($('body-logs'), now.recentLogs);
    $('body-logs').dataset.loaded = '1';
    $('logs-meta').innerHTML = logsSummary(now.recentLogs);
    if (flags.saved) await DB.saveCache(now);  // keep offline copy in sync
  } catch (e) {
    if (isShown()) $('body-logs').innerHTML = `<p class="error-text">${errorHTML(e)}</p>`;
  }
}

function myLogEntryHTML(l, i) {
  const info = logInfo(l.type);
  return `<div class="log-entry">
    <div class="log-head">
      <span class="log-glyph" style="background:${info.c}">${info.g}</span>
      <span class="log-auth">${esc(info.label)}</span>
      <span class="log-date">${esc(l.date || '')}</span>
    </div>
    <div class="log-text">${esc(htmlToText(l.text || '')).replace(/\r?\n/g, '<br>')}</div>
    ${l.ref ? `<button class="ml-edit preset" data-i="${i}">✎ ${T('edit')}</button>` : ''}
  </div>`;
}

let editType = 'found_it';

function openLogEditor(log) {
  const unsentKey = `edit:${log.ref}`;
  const shown = { ...log, ...unsentTexts()[unsentKey] };
  editType = ['found_it', 'didnt_find_it', 'note'].includes(shown.type) ? shown.type : 'note';
  openSheet(log.wp, `
    <div class="dhead"><h2>${esc(log.name || log.wp)}</h2>
      <div class="placed">${T('edit_log_title')} · ${esc(log.ref || '')}</div></div>
    <div class="drows"><div class="rbody log-form">
      <div class="logtypes">
        <button data-t="found_it">${T('found_it')}</button>
        <button data-t="didnt_find_it">DNF</button>
        <button data-t="note">${T('note')}</button>
      </div>
      <input type="date" id="edit-date" value="${esc((shown.date || '').slice(0, 10))}">
      <textarea id="edit-text">${esc(htmlToText(shown.text || ''))}</textarea>
      <button class="btn" id="edit-save">${T('save_changes')}</button>
      <div class="note" id="edit-status"></div>
    </div></div>`);
  const holder = $('sheet-content');
  const sync = () => holder.querySelectorAll('.logtypes button').forEach((b) =>
    b.classList.toggle('sel', b.dataset.t === editType));
  holder.querySelectorAll('.logtypes button').forEach((b) => { b.onclick = () => { editType = b.dataset.t; sync(); }; });
  sync();
  $('edit-text').oninput = () => keepUnsent(unsentKey, { type: editType, text: $('edit-text').value, date: $('edit-date').value });
  $('edit-save').onclick = async () => {
    const text = $('edit-text').value.trim();
    const status = $('edit-status');
    if (!text) { status.textContent = T('write_text_first'); return; }
    $('edit-save').disabled = true;
    try {
      const date = $('edit-date').value;
      await api('/api/log/edit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: log.ref, wp: log.wp, type: editType, text, date }),
      });
      const list = myLogs();
      const i = list.findIndex((l) => l.ref === log.ref);
      const upd = { ...(i >= 0 ? list[i] : { ref: log.ref, wp: log.wp, name: log.name, at: Date.now() }), type: editType, text, date };
      if (i >= 0) list[i] = upd; else list.unshift(upd);
      saveMyLogs(list);
      keepUnsent(unsentKey, null);
      if (FOUND_TYPES.has(editType)) markFoundLocally(log.wp);
      status.textContent = T('log_saved');
      refreshLogsTab();
    } catch (e) {
      status.innerHTML = errorHTML(e);
    } finally {
      $('edit-save').disabled = false;
    }
  };
}

async function refreshLogsTab() {
  const pending = (await DB.pendingLogs()) || [];
  $('logs-pending-wrap').classList.toggle('hidden', !pending.length);
  $('logs-pending').innerHTML = pending.map((p) => {
    const c = state.cacheData.get(p.wp);
    return `<li data-wp="${esc(p.wp)}" data-id="${p.id}">
      <div class="li-badge" style="background:${logInfo(p.type).c}">${logInfo(p.type).g}</div>
      <div class="li-main"><div class="l-name">${esc((c && c.name) || p.wp)}</div>
        <div class="l-sub">${p.draft ? `<span class="pl-draft">✎ ${T('draft')}</span>` : `<span>⏳ ${T('waiting')}</span>`}
          <span>${esc(p.date || '')}</span><span>${esc(p.error || (p.text || '').slice(0, 40))}</span></div></div>
    </li>`;
  }).join('');
  $('logs-pending').querySelectorAll('li').forEach((li) => {
    li.onclick = () => {
      const p = pending.find((x) => x.id === Number(li.dataset.id));
      if (p && p.draft) state.draftEdit = p;
      openDetail(li.dataset.wp);
    };
  });
  const sent = myLogs();
  $('logs-empty').classList.toggle('hidden', sent.length > 0);
  $('logs-sent').innerHTML = sent.map((l, i) => `
    <li data-i="${i}">
      <div class="li-badge" style="background:${logInfo(l.type).c}">${logInfo(l.type).g}</div>
      <div class="li-main"><div class="l-name">${esc(l.name || l.wp)}</div>
        <div class="l-sub"><span>${esc(l.wp)}</span><span>${esc(l.date || '')}</span>
          <span>${esc((l.text || '').slice(0, 40))}</span></div></div>
      ${l.ref ? '<div class="l-dist">✎</div>' : ''}
    </li>`).join('');
  $('logs-sent').querySelectorAll('li').forEach((li) => {
    li.onclick = () => {
      const l = sent[Number(li.dataset.i)];
      if (l.ref) openLogEditor(l); else openDetail(l.wp);
    };
  });
}

let logFormType = 'found_it';
let logFormDraftId = null;     // the queued draft being finished, if any

/* What is typed is kept at once, until it is sent: closing the sheet, or iOS
   closing the app, must not cost a half-written log. */
function unsentTexts() {
  try { return JSON.parse(localStorage.getItem('unsentTexts')) || {}; } catch { return {}; }
}
function keepUnsent(key, form) {
  const all = unsentTexts();
  delete all[key];
  if (form && form.text.trim()) all[key] = form;
  keepValue('unsentTexts', JSON.stringify(all));
}
const unsentLogKey = (wp, draftId) => (draftId == null ? wp : `${wp}#${draftId}`);

// The unfinished log to show for this cache: a draft from the Logs tab, or typed text.
function savedForm(wp) {
  const draft = state.draftEdit && state.draftEdit.wp === wp ? state.draftEdit : null;
  const typed = unsentTexts()[unsentLogKey(wp, draft && draft.id)];
  return draft || typed ? { ...draft, ...typed } : null;
}

function toggleLogForm(d, draft) {
  const holder = $('d-logform-holder');
  if (holder.innerHTML && !draft) { holder.innerHTML = ''; return; }
  draft = draft || savedForm(d.wp);
  logFormDraftId = (draft && draft.id) ?? null;
  logFormType = (draft && draft.type) || 'found_it';
  holder.innerHTML = `
    <div class="rbody log-form">
      <div class="logtypes">
        <button data-t="found_it" class="${logFormType === 'found_it' ? 'sel' : ''}">${T('found_it')}</button>
        <button data-t="didnt_find_it" class="${logFormType === 'didnt_find_it' ? 'sel' : ''}">DNF</button>
        <button data-t="note" class="${logFormType === 'note' ? 'sel' : ''}">${T('note')}</button>
      </div>
      <input type="date" id="log-date" value="${(draft && draft.date) || localDate()}">
      <textarea id="log-text" placeholder="TFTC!">${draft ? esc(draft.text || '') : ''}</textarea>
      <button class="btn" id="log-submit">${T('submit_log')}</button>
      <div class="note" id="log-status">${draft && draft.error ? esc(draft.error) : ''}</div>
    </div>`;
  const key = unsentLogKey(d.wp, logFormDraftId);
  const keep = () => keepUnsent(key, { type: logFormType, text: $('log-text').value, date: $('log-date').value });
  $('log-text').oninput = keep;
  $('log-date').onchange = keep;
  holder.querySelectorAll('.logtypes button').forEach((b) => {
    b.onclick = () => {
      holder.querySelectorAll('.logtypes button').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel');
      logFormType = b.dataset.t;
      keep();
    };
  });
  $('log-submit').onclick = () => submitLog(d.wp);
}

async function submitLog(wp) {
  const entry = {
    wp,
    type: logFormType,
    text: $('log-text').value.trim(),
    date: $('log-date').value,
  };
  // Before the answer comes, the sheet may be drawn again or show another cache.
  const first = { 'log-status': $('log-status'), 'log-text': $('log-text'), 'log-submit': $('log-submit') };
  const el = (id) => ($('sheet-code').textContent === wp && $(id)) || first[id];
  const draftId = logFormDraftId;
  if (!entry.text) { el('log-status').textContent = T('write_text_first'); return; }
  el('log-submit').disabled = true;
  // the log is sent or safely queued: drop the draft and the typed text
  const finishDraft = async () => {
    el('log-text').value = '';
    keepUnsent(unsentLogKey(wp, draftId), null);
    if (draftId != null) {
      await DB.deletePending(draftId).catch(() => {});
      if (state.draftEdit && state.draftEdit.id === draftId) state.draftEdit = null;
      if (logFormDraftId === draftId) logFormDraftId = null;
      refreshPendingInfo();
    }
  };
  try {
    const res = await api('/api/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    await finishDraft();
    if (!res.deduped) rememberMyLog(entry, res);
    if (FOUND_TYPES.has(entry.type)) markFoundLocally(wp);
    el('log-status').textContent = T('log_posted');
  } catch (e) {
    if (e.code === 'already_found') {
      // gc.com already has a find from you: that is good news, not an error
      await finishDraft();
      markFoundLocally(wp);
      el('log-status').innerHTML = '☺ ' + esc(T('err_already_found'));
    } else if (isRefusal(e)) {
      el('log-status').innerHTML = errorHTML(e);
    } else {
      let dup;
      try {
        const pending = (await DB.pendingLogs()) || [];
        dup = pending.some((p) => !p.draft && logKey(p) === logKey(entry));
        if (!dup) await DB.queueLog(entry);
      } catch {
        el('log-status').textContent = T('log_not_saved');
        return;
      }
      await finishDraft();   // the queued entry replaces the draft
      if (FOUND_TYPES.has(entry.type)) markFoundLocally(wp);   // found, even if not uploaded yet
      if (dup) {
        el('log-status').textContent = T('already_queued');
      } else if (e.code === 'login_failed') {
        el('log-status').textContent = T('queued_signin');
      } else if (e.status === 429) {
        el('log-status').textContent = T('queued_busy');
      } else if (e.status >= 500) {
        el('log-status').innerHTML = esc(T('queued_server_friendly'))
          + `<details class="err-details"><summary>${T('tech_details')}</summary>${esc(e.message)}</details>`;
      } else {
        el('log-status').textContent = T('queued_offline');
      }
      refreshPendingInfo();
    }
  } finally {
    el('log-submit').disabled = false;
  }
}

function openSheet(code, html) {
  state.detail = null;         // set again by renderDetail
  $('sheet-code').textContent = code || '';
  $('sheet-content').innerHTML = html;
  $('sheet').classList.remove('hidden');
  if (window.GCNative) window.GCNative.ui.sheet(true);
}
function closeSheet() {
  $('sheet').classList.add('hidden');
  if (window.GCNative) window.GCNative.ui.sheet(false);
}

/* ---------------- bulk area save (c:geo "store offline") ---------------- */

const bulk = { running: false, cancel: false };

const srefresh = { running: false, cancel: false };

/* Re-download every saved cache (oldest copy first), bypassing the server's
   short-term cache. Same patient pacing / rate-limit waits as bulk save. */
async function refreshAllSaved() {
  if (srefresh.running) { srefresh.cancel = true; return; }
  const saved = ((await DB.allCaches()) || [])
    .sort((a, b) => (Date.parse(a.fetchedAt || 0) || 0) - (Date.parse(b.fetchedAt || 0) || 0));
  if (!saved.length) return;
  srefresh.running = true; srefresh.cancel = false;
  const btn = $('btn-refresh-saved');
  let done = 0, failed = 0;
  const label = (txt) => { btn.textContent = txt; };
  for (const old of saved) {
    if (srefresh.cancel) break;
    let attempts = 0;
    for (;;) {
      if (srefresh.cancel) break;
      label(T('refreshing_n', done + 1, saved.length));
      try {
        const fresh = await api(`/api/cache/${old.wp}?fresh=1`, { background: true });
        // keep what only the phone knows
        if (old.found || localFinds().has(old.wp)) fresh.found = true;
        if (old.recentLogs && !fresh.recentLogs) fresh.recentLogs = old.recentLogs;
        await DB.saveCache(fresh);
        done++;
        break;
      } catch (e) {
        if (e.status === 429 && attempts < 5) {
          attempts++;
          const floor = window.__bulkFloor || 30;
          const wait = Math.ceil(Math.max(e.retryAfter || 60, floor) + attempts * (floor / 2));
          for (let s = wait; s > 0 && !srefresh.cancel; s--) {
            label(T('rate_pause', s, done, saved.length));
            await new Promise((r) => setTimeout(r, 1000));
          }
        } else { failed++; break; }
      }
    }
    if (done % 5 === 0) refreshSaved();      // show progress in the list
    await new Promise((r) => setTimeout(r, (window.__bulkPace ?? 1500) + Math.floor(Math.random() * (window.__bulkPace ?? 1500))));
  }
  srefresh.running = false;
  label('✓ ' + T('refreshed_n', done) + (failed ? T('failed_n', failed) : ''));
  setTimeout(() => { if (!srefresh.running) label(T('refresh_all')); }, 5000);
  refreshSaved();
}

async function saveArea() {
  if (bulk.running) { bulk.cancel = true; return; }

  const b = state.map.getBounds();
  const candidates = [...state.cacheData.values()]
    .filter((c) => matchesFilter(c) && !c.pmOnly && b.contains([c.lat, c.lon]));

  const todo = [];
  for (const c of candidates) {
    if (!(await DB.getCache(c.wp))) todo.push(c);
  }

  const CAP = 50; // protect the gc.com account – each save is a full page fetch
  const skippedCap = Math.max(0, todo.length - CAP);
  const queue = todo.slice(0, CAP);

  bulk.running = true;
  bulk.cancel = false;
  const pill = $('search-spinner');
  let done = 0;
  let failed = 0;
  pill.classList.remove('hidden');
  pill.onclick = () => { bulk.cancel = true; };

  // c:geo-style bulk store: human-ish pacing with jitter, and when gc.com
  // throttles, WAIT (as long as it takes, growing backoff) and continue —
  // never abort the whole run. Hundreds of caches just take minutes.
  const waitSecs = async (secs, label) => {
    for (let s = secs; s > 0 && !bulk.cancel; s--) {
      pill.innerHTML = `<span class="pulse"></span>${label(s)}`;
      await new Promise((r) => setTimeout(r, 1000));
    }
  };

  for (const c of queue) {
    if (bulk.cancel) break;
    let attempts = 0;
    for (;;) {
      if (bulk.cancel) break;
      pill.innerHTML = `<span class="pulse"></span>${T('saving_n', done + 1, queue.length)}`;
      try {
        const detail = await api(`/api/cache/${c.wp}`, { background: true });
        await DB.saveCache(detail);
        done++;
        break;
      } catch (e) {
        if (e.status === 429 && attempts < 5) {
          attempts++;
          const floor = window.__bulkFloor || 30;   // lowered only by tests
          const wait = Math.ceil(Math.max(e.retryAfter || 60, floor) + attempts * (floor / 2));
          await waitSecs(wait, (s) => T('rate_pause', s, done, queue.length));
        } else {
          failed++;
          break;
        }
      }
    }
    // 1.5-3 s between caches, like a human browsing
    await new Promise((r) => setTimeout(r, 1500 + Math.floor(Math.random() * 1500)));
  }

  // offline map tiles for this area (current zoom .. 16)
  let tiles = 0;
  let missing = 0;
  if (!bulk.cancel) ({ done: tiles, missing } = await prefetchTiles(b, pill));

  bulk.running = false;
  pill.onclick = null;
  pill.innerHTML = `<span class="pulse"></span>${T('searching')}`;
  pill.classList.add('hidden');
  let msg = bulk.cancel ? T('save_cancelled', done) : T('saved_n', done);
  if (tiles) msg += T('tiles_stored', tiles);
  if (missing) msg += T('tiles_missing', missing);
  if (failed) msg += T('failed_n', failed);
  if (skippedCap) msg += T('skipped_cap', skippedCap, CAP);
  showBanner(msg, 6000);
  refreshSaved();
}

/* ---------------- offline map tiles ---------------- */

function tileXY(lat, lng, z) {
  const n = 2 ** z;
  return {
    x: Math.floor(((lng + 180) / 360) * n),
    y: Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180)
      + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n),
  };
}

function tileURLsFor(bounds, fromZ, toZ) {
  const key = state.config.mapyApiKey;
  if (!key) return [];
  const urls = [];
  for (let z = fromZ; z <= toZ; z++) {
    const a = tileXY(bounds.getNorth(), bounds.getWest(), z);
    const b = tileXY(bounds.getSouth(), bounds.getEast(), z);
    for (let x = a.x; x <= b.x; x++) {
      for (let y = a.y; y <= b.y; y++) {
        urls.push(`https://api.mapy.com/v1/maptiles/${state.mapset === 'osm' ? 'outdoor' : state.mapset}/256/${z}/${x}/${y}?apikey=${key}`);
      }
    }
  }
  return urls;
}

const TILE_PREFETCH_CAP = 1500;
const TILE_FAILS_IN_A_ROW = 8;      // no signal or a bad key: more tries are pointless

// Loading a tile stores it. The answer is opaque when it comes through the service worker.
async function storeTile(url) {
  try {
    const res = await fetch(url, { mode: 'no-cors' });
    return res.ok || res.type === 'opaque';
  } catch { return false; }
}

/* Whole-country base map: Czechia at z8-12 is ~2700 tiles (~35 MB) and gives
   a complete offline overview; street/trail detail comes from per-area saves. */
const CZ_BOUNDS = { getNorth: () => 51.06, getSouth: () => 48.55, getWest: () => 12.09, getEast: () => 18.87 };
const baseMap = { running: false, cancel: false };

async function downloadBaseMap() {
  const btn = $('btn-basemap');
  if (baseMap.running) { baseMap.cancel = true; return; }
  if (!state.config.mapyApiKey) {
    showBanner(T('basemap_needs_key'), 3500);
    return;
  }
  const urls = [];
  for (let z = 8; z <= 12; z++) urls.push(...tileURLsFor(CZ_BOUNDS, z, z));
  baseMap.running = true;
  baseMap.cancel = false;
  let done = 0;
  let failed = 0;
  let inARow = 0;
  const workers = Array.from({ length: 4 }, async () => {
    while (urls.length && !baseMap.cancel && inARow < TILE_FAILS_IN_A_ROW) {
      if (await storeTile(urls.pop())) { done++; inARow = 0; } else { failed++; inARow++; }
      if (done % 50 === 0) btn.textContent = T('basemap_progress', done);
    }
  });
  await Promise.all(workers);
  baseMap.running = false;
  if (!baseMap.cancel && !failed) localStorage.setItem('czBaseMap', localDate());
  refreshBaseMapButton();
  showBanner(T(baseMap.cancel ? 'basemap_cancelled' : failed ? 'basemap_failed' : 'basemap_stored', done), 5000);
}

function refreshBaseMapButton() {
  const when = localStorage.getItem('czBaseMap');
  $('btn-basemap').textContent = when ? T('basemap_done', when) : T('basemap_btn');
}

async function prefetchTiles(bounds, pill) {
  const fromZ = Math.max(Math.floor(state.map.getZoom()), 12);
  const urls = tileURLsFor(bounds, fromZ, 16).slice(0, TILE_PREFETCH_CAP);
  let done = 0;
  let inARow = 0;
  for (const url of urls) {
    if (bulk.cancel) return { done, missing: 0 };      // stopped by the user
    if (inARow >= TILE_FAILS_IN_A_ROW) break;
    if (await storeTile(url)) { done++; inARow = 0; } else inARow++;
    if (done % 20 === 0) {
      pill.innerHTML = `<span class="pulse"></span>${T('tiles_n', done, urls.length)}`;
    }
  }
  return { done, missing: urls.length - done };
}

/* ---------------- pending log queue ---------------- */

function logKey(e) { return `${e.wp}|${e.type}|${(e.text || '').trim()}|${e.date || ''}`; }

// geocaching.com (or the app) said no to this log: sending it again will not help.
// Being signed out or rate limited is not a refusal, the log only has to wait.
function isRefusal(e) {
  return e.status >= 400 && e.status < 500 && e.status !== 429 && e.code !== 'login_failed';
}

async function flushPending() {
  if (state.flushing) return;
  state.flushing = true;
  try {
    if (window.GCNative) { await window.GCNative.logs.flush(); return; }     // sent by the app itself (LogQueue.swift)
    const pending = await DB.pendingLogs();
    const seen = new Set();
    for (const entry of pending || []) {
      if (entry.draft) continue;   // drafts wait for the user to finish them
      const key = logKey(entry);
      if (seen.has(key)) {           // identical duplicate in the queue
        await DB.deletePending(entry.id);
        continue;
      }
      seen.add(key);
      try {
        const res = await api('/api/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wp: entry.wp, type: entry.type, text: entry.text, date: entry.date }),
        });
        await DB.deletePending(entry.id);
        if (!res.deduped) rememberMyLog(entry, res);
        if (FOUND_TYPES.has(entry.type)) markFoundLocally(entry.wp);
      } catch (e) {
        if (e.code === 'already_found') {
          await DB.deletePending(entry.id);   // nothing to do: the find is already on gc.com
          markFoundLocally(entry.wp);
        } else if (isRefusal(e)) {
          const still = (await DB.pendingLogs()).some((p) => p.id === entry.id);     // not deleted meanwhile
          if (still) await DB.updatePending({ ...entry, draft: true, error: friendlyError(e) });
          showBanner(`${entry.wp}: ${friendlyError(e)} ${T('kept_as_draft')}`, 8000);
        } else if (e.code === 'login_failed') {
          showBanner(T('queued_signin'), 6000);
          break;
        } else if (e.code === 'network' || e.status === 429) {
          break;                 // the rest would fail too; next try when the app is opened
        }
      }
    }
  } finally {
    state.flushing = false;
    refreshPendingInfo();
  }
}

const LOG_LABELS = { found_it: 'Found it', didnt_find_it: 'DNF', note: 'Note' };

async function deletePendingLog({ wp, id }) {
  await DB.deletePending(id);
  keepUnsent(unsentLogKey(wp, id), null);
  if (state.draftEdit && state.draftEdit.id === id) state.draftEdit = null;
  refreshPendingInfo();
}

async function refreshPendingInfo() {
  const pending = (await DB.pendingLogs()) || [];
  $('pending-info').textContent = pending.length ? T('pending_n', pending.length) : T('no_pending');
  const ul = $('pending-list');
  ul.innerHTML = pending.map((p) => `
    <li>
      <div class="pl-main">
        ${p.draft ? `<span class="pl-draft">✎ ${T('draft')}</span> ` : ''}<b>${esc(p.wp)}</b>
        · ${esc(LOG_LABELS[p.type] || p.type)} · ${esc(p.date || '')}
        <div class="pl-text">${esc((p.text || '').slice(0, 60))}</div>
        ${p.error ? `<div class="error-text">${esc(p.error)}</div>` : ''}
      </div>
      ${p.draft ? `<button class="pl-edit" data-id="${p.id}">${T('edit')}</button>` : ''}
      <button class="pl-del" data-id="${p.id}" title="Delete">✕</button>
    </li>`).join('');
  ul.querySelectorAll('.pl-del').forEach((btn) => {
    btn.onclick = async () => {
      const id = Number(btn.dataset.id);
      const entry = pending.find((p) => p.id === id);
      if (entry) deletePendingLog(entry);
    };
  });
  ul.querySelectorAll('.pl-edit').forEach((btn) => {
    btn.onclick = () => {
      const entry = pending.find((p) => p.id === Number(btn.dataset.id));
      if (!entry) return;
      state.draftEdit = entry;
      openDetail(entry.wp);
    };
  });
}

/* ---------------- compass ---------------- */

/* ---- navigation target shared by compass and map ---- */

function setNavTarget(t) {
  state.navTarget = t || null;
  if (t) localStorage.setItem('navTarget', JSON.stringify(t));
  else localStorage.removeItem('navTarget');
  updateNavOverlay();
}

function updateNavOverlay() {
  const t = state.navTarget;
  const map = state.map;
  if (!map) return;
  if (nativeMap()) nativeMap().way(herePos(), t);
  if (!t) {
    $('nav-chip').classList.add('hidden');
    if (state.navRing) { map.removeLayer(state.navRing); state.navRing = null; }
    if (state.navLine) { map.removeLayer(state.navLine); state.navLine = null; }
    return;
  }
  const here = herePos();
  $('nav-chip').classList.remove('hidden');
  $('nav-chip-name').textContent = t.name;
  $('nav-chip-dist').textContent = here ? fmtDist(distanceM(here, t)) : '';
  if (nativeMap()) return;
  if (!state.navRing) {
    state.navRing = L.circleMarker([t.lat, t.lon], {
      radius: 24, color: '#e53935', weight: 3, fill: false, interactive: false,
    }).addTo(map);
  } else state.navRing.setLatLng([t.lat, t.lon]);
  if (here) {
    const pts = [[here.lat, here.lon], [t.lat, t.lon]];
    if (!state.navLine) {
      state.navLine = L.polyline(pts, { color: '#e53935', weight: 3, dashArray: '6 8', interactive: false }).addTo(map);
    } else state.navLine.setLatLngs(pts);
  }
}

function compassToMap() {
  const t = state.navTarget;
  closeCompass();
  if (clock.on) return;
  document.querySelector('#tabbar button[data-tab="tab-map"]').click();
  setView('map');
  setFollow(false);
  const here = herePos();
  setTimeout(() => {
    state.map.invalidateSize();
    if (t && here) {
      state.map.fitBounds([[here.lat, here.lon], [t.lat, t.lon]], { paddingTopLeft: [40, 60], paddingBottomRight: [90, 130], maxZoom: 17 });
    } else if (t) state.map.setView([t.lat, t.lon], 16);
  }, 80);
}

function openCompass(target) {
  setNavTarget(target);
  if (window.GCNative) { window.GCNative.compass(target); return; }      // the app's own screen
  state.compassTarget = target;
  $('compass-name').textContent = target.name;
  $('compass-coords').textContent = `${gcCoords(target.lat, target.lon)}  ⧉`;
  $('compass-coords').onclick = () => copyCoords(target.lat, target.lon);
  $('compass').classList.remove('hidden');
  startGeolocation();

  if (typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then((p) => {
      if (p === 'granted') window.addEventListener('deviceorientation', onOrientation);
      else $('compass-sub').textContent = T('compass_denied');
    }).catch(() => {});
  } else {
    window.addEventListener('deviceorientationabsolute', onOrientation);
    window.addEventListener('deviceorientation', onOrientation);
  }
  $('compass-mapy').onclick = () => openInMapy(mapyRouteURL(target), target);
  $('compass-mapy-show').onclick = () => openInMapy(mapyShowURL(target), target);

  const quick = $('compass-quicklog');
  quick.classList.toggle('hidden', !target.wp);
  quick.disabled = false;
  quick.textContent = T('quicklog_btn');
  quick.onclick = async () => {
    const now = new Date();
    const today = localDate(now);
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    await DB.queueLog({
      wp: target.wp,
      type: 'found_it',
      text: `Found ${today} ${hhmm}. `,
      date: today,
      draft: true,
    });
    quick.disabled = true;
    quick.textContent = T('quicklog_saved');
    refreshPendingInfo();
  };
  updateCompass();
}

/* ---- compass lock: screen stays on, taps do nothing until a 2 s hold ---- */

const clock = { on: false, wake: null, timer: null };

async function lockCompass() {
  clock.on = true;
  $('compass').classList.add('locked');
  $('compass-shield').classList.remove('hidden');
  try { clock.wake = await navigator.wakeLock?.request('screen'); } catch { clock.wake = null; }
}

function unlockCompass() {
  clock.on = false;
  $('compass').classList.remove('locked');
  $('compass-shield').classList.add('hidden');
  $('compass-locknote').classList.add('hidden');
  if (clock.wake) { clock.wake.release().catch(() => {}); clock.wake = null; }
}

function initCompassLock() {
  $('compass-lock').onclick = lockCompass;
  const shield = $('compass-shield');
  const pill = $('compass-unlock');
  // swallow everything on the shield (no taps, scrolls or zoom reach the app)
  ['touchstart', 'touchmove', 'touchend', 'click', 'dblclick', 'contextmenu'].forEach((ev) =>
    shield.addEventListener(ev, (e) => { if (!pill.contains(e.target)) e.preventDefault(); }, { passive: false }));
  const start = (e) => {
    e.preventDefault();
    pill.classList.add('holding');
    clearTimeout(clock.timer);
    clock.timer = setTimeout(() => { pill.classList.remove('holding'); unlockCompass(); }, 2000);
  };
  const cancel = () => { clearTimeout(clock.timer); pill.classList.remove('holding'); };
  pill.addEventListener('pointerdown', start);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => pill.addEventListener(ev, cancel));
  pill.addEventListener('contextmenu', (e) => e.preventDefault());
  // the screen lock is dropped when the app is backgrounded: take it again
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && clock.on && !clock.wake) {
      try { clock.wake = await navigator.wakeLock?.request('screen'); } catch { /* ignore */ }
    }
  });
}

function closeCompass() {
  if (clock.on) return;   // locked: closing needs the long-press unlock first
  state.compassTarget = null;
  $('compass').classList.add('hidden');
  window.removeEventListener('deviceorientation', onOrientation);
  window.removeEventListener('deviceorientationabsolute', onOrientation);
}

function onOrientation(e) {
  if (typeof e.webkitCompassHeading === 'number') {
    state.heading = e.webkitCompassHeading;
  } else if (e.absolute && e.alpha != null) {
    state.heading = (360 - e.alpha) % 360;
  }
  updateCompass();
}

function updateCompass() {
  const t = state.compassTarget;
  if (!t) return;
  const here = herePos();
  if (!here) {
    $('compass-distance').textContent = '— m';
    $('compass-sub').textContent = T('gps_waiting');
    return;
  }
  const brg = bearingTo(here, t);
  const dist = distanceM(here, t);
  const heading = state.heading ?? 0;

  $('compass-arrow').style.transform = `rotate(${brg - heading}deg)`;
  $('compass-dial').style.transform = `rotate(${-heading}deg)`;
  $('compass-distance').textContent = fmtDist(dist);
  $('compass-sub').textContent =
    `${T('bearing', Math.round(brg))} · GPS ±${Math.round(state.lastPosition.coords.accuracy)} m` +
    (state.heading == null ? T('no_compass_note') : '');
}

/* ---------------- saved tab ---------------- */

async function refreshSaved() {
  const caches = ((await DB.allCaches()) || []).map((c) => {
    const known = state.cacheData.get(c.wp);
    return known && known.found && !c.found ? { ...c, found: true } : c;
  });
  const list = $('saved-list');
  $('saved-empty').classList.toggle('hidden', caches.length > 0);
  const here = herePos();
  const withDist = caches.map((c) => ({
    c,
    dist: here && c.lat != null ? distanceM(here, c) : null,
    brg: here && c.lat != null ? bearingTo(here, c) : null,
  }));
  withDist.sort((a, b) => (a.dist ?? 1e12) - (b.dist ?? 1e12) || a.c.name.localeCompare(b.c.name));
  list.innerHTML = withDist.map((r) => listRowHTML(r.c, r.dist, r.brg, true)).join('');
  list.querySelectorAll('li').forEach((li) => { li.onclick = () => openDetail(li.dataset.wp); });
  list.querySelectorAll('.li-del').forEach((b) => {
    b.onclick = async (e) => {
      e.stopPropagation();           // don't open the cache
      await DB.deleteCache(b.dataset.wp);
      refreshSaved();
    };
  });
  $('saved-actions').classList.toggle('hidden', caches.length === 0);
  $('btn-del-found').classList.toggle('hidden', !caches.some((c) => c.found));
  state.savedCaches = caches;
  if (window.GCNative) window.GCNative.ui.changed();
}

/* ---------------- GPX export ---------------- */

const GPX_TYPE_NAMES = {
  traditional: 'Traditional Cache', multicache: 'Multi-cache',
  mystery: 'Unknown Cache', letterbox: 'Letterbox Hybrid',
  earthcache: 'Earthcache', virtual: 'Virtual Cache', webcam: 'Webcam Cache',
  wherigo: 'Wherigo Cache', event: 'Event Cache',
};

function buildGPX(caches) {
  const wpts = caches.filter((c) => c.lat != null).map((c) => `
  <wpt lat="${c.lat}" lon="${c.lon}">
    <name>${esc(c.wp)}</name>
    <desc>${esc(c.name)} | D${c.difficulty ?? '?'} T${c.terrain ?? '?'} ${esc(c.size || '')}</desc>
    <sym>Geocache</sym>
    <type>Geocache|${esc(GPX_TYPE_NAMES[c.type] || 'Geocache')}</type>
  </wpt>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="cgeo-web" xmlns="http://www.topografix.com/GPX/1/1">${wpts}
</gpx>`;
}

async function exportSavedGPX() {
  const caches = (await DB.allCaches()) || [];
  if (!caches.length) {
    showBanner(T('nothing_to_export'), 3000);
    return;
  }
  const xml = buildGPX(caches);
  const file = new File([xml], 'cgeo-saved.gpx', { type: 'application/gpx+xml' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Saved geocaches' });
      return;
    } catch { /* user cancelled or unsupported - fall back to download */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }));
  a.download = 'cgeo-saved.gpx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------------- settings / status ---------------- */

async function refreshStatus() {
  const card = $('status-card');
  let html;
  try {
    const s = await api('/api/status');
    const finds = s.findCount != null ? T('finds_suffix', s.findCount) : '';
    html = s.fake
      ? T('status_fake', '', finds)
      : (s.loggedIn
        ? T('status_signed', esc(s.username), finds)
        : `<span class="error-text">${T('status_not_signed', esc(s.error || '?'))}</span>`);
  } catch (e) {
    html = `<span class="error-text">${T('server_unreachable', esc(e.message))}</span>`;
  }
  if (window.GCNative) { card.innerHTML = html; window.GCNative.renderSettings(card); return; }
  const sv = state.config && state.config.serverVersion;
  const mismatch = sv && sv !== APP_VERSION;
  card.innerHTML = `${html}<div class="note">${T('app_ver')} v${APP_VERSION} · ${T('server_ver')} ${sv ? 'v' + sv : '?'}`
    + `${mismatch ? ` <span class="error-text">⚠ ${T('ver_mismatch')}</span>` : ''}</div>`;
}

function initUpdatePrompt() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;  // first install, not an update
    $('update-bar').classList.remove('hidden');
  });
  $('update-bar').onclick = () => location.reload();
  navigator.serviceWorker.register('sw.js').then((reg) => {
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => {});
}

/* ---------------- filter sheet ---------------- */

function buildFilterUI() {
  const holder = $('filter-types');
  holder.innerHTML = FILTER_CHIP_TYPES.map((t) => {
    const info = typeInfo(t);
    return `<button data-type="${t}">
      <span class="tdot" style="background:${info.color}"></span>${typeLabel(t)}</button>`;
  }).join('');
  holder.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      const t = b.dataset.type;
      const i = state.filters.types.indexOf(t);
      if (i >= 0) state.filters.types.splice(i, 1);
      else state.filters.types.push(t);
      syncFilterUI();
    };
  });

  $('f-only-tradi').onclick = () => { state.filters.types = ['traditional']; syncFilterUI(); };
  $('f-all').onclick = () => {
    state.filters = { ...DEFAULT_FILTERS, types: [...FILTER_CHIP_TYPES], hideDisabled: false };
    syncFilterUI();
  };
  $('f-hide-found').onchange = (e) => { state.filters.hideFound = e.target.checked; };
  $('f-hide-disabled').onchange = (e) => { state.filters.hideDisabled = e.target.checked; };
  $('f-maxd').oninput = (e) => { state.filters.maxD = Number(e.target.value); $('f-maxd-val').textContent = e.target.value; };
  $('f-maxt').oninput = (e) => { state.filters.maxT = Number(e.target.value); $('f-maxt-val').textContent = e.target.value; };

  $('btn-filter').onclick = () => {
    if (window.GCNative && window.GCNative.ui.present('filter')) return;
    syncFilterUI();
    $('filter').classList.remove('hidden');
  };
  const close = () => {
    saveFilters();
    applyFilters();
    refreshChipLabel();
    $('filter').classList.add('hidden');
  };
  $('filter-done').onclick = close;
  $('filter-backdrop').onclick = close;
}

function syncFilterUI() {
  document.querySelectorAll('#filter-types button').forEach((b) =>
    b.classList.toggle('sel', state.filters.types.includes(b.dataset.type)));
  $('f-hide-found').checked = state.filters.hideFound;
  $('f-hide-disabled').checked = state.filters.hideDisabled;
  $('f-maxd').value = state.filters.maxD; $('f-maxd-val').textContent = state.filters.maxD;
  $('f-maxt').value = state.filters.maxT; $('f-maxt-val').textContent = state.filters.maxT;
}

function refreshChipLabel() { updateFilterBadge(); }

/* ---------------- boot ---------------- */

function initTabs() {
  document.querySelectorAll('#tabbar button').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('#tabbar button').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      btn.classList.add('active');
      $(btn.dataset.tab).classList.add('active');
      if (window.GCNative) window.GCNative.ui.tabbed(btn.dataset.tab);
      if (btn.dataset.tab === 'tab-saved') refreshSaved();
      if (btn.dataset.tab === 'tab-logs') refreshLogsTab();
      if (btn.dataset.tab === 'tab-settings') { refreshStatus(); refreshPendingInfo(); refreshOsmStatus(); }
      if (btn.dataset.tab === 'tab-map' && state.view === 'map') {
        setTimeout(() => state.map.invalidateSize(), 60);
      }
    };
  });
}

async function boot() {
  try {
    state.config = await api('/api/config', {}, 5000);
    localStorage.setItem('config', JSON.stringify(state.config));
  } catch {
    // offline start: reuse the last known config so Mapy tiles (cached by
    // the service worker) and the rest of the app work without the server
    try { state.config = JSON.parse(localStorage.getItem('config')) || state.config; }
    catch { /* keep defaults */ }
  }

  applyI18n();
  initMap();
  initTabs();
  buildFilterUI();
  updateFilterBadge();
  initSearch();
  const restored = restoreSummaries();
  if (window.GCNative) restored.then(window.GCNative.radar.state).then(radarRestore);

  document.querySelectorAll('#seg-view button').forEach((b) => {
    b.onclick = () => setView(b.dataset.view);
  });

  $('btn-locate').onclick = () => {
    startGeolocation();
    setFollow(true);
    const here = herePos();
    if (here && !nativeMap()) state.map.panTo([here.lat, here.lon]);
  };
  $('btn-radar').onclick = toggleRadar;
  $('btn-savearea').onclick = saveArea;
  setLive(state.live, true);
  $('btn-live').onclick = () => setLive(!state.live);
  $('btn-nearest').onclick = nearestUnfound;
  $('btn-gpx').onclick = exportSavedGPX;
  $('btn-refresh-saved').onclick = refreshAllSaved;
  $('btn-del-found').onclick = async () => {
    const found = (state.savedCaches || []).filter((c) => c.found);
    if (!found.length || !confirm(T('confirm_del_found', found.length))) return;
    for (const c of found) await DB.deleteCache(c.wp);
    refreshSaved();
  };
  $('btn-del-all').onclick = async () => {
    const all = state.savedCaches || [];
    if (!all.length || !confirm(T('confirm_del_all', all.length))) return;
    for (const c of all) await DB.deleteCache(c.wp);
    refreshSaved();
  };
  $('lang-select').value = localStorage.getItem('lang') || 'auto';
  $('lang-select').onchange = (e) => {
    if (e.target.value === 'auto') localStorage.removeItem('lang');
    else localStorage.setItem('lang', e.target.value);
    location.reload();
  };
  $('sheet-backdrop').onclick = closeSheet;
  $('sheet-close').onclick = closeSheet;
  $('compass-close').onclick = closeCompass;
  $('compass-map').onclick = compassToMap;
  $('nav-chip-open').onclick = () => { if (state.navTarget) openCompass(state.navTarget); };
  $('nav-chip-clear').onclick = () => setNavTarget(null);
  try { const t = JSON.parse(localStorage.getItem('navTarget')); if (t) setNavTarget(t); } catch { /* none */ }
  initCompassLock();

  $('mapset').value = state.mapset;
  $('mapset').onchange = (e) => {
    state.mapset = e.target.value;
    localStorage.setItem('mapset', state.mapset);
    if (state.mapset === 'osm' && !offmapLocalReady()) {
      api('/api/offline', {}, 5000).then((st) => { if (!st.ready) showBanner(T('osm_server_missing'), 4500); })
        .catch(() => showBanner(T('osm_not_on_phone'), 4500));
    }
    reloadBaseLayer();
  };
  $('radar-radius').value = String(state.radar.radius);
  $('radar-radius').onchange = (e) => {
    state.radar.radius = Number(e.target.value);
    localStorage.setItem('radarRadius', e.target.value);
    radarWatch();
  };
  $('btn-test-sound').onclick = () => { initAudio(); radarBeep(); };
  $('btn-flush').onclick = flushPending;
  $('btn-basemap').onclick = downloadBaseMap;
  $('btn-osm-dl').onclick = downloadOfflineMap;
  $('btn-osm-del').onclick = deleteOfflineMap;
  $('btn-osm-build').onclick = buildOfflineMapOnServer;
  refreshBaseMapButton();
  $('btn-clear-tiles').onclick = () => {
    if (window.GCNative) { window.GCNative.clearTiles().then(() => showBanner(T('tiles_cleared'), 2000)); return; }
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'clear-tiles' });
      showBanner(T('tiles_cleared'), 2000);
    }
  };

  window.addEventListener('online', flushPending);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') flushPending(); });
  if (window.GCNative) window.GCNative.ui.start().catch(() => {});
  flushPending();
  initUpdatePrompt();
}

boot();
