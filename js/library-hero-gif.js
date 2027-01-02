import {
  KEY_PREFIX,
  CHANNEL_NAME,
  dbKeyFor,
  dbRequest,
  loadImageMeta,
  normalizeRecord,
} from "./hero-bg-media.js";

(() => {
  "use strict";

  const FLAG = "__fadedLibraryHeroGifV1";
  if (window[FLAG]) return;
  window[FLAG] = true;

  const MIN_CROP_FRAC = 0.08;
  let knownKeys = null;
  let knownKeysPromise = null;
  const MEDIA_MEM_BUDGET = 22 * 1024 * 1024; // byte-budgeted LRU (<= 22 MB RAM)
  const MEDIA_MAX_ENTRIES = 6;
  const MEDIA_SLEEP_MS = 35000;
  const mediaMemCache = new Map(); // appKey -> { url, meta, bytes } (zero sourceBlob kept in RAM!)
  let mediaMemBytes = 0;
  let mediaSleepTimer = 0;
  let homePinnedKey = "";
  let homePinnedStandaloneUrl = "";
  const homeInFlight = new Map(); // appKey -> Promise<result|null>

  const releaseHomePinned = () => {
    if (homePinnedStandaloneUrl) {
      const kept = homePinnedKey && (mediaMemCache.get(homePinnedKey)?.url === homePinnedStandaloneUrl || selectedUrl === homePinnedStandaloneUrl);
      if (!kept) revokeLater(homePinnedStandaloneUrl);
      homePinnedStandaloneUrl = "";
    }
    homePinnedKey = "";
  };

  const metaOfRecord = (rec) => ({
    version: rec.version || 2,
    isGif: Boolean(rec.isGif),
    mode: rec.mode === "full" ? "full" : "crop",
    aspectMode: rec.aspectMode === "free" ? "free" : "banner",
    fullStyle: rec.fullStyle || "natural",
    crop: rec.crop ? { ...rec.crop } : { x: 0, y: 0, w: 1, h: 1 },
    natWidth: Number(rec.natWidth) || 0,
    natHeight: Number(rec.natHeight) || 0,
  });

  const evictMediaMem = (keepKey = "") => {
    for (const [k, v] of mediaMemCache) {
      if (mediaMemCache.size <= MEDIA_MAX_ENTRIES && mediaMemBytes <= MEDIA_MEM_BUDGET) break;
      if (k === keepKey || k === activeAppKey || k === homePinnedKey) continue;
      mediaMemCache.delete(k);
      mediaMemBytes = Math.max(0, mediaMemBytes - (v?.bytes || 0));
      if (v && v.url && v.url !== selectedUrl && v.url !== homePinnedStandaloneUrl) revokeLater(v.url);
    }
  };

  const cachePutMedia = (appKey, url, rec, displayBytes = 0) => {
    const old = mediaMemCache.get(appKey);
    if (old) {
      mediaMemCache.delete(appKey);
      mediaMemBytes = Math.max(0, mediaMemBytes - (old.bytes || 0));
      if (old.url && old.url !== url && old.url !== homePinnedStandaloneUrl) revokeLater(old.url);
    }
    const meta = metaOfRecord(rec);
    const bytes = Math.max(0, Number(displayBytes) || 0);
    // Single oversized file (> budget) stays active via selectedUrl without crowding LRU
    if (bytes > MEDIA_MEM_BUDGET) return meta;
    mediaMemCache.set(appKey, { url, meta, bytes });
    mediaMemBytes += bytes;
    evictMediaMem(appKey);
    return meta;
  };
  const cacheDropMedia = (appKey) => {
    if (appKey && appKey === homePinnedKey) releaseHomePinned();
    const old = mediaMemCache.get(appKey);
    if (old) {
      mediaMemCache.delete(appKey);
      mediaMemBytes = Math.max(0, mediaMemBytes - (old.bytes || 0));
      if (old.url && old.url !== selectedUrl) revokeLater(old.url);
    }
  };
  const sleepMediaCache = () => {
    mediaSleepTimer = 0;
    if (!document.hidden) return;
    const hadHomePinned = Boolean(homePinnedKey || homePinnedStandaloneUrl);
    releaseHomePinned();
    // Evict all inactive cached ObjectURLs while Steam is minimized / user is in-game
    for (const [k, v] of [...mediaMemCache.entries()]) {
      if (k === activeAppKey && selectedRecord && !selectedRecord.isGif) continue;
      mediaMemCache.delete(k);
      mediaMemBytes = Math.max(0, mediaMemBytes - (v?.bytes || 0));
      if (v && v.url && v.url !== selectedUrl) revokeLater(v.url);
    }
    if (hadHomePinned) {
      try { window.dispatchEvent(new CustomEvent("faded-home-hero-sleep")); } catch (e) {}
    }
    // For active animated GIFs, release multi-frame Chromium decode buffers while hidden,
    // holding data-faded-custom-pending="1" so stock hero never flashes on wake.
    if (selectedRecord?.isGif && activeAppKey) {
      const hero = getHero();
      if (hero) hero.setAttribute("data-faded-custom-pending", "1");
      releaseActiveUrl();
      clearRenderedMedia(false);
    }
  };
  window.__fadedHasCustomHero = (appId) => {
    if (!appId || !knownKeys) return false;
    return knownKeys.has(KEY_PREFIX + "app:" + String(appId));
  };
  window.__fadedIsCustomHeroReady = () => knownKeys !== null;
  window.__fadedReleaseHomeHero = () => { releaseHomePinned(); };
  window.__fadedGetCustomHero = (appId) => {
    const id = appId ? String(appId) : "";
    const appKey = id ? "app:" + id : "";
    const targetDbKey = appKey ? dbKeyFor(appKey) : "";
    if (!appKey) {
      releaseHomePinned();
      return Promise.resolve(null);
    }
    if (knownKeys !== null && !knownKeys.has(targetDbKey)) {
      if (homePinnedKey && homePinnedKey !== appKey) releaseHomePinned();
      return Promise.resolve(null);
    }
    const mem = mediaMemCache.get(appKey);
    if (mem && mem.url && mem.meta) {
      mediaMemCache.delete(appKey);
      mediaMemCache.set(appKey, mem);
      if (homePinnedKey !== appKey) releaseHomePinned();
      homePinnedKey = appKey;
      return Promise.resolve({ appId: id, url: mem.url, ...mem.meta });
    }
    if (selectedAppKey === appKey && selectedUrl && selectedRecord) {
      if (homePinnedKey !== appKey) releaseHomePinned();
      homePinnedKey = appKey;
      return Promise.resolve({ appId: id, url: selectedUrl, ...selectedRecord });
    }
    const pending = homeInFlight.get(appKey);
    if (pending) return pending;
    const job = (async () => {
      const keys = knownKeys || await getKnownKeys();
      if (!keys || !keys.has(targetDbKey)) return null;
      const memAfter = mediaMemCache.get(appKey);
      if (memAfter && memAfter.url && memAfter.meta) {
        mediaMemCache.delete(appKey);
        mediaMemCache.set(appKey, memAfter);
        if (homePinnedKey !== appKey) releaseHomePinned();
        homePinnedKey = appKey;
        return { appId: id, url: memAfter.url, ...memAfter.meta };
      }
      if (selectedAppKey === appKey && selectedUrl && selectedRecord) {
        if (homePinnedKey !== appKey) releaseHomePinned();
        homePinnedKey = appKey;
        return { appId: id, url: selectedUrl, ...selectedRecord };
      }
      const raw = await dbRequest("readonly", "get", targetDbKey);
      const rec = normalizeRecord(raw);
      if (!rec) return null;
      const displayBlob = rec.renderedBlob || rec.sourceBlob;
      if (!displayBlob) return null;
      const candidateUrl = URL.createObjectURL(displayBlob);
      try {
        if (!rec.natWidth || !rec.natHeight) {
          const metaInfo = await loadImageMeta(candidateUrl);
          rec.natWidth = metaInfo.width;
          rec.natHeight = metaInfo.height;
        }
        const meta = cachePutMedia(appKey, candidateUrl, rec, displayBlob.size);
        if (homePinnedKey !== appKey) releaseHomePinned();
        homePinnedKey = appKey;
        if (mediaMemCache.get(appKey)?.url !== candidateUrl) {
          homePinnedStandaloneUrl = candidateUrl;
        }
        return { appId: id, url: candidateUrl, ...meta };
      } catch (e) {
        URL.revokeObjectURL(candidateUrl);
        return null;
      }
    })().finally(() => {
      homeInFlight.delete(appKey);
    });
    homeInFlight.set(appKey, job);
    return job;
  };
  let activeAppKey = "";
  let hasSelectedMedia = false;
  let selectedUrl = "";
  let selectedAppKey = "";
  let selectedRecord = null;
  let hasRenderedMedia = false;
  let scheduled = false;
  let loadSeq = 0;
  let syncChannel = null;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const getHero = () => document.querySelector(".Header .TopCapsule .HeaderBackgroundImage");
  const getBannerAspect = () => {
    const hero = getHero();
    if (hero) {
      const rect = hero.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return rect.width / rect.height;
    }
    return 1920 / 620;
  };

  function notifyMediaChange(detail) {
    try { window.dispatchEvent(new CustomEvent("faded-hero-gif-change", detail ? { detail } : undefined)); } catch (e) {}
  }

  function revokeLater(url) {
    if (!url) return;
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
  }

  function appIdFromFiber(el) {
    if (!el) return null;
    const fiberKey = Object.keys(el).find((k) => k.startsWith("__reactFiber") || k.startsWith("__reactInternalInstance"));
    if (!fiberKey) return null;
    for (let f = el[fiberKey], i = 0; f && i < 24; f = f.return, i++) {
      const p = f.memoizedProps;
      if (!p) continue;
      const cand = p.overview?.appid ?? p.app?.appid ?? p.appid ?? p.unAppID ?? p.nAppID;
      if (typeof cand === "number" && cand > 0) return String(cand);
      if (typeof cand === "string" && /^\d+$/.test(cand)) return cand;
    }
    return null;
  }

  function getCurrentAppKey() {
    const hero = getHero();
    if (!hero) return "";

    try {
      const p = window.opener?.SteamUIStore?.WindowStore?.MainWindowInstance?.m_history?.location?.pathname || "";
      const rm = /^\/library\/app\/(\d+)/.exec(p);
      if (rm) return "app:" + rm[1];
    } catch (e) {}

    const img = hero.querySelector("img.ImgSrc, img:not(.faded-user-hero-gif):not(.faded-user-hero-backdrop)");
    const src = img?.currentSrc || img?.src || "";
    const urlMatch = src.match(/\/(?:apps|assets|customimages)\/(\d+)/i);
    if (urlMatch) return "app:" + urlMatch[1];

    const idFromFiber = appIdFromFiber(hero)
      || appIdFromFiber(document.querySelector(".Header .TopCapsule"))
      || appIdFromFiber(document.querySelector(".AppDetailsMain"));
    if (idFromFiber) return "app:" + idFromFiber;

    const titleEl = document.querySelector(".Header .TopCapsule .SVGTitle text, .AppDetailsMain .Title, .GameListItem.Selected");
    const titleText = (titleEl?.textContent || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (titleText) return "title:" + titleText.slice(0, 120);

    return "";
  }

  function getKnownKeys() {
    if (knownKeys) return Promise.resolve(knownKeys);
    if (knownKeysPromise) return knownKeysPromise;
    knownKeysPromise = dbRequest("readonly", "getAllKeys")
      .then(list => {
        knownKeys = new Set(Array.isArray(list) ? list.map(String) : []);
        if (knownKeys.size > 0) notifyMediaChange({ action: "keys-ready" });
        return knownKeys;
      })
      .catch(() => null)
      .finally(() => { knownKeysPromise = null; });
    return knownKeysPromise;
  }

  function removeLegacyHeroControls() {
    document.querySelectorAll(".Header .faded-gif-controls").forEach(el => el.remove());
  }

  function clearRenderedMedia(notify = true) {
    if (!hasRenderedMedia) return;
    document.querySelectorAll(".faded-user-hero-gif, .faded-user-hero-backdrop, .faded-user-hero-frame").forEach(el => {
      if (el.tagName === "IMG") {
        el.onload = el.onerror = null;
        el.removeAttribute("src");
        el.src = "";
      } else {
        el.querySelectorAll("img").forEach(img => {
          img.onload = img.onerror = null;
          img.removeAttribute("src");
          img.src = "";
        });
      }
      el.remove();
    });
    document.querySelectorAll(".HeaderBackgroundImage[data-faded-user-gif]").forEach(hero => {
      hero.removeAttribute("data-faded-user-gif");
      hero.removeAttribute("data-faded-bg-style");
    });
    hasRenderedMedia = false;
    if (notify) notifyMediaChange();
  }

  function releaseActiveUrl() {
    if (selectedUrl) {
      const kept = selectedAppKey && mediaMemCache.get(selectedAppKey)?.url === selectedUrl;
      if (!kept) revokeLater(selectedUrl);
      selectedUrl = "";
    }
    selectedAppKey = "";
    selectedRecord = null;
    hasSelectedMedia = false;
  }

  function renderHero() {
    if (!selectedUrl || !activeAppKey || selectedAppKey !== activeAppKey || !selectedRecord) {
      clearRenderedMedia();
      return;
    }
    const hero = getHero();
    if (!hero) return;

    const rec = selectedRecord;
    const isFull = rec.mode === "full";
    const isFree = rec.mode === "crop" && rec.aspectMode === "free";
    const isUncropped = rec.crop && rec.crop.x <= 0.002 && rec.crop.y <= 0.002 && rec.crop.w >= 0.998 && rec.crop.h >= 0.998;
    const useGifCssCrop = rec.isGif && rec.mode === "crop" && !isUncropped;
    const useFramedContain = isFull || isFree;
    const showBackdrop = useFramedContain && rec.fullStyle === "blur";
    const renderKey = [
      selectedUrl,
      rec.mode,
      rec.aspectMode,
      rec.fullStyle,
      rec.crop.x.toFixed(4),
      rec.crop.y.toFixed(4),
      rec.crop.w.toFixed(4),
      rec.crop.h.toFixed(4),
    ].join("|");

    hasRenderedMedia = true;
    hero.dataset.fadedBgStyle = useFramedContain ? rec.fullStyle : "cover";

    // Optional softly blurred backdrop behind uncropped / free-size photos
    let backdrop = hero.querySelector(":scope > .faded-user-hero-backdrop");
    if (showBackdrop) {
      if (!backdrop) {
        backdrop = document.createElement("img");
        backdrop.className = "faded-user-hero-backdrop";
        backdrop.alt = "";
        backdrop.setAttribute("aria-hidden", "true");
        hero.appendChild(backdrop);
      }
      if (backdrop.src !== selectedUrl) backdrop.src = selectedUrl;
    } else if (backdrop) {
      backdrop.remove();
    }

    // Animated GIF crop uses a framing wrapper for pixel-accurate non-destructive crop
    let frame = hero.querySelector(":scope > .faded-user-hero-frame");
    let image = hero.querySelector("img.faded-user-hero-gif");

    if (useGifCssCrop) {
      if (!frame) {
        frame = document.createElement("div");
        frame.className = "faded-user-hero-frame";
        frame.setAttribute("aria-hidden", "true");
        hero.appendChild(frame);
      }
      if (!image || image.parentElement !== frame) {
        if (image) image.remove();
        image = document.createElement("img");
        image.className = "faded-user-hero-gif";
        image.alt = "";
        image.setAttribute("aria-hidden", "true");
        frame.appendChild(image);
      }
      const c = rec.crop;
      if (isFree && rec.fullStyle === "natural" && rec.natWidth && rec.natHeight) {
        const selAspect = (c.w * rec.natWidth) / Math.max(1, c.h * rec.natHeight);
        frame.dataset.framed = "natural";
        frame.style.aspectRatio = String(selAspect.toFixed(4));
        frame.style.width = "100%";
        frame.style.height = "auto";
      } else if (isFree && rec.fullStyle !== "stretch" && rec.fullStyle !== "cover" && rec.natWidth && rec.natHeight) {
        const selAspect = (c.w * rec.natWidth) / Math.max(1, c.h * rec.natHeight);
        frame.dataset.framed = "contain";
        frame.style.aspectRatio = String(selAspect.toFixed(4));
        if (selAspect >= getBannerAspect()) {
          frame.style.width = "100%";
          frame.style.height = "auto";
        } else {
          frame.style.width = "auto";
          frame.style.height = "100%";
        }
      } else {
        frame.dataset.framed = "fill";
        frame.style.aspectRatio = "";
        frame.style.width = "";
        frame.style.height = "";
      }
      image.dataset.fit = "gif-crop";
      image.style.width = (100 / c.w).toFixed(3) + "%";
      image.style.height = (100 / c.h).toFixed(3) + "%";
      image.style.left = (-(c.x / c.w) * 100).toFixed(3) + "%";
      image.style.top = (-(c.y / c.h) * 100).toFixed(3) + "%";
    } else {
      if (frame) {
        if (image && image.parentElement === frame) hero.appendChild(image);
        frame.remove();
      }
      if (!image) {
        image = document.createElement("img");
        image.className = "faded-user-hero-gif";
        image.alt = "";
        image.setAttribute("aria-hidden", "true");
        hero.appendChild(image);
      }
      image.style.width = "";
      image.style.height = "";
      image.style.left = "";
      image.style.top = "";
      if (useFramedContain) {
        image.dataset.fit = rec.fullStyle === "natural" ? "natural" : rec.fullStyle === "stretch" ? "fill" : rec.fullStyle === "cover" ? "cover" : "contain";
      } else {
        image.dataset.fit = "cover";
      }
    }

    image.dataset.isGif = rec.isGif ? "1" : "0";
    if (image.dataset.renderKey !== renderKey) {
      image.dataset.renderKey = renderKey;
      if (image.src !== selectedUrl) {
        hero.removeAttribute("data-faded-user-gif");
        image.onload = () => {
          if (image.isConnected && image.dataset.renderKey === renderKey) {
            hero.setAttribute("data-faded-user-gif", "true");
            notifyMediaChange();
          }
        };
        image.onerror = () => {
          if (image.isConnected && image.dataset.renderKey === renderKey) {
            hero.removeAttribute("data-faded-user-gif");
            notifyMediaChange();
          }
        };
        image.src = selectedUrl;
      }
    }
    if (image.complete && image.naturalWidth) {
      const wasActive = hero.getAttribute("data-faded-user-gif") === "true";
      hero.setAttribute("data-faded-user-gif", "true");
      if (!wasActive) notifyMediaChange();
    }
  }

  async function loadMediaForApp(appKey) {
    const seq = ++loadSeq;
    const targetDbKey = appKey ? dbKeyFor(appKey) : "";
    const isKnownCustom = Boolean(targetDbKey && knownKeys && knownKeys.has(targetDbKey));
    const heroEl = getHero();
    // For known custom-hero games (e.g. ETS 2), mask stock Steam hero BEFORE clearing/awaiting
    // so there is NEVER a single-frame stock library_hero.jpg flash.
    if (heroEl) {
      if (isKnownCustom) heroEl.setAttribute("data-faded-custom-pending", "1");
      else heroEl.removeAttribute("data-faded-custom-pending");
    }
    releaseActiveUrl();
    clearRenderedMedia(false);
    if (!appKey) return;

    // 0ms RAM cache hit: mount immediately with zero IndexedDB / decode wait!
    const mem = mediaMemCache.get(appKey);
    if (mem && mem.url && mem.meta) {
      mediaMemCache.delete(appKey);
      mediaMemCache.set(appKey, mem);
      selectedUrl = mem.url;
      selectedAppKey = appKey;
      selectedRecord = mem.meta;
      hasSelectedMedia = true;
      renderHero();
      getHero()?.removeAttribute("data-faded-custom-pending");
      return;
    }

    try {
      const keys = knownKeys || await getKnownKeys();
      if (seq !== loadSeq || activeAppKey !== appKey) return;
      if (keys && !keys.has(targetDbKey)) {
        getHero()?.removeAttribute("data-faded-custom-pending");
        return;
      }
      // Hide stock Steam hero immediately while custom image reads from IndexedDB (~20ms)
      const hPending = getHero();
      if (hPending) hPending.setAttribute("data-faded-custom-pending", "1");

      const raw = await dbRequest("readonly", "get", targetDbKey);
      if (seq !== loadSeq || activeAppKey !== appKey) return;
      const rec = normalizeRecord(raw);
      if (!rec) {
        getHero()?.removeAttribute("data-faded-custom-pending");
        return;
      }
      const displayBlob = rec.renderedBlob || rec.sourceBlob;
      const candidateUrl = URL.createObjectURL(displayBlob);
      try {
        if (!rec.natWidth || !rec.natHeight) {
          const meta = await loadImageMeta(candidateUrl);
          if (seq !== loadSeq || activeAppKey !== appKey) {
            URL.revokeObjectURL(candidateUrl);
            return;
          }
          rec.natWidth = meta.width;
          rec.natHeight = meta.height;
        }
        const meta = cachePutMedia(appKey, candidateUrl, rec, displayBlob.size);
        selectedUrl = candidateUrl;
        selectedAppKey = appKey;
        selectedRecord = meta;
        hasSelectedMedia = true;
        renderHero();
        getHero()?.removeAttribute("data-faded-custom-pending");
      } catch (error) {
        URL.revokeObjectURL(candidateUrl);
        getHero()?.removeAttribute("data-faded-custom-pending");
        if (seq === loadSeq && activeAppKey === appKey) {
        }
      }
    } catch (error) {
      getHero()?.removeAttribute("data-faded-custom-pending");
      if (seq === loadSeq && activeAppKey === appKey) {
      }
    }
  }

  let syncTimer = 0, observedNode = null, lastScrollAt = 0;
  const markScroll = () => { lastScrollAt = performance.now(); };
  window.addEventListener("wheel", markScroll, { capture: true, passive: true });
  window.addEventListener("scroll", markScroll, { capture: true, passive: true });

  function sync() {
    scheduled = false;
    syncTimer = 0;
    watchTarget();
    const nextAppKey = getCurrentAppKey();
    if (nextAppKey !== activeAppKey) {
      activeAppKey = nextAppKey;
    removeLegacyHeroControls();
      loadMediaForApp(nextAppKey);
      return;
    }
    if (performance.now() - lastScrollAt < 180) return;
    if (!hasSelectedMedia) return;
    removeLegacyHeroControls();
    renderHero();
  }

  function scheduleSync(immediate = false) {
    watchTarget();
    if (immediate) {
      if (syncTimer) { clearTimeout(syncTimer); syncTimer = 0; }
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(sync);
      }
      return;
    }
    if (scheduled || syncTimer) return;
    syncTimer = window.setTimeout(() => {
      syncTimer = 0;
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(sync);
      }
    }, 250);
  }

  const observer = new MutationObserver(records => {
    for (let i = 0; i < records.length; i++) {
      const t = records[i].target;
      if (
        t &&
        t.closest &&
        (t.closest(".LeftListSizableContainer") ||
          t.closest("#faded-bg-editor-overlay") ||
          t.closest(".DesktopToastContainer") ||
          t.closest(".faded-boot") ||
          t.closest(".faded-curtain") ||
          t.closest("#gd-art, #gd-art-prev"))
      ) {
        continue;
      }
      scheduleSync(false);
      return;
    }
  });

  function watchTarget() {
    if (observedNode && observedNode.isConnected && observedNode !== document.body && observedNode !== document.documentElement) {
      return;
    }
    const target = document.querySelector(".MainPanel") || document.body || document.documentElement;
    if (!target || target === observedNode) return;
    observer.disconnect();
    observer.observe(target, { childList: true, subtree: true });
    observedNode = target;
  }

  watchTarget();
  getKnownKeys();
  removeLegacyHeroControls();

  try {
    syncChannel = new BroadcastChannel(CHANNEL_NAME);
    syncChannel.onmessage = (ev) => {
      const msg = ev?.data;
      if (!msg || msg.type !== "hero-gif-sync" || !msg.appKey) return;
      const key = dbKeyFor(msg.appKey);
      cacheDropMedia(msg.appKey);
      if (msg.action === "removed") {
        knownKeys?.delete(key);
        if (activeAppKey === msg.appKey) {
          releaseActiveUrl();
          selectedAppKey = "";
          selectedRecord = null;
          hasSelectedMedia = false;
          clearRenderedMedia(true);
        } else {
          notifyMediaChange({ appKey: msg.appKey, action: "removed" });
        }
      } else {
        knownKeys?.add(key);
        if (activeAppKey === msg.appKey) {
          loadMediaForApp(msg.appKey);
        } else {
          notifyMediaChange({ appKey: msg.appKey, action: msg.action || "saved" });
        }
      }
    };
  } catch (e) {}
  // Instant wake when clicking/selecting a game in the left list (0ms custom bg swap)
  let navSyncTimer = 0;
  const wakeOnNav = () => {
    if (navSyncTimer) clearTimeout(navSyncTimer);
    navSyncTimer = setTimeout(() => { navSyncTimer = 0; scheduleSync(true); }, 18);
  };
  window.addEventListener("click", e => {
    if (e.target?.closest?.(".LeftListSizableContainer")) wakeOnNav();
  }, { capture: true, passive: true });
  window.addEventListener("keydown", e => {
    if ((e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Enter") && document.activeElement?.closest?.(".LeftListSizableContainer")) wakeOnNav();
  }, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (!mediaSleepTimer && (mediaMemCache.size > 0 || selectedRecord?.isGif)) {
        mediaSleepTimer = setTimeout(sleepMediaCache, MEDIA_SLEEP_MS);
      }
    } else {
      if (mediaSleepTimer) { clearTimeout(mediaSleepTimer); mediaSleepTimer = 0; }
      if (activeAppKey && !hasSelectedMedia && knownKeys?.has(dbKeyFor(activeAppKey))) {
        loadMediaForApp(activeAppKey);
      } else {
        scheduleSync(true);
      }
    }
  });
  window.addEventListener("focus", () => {
    if (mediaSleepTimer) { clearTimeout(mediaSleepTimer); mediaSleepTimer = 0; }
    scheduleSync(true);
  });
  window.addEventListener("pagehide", () => {
    if (syncTimer) clearTimeout(syncTimer);
    if (navSyncTimer) clearTimeout(navSyncTimer);
    if (mediaSleepTimer) clearTimeout(mediaSleepTimer);
    if (syncChannel) { try { syncChannel.close(); } catch (e) {} syncChannel = null; }
    observer.disconnect();
    releaseHomePinned();
    homeInFlight.clear();
    releaseActiveUrl();
    for (const v of mediaMemCache.values()) { try { URL.revokeObjectURL(v.url); } catch {} }
    mediaMemCache.clear();
    mediaMemBytes = 0;
    clearRenderedMedia(false);
  });
  scheduleSync(true);
})();
