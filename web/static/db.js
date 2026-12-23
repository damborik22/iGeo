/* Tiny promise wrapper around IndexedDB.
 * Stores:
 *   caches    – full cache details saved for offline use, keyed by wp
 *   pending   – queued log posts (and drafts) waiting, keyed by auto id
 *   summaries – lightweight search results remembered across restarts
 *   offmap    – the offline OSM map file (PMTiles) in 4 MB Blob chunks
 */
const DB = (() => {
  let dbPromise = null;

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('cgeo-web', 3);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('caches')) {
            db.createObjectStore('caches', { keyPath: 'wp' });
          }
          if (!db.objectStoreNames.contains('pending')) {
            db.createObjectStore('pending', { keyPath: 'id', autoIncrement: true });
          }
          if (!db.objectStoreNames.contains('summaries')) {
            db.createObjectStore('summaries', { keyPath: 'wp' });
          }
          if (!db.objectStoreNames.contains('offmap')) {
            db.createObjectStore('offmap');   // chunk index -> Blob
          }
        };
        req.onsuccess = () => {
          req.result.onclose = () => { dbPromise = null; };
          resolve(req.result);
        };
        req.onerror = () => { dbPromise = null; reject(req.error); };
      });
    }
    return dbPromise;
  }

  async function run(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const result = fn(t.objectStore(store));
      t.oncomplete = () => resolve(result.__value !== undefined ? result.__value : undefined);
      t.onerror = (e) => reject(t.error || e.target.error);
      t.onabort = () => reject(t.error || new DOMException('aborted', 'AbortError'));
    });
  }

  // iOS can drop the database connection while the app is in the background
  // (WebKit bug 277615). Nothing was stored then: connect again and repeat, once.
  const LOST = new Set(['InvalidStateError', 'UnknownError', 'AbortError']);
  async function tx(...args) {
    try {
      return await run(...args);
    } catch (e) {
      if (!e || !LOST.has(e.name)) throw e;
      dbPromise = null;
      return run(...args);
    }
  }

  function reqValue(req, holder) {
    req.onsuccess = () => { holder.__value = req.result; };
    return holder;
  }

  return {
    saveCache: (detail) => tx('caches', 'readwrite', (s) => { s.put(detail); return {}; }),
    getCache: (wp) => tx('caches', 'readonly', (s) => reqValue(s.get(wp), {})),
    allCaches: () => tx('caches', 'readonly', (s) => reqValue(s.getAll(), {})),
    deleteCache: (wp) => tx('caches', 'readwrite', (s) => { s.delete(wp); return {}; }),

    queueLog: (entry) => tx('pending', 'readwrite', (s) => { s.add(entry); return {}; }),
    updatePending: (entry) => tx('pending', 'readwrite', (s) => { s.put(entry); return {}; }),
    pendingLogs: () => tx('pending', 'readonly', (s) => reqValue(s.getAll(), {})),
    deletePending: (id) => tx('pending', 'readwrite', (s) => { s.delete(id); return {}; }),

    putSummaries: (list) => tx('summaries', 'readwrite', (s) => { list.forEach((c) => s.put(c)); return {}; }),
    allSummaries: () => tx('summaries', 'readonly', (s) => reqValue(s.getAll(), {})),
    putChunk: (i, blob) => tx('offmap', 'readwrite', (s) => { s.put(blob, i); return {}; }),
    getChunk: (i) => tx('offmap', 'readonly', (s) => reqValue(s.get(i), {})),
    chunkKeys: () => tx('offmap', 'readonly', (s) => reqValue(s.getAllKeys(), {})),
    clearChunks: () => tx('offmap', 'readwrite', (s) => { s.clear(); return {}; }),
    deleteSummaries: (wps) => tx('summaries', 'readwrite', (s) => { wps.forEach((w) => s.delete(w)); return {}; }),
  };
})();
