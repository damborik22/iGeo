const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const cases = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const text = (h) => squash(String(h ?? '').replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' '));

function diff(kind, exp, got) {
  const out = [];
  const eq = (k, a, b) => { if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) out.push(`${k}: python=${JSON.stringify(a)?.slice(0, 90)} js=${JSON.stringify(b)?.slice(0, 90)}`); };
  const near = (k, a, b) => { if ((a == null) !== (b == null) || Math.abs(a - b) > 1e-5) out.push(`${k}: ${a} vs ${b}`); };
  if (kind !== 'detail') {
    eq('count', exp.length, got.length);
    exp.forEach((e, i) => Object.keys(e).forEach((k) => {
      if (k === 'text') eq(`${i}.text`, squash(e.text), squash(got[i].text));
      else if (['lat', 'lon'].includes(k)) near(`${i}.${k}`, e[k], got[i][k]);
      else eq(`${i}.${k}`, e[k], got[i][k]);
    }));
    return out;
  }
  if (exp.error || got.error) { eq('error', exp.error, got.error); return out; }
  ['wp', 'type', 'size', 'status', 'difficulty', 'terrain', 'author', 'hidden', 'favorites', 'url', 'token'].forEach((k) => eq(k, exp[k], got[k]));
  ['name', 'hint'].forEach((k) => eq(k, squash(exp[k]), squash(got[k])));
  eq('summary', text(exp.summaryHtml), text(got.summaryHtml));
  eq('description length', text(exp.descriptionHtml).replace(/\W/g, '').length, text(got.descriptionHtml).replace(/\W/g, '').length);
  near('lat', exp.lat, got.lat); near('lon', exp.lon, got.lon);
  const sorted = (o) => Object.entries(o || {}).sort();
  eq('logCounts', sorted(exp.logCounts), sorted(got.logCounts));
  // the server keeps one waypoint per code; the app keeps all: compare the last of each
  got.waypoints = [...new Map(got.waypoints.map((w) => [w.id, w])).values()];
  eq('waypoints', exp.waypoints.length, got.waypoints.length);
  exp.waypoints.forEach((w, i) => {
    const g = got.waypoints[i] || {};
    ['id', 'type'].forEach((k) => eq(`wp${i}.${k}`, w[k], g[k]));
    eq(`wp${i}.note`, squash(w.note), squash(g.note));
    eq(`wp${i}.hasLoc`, !!w.location, !!g.location);
    if (w.location && g.location) { near(`wp${i}.lat`, w.location.lat, g.location.lat); near(`wp${i}.lon`, w.location.lon, g.location.lon); }
  });
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.addScriptTag({ path: path.join(__dirname, '../web/gc.js') });
  let bad = 0; const n = {};
  for (const c of cases) {
    const got = await page.evaluate(({ kind, body }) => {
      if (kind === 'search') return JSON.parse(body).results.map(GC.parseSearchRecord);
      if (kind === 'logbook') return JSON.parse(body).data.map(GC.parseLog);
      try { const p = GC.parseCachePage(body); return { ...p.detail, token: p.token }; } catch (e) { return { error: e.code || String(e) }; }
    }, c);
    const d = diff(c.kind, c.expected, got);
    n[c.kind] = (n[c.kind] || 0) + 1;
    if (d.length) { bad++; console.log(`DIFF ${c.kind} ${c.file}\n   ${d.slice(0, 8).join('\n   ')}`); }
  }
  console.log('compared:', JSON.stringify(n), '| with differences:', bad);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
