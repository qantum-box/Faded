// faded-cache.js — one shared, byte-budgeted memory cache for the theme.
//
// Hard ceiling: 200 MB for everything that goes through it (decoded, pre-blurred
// background art today; any other Map-like store can be added with store()).
// Least-recently-used entries are evicted (and their ImageBitmaps closed) the
// moment the total would pass the budget, so memory can never creep upwards.
//
// Also gives an idle prefetch queue: warms the art of the games you are likely
// to open next without ever competing with scrolling or a game switch.
(() => {
  "use strict";
  if (window.__fadedCache) return;

  const MB = 1024 * 1024;
  const BUDGET = 24 * MB;
  const SLEEP_MS = 35000;      // release GPU ImageBitmaps after 35s hidden (reloaded from IDB in ~3ms on wake)
  const GUARD = 0.92;          // start evicting a little before the ceiling
  const entries = new Map();   // "ns\u0000key" -> { ns, key, value, bytes }
  let total = 0, hits = 0, misses = 0, evicted = 0;

  const sizeOf = value => {
    if (!value) return 0;
    const w = value.width || value.naturalWidth || 0;
    const h = value.height || value.naturalHeight || 0;
    if (w && h) return w * h * 4;
    if (typeof value.size === "number") return value.size;      // Blob
    if (typeof value.byteLength === "number") return value.byteLength;
    return 64 * 1024;
  };
  const release = value => {
    try { if (value && typeof value.close === "function") value.close(); } catch { /* already closed */ }
  };
  const evictTo = limit => {
    for (const [id, e] of entries) {
      if (total <= limit) break;
      entries.delete(id);
      total -= e.bytes;
      evicted++;
      release(e.value);
    }
  };

  // A Map-like view of one namespace; all namespaces share the same budget.
  const store = ns => ({
    has: key => entries.has(ns + "\u0000" + key),
    get(key) {
      const id = ns + "\u0000" + key;
      const e = entries.get(id);
      if (!e) { misses++; return undefined; }
      hits++;
      entries.delete(id); entries.set(id, e);                  // refresh recency
      return e.value;
    },
    set(key, value) {
      const id = ns + "\u0000" + key;
      const old = entries.get(id);
      if (old) { entries.delete(id); total -= old.bytes; if (old.value !== value) release(old.value); }
      const bytes = sizeOf(value);
      if (bytes > BUDGET * 0.25) { release(value); return this; }   // never let one item hog the budget
      entries.set(id, { ns, key, value, bytes });
      total += bytes;
      if (total > BUDGET * GUARD) evictTo(BUDGET * GUARD * 0.85);
      return this;
    },
    delete(key) {
      const id = ns + "\u0000" + key;
      const e = entries.get(id);
      if (!e) return false;
      entries.delete(id); total -= e.bytes; release(e.value);
      return true;
    },
    clear() {
      for (const [id, e] of entries) if (e.ns === ns) { entries.delete(id); total -= e.bytes; release(e.value); }
    },
    get size() { let n = 0; for (const e of entries.values()) if (e.ns === ns) n++; return n; },
  });

  // ── idle prefetch: two at a time, only when the UI is quiet ──────────────────
  const queue = [];
  const queued = new Set();
  let running = 0, lastBusy = 0;
  const markBusy = () => { lastBusy = performance.now(); };
  for (const t of ["wheel", "scroll", "pointerdown", "keydown"]) addEventListener(t, markBusy, { capture: true, passive: true });
  const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn) : setTimeout(fn, 600));
  const pump = () => {
    if (running >= 1 || !queue.length || document.hidden) return;
    if (performance.now() - lastBusy < 1500) { setTimeout(() => idle(pump), 800); return; }
    if (total > BUDGET * 0.8) { queue.length = 0; queued.clear(); return; }
    const job = queue.shift();
    running++;
    Promise.resolve().then(job.run).catch(() => {}).finally(() => {
      running--; queued.delete(job.key);
      if (queue.length) setTimeout(() => idle(pump), 250);
    });
  };
  const prefetch = (key, run) => {
    if (queued.has(key) || queue.length > 64) return;
    queued.add(key);
    queue.push({ key, run });
    idle(pump);
  };

  // ── persistent layer: compressed (WebP) copies survive restarts ──────────────
  // Pre-blurred crossfade art is stored as ~5-15 KB WebP blobs (320x180) in IndexedDB, so after
  // the first visit a game's transition art costs one tiny decode instead of a download, a
  // full-size decode and a blur pass. Capped at MAX_PERSIST newest entries.
  const MAX_PERSIST = 600;
  let dbp = null, pending = new Map(), flushT = 0;
  const openDb = () => dbp || (dbp = new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error("no idb")); return; }
    const req = indexedDB.open("faded-theme-cache", 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (db.objectStoreNames.contains("art")) db.deleteObjectStore("art");
      const s = db.createObjectStore("art");
      s.createIndex("t", "t");
    };
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); dbp = null; }; resolve(req.result); };
    req.onerror = () => { dbp = null; reject(req.error); };
    req.onblocked = () => { dbp = null; reject(new Error("blocked")); };
  }));
  const flush = async () => {
    flushT = 0;
    if (!pending.size) return;
    const batch = [...pending]; pending = new Map();
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("art", "readwrite");
        const s = tx.objectStore("art");
        for (const [k, v] of batch) s.put(v, k);
        const cnt = s.count();
        cnt.onsuccess = () => {
          let extra = cnt.result - MAX_PERSIST;
          if (extra <= 0) return;
          const cur = s.index("t").openCursor();
          cur.onsuccess = () => {
            const c = cur.result;
            if (!c || extra-- <= 0) return;
            c.delete(); c.continue();
          };
        };
        tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } catch { /* cache is optional */ }
  };
  const persist = {
    async get(key) {
      if (pending.has(key)) return pending.get(key);
      try {
        const db = await openDb();
        return await new Promise(resolve => {
          const r = db.transaction("art", "readonly").objectStore("art").get(key);
          r.onsuccess = () => resolve(r.result || null);
          r.onerror = () => resolve(null);
        });
      } catch { return null; }
    },
    put(key, record) {
      pending.set(key, { ...record, t: Date.now() });
      if (!flushT) flushT = setTimeout(flush, 1500);
    },
  };
  let sleepTimer = 0;
  const cancelSleep = () => { if (sleepTimer) { clearTimeout(sleepTimer); sleepTimer = 0; } };
  const sleepNow = () => {
    sleepTimer = 0;
    if (!document.hidden) return;
    if (entries.size || queue.length) {
      for (const e of entries.values()) release(e.value);
      entries.clear();
      total = 0;
      queue.length = 0;
      queued.clear();
      try { window.dispatchEvent(new CustomEvent("faded-cache-sleep")); } catch {}
    }
  };
  const onVis = () => {
    if (document.hidden) {
      queue.length = 0;
      queued.clear();
      flush();
      if (!sleepTimer && entries.size) sleepTimer = setTimeout(sleepNow, SLEEP_MS);
    } else {
      cancelSleep();
    }
  };
  document.addEventListener("visibilitychange", onVis);

  const api = {
    budget: BUDGET,
    store,
    persist,
    prefetch,
    sleep: sleepNow,
    stats: () => ({
      usedMB: +(total / MB).toFixed(2), budgetMB: BUDGET / MB,
      entries: entries.size, hits, misses, evicted, queued: queue.length,
    }),
    clear() { for (const e of entries.values()) release(e.value); entries.clear(); total = 0; queue.length = 0; queued.clear(); },
  };
  window.__fadedCache = api;
  addEventListener("pagehide", () => {
    cancelSleep();
    if (flushT) { clearTimeout(flushT); flushT = 0; }
    flush();
    document.removeEventListener("visibilitychange", onVis);
    for (const t of ["wheel", "scroll", "pointerdown", "keydown"]) removeEventListener(t, markBusy, { capture: true });
    api.clear();
  }, { once: true });
})();
