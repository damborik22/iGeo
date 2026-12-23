/* What must not go wrong when things do: no signal, lost answers, an expired
 * sign-in, a dead database, failing map tiles. Drives the assembled app in
 * Chromium, like app.js, with a made-up geocaching.com that keeps its own logbook.
 * Run: sh ios/build-web.sh && CASES_OUT=/tmp/c.json python3 ios/tests/parity.py && node ios/tests/trouble.js /tmp/c.json */
const { chromium } = require('playwright');
const fs = require('fs'); const http = require('http'); const path = require('path');
const cases = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const page0 = cases.find((c) => c.kind === 'detail' && c.file.startsWith('cache_hint_lazy_loading')).body;
const www = path.join(__dirname, '../App/www');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${ok ? '' : JSON.stringify(extra)}`); };
const record = (i) => ({ code: `GC10000${i}`, name: `Keš ${i}`, postedCoordinates: { latitude: 50.08 + i * 0.002, longitude: 14.42 + i * 0.002 },
  geocacheType: 2, containerType: 2, cacheStatus: 0, difficulty: 1.5, terrain: 1.5, owner: { username: 'x' }, placedDate: '2020-05-01', favoritePoints: 1 });

async function open(browser, before) {
  const n = { online: true, signedIn: true, delay: 0, tiles: 200, loseAnswers: 0, refuse: false, total: 4, logbook: [], posts: 0, urls: [] };
  const server = http.createServer((q, r) => {
    const p = q.url.split('?')[0];
    if (p.startsWith('/__tile/')) { r.writeHead(n.tiles, { 'Content-Type': 'image/png' }); return r.end(n.tiles === 200 ? PNG : ''); }
    const f = path.join(www, p === '/' ? 'index.html' : p);
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' });
    return r.end(fs.readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const logs = require('./fake-logs')((args) => native({ name: 'http', args }));
  async function native({ name, args }) {
    if (logs.has(name)) return logs.answer(name, args);
    if (name === 'compass') {        // "Found it!" and back
      logs.answer('logsAdd', { entry: { id: 0, wp: args.wp, type: 'found_it', text: 'Found.', date: '2026-07-11', draft: true } });
      return { result: 'close', draft: true };
    }
    if (name === 'radarState') return { on: false, alerted: {} };
    if (name === 'isSignedIn') return n.signedIn;
    if (name === 'offlineStatus') return { state: 'idle' };
    if (name !== 'http') return true;
    const { url } = args; const answer = (body, at = url) => ({ status: 200, url: at, headers: {}, body: typeof body === 'string' ? body : JSON.stringify(body) });
    n.urls.push(url);
    if (n.delay) await new Promise((r) => setTimeout(r, n.delay));
    if (!n.online) throw new Error('offline');
    if (!n.signedIn) return answer('', 'https://www.geocaching.com/account/signin');
    if (url.includes('search/v2')) return answer({ results: [1, 2, 3, 4].map(record), total: n.total });
    if (url.includes('cache_details')) return answer(page0.replace(/<title>\s*GC\w+/, `<title>${new URL(url).searchParams.get('wp')}`));
    if (url.includes('geocache.logbook')) return answer({ status: 'success', data: n.logbook });
    if (url.includes('/auth/csrf')) return answer({ csrfToken: 't' });
    if (url.includes('trpc')) {
      n.posts++;
      const { logType, logText, logDate } = JSON.parse(args.body)[0].body;
      if (n.refuse) return answer([{ error: { statusCode: 422, errorMessage: 'Log text is not allowed' } }]);
      const [y, m, d] = logDate.slice(0, 10).split('-');
      n.logbook.push({ LogID: 900000 + n.posts, LogTypeImage: `${logType}.png`, UserName: 'x', Visited: `${d}/${m}/${y}`, LogText: `<p>${logText.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[(.+?)\]\(.+?\)/g, '<a href="#">$1</a>').replace(/^(-|\d+\.) (.*)$/gm, '<li>$2</li>')}</p>` });
      if (n.loseAnswers-- > 0) throw new Error('timed out');
      return answer([{ result: { data: { logReferenceCode: 'GLNEW' } } }]);
    }
    return answer('');
  }
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: 'cs-CZ', timezoneId: 'Europe/Prague', hasTouch: true });
  await ctx.exposeFunction('__native', async (m) => { try { return { ok: await native(m) }; } catch (e) { return { err: e.message }; } });
  await ctx.addInitScript(() => {
    window.webkit = { messageHandlers: { native: { postMessage: async (m) => { const r = await window.__native(m); if (r.err) throw new Error(r.err); return r.ok; } } } };
    const { open: real } = IDBFactory.prototype;
    IDBFactory.prototype.open = function (...a) { const r = real.apply(this, a); r.addEventListener('success', () => { window.__db = r.result; }); return r; };
    localStorage.setItem('mapyKey', 'k');
    if (!localStorage.getItem('lastView')) localStorage.setItem('lastView', JSON.stringify({ lat: 50.083, lon: 14.423, z: 14 }));
  });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.home = `http://127.0.0.1:${server.address().port}/`;
  if (before) await before(p);
  await p.goto(`http://127.0.0.1:${server.address().port}/`); await p.waitForTimeout(1500);
  const t = {
    p, n, logs, wait: (ms) => p.waitForTimeout(ms),
    pending: () => p.evaluate(async () => (await DB.pendingLogs()) || []),
    status: () => p.locator('#log-status').innerText(),
    banner: () => p.locator('#map-banner').textContent(),
    async show(wp) { await p.evaluate((w) => { openDetail(w); }, wp); await p.waitForSelector('#row-hint'); },
    async write(text, type = 'note', wp = 'GC100001') {
      await t.show(wp);
      if (!(await p.locator('#log-text').count())) await p.click('#d-log-btn');
      await p.click(`.logtypes [data-t=${type}]`); await p.fill('#log-text', text);
    },
    async send() { await p.click('#log-submit'); await p.waitForFunction(() => !document.getElementById('log-submit').disabled && document.getElementById('log-status').textContent); },
    async flush() { await p.evaluate(() => flushPending()); await t.wait(150); },
    async close() { check('no JS errors', !errors.length, errors); await ctx.close(); server.close(); },
  };
  return t;
}

