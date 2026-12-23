/* Stands in for LogQueue.swift in the browser tests: same calls, same answers,
 * no attention to detail. The real one is tested in unit/LogQueueTests.swift.
 * `http` is the test's made-up geocaching.com. */
module.exports = (http) => {
  let entries = []; let news = []; let nextID = 1; let imported = false;
  const kept = {}; const posted = {}; const unsure = {};
  const BASE = 'https://www.geocaching.com';
  const TYPES = { found_it: 2, didnt_find_it: 3, note: 4 };
  const key = (e) => [e.wp.toUpperCase(), e.type, e.text.trim(), e.date].join('|');
  const fail = (code, status, message = '') => { throw Object.assign(new Error(message), { code, status, message }); };
  const add = (e) => { const id = e.id > 0 ? e.id : nextID; nextID = Math.max(nextID, id + 1); entries.push({ ...e, id }); return id; };

  async function request(url, more = {}) {
    let r;
    try { r = await http({ url, method: 'GET', headers: {}, body: null, ...more }); } catch (e) { fail('network', 0, e.message); }
    if (r.status === 429) fail('rate_limited', 429);
    if (r.url.includes('/account/signin')) fail('login_failed', 401);
    return r.body;
  }
  async function post(e) {
    const k = key(e);
    if (posted[k]) return { ref: '', repeated: true };
    if (unsure[k]) {
      const mine = JSON.parse(await request(`${BASE}/seek/geocache.logbook?sp=true`)).data.find((l) => l.LogText.replace(/<[^>]*>/g, '') === e.text);
      if (mine) { posted[k] = true; return { ref: `GL${mine.LogID}`, repeated: false }; }
    }
    const token = JSON.parse(await request(`${BASE}/api/auth/csrf`)).csrfToken;
    unsure[k] = true;
    const body = JSON.stringify({ 0: { referenceCode: e.wp, body: { logType: TYPES[e.type], logText: e.text, logDate: `${e.date}T12:00:00` } } });
    const [{ result, error }] = JSON.parse(await request(`${BASE}/api/live/v1/trpc/web.logs.createGeocacheLog?batch=1`, { method: 'POST', headers: { 'CSRF-Token': token }, body }));
    const data = (result && result.data) || error;
    if (/duplicate/.test(data.errorMessage)) fail('already_found', 409, data.errorMessage);
    if (data.errorMessage) fail('log_rejected', 422, data.errorMessage);
    posted[k] = true;
    return { ref: data.logReferenceCode, repeated: false };
  }
  const details = ({ code, status, message }) => ({ code, status, message, retryAfter: 0 });

  const calls = {
    logsOpen: () => ({ imported, kept }),
    logsTakeOver(a) { a.entries.forEach(add); Object.assign(posted, a.posted); Object.assign(unsure, a.unsure); imported = true; return true; },
    logsKeep({ name, value }) { kept[name] = value; return true; },
    logsPending: () => entries,
    logsAdd: ({ entry }) => add(entry),
    logsDelete({ id }) { entries = entries.filter((e) => e.id !== id); return true; },
    logsPost: ({ entry }) => post(entry).catch((e) => ({ error: details(e) })),
    async logsFlush() {
      for (const e of entries.filter((x) => !x.draft)) {
        const done = (outcome, more) => { entries = entries.filter((x) => x.id !== e.id); news.push({ entry: e, outcome, ...more }); };
        try { done('sent', { ref: (await post(e)).ref }); } catch (x) {
          if (x.code === 'already_found') done('alreadyFound');
          else if (x.code === 'log_rejected') {
            if (!entries.includes(e)) continue;
            Object.assign(e, { draft: true, errorCode: x.code, errorText: x.message });
            news.push({ entry: e, outcome: 'refused' });
          } else return { error: details(x), news };
        }
      }
      return { error: {}, news };
    },
    logsNewsShown({ count }) { news = news.slice(count); return true; },
  };
  return { kept, has: (name) => name in calls, answer: (name, args) => calls[name](args) };
};
