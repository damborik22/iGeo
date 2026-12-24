/* Drives the assembled app (ios/App/www) in Chromium with a fake native side
 * that replays recorded geocaching.com pages.
 * Run: sh ios/build-web.sh && CASES_OUT=/tmp/c.json python3 ios/tests/parity.py && python3 ios/tests/map_fixture.py /tmp/map \
 *      && node ios/tests/app.js /tmp/c.json /tmp/map/release */
const { chromium } = require('playwright');
const fs = require('fs'); const http = require('http'); const path = require('path');
const cases = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const release = JSON.parse(fs.readFileSync(path.join(process.argv[3], 'cz.json'), 'utf8'));
const map = fs.readFileSync(path.join(process.argv[3], release.file));
const www = path.join(__dirname, '../App/www');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
let failed = 0; let tiles = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`); };
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  if (p.startsWith('/__tile/')) { tiles++; r.writeHead(200, { 'Content-Type': 'image/png' }); return r.end(PNG); }
  if (p === '/offline/cz.pmtiles') {
    const m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range || '');
    if (!m || !n.offline.installed || !q.url.endsWith(`?v=${release.version}`)) { r.writeHead(404); return r.end(); }
    const part = map.subarray(+m[1], +m[2] + 1);
    r.writeHead(206, { 'Content-Range': `bytes ${m[1]}-${+m[1] + part.length - 1}/${map.length}` }); return r.end(part);
  }
  const f = path.join(www, p === '/' ? 'index.html' : p);
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  const t = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' }[path.extname(f)];
  r.writeHead(200, { 'Content-Type': t || 'application/octet-stream' }); return r.end(fs.readFileSync(f));
});

const pick = (kind, file) => cases.find((c) => c.kind === kind && c.file.startsWith(file)).body;
const search = JSON.parse(cases.filter((c) => c.kind === 'search').map((c) => c.body).sort((a, b) => b.length - a.length)[0]);
const at = search.results.find((r) => r.postedCoordinates && r.geocacheType === 2 && !r.userFound);
search.results = [at]; search.total = 1; at.code = 'GC9HJ2J';
const evil = '<img src=x onerror="window.pwned=1"><script>window.pwned=1</script><a href="javascript:window.pwned=1">x</a>'
  + '<noscript><p title="</noscript><img src=x onerror=window.pwned=1>"></p></noscript><xmp><img src=x onerror=window.pwned=1></xmp>'
  + '<div id="map" name="x" class="fab" style="p\\6fsition:fixed;inset:0;z-index:9999;color:red">červený</div><form action="https://x.example"><b>text ve formuláři</b><input></form>'
  + '<map name="m"><area href="https://x.example"></map><a href="/geocache/GC1">odkaz</a><!-- x -->';
const detail = pick('detail', 'cache_hint_lazy_loading').replace(/(id="ctl00_ContentBody_LongDescription"[^>]*>)/, `$1${evil}`);

const n = { ui: [], map: {}, mapScreens: [], moves: [], nativeUI: false, mode: 'ok', calls: [], posts: [], radar: [], radarState: { on: false, alerted: {} }, notify: true, offline: { state: 'idle' } };
const reply = (status, body, url, headers = {}) => ({ status, body: typeof body === 'string' ? body : JSON.stringify(body), url, headers });
const logs = require('./fake-logs')(async (args) => native({ name: 'http', args }));
function native({ name, args }) {
  n.calls.push(name);
  if (logs.has(name)) return logs.answer(name, args);
  if (name.startsWith('radar')) n.radar.push({ name, ...args });
  if (name === 'radarState') return n.radarState;
  if (name === 'compass') { n.compass = args; return { result: 'map', draft: false }; }
  if (name.startsWith('ui')) { n.ui.push({ ...args, name_: args.name, name }); return name === 'uiReady' && n.nativeUI ? { tab: 'tab-map' } : true; }
  if (name === 'mapOpen') return n.nativeUI ? 'native' : true;
  if (name === 'mapLicenses') return 'BSD <2>';
  if (name === 'mapMove') { n.moves.push(args); return true; }
  if (name.startsWith('map')) { n.map[name] = args.json ? JSON.parse(args.json) : args; if (name === 'mapScreen') n.mapScreens.push(args.json); return true; }
  if (name === 'radarAskNotifications') return n.notify;
  if (name === 'isSignedIn') return n.mode !== 'signedout';
  if (name === 'signIn') { n.mode = 'ok'; return true; }
  if (name === 'appInfo') return { version: '0.2.0', build: '1' };
  if (name === 'offlineStatus') return n.offline;
  if (name === 'offlineLatest') { if (n.mode === 'offline') throw new Error('x'); return release; }
  if (name === 'offlineDownload') { n.offline = { state: 'downloading', part: { have: 0, size: 400e6 } }; return true; }
  if (name === 'offlinePause') { n.offline = { ...n.offline, state: 'idle' }; return true; }
  if (name === 'offlineDelete') { n.offline = { state: 'idle' }; return true; }
  if (name !== 'http') return true;
  const { url } = args;
  if (n.mode === 'offline') throw new Error('The Internet connection appears to be offline.');
  if (n.mode === 'signedout') return reply(200, '<html></html>', 'https://www.geocaching.com/account/signin?returnUrl=x');
  if (n.mode === 'limit') return reply(429, '', url, { 'x-rate-limit-reset': '20' });
  if (url.includes('/dashboard')) return reply(200, '{"username":"tester","findCount": 321,', url);
  if (url.includes('search/v2')) return reply(200, search, url);
  if (url.includes('cache_details')) return reply(200, detail, url);
  if (url.includes('geocache.logbook')) return reply(200, pick('logbook', ''), url);
  if (url.includes('/auth/csrf')) return reply(200, { csrfToken: 'tok' }, url);
  if (url.includes('trpc')) {
    n.posts.push(args);
    if (n.mode === 'dup') return reply(200, [{ result: { data: { statusCode: 422, errorMessage: 'Failed to post log from geocache service; Cannot log duplicate FoundIt on same geocache.' } } }], url);
    return reply(200, [{ result: { data: { logReferenceCode: 'GLTEST1' } } }], url);
  }
  return reply(404, '', url);
}

(async () => {
  await new Promise((r) => server.listen(8790, r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, locale: 'cs-CZ', colorScheme: 'dark' });
  await ctx.exposeFunction('__native', async (m) => { try { return { ok: await native(m) }; } catch (e) { return { err: e.message }; } });
  const { latitude: lat, longitude: lon } = at.postedCoordinates;
  await ctx.addInitScript(({ la, lo }) => {
    window.webkit = { messageHandlers: { native: { postMessage: async (m) => { const r = await window.__native(m); if (r.err) throw new Error(r.err); return r.ok; } } } };
    if (!localStorage.getItem('lastView')) localStorage.setItem('lastView', JSON.stringify({ lat: la, lon: lo, z: 15 }));
  }, { la: lat, lo: lon });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:8790/'); await page.waitForTimeout(2200);
  check('pin from search', await page.locator('.pin-wrap').count() === 1);
  check('tiles come from the phone store', tiles > 0, `(${tiles})`);
  await page.locator('.pin-wrap').first().click(); await page.waitForTimeout(400);
  await page.locator('.callout-card').click(); await page.waitForTimeout(900);
  check('detail opens from callout', /GC9HJ2J/.test(await page.locator('#sheet-code').innerText()), await page.locator('.dhead h2').innerText());
  check('hint present', await page.locator('#row-hint').count() === 1);
  await page.click('#row-desc'); await page.waitForTimeout(300);
  check('hostile description is inert', await page.evaluate(() => window.pwned === undefined
    && !document.querySelector('#body-desc script, #body-desc [onerror], #body-desc a[href^="javascript"]')));
  check('... keeps its text and links, but cannot cover the app', await page.evaluate(() => {
    const body = document.getElementById('body-desc'); const red = [...body.querySelectorAll('div')].find((x) => x.textContent === 'červený');
    return red && red.style.color === 'red' && getComputedStyle(red).position === 'static' && !red.id && !red.className && /text ve formuláři/.test(body.textContent)
      && !body.querySelector('form, input, noscript, xmp, map, area, [name], [id]') && !!body.querySelector('a[href="https://www.geocaching.com/geocache/GC1"]');
  }), await page.evaluate(() => document.getElementById('body-desc').innerHTML.slice(0, 600)));
  await page.click('#row-desc'); await page.click('#row-logs'); await page.waitForTimeout(700);
  check('recent logs', await page.locator('#body-logs .log-entry').count() > 0);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.click('#d-log-btn'); await page.fill('#log-text', 'Díky za keš!'); await page.click('#log-submit'); await page.waitForTimeout(700);
  const sent = n.posts[0];
  check('log request', sent && sent.url.includes('web.logs.createGeocacheLog?batch=1') && sent.headers['CSRF-Token'] === 'tok'
    && JSON.parse(sent.body)[0].referenceCode === 'GC9HJ2J' && JSON.parse(sent.body)[0].body.logText === 'Díky za keš!');
  check('cache marked found', await page.evaluate(() => state.cacheData.get('GC9HJ2J').found));
  await page.fill('#log-text', 'Díky za keš!'); await page.click('#log-submit'); await page.waitForTimeout(500);
  check('identical log is not sent twice', n.posts.length === 1);
  n.mode = 'dup'; await page.fill('#log-text', 'jiný text'); await page.click('#log-submit'); await page.waitForTimeout(500);
  check('duplicate find', /už máš/.test(await page.locator('#log-status').innerText()));
  n.mode = 'offline'; await page.fill('#log-text', 'bez signálu'); await page.click('#log-submit'); await page.waitForTimeout(500);
  check('offline log is queued', await page.evaluate(async () => (await DB.pendingLogs()).length) === 1, await page.locator('#log-status').innerText());
  await page.click('#sheet-close');
  n.mode = 'ok'; await page.click('[data-tab="tab-logs"]'); await page.waitForTimeout(300);
  await page.locator('#logs-sent li').first().click(); await page.fill('#edit-text', 'Upraveno'); await page.click('#edit-save'); await page.waitForTimeout(500);
  const edit = n.posts[n.posts.length - 1];
  check('edit log', edit.url.includes('updateGeocacheLog') && JSON.parse(edit.body)[0].referenceCode === 'GLTEST1');
  await page.click('#sheet-close');
  // GPS + compass pushed from Swift
  await page.evaluate(([la, lo]) => { openCompass({ wp: 'GC9HJ2J', name: 'Test', lat: la, lon: lo }); GCNative.onLocation({ lat: la - 0.009, lon: lo, acc: 5, alt: 0, t: Date.now() }); GCNative.onHeading(90); }, [lat, lon]);
  await page.waitForTimeout(300);
  check('compass opens in the app, with Czech texts', n.compass.wp === 'GC9HJ2J' && n.compass.lat === lat && n.compass.texts.dir_w === 'Z' && n.compass.texts.bearing.includes('{0}')
    && Object.values(n.compass.texts).every((v) => v) && Object.entries(n.compass.texts).every(([k, v]) => k !== v), JSON.stringify(n.compass));
  check('its map button shows the way on the map', await page.locator('#tab-map').isVisible() && /1\.0 km/.test(await page.locator('#nav-chip-dist').innerText()) && await page.locator('#compass').isHidden());
  await page.click('[data-tab="tab-settings"]'); await page.waitForTimeout(700);
  check('settings: signed in', /tester/.test(await page.locator('#status-card').innerText()) && /321/.test(await page.locator('#status-card').innerText()));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace('.png', '-settings.png') });
  // offline map of Czechia
  const dl = page.locator('#btn-osm-dl'); const osm = page.locator('#osm-status');
  const settle = () => page.waitForTimeout(700);
  const water = () => page.evaluate(() => [...document.querySelectorAll('#map canvas')].some((c) =>
    String([...c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data]) === '128,222,234,255'));
  check('offline map: offered with its size', await dl.innerText() === 'Stáhnout mapu (~9 MB)' && await page.locator('#btn-osm-del').isHidden()
    && await page.locator('#btn-osm-build').isHidden(), await osm.innerText());
  await page.selectOption('#mapset', 'osm'); await settle();
  check('offline map: chosen too early, the online map stays', /ještě není v iPhonu/.test(await page.locator('#map-banner').textContent())
    && await page.evaluate(() => state.tileLayer instanceof L.TileLayer));
  await dl.click(); n.offline.part.have = 100e6; await settle();
  check('offline map: progress', /25 % z 400 MB/.test(await dl.innerText()) && /otevřenou/.test(await osm.innerText()), await dl.innerText());
  await dl.click(); await settle();
  check('offline map: pause', await dl.innerText() === 'Pokračovat ve stahování' && /25 %/.test(await osm.innerText()));
  for (const [problem, text] of [['network', /přerušilo/], ['missing', /není ke stažení/], ['space', /asi 350 MB/], ['damaged', /poškozená/], ['failed', /nepodařilo/]]) {
    n.offline.problem = problem; n.offline.needed = 350e6; await page.evaluate(() => refreshOsmStatus());
    check(`offline map: ${problem} is explained`, text.test(await osm.innerText()), await osm.innerText());
  }
  await dl.click(); n.offline = { state: 'idle', installed: release }; await settle();
  check('offline map: stored', /9 MB, data z .* ✓/.test(await osm.innerText()) && await dl.isHidden(), await osm.innerText());
  n.mode = 'offline'; await page.click('[data-tab="tab-map"]'); await settle();
  check('offline map: drawn without signal', await water());
  check('offline map: OpenStreetMap is credited', /OpenStreetMap/.test(await page.locator('.leaflet-control-attribution').innerText()));
  await page.reload(); await page.waitForTimeout(2000);
  check('offline map: drawn after a restart without signal', await water());
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT.replace('.png', '-offline.png') });
  await page.click('[data-tab="tab-settings"]'); await settle();
  if (process.env.SHOT) { await osm.scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOT.replace('.png', '-offline-settings.png') }); }
  page.once('dialog', (d) => d.dismiss()); await page.click('#btn-osm-del'); await settle();
  check('offline map: delete asks first', !!n.offline.installed);
  page.once('dialog', (d) => d.accept()); await page.click('#btn-osm-del'); await settle();
  check('offline map: deleted, back to the online map', /nestaženo/.test(await osm.innerText())
    && await page.evaluate(() => !offmapLocalReady() && state.tileLayer instanceof L.TileLayer));
  n.mode = 'signedout'; await page.click('[data-tab="tab-saved"]'); await page.click('[data-tab="tab-settings"]'); await page.waitForTimeout(700);
  check('settings: signed out offers sign-in', /Přihlásit/.test(await page.locator('#nat-account').innerText()));
  await page.click('#nat-account'); await page.waitForTimeout(2000);
  check('sign-in reloads and works', n.calls.includes('signIn') && await page.locator('.pin-wrap').count() >= 1);
  n.mode = 'limit'; const e = await page.evaluate(() => GCNative.api('/api/cache/GC9HJ2J?fresh=1').catch((x) => ({ code: x.code, s: x.status, r: x.retryAfter })));
  check('rate limit carries the wait time', e.code === 'rate_limited' && e.r === 25);
  // radar: the app side gets the caches to watch and shares what was alerted
  n.mode = 'ok'; await page.click('[data-tab="tab-map"]');
  const cache = (wp, more) => ({ wp, name: wp, type: 'traditional', status: 'enabled', found: false, lat, lon, ...more });
  const last = (name) => n.radar.filter((r) => r.name === name).pop();
  const alertShown = () => page.locator('#radar-alert:not(.hidden)').count();
  const at0 = { lat, lon, acc: 5, alt: 0, t: 0 };
  await page.evaluate((list) => ingestCaches(list, false), [cache('GCNEAR'), cache('GCFOUND', { found: true }), cache('GCOFF', { status: 'disabled' }), cache('GCMYST', { type: 'mystery' })]);
  await page.waitForTimeout(600);
  check('radar off: nothing is watched', !last('radarWatch'));
  await page.evaluate((p) => { GCNative.onLocation({ ...p, lat: p.lat + 1 }); }, at0);
  await page.click('#btn-radar'); await page.waitForTimeout(300);
  const watched = () => last('radarWatch').caches.map((c) => c.wp);
  check('radar on: watches what the filter shows', last('radarWatch').radius === 100 && last('radarWatch').title === 'Keš poblízku' && last('radarWatch').directions.join() === 'S,SV,V,JV,J,JZ,Z,SZ'
    && watched().includes('GCNEAR') && !watched().some((w) => ['GCFOUND', 'GCOFF', 'GCMYST'].includes(w)), watched().join());
  check('radar on: banner', /zamčeném/.test(await page.locator('#map-banner').innerText()), await page.locator('#map-banner').innerText());
  await page.evaluate((c) => ingestCaches([c], false), cache('GCLATER', { lat: lat + 0.5 })); await page.waitForTimeout(600);
  check('radar on: newly loaded caches are added', watched().includes('GCLATER'));
  await page.evaluate((p) => { GCNative.onRadar({ on: true, alerted: { GCNEAR: Date.now() } }); GCNative.onLocation(p); }, at0);
  check('no second alert after one on the lock screen', await alertShown() === 0);
  await page.evaluate((p) => { GCNative.onRadar({ on: true, alerted: {} }); GCNative.onLocation(p); }, at0); await page.waitForTimeout(100);
  check('alert on screen chimes', n.radar.filter((r) => r.name === 'radarChime').length === 1);
  check('alert on screen is reported to the app', await alertShown() === 1 && last('radarAlerted').wp === 'GCNEAR' && last('radarAlerted').time > 1e12);
  await page.click('[data-tab="tab-settings"]'); await page.click('#btn-test-sound');
  await page.waitForTimeout(100);
  check('test button plays the app\'s chime', last('radarChime') && n.radar.filter((r) => r.name === 'radarChime').length === 2);
  await page.selectOption('#radar-radius', '1000'); await page.waitForTimeout(100);
  check('1 km can be chosen and reaches the app', last('radarWatch').radius === 1000);
  await page.click('[data-tab="tab-map"]');
  n.radarState = { on: true, alerted: { GCNEAR: Date.now() }, open: 'GC9HJ2J' };
  await page.reload(); await page.waitForTimeout(1500);
  check('reload keeps radar on', await page.evaluate(() => state.radar.on && state.radar.alerted.has('GCNEAR')));
  check('tapped notification opens the cache', /GC9HJ2J/.test(await page.locator('#sheet-code').innerText()));
  await page.click('#sheet-close'); await page.click('#btn-radar'); await page.waitForTimeout(600);
  check('radar off stops the app side', n.radar[n.radar.length - 1].name === 'radarStop');
  n.notify = false; await page.click('#btn-radar'); await page.waitForTimeout(300);
  check('refused notifications are explained', /povol oznámení/.test(await page.locator('#map-banner').innerText()));
  await page.click('#btn-radar');

  { // native tabs and lists: what the web side sends and what taps do
  n.nativeUI = true; n.mode = 'ok'; n.radarState = { on: false, alerted: {} }; await page.reload(); await page.waitForTimeout(1500);
  const sent = (name) => { const s = n.ui.filter((u) => u.name === 'uiScreen' && u.name_ === name).pop(); return s && JSON.parse(s.json); };
  const lastUI = (name) => n.ui.filter((u) => u.name === name).pop();
  const act = (...a) => page.evaluate((x) => GCNative.ui.act(...x), a);
  const go = async (id) => { await page.evaluate((i) => document.querySelector(`[data-tab="${i}"]`).click(), id); await page.waitForTimeout(400); };
  const rows = (s) => s.sections.flatMap((x) => x.rows);
  // the native map: Swift reports where it is, and gets pins and drawings
  const over = () => n.map.mapScreen; const wait = (ms) => page.waitForTimeout(ms);
  const moved = (la, lo, zoom) => page.evaluate((v) => GCNative.map.moved(v), { lat: la, lon: lo, zoom, n: la + 0.01, s: la - 0.01, e: lo + 0.02, w: lo - 0.02 });
  check('map: no web map, starts where it was', await page.locator('.leaflet-container').count() === 0 && n.moves[0].jump === true && Math.abs(n.moves[0].lat - lat) < 0.2, JSON.stringify(n.moves[0]));
  check('map: base with its credits', /tile\.openstreetmap|api\.mapy/.test(n.map.mapStyle.tiles) && n.map.mapStyle.credits.every((c) => c.title && /^https:/.test(c.url)), JSON.stringify(n.map.mapStyle));
  const searches = n.calls.filter((c) => c === 'http').length; await moved(lat, lon, 14); await wait(1500);
  check('map: a move searches there and is remembered', n.calls.filter((c) => c === 'http').length > searches && await page.evaluate(() => JSON.parse(localStorage.getItem('lastView')).z) === 15);
  const pin = n.map.mapPins.features.find((f) => f.properties.wp === 'GC9HJ2J');
  check('map: pin', pin && /^pin\|☺\|#[0-9a-f]{6}\|$/.test(pin.properties.icon) && Math.abs(pin.geometry.coordinates[1] - lat) < 1e-6, JSON.stringify(pin));
  await page.evaluate(() => GCNative.map.tapped({ wp: 'GC9HJ2J' })); await wait(100);
  check('map: card of the tapped cache', over().card.id === 'GC9HJ2J' && over().card.options.length >= 4 && over().card.options.every((o) => o.label && o.value) && Object.values(over().texts).every((t) => t && !/_/.test(t)), JSON.stringify(over()));
  await act('map', 'card', 'tap', ''); await wait(500);
  check('map: the card opens the page', lastUI('uiCache').open === true && sent('cache').title === 'GC9HJ2J');
  await page.evaluate(() => GCNative.ui.cacheClosed()); await wait(100); await page.evaluate(() => GCNative.map.tapped({})); await wait(100);
  check('map: a tap beside it closes the card', !over().card);
  await act('map', 'search', 'change', '50.1, 14.4'); await act('map', 'search', 'submit', '50.1, 14.4'); await wait(100);
  check('map: search by coordinates', n.moves[n.moves.length - 1].lat === 50.1 && n.map.mapMarks.features.some((f) => f.properties.kind === 'place'), JSON.stringify(n.moves[n.moves.length - 1]));
  await page.evaluate(() => GCNative.map.tapped({ place: true })); await wait(100);
  check('map: its pin goes away with a tap', !n.map.mapMarks.features.some((f) => f.properties.kind === 'place'));
  await act('map', 'locate', 'tap', ''); await page.evaluate(([la, lo]) => GCNative.onLocation({ lat: la - 0.009, lon: lo, acc: 5, alt: 0, t: Date.now() }), [lat, lon]); await wait(100);
  check('map: follows the position', n.map.mapFollow.on === true && over().isFollowing === true && !!n.map.mapPosition);
  await page.evaluate(() => GCNative.map.dragged()); await wait(100);
  check('map: until it is dragged', n.map.mapFollow.on === false && over().isFollowing === false);
  await page.evaluate(([la, lo]) => setNavTarget({ wp: 'GC9HJ2J', name: 'Cíl', lat: la, lon: lo }), [lat, lon]); await wait(1100);
  check('map: way to the target of the compass', over().target.distance === '1.0 km' && ['way', 'target'].every((k) => n.map.mapMarks.features.some((f) => f.properties.kind === k)));
  await act('map', 'untarget', 'tap', ''); await wait(100);
  check('map: and without it', !over().target && !n.map.mapMarks.features.length);
  await act('map', 'live', 'tap', ''); await wait(100); const off = over().isLive === false && /POZASTAVENO/.test(lastUI('uiSay').text); await act('map', 'live', 'tap', ''); await wait(100);
  check('map: loading while moving can be switched off', off && over().isLive === true, JSON.stringify([off, over().isLive, lastUI("uiSay")]));
  check('web tab bar is gone', await page.locator('#tabbar').isHidden() && lastUI('uiReady').tabs.length === 4);
  await page.click('[data-view="list"]'); await page.waitForTimeout(300);
  check('list opens natively', lastUI('uiPresent').name_ === 'live' && rows(sent('live')).some((r) => r.id === 'GC9HJ2J' && r.badge.text === '☺') && await page.locator('#live-list').isHidden());
  await act('live', 'GC9HJ2J', 'tap', ''); await page.waitForTimeout(500);
  check('a tapped cache opens over it', lastUI('uiCache').open === true && await page.locator('#sheet').isHidden());
  const cachePage = sent('cache'); const row = (id) => rows(sent('cache')).find((r) => r.id === id);
  check('cache page', cachePage.title === 'GC9HJ2J' && rows(cachePage)[0].kind === 'header' && rows(cachePage)[0].options.length >= 4 && /^N 50° /.test(row('coords').title)
    && row('hint').text.length > 3 && !!row('cache-desc') && row('save').title === 'Uložit offline' && rows(cachePage).every((r) => typeof r.title === 'string'), JSON.stringify(cachePage).slice(0, 1200));
  await act('cache', 'coords', 'tap', ''); check('coordinates are copied, and it says so', n.calls.includes('copy') && /zkopírov/.test(lastUI('uiSay').text), JSON.stringify(lastUI('uiSay')));
  await act('cache', 'cache-desc', 'tap', '');
  check('description page', lastUI('uiPath').path.join() === 'cache-desc' && /červený/.test(sent('cache-desc').html) && !/onerror|<script/.test(sent('cache-desc').html) && await page.locator('#body-desc img').count() === 0);
  await page.evaluate(() => GCNative.ui.pathChanged([])); await act('cache', 'cache-logs', 'tap', ''); await page.waitForTimeout(200);
  check('logs page', rows(sent('cache-logs')).length > 2 && rows(sent('cache-logs')).every((r) => r.kind === 'log' && r.badge), JSON.stringify(sent('cache-logs')).slice(0, 300));
  // a slow connection: the logs are opened, twice, before the whole page is there
  const reopen = (delay) => page.evaluate(async (ms) => {
    const real = window.realApi = window.realApi || GCNative.api;
    GCNative.api = async (path, ...rest) => {
      if (/^\/api\/cache\/[^/]+$/.test(path)) { await new Promise((r) => setTimeout(r, Math.abs(ms))); if (ms < 0) throw new Error('offline'); }
      return real(path, ...rest);
    };
    GCNative.ui.cacheClosed(); await new Promise((r) => setTimeout(r, 50)); openDetail('GC9HJ2J');
  }, delay);
  await reopen(600); await page.waitForTimeout(200);
  await Promise.all([act('cache', 'cache-logs', 'tap', ''), act('cache', 'cache-logs', 'tap', '')]);
  check('a double tap opens one page', lastUI('uiPath').path.join() === 'cache-logs', JSON.stringify(lastUI('uiPath')));
  await page.waitForTimeout(1800);
  check('logs opened early are not lost', rows(sent('cache-logs')).length > 2 && !!row('cache-desc'), JSON.stringify(sent('cache-logs')).slice(0, 300));
  await reopen(-300); await page.waitForTimeout(150); const early = row('nodesc').title; await page.waitForTimeout(1500);
  check('no endless loading without a connection', early !== row('nodesc').title && /popis/i.test(row('nodesc').title), `${early} / ${row('nodesc').title}`);
  await page.evaluate(() => { GCNative.api = window.realApi; GCNative.ui.cacheClosed(); }); await page.waitForTimeout(100);
  await act('live', 'GC9HJ2J', 'tap', ''); await page.waitForTimeout(500);
  await act('cache', 'cache-mine', 'tap', ''); await page.waitForTimeout(200);
  check('my logs page', rows(sent('cache-mine')).length > 0, JSON.stringify(sent('cache-mine')).slice(0, 300));
  if (rows(sent('cache-mine')).some((r) => r.trailing)) {
    await act('cache-mine', rows(sent('cache-mine')).find((r) => r.trailing).id, 'tap', ''); await page.waitForTimeout(200);
    check('a sent log opens for changes', row('text').kind === 'editor' && row('text').value.length > 0 && row('send').title === 'Uložit změny');
    await act('cache', 'text', 'change', 'Nový text'); await act('cache', 'send', 'tap', ''); await page.waitForTimeout(400);
    check('... and is saved', /updateGeocacheLog/.test(n.posts[n.posts.length - 1].url) && JSON.parse(n.posts[n.posts.length - 1].body)[0].body.logText === 'Nový text' && /uloženy/.test(row('status').title), JSON.stringify(row('status')));
  }
  await page.evaluate(() => GCNative.ui.cacheClosed()); await page.waitForTimeout(100); await act('live', 'GC9HJ2J', 'tap', ''); await page.waitForTimeout(500);
  const field = (id) => rows(sent('cache-log')).find((r) => r.id === id); const posts = n.posts.length;
  await act('cache', 'cache-log', 'tap', ''); await act('cache-log', 'type', 'change', 'note'); await act('cache-log', 'date', 'change', '2026-07-01'); await act('cache-log', 'text', 'change', 'Nativní log');
  check('log form', lastUI('uiPath').path.join() === 'cache-log' && field('type').value === 'note' && field('date').value === '2026-07-01' && field('text').value === 'Nativní log', JSON.stringify(sent('cache-log')));
  await page.evaluate(() => GCNative.ui.cacheClosed()); await page.waitForTimeout(100); await act('live', 'GC9HJ2J', 'tap', ''); await page.waitForTimeout(500);
  check('half-written log is offered again', row('cache-log').title === 'Dokončit log'); await act('cache', 'cache-log', 'tap', '');
  await act('cache-log', 'send', 'tap', ''); await page.waitForTimeout(500);
  check('log is sent and the form empty', n.posts.length === posts + 1 && field('text').value === '' && /odeslán/.test(field('status').title) && !field('status').isDanger, JSON.stringify(sent('cache-log')));
  await act('cache', 'save', 'tap', ''); await page.waitForTimeout(1200); check('saved for offline', row('save').title === 'Odebrat offline kopii' || row('save').isDanger, JSON.stringify(row('save')));
  await act('cache', 'go', 'tap', 'compass'); await page.waitForTimeout(400);
  check('compass closes the page and the list', lastUI('uiCache').open === false && lastUI('uiPresent').name_ === '' && n.compass.wp === 'GC9HJ2J');
  await page.click('#btn-filter'); await page.waitForTimeout(300); await act('filter', 'maxD', 'change', '3.5'); await act('filter', 'type-mystery', 'change', '1'); await page.waitForTimeout(100);
  check('filters', lastUI('uiPresent').name_ === 'filter' && rows(sent('filter')).find((r) => r.id === 'maxD').value === '3.5' && await page.evaluate(() => state.filters.maxD === 3.5 && state.filters.types.includes('mystery')));
  await act('filter', 'all', 'tap', ''); await page.evaluate(() => GCNative.ui.dismissed('filter'));
  await go('tab-settings'); await act('tab-settings', 'licenses', 'tap', ''); await wait(100);
  check('licences', lastUI('uiPresent').name_ === 'licenses' && /BSD &lt;2&gt;/.test(sent('licenses').html)); await page.evaluate(() => GCNative.ui.dismissed('licenses'));
  await moved(lat, lon, 13.4); check('tiles for offline use have whole zooms', await page.evaluate(async () => {
    const asked = []; const real = window.fetch; window.fetch = async (u) => { asked.push(u); return { ok: true }; };
    state.config.mapyApiKey = 'k'; await prefetchTiles(state.map.getBounds(), document.createElement('div')); window.fetch = real; state.config.mapyApiKey = '';
    return asked.length > 0 && asked.every((u) => /\/256\/\d+\/\d+\/\d+\?/.test(u));
  }));
  await go('tab-saved');
  check('saved', lastUI('uiTab').id === 'tab-saved' && rows(sent('tab-saved'))[0].id === 'GC9HJ2J' && sent('tab-saved').menu.length >= 3, JSON.stringify(sent('tab-saved')));
  await act('tab-saved', 'GC9HJ2J', 'delete', ''); await page.waitForTimeout(200);
  check('saved: deleted, empty text shown', !rows(sent('tab-saved')).length && !sent('tab-saved').empty.includes('<'));
  await go('tab-logs'); const waiting = rows(sent('tab-logs')).find((r) => r.id.startsWith('p') || r.id.startsWith('s'));
  check('logs', !!waiting && sent('tab-logs').sections.length >= 1, JSON.stringify(sent('tab-logs')).slice(0, 300));
  await page.evaluate(() => DB.queueLog({ wp: 'GC9HJ2J', type: 'note', text: 'Koncept', date: '2026-01-02', draft: true })); await page.waitForTimeout(1200);
  const draft = rows(sent('tab-logs')).find((r) => r.trailing === 'Koncept');
  check('logs: a new draft appears by itself', draft && draft.canDelete);
  page.once('dialog', (d) => d.dismiss()); await act('tab-logs', draft.id, 'delete', ''); await page.waitForTimeout(200);
  check('logs: deleting asks first', rows(sent('tab-logs')).some((r) => r.id === draft.id));
  await act('tab-logs', draft.id, 'tap', ''); await page.waitForTimeout(400);
  check('logs: draft opens with its text', lastUI('uiPath').path.join() === 'cache-log' && field('text').value === 'Koncept', JSON.stringify(sent('cache-log'))); await page.evaluate(() => GCNative.ui.cacheClosed());
  page.once('dialog', (d) => d.accept()); await act('tab-logs', draft.id, 'delete', ''); await page.waitForTimeout(200);
  check('logs: deleted', !rows(sent('tab-logs')).some((r) => r.id === draft.id));
  await go('tab-settings'); await page.waitForTimeout(700); const settings = rows(sent('tab-settings'));
  check('settings', /tester/.test(settings[0].title) && settings.some((r) => r.id === 'account' && r.title === 'Odhlásit') && settings.find((r) => r.id === 'mapset').options.length === 5
    && settings.some((r) => r.id === 'btn-osm-dl') && settings.every((r) => r.title), JSON.stringify(settings).slice(0, 900));
  await act('tab-settings', 'radar-radius', 'change', '500'); await act('tab-settings', 'btn-clear-tiles', 'tap', ''); await page.waitForTimeout(100);
  check('settings: change and message', await page.evaluate(() => state.radar.radius === 500) && lastUI('uiSay') && lastUI('uiSay').text.length > 3);
  if (process.env.SCREENS_OUT) fs.writeFileSync(process.env.SCREENS_OUT, JSON.stringify({ screens: n.ui.filter((u) => u.name === 'uiScreen').map((u) => u.json), map: n.mapScreens }));
  }
  check('no JS errors', !errors.length, errors.join(' | '));
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})();