const tests = {
  async 'expired sign-in'(b) {
    const t = await open(b);
    await t.show('GC100001'); await t.write('Log z terénu', 'found_it'); t.n.online = false; await t.send();
    check('no signal: the log waits', (await t.pending()).length === 1 && await t.p.inputValue('#log-text') === '', await t.status());
    t.n.online = true; t.n.signedIn = false; await t.p.reload(); await t.wait(1500);
    check('expired sign-in: the waiting log stays', (await t.pending()).length === 1);
    await t.flush(); check('... and the reason is shown', /po přihlášení/.test(await t.banner()), await t.banner());
    t.n.signedIn = true;
    await t.p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await t.wait(500);
    check('back in the app and signed in: it is sent once', (await t.pending()).length === 0 && t.n.logbook.length === 1);
    await t.write('Druhý', 'note', 'GC100002'); t.n.signedIn = false; await t.send();
    check('submitting while signed out: the log waits', (await t.pending()).length === 1 && /po přihlášení/.test(await t.status()), await t.status());
    await t.close();
  },
  async 'refused log'(b) {
    const t = await open(b);
    await t.write('Nevhodný text'); t.n.online = false; await t.send(); t.n.online = true; t.n.refuse = true; await t.flush();
    const [kept] = await t.pending();
    check('refused: kept as a draft with the reason', kept && kept.draft && kept.text === 'Nevhodný text' && /not allowed/.test(kept.error), kept);
    await t.flush(); check('... and not sent again by itself', t.n.posts === 1);
    await t.p.click('#sheet-close'); await t.p.click('[data-tab="tab-logs"]'); await t.p.locator('#logs-pending li').click(); await t.p.waitForSelector('#row-hint');
    check('draft opens with its text and reason', await t.p.inputValue('#log-text') === 'Nevhodný text' && /not allowed/.test(await t.status()));
    t.n.refuse = false; await t.p.fill('#log-text', 'Opravený text'); await t.p.click('#sheet-backdrop', { position: { x: 200, y: 20 } });
    await t.p.locator('#logs-pending li').click(); await t.wait(400);
    check('changes to a draft survive closing', await t.p.inputValue('#log-text') === 'Opravený text');
    await t.send(); check('corrected draft is sent and gone', (await t.pending()).length === 0 && t.n.logbook.length === 1);
    await t.close();
  },
  async 'half-written log'(b) {
    const t = await open(b);
    await t.write('Rozepsaný text', 'didnt_find_it'); await t.p.click('#sheet-backdrop', { position: { x: 200, y: 20 } });
    check('sheet closed', await t.p.locator('#sheet').isHidden());
    await t.show('GC100002'); check('text does not show on another cache', await t.p.locator('#log-text').count() === 0);
    await t.p.reload(); await t.wait(1200); await t.show('GC100001'); await t.wait(200);
    check('text and type survive closing and a restart', await t.p.inputValue('#log-text') === 'Rozepsaný text' && await t.p.locator('.logtypes .sel').getAttribute('data-t') === 'didnt_find_it');
    await t.send(); await t.p.click('#sheet-close'); await t.show('GC100001'); await t.wait(200);
    check('sent text does not come back', await t.p.locator('#log-text').count() === 0 && t.n.logbook.length === 1);
    await t.close();
  },
  async 'lost answer'(b) {
    const t = await open(b);
    t.n.loseAnswers = 1; await t.write('Byl jsem tu'); await t.send();
    check('answer lost: the log waits', (await t.pending()).length === 1); await t.flush();
    check('... and is recognised instead of sent twice', t.n.posts === 1 && (await t.pending()).length === 0, [t.n.posts, await t.pending()]);
    check('... and can be edited later', await t.p.evaluate(() => /^GL/.test(myLogs()[0].ref)));
    await t.write('Jiná poznámka'); t.n.online = false; await t.send(); t.n.online = true; await t.flush();
    check('a log that never arrived is sent', t.n.logbook.length === 2 && (await t.pending()).length === 0);
    await t.close();
  },
  async 'update from the version that kept logs in the web view'(b) {
    const t = await open(b, async (p) => {
      await p.route('**/app.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' })); await p.route('**/native.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
      await p.goto(p.home);
      await p.evaluate(async () => {
        await DB.queueLog({ wp: 'GC100001', type: 'found_it', text: 'čeká', date: '2026-01-02' });
        await DB.queueLog({ wp: 'GC100002', type: 'note', text: 'už odeslaný', date: '2026-01-02' });
        await DB.queueLog({ wp: 'GC100003', type: 'note', text: 'koncept', date: '2026-01-02', draft: true, error: 'důvod' });
        localStorage.setItem('postedLogs', JSON.stringify({ 'GC100002|note|už odeslaný|2026-01-02': Date.now() }));
        localStorage.setItem('unsentTexts', JSON.stringify({ 'GC100003#3': { type: 'note', text: 'koncept upravený', date: '2026-01-02' } }));
        localStorage.setItem('myLogs', JSON.stringify([{ ref: 'GLOLD', wp: 'GC100004', name: 'x', type: 'note', date: '2026-01-01', text: 'starý' }]));
      });
      await p.unrouteAll();
    });
    const left = await t.pending();
    check('waiting logs are taken over and sent, sent ones are not repeated', t.n.logbook.length === 1 && t.n.logbook[0].LogText.includes('čeká'), t.n.logbook);
    check('the draft keeps its reason and number', left.length === 1 && left[0].error === 'důvod' && left[0].id === 3, left);
    check('nothing is left behind in the web view', await t.p.evaluate(() => new Promise((ok) => { const r = window.__db.transaction('pending').objectStore('pending').count(); r.onsuccess = () => ok(r.result); })) === 0);
    check('sent logs are kept by the app', JSON.parse(t.logs.kept.myLogs).some((l) => l.ref === 'GLOLD'));
    await t.p.evaluate(() => localStorage.clear()); await t.p.reload(); await t.wait(1200);
    check('sent logs and half-typed text survive cleared web storage', await t.p.evaluate(() => myLogs().some((l) => l.ref === 'GLOLD') && unsentTexts()['GC100003#3'].text === 'koncept upravený'));
    await t.close();
  },
  async 'sent in the background'(b) {
    const t = await open(b); await t.write('Z lesa', 'found_it'); t.n.online = false; await t.send(); t.n.online = true;
    await t.logs.answer('logsFlush', {}); await t.p.reload(); await t.wait(1500);
    check('sent while the app was away: listed as sent, once', await t.p.evaluate(() => myLogs().length) === 1 && t.n.posts === 1 && (await t.pending()).length === 0);
    await t.p.evaluate(() => flushPending()); check('... and shown only once', await t.p.evaluate(() => myLogs().length) === 1);
    await t.close();
  },
  async 'weak signal'(b) {
    const t = await open(b); t.n.delay = 1500; t.n.urls.length = 0;
    for (let i = 0; i < 4; i++) { await t.p.evaluate(() => { state.map.panBy([400, 0], { animate: false }); clearTimeout(state.searchTimer); runSearch(); }); await t.wait(100); }
    const start = Date.now(); await t.show('GC100001'); const ms = Date.now() - start;
    check('a tap does not wait for map searches', ms < 2600, ms);
    await t.wait(2500);
    check('only the first and the last search are sent', t.n.urls.filter((u) => u.includes('search/v2')).length === 2);
    check('dropped searches show no error, the spinner ends', !/selhalo/.test(await t.banner()) && await t.p.locator('#search-spinner').isHidden(), await t.banner());
    await t.close();
  },
  async 'slow page while sending'(b) {
    const t = await open(b); t.n.delay = 500;
    await t.p.evaluate(() => { openDetail('GC100001'); }); await t.p.click('#d-log-btn'); await t.p.fill('#log-text', 'Rychlý log'); await t.p.click('#log-submit');
    await t.wait(2600);
    check('sent before the page was complete: result shown, text gone', /odeslán/.test(await t.status()) && await t.p.inputValue('#log-text') === '' && t.n.logbook.length === 1, await t.status());
    await t.close();
  },
  async 'deleted logs stay deleted'(b) {
    const t = await open(b); await t.write('Smazat'); t.n.online = false; await t.send(); t.n.online = true; t.n.refuse = true; t.n.delay = 300;
    const flushing = t.p.evaluate(() => flushPending()); await t.p.evaluate(async () => DB.deletePending((await DB.pendingLogs())[0].id)); await flushing;
    check('deleted while being sent and refused: does not come back', (await t.pending()).length === 0);
    t.n.delay = 0; await t.p.evaluate(() => DB.queueLog({ wp: 'GC100001', type: 'note', text: 'Koncept', date: '2026-01-02', draft: true })); await t.p.evaluate(() => { closeSheet(); });
    await t.p.click('[data-tab="tab-settings"]'); await t.p.click('.pl-edit'); await t.p.waitForSelector('#log-text'); await t.p.click('#sheet-close'); await t.p.click('.pl-del'); await t.wait(200); await t.show('GC100001'); await t.wait(200);
    check('deleted draft does not reopen', await t.p.locator('#log-text').count() === 0);
    await t.close();
  },
  async 'dead database'(b) {
    const t = await open(b); await t.p.evaluate(() => window.__db.close()); await t.show('GC100001');
    check('cache opens after the database connection is lost', true);
    await t.p.evaluate(() => window.__db.close()); t.n.online = false; await t.write('text'); await t.send();
    check('a log is still queued', (await t.pending()).length === 1);
    await t.p.evaluate(() => { DB.queueLog = async () => { throw new Error('full'); }; }); await t.p.fill('#log-text', 'další'); await t.send();
    check('storage full: said so, text kept', /nepodařilo uložit/.test(await t.status()) && await t.p.inputValue('#log-text') === 'další', await t.status());
    await t.close();
  },
  async 'map tiles and search limit'(b) {
    const t = await open(b); const save = async () => { await t.p.evaluate(() => { state.cacheData.clear(); saveArea(); }); await t.p.waitForFunction(() => !bulk.running, null, { timeout: 30000 }); return t.banner(); };
    t.n.tiles = 504; let said = await save();
    check('failed tiles are not reported as stored', /nepodařilo uložit/.test(said) && !/dlaždic uloženo/.test(said), said);
    await t.p.evaluate(() => downloadBaseMap()); await t.wait(200);
    check('failed base map is not marked as stored', /není kompletní/.test(await t.banner()) && await t.p.evaluate(() => !localStorage.getItem('czBaseMap')), await t.banner());
    t.n.tiles = 200; said = await save(); check('stored tiles are counted', /[1-9]\d* mapových dlaždic uloženo/.test(said) && !/nepodařilo/.test(said), said);
    t.n.total = 1340; await t.p.evaluate(() => { state.map.panBy([900, 0], { animate: false }); }); await t.wait(1300);
    check('more than 200 caches: said so', /jen 200/.test(await t.banner()), await t.banner());
    await t.close();
  },
  async 'compass and date'(b) {
    const t = await open(b, (p) => p.clock.setFixedTime(new Date('2026-07-10T22:30:00Z')));      // 00:30 on 11 July in Prague
    await t.show('GC100001'); await t.p.click('#d-log-btn');
    check('just after midnight: the local date', await t.p.inputValue('#log-date') === '2026-07-11', await t.p.inputValue('#log-date'));
    await t.p.click('#d-compass'); await t.wait(300); const [draft] = await t.pending();
    check('"Found it" on the compass: the draft is listed', draft && await t.p.locator('#logs-pending .pl-draft').count() === 1, draft);
    await t.close();
  },
};

(async () => {
  const browser = await chromium.launch();
  await Promise.all(Object.entries(tests).map(([name, run]) => run(browser).catch((e) => check(name, false, e.message.slice(0, 400)))));
  await browser.close();
  console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})();
