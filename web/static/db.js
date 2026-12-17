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
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const result = fn(t.objectStore(store));
      t.oncomplete = () => resolve(result.__value !== undefined ? result.__value : undefined);
      t.onerror = () => reject(t.error);
    });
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
