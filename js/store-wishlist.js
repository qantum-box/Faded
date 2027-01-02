// store-wishlist.js — Faded Wishlist v2 (Yöntem B: Clean Virtualized 4-Column Grid).
// Strictly scoped to /wishlist/ via html.faded-wishlist-v2; never touches Library,
// Store Home, Friends, or the top bar, and never reads cookies/tokens/auth state.
// Falls back silently to Faded-styled native Steam list if QueryClient is unavailable.
import { resolveLangCode, loadUiPack, getStoreLang, getIntlLocale, CODE_TO_COUNTRY, formatTpl } from "./l10n/resolve.js";

export function startWishlist() {
  "use strict";
  if (window.__fadedStoreWishlist) return;
  if (!/^\/wishlist(?:\/|$)/.test(location.pathname)) return;

  const abort = new AbortController();
  const { signal } = abort;
  const observers = [];
  const cleanupFns = [];
  const track = (obs) => { observers.push(obs); return obs; };

  let stopped = false;
  let shell = null;
  let nativeUiNodes = [];
  let nativeListEl = null;
  let hostEl = null;
  let activePopoverCleanup = null;
  let activePopoverAnchor = null;
  let lastPopoverClosedAnchor = null;
  let lastPopoverClosedAt = 0;
  let catMenuEl = null;
  let qcUnsub = null;
  let resizeObs = null;

  const root = document.documentElement;
  const VIEW_KEY = "faded_wl_view_mode";
  const META_CACHE_KEY = "faded_wl_meta_v1";
  const META_CACHE_TTL = 10 * 60 * 1000;
  const META_CACHE_MAX = 400;
  const PRIORITY_COUNT = 16;

  // Centralized Steam selector/hash map (update here if Valve changes CSS modules)
  const SELECTORS = {
    header: ".n5zwruAY98Q-",
    headerOuter: ".KFyvA5BJClc-",
    controls: ".DFhzzTUhoEs-",
    searchInput: 'input.QoJP0e0vzFA-, input[type="text"]',
    ctrlBtn: "button.PzuczM6OUSY-",
    rowCard: ".PE-3oq-yIvg-",
    addToCartWrap: "._6QzykeEsckc-, .E4PXslhR-fI-",
    removeIcon: ".MqFcMoKfvAw-",
    categoryBtn: "button.Vy3rNuKLunU-",
    popover: ".h2hJmhz41JY-",
  };

  const ICONS = {
    search: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="7" cy="7" r="4.6"/><path d="M10.5 10.5L13.6 13.6"/></svg>',
    sliders: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2.5 4.2h11M2.5 8h11M2.5 11.8h11"/><circle cx="5.5" cy="4.2" r="1.4" fill="currentColor" stroke="none"/><circle cx="10.5" cy="8" r="1.4" fill="currentColor" stroke="none"/><circle cx="6.5" cy="11.8" r="1.4" fill="currentColor" stroke="none"/></svg>',
    chev: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 6.2L8 9.8l3.8-3.6"/></svg>',
    share: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="3.6" r="1.7"/><circle cx="4" cy="8" r="1.7"/><circle cx="12" cy="12.4" r="1.7"/><path d="M5.5 7.2l5-2.8M5.5 8.8l5 2.8"/></svg>',
    check: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.4l3.1 3.1 6.5-6.9"/></svg>',
    grid: '<svg viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="2" width="5" height="5" rx="1.2"/><rect x="9" y="2" width="5" height="5" rx="1.2"/><rect x="2" y="9" width="5" height="5" rx="1.2"/><rect x="9" y="9" width="5" height="5" rx="1.2"/></svg>',
    list: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/></svg>',
    plus: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>',
    close: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/></svg>',
  };

  // Localized labels: synchronous English default so first paint and React 19 SSR #418
  // hydration gate are NEVER blocked; active language pack loads dynamically in the background.
  const EN_W = {
    title: "Wishlist",
    searchPlaceholder: "Search by name, tag, or category",
    totalLabel: "TOTAL ITEMS",
    cartLabel: "IN CART",
    gamesUnit: "{n} games",
    gamesUnitOne: "{n} game",
    cartUnit: "{n} items",
    cartUnitOne: "{n} item",
    options: "Options",
    sortPrefix: "Sort:",
    share: "Copy link",
    viewGrid: "Grid view",
    viewList: "List view",
    filterAll: "All",
    filterSale: "On Sale",
    filterEA: "Early Access",
    filterPreorder: "Pre-Order",
    filterReleased: "Released",
    filterCats: "Categories",
    allCats: "All Categories",
    badgeEA: "EARLY ACCESS",
    badgePreorder: "PRE-ORDER",
    addedPrefix: "Added",
    unreleased: "Not yet released",
    preorderOpen: "Available for pre-order",
    noReviews: "No user reviews",
    noPrice: "No price yet",
    free: "Free",
    addToCart: "Add to Cart",
    inCart: "In Cart",
    store: "Store",
    addCategory: "Add to category",
    remove: "Remove from wishlist",
    loadingMeta: "Loading filter data {done}/{total}",
    emptyFiltered: "No games match the active filter.",
    emptyList: "No items in wishlist.",
    loading: "Loading wishlist...",
  };

  const makeL = (d) => ({
    ...d,
    gamesUnit: (n) => formatTpl(n === 1 ? (d.gamesUnitOne || d.gamesUnit) : d.gamesUnit, { n }),
    cartUnit: (n) => formatTpl(n === 1 ? (d.cartUnitOne || d.cartUnit) : d.cartUnit, { n }),
    loadingMeta: (done, total) => formatTpl(d.loadingMeta, { done, total }),
  });

  const activeLangCode = resolveLangCode(root);
  let L = makeL(EN_W);
  const wlTextRefs = {};

  const applyLocalizedTextToMountedShell = () => {
    if (!shell || stopped) return;
    shell.setAttribute("aria-label", L.title);
    if (wlTextRefs.h1) wlTextRefs.h1.textContent = L.title;
    if (wlTextRefs.search) {
      wlTextRefs.search.placeholder = L.searchPlaceholder;
      wlTextRefs.search.setAttribute("aria-label", L.searchPlaceholder);
    }
    if (wlTextRefs.totalLbl) wlTextRefs.totalLbl.textContent = L.totalLabel;
    if (wlTextRefs.cartLbl) wlTextRefs.cartLbl.textContent = L.cartLabel;
    if (wlTextRefs.optSpan) wlTextRefs.optSpan.textContent = L.options;
    if (wlTextRefs.sortPre) wlTextRefs.sortPre.textContent = L.sortPrefix;
    if (wlTextRefs.shareBtn) { wlTextRefs.shareBtn.title = L.share; wlTextRefs.shareBtn.setAttribute("aria-label", L.share); }
    if (elViewGrid) { elViewGrid.title = L.viewGrid; elViewGrid.setAttribute("aria-label", L.viewGrid); }
    if (elViewList) { elViewList.title = L.viewList; elViewList.setAttribute("aria-label", L.viewList); }
    const pillLabels = { all: L.filterAll, sale: L.filterSale, ea: L.filterEA, preorder: L.filterPreorder, released: L.filterReleased };
    for (const [k, btn] of filterButtons.entries()) {
      if (pillLabels[k]) btn.textContent = pillLabels[k];
    }
    updateHeaderAndStats();
    updateFilterNote();
    if (mountedRows.size) renderVisibleRows(true);
  };

  if (activeLangCode !== "en") {
    loadUiPack(activeLangCode).then((pack) => {
      if (stopped || !pack?.wishlist) return;
      L = makeL({ ...EN_W, ...pack.wishlist });
      applyLocalizedTextToMountedShell();
    }).catch(() => {});
  }

  // Pre-parsed SVG icon templates (zero .innerHTML parsing during scroll/recycling)
  const makeSvgTpl = (html) => {
    const d = document.createElement("div");
    d.innerHTML = html;
    return d.firstElementChild;
  };
  const SVG_PLUS = makeSvgTpl(ICONS.plus);
  const SVG_CLOSE = makeSvgTpl(ICONS.close);

  // State
  const metaCache = new Map();       // appid -> normalized metadata
  const inflightIds = new Set();     // appids currently being fetched
  const tagMap = new Map();          // tagid -> localized tag name
  const domTagHarvest = new Map();   // appid -> string[] from native rows
  const mountedRows = new Map();     // rowIndex -> HTMLElement
  const mountedCardByAppId = new Map(); // appid -> HTMLElement (for O(1) in-place metadata patching)
  const allItemsById = new Map();    // appid -> item (for delegated click actions)
  const rowPool = [];
  const cardPool = [];
  let qc = null;
  let allItems = [];                 // [{ appid, rank, added, steamIndex }]
  let categories = [];               // [{ id, name, appSet }]
  let cartAppIds = new Set();
  let cartCount = null;
  let totalCount = 0;
  const isSsrDoc = () => Boolean(
    window.SSR ||
    document.querySelector("script#_R_") ||
    document.getElementById("valve-ssr-data")
  );
  let viewMode = "grid";
  try { viewMode = localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"; } catch {}
  if (viewMode === "list") {
    root.classList.remove("faded-wl-booting", "faded-wl-fallback");
    root.classList.add("faded-wl-mode-list");
  } else if (!isSsrDoc() || window.SSR?.hydrated === true) {
    root.classList.remove("faded-wl-fallback", "faded-wl-mode-list");
    root.classList.add("faded-wl-booting");
  }
  let activeFilter = "all";          // all | sale | ea | preorder | released
  let activeCatId = null;
  let searchText = "";
  let nativeFilteredActive = false;
  let filteredItems = [];
  let prefetchRunning = false;
  let prefetchTotal = 0;
  let actionBusy = false;
  let sortLabel = "";

  // Layout metrics (computed deterministically for locked row height)
  let cols = 4;
  let gap = 20;
  let cardW = 400;
  let cardH = 414;
  let rowStride = 434;
  let scrollRaf = 0;
  let searchTimer = 0;
  let syncTimer = 0;
  let hydrateTimer = 0;
  let lastNativeSyncQuery = "";
  let fetchDebounce = 0;
  let cacheSaveTimer = 0;
  let idleSaveHandle = 0;
  let idleSaveIsRic = false;
  let nativeWatchTimer = 0;
  let nativeWatchStopTimer = 0;
  let nativeWatchObs = null;
  let nativeWatchObsList = [];
  let cachedStageTop = 0;
  let cachedViewportH = window.innerHeight || 950;
  let scrollEl = null;
  let scrollListenerTargets = [];
  let nativeTv = null;
  let nativeTvPaused = false;
  let nativeTvOrigSetOptions = null;
  let nativeTvOrigRangeExtractor = null;
  let lastStageCols = "";
  let lastStageGap = "";
  let lastStageCardH = "";
  let lastStageHeight = "";
  let didInitialPriorityFetch = false;
  let bootStartMs = performance.now();
  let headerUserPopulated = false;
  let headerAvatarPopulated = false;
  let mounted = false;
  let mountTimer = 0;
  let inEnsureMounted = false;
  let lastHealAt = 0;
  let healCooldownTimer = 0;
  let healCheckTimers = [];
  let recoveryUnsub = null;
  let recoveryTimer = 0;
  let recoveryDeadline = 0;
  let ensureMountedRef = () => {};

  // DOM refs inside #faded-wl-shell
  let elCount = null;
  let elTotalStat = null;
  let elCartStat = null;
  let elCartVal = null;
  let elSearchWrap = null;
  let elSearch = null;
  let elSortLabel = null;
  let elViewGrid = null;
  let elViewList = null;
  let elFilterNote = null;
  let elCatPill = null;
  let elGridWrap = null;
  let elGridStage = null;
  let elEmpty = null;
  const filterButtons = new Map();

  const stopRecovery = () => {
    if (recoveryUnsub) { try { recoveryUnsub(); } catch {} recoveryUnsub = null; }
    clearTimeout(recoveryTimer);
    recoveryTimer = 0;
  };

  // Cleanup / destroy
  const destroy = () => {
    if (stopped) return;
    stopped = true;
    mounted = false;
    abort.abort();
    stopRecovery();
    if (qcUnsub) { try { qcUnsub(); } catch {} qcUnsub = null; }
    if (resizeObs) { try { resizeObs.disconnect(); } catch {} resizeObs = null; }
    observers.forEach((o) => { try { o.disconnect(); } catch {} });
    cleanupFns.forEach((fn) => { try { fn(); } catch {} });
    closeActivePopover();
    closeCatMenu();
    clearTimeout(searchTimer);
    clearTimeout(syncTimer);
    clearTimeout(hydrateTimer);
    clearTimeout(fetchDebounce);
    clearTimeout(cacheSaveTimer);
    if (idleSaveHandle) {
      if (idleSaveIsRic && typeof cancelIdleCallback === "function") cancelIdleCallback(idleSaveHandle);
      else clearTimeout(idleSaveHandle);
      idleSaveHandle = 0;
    }
    clearTimeout(nativeWatchTimer);
    clearTimeout(nativeWatchStopTimer);
    clearTimeout(healCooldownTimer);
    healCheckTimers.forEach((id) => clearTimeout(id));
    healCheckTimers = [];
    if (mountTimer) { clearTimeout(mountTimer); mountTimer = 0; }
    if (nativeWatchObs) { try { nativeWatchObs.disconnect(); } catch {} nativeWatchObs = null; }
    nativeWatchObsList.forEach((o) => { try { o.disconnect(); } catch {} });
    nativeWatchObsList = [];
    releaseNativeVirtualizer();
    scrollListenerTargets = [];
    scrollEl = null;
    mountedRows.clear();
    mountedCardByAppId.clear();
    allItemsById.clear();
    rowPool.length = 0;
    cardPool.length = 0;
    if (scrollRaf) cancelAnimationFrame(scrollRaf);

    for (const n of nativeUiNodes) n.removeAttribute("data-faded-wl-native-ui");
    if (nativeListEl) {
      nativeListEl.removeAttribute("data-faded-wl-native-list");
      nativeListEl.classList.remove("faded-wl-action-probe");
    }
    if (hostEl) {
      hostEl.removeAttribute("data-faded-wl-host");
      hostEl = null;
    }
    shell?.remove();
    root.classList.remove(
      "faded-wishlist-v2",
      "faded-wl-booting",
      "faded-wl-fallback",
      "faded-wl-ready",
      "faded-wl-mode-grid",
      "faded-wl-mode-list",
      "faded-wl-scroll-lock"
    );
    delete window.__fadedStoreWishlist;
  };

  window.__fadedStoreWishlist = {
    destroy,
    ensureMounted: () => ensureMountedRef(),
    pathname: location.pathname,
  };
  addEventListener("pagehide", destroy, { once: true, signal });

  // Formatters
  const localeCode = getIntlLocale(activeLangCode);
  const dateFmt = new Intl.DateTimeFormat(localeCode, { day: "numeric", month: "short", year: "numeric" });
  const fmtUnix = (sec) => {
    if (!sec || !Number.isFinite(sec) || sec <= 0) return "";
    try { return dateFmt.format(new Date(sec * 1000)); } catch { return ""; }
  };

  const escapeText = (s) => (s == null ? "" : String(s));

  const formatPriceClean = (s) => {
    if (!s) return "";
    return String(s).trim().replace(/([.,])00(?=\s*[^\d]|$)/, "");
  };

  const getLocalization = () => {
    const ls = window.SSR?.renderContext?.localizationSettings || {};
    const language = ls.strLanguage || ls.language || getStoreLang(activeLangCode);
    const country = ls.strCountry || ls.country_code || CODE_TO_COUNTRY[activeLangCode] || "US";
    return { language, country_code: country, steam_realm: 1 };
  };

  // Lightweight non-sensitive sessionStorage cache for public store item metadata
  // (scoped by language|country; zero cookies, tokens, user IDs, or wishlist/cart state)
  const getMetaCacheSig = () => {
    const loc = getLocalization();
    return `${loc.language}|${loc.country_code}`;
  };

  const loadSessionMetaCache = () => {
    try {
      const raw = sessionStorage.getItem(META_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return;
      if (parsed.sig !== getMetaCacheSig()) return;
      if (!Number.isFinite(parsed.ts) || Date.now() - parsed.ts > META_CACHE_TTL) return;
      const entries = parsed.items;
      if (!entries || typeof entries !== "object") return;
      for (const [k, v] of Object.entries(entries)) {
        const appid = Number(v?.appid || k);
        if (!appid || !v?.name) continue;
        metaCache.set(appid, {
          appid,
          name: String(v.name),
          headerUrl: String(v.headerUrl || ""),
          releaseText: String(v.releaseText || ""),
          isComingSoon: Boolean(v.isComingSoon),
          isEarlyAccess: Boolean(v.isEarlyAccess),
          isFree: Boolean(v.isFree),
          isPrePurchase: Boolean(v.isPrePurchase),
          reviewText: String(v.reviewText || ""),
          tags: Array.isArray(v.tags) ? v.tags.map(String) : [],
          discountPct: Number(v.discountPct || 0),
          finalPriceFormatted: String(v.finalPriceFormatted || ""),
          origPriceFormatted: String(v.origPriceFormatted || ""),
          hasPrice: Boolean(v.hasPrice),
          hasMultiplePurchaseOptions: Boolean(v.hasMultiplePurchaseOptions),
          _fromDomOnly: false,
        });
      }
    } catch {}
  };

  const saveSessionMetaCache = () => {
    clearTimeout(cacheSaveTimer);
    if (idleSaveHandle) {
      if (idleSaveIsRic && typeof cancelIdleCallback === "function") cancelIdleCallback(idleSaveHandle);
      else clearTimeout(idleSaveHandle);
      idleSaveHandle = 0;
    }
    const flush = () => {
      idleSaveHandle = 0;
      if (stopped) return;
      try {
        const items = {};
        let count = 0;
        for (const [appid, m] of metaCache.entries()) {
          if (!m || m._fromDomOnly) continue;
          items[String(appid)] = {
            appid: m.appid,
            name: m.name,
            headerUrl: m.headerUrl,
            releaseText: m.releaseText,
            isComingSoon: m.isComingSoon,
            isEarlyAccess: m.isEarlyAccess,
            isFree: m.isFree,
            isPrePurchase: m.isPrePurchase,
            reviewText: m.reviewText,
            tags: m.tags,
            discountPct: m.discountPct,
            finalPriceFormatted: m.finalPriceFormatted,
            origPriceFormatted: m.origPriceFormatted,
            hasPrice: m.hasPrice,
            hasMultiplePurchaseOptions: m.hasMultiplePurchaseOptions,
          };
          count++;
          if (count >= META_CACHE_MAX) break;
        }
        if (count > 0) {
          sessionStorage.setItem(META_CACHE_KEY, JSON.stringify({
            sig: getMetaCacheSig(),
            ts: Date.now(),
            items,
          }));
        }
      } catch {}
    };
    cacheSaveTimer = setTimeout(() => {
      cacheSaveTimer = 0;
      if (stopped) return;
      if (typeof requestIdleCallback === "function") {
        idleSaveIsRic = true;
        idleSaveHandle = requestIdleCallback(flush, { timeout: 1500 });
      } else {
        idleSaveIsRic = false;
        idleSaveHandle = setTimeout(flush, 0);
      }
    }, 250);
  };

  loadSessionMetaCache();

  // Hydration-safe gate with hard 2s safety cap so future Steam SSR internal renames
  // can never deadlock Wishlist boot.
  const isHydrationSettled = (now = performance.now()) => {
    if (!isSsrDoc()) return true;
    if (now - bootStartMs >= 2000 && document.readyState !== "loading") return true;
    const hasHydratedBool = typeof window.SSR?.hydrated === "boolean";
    const hydratedOk = hasHydratedBool
      ? window.SSR.hydrated === true
      : (document.readyState === "complete" && now - bootStartMs >= 250);
    const fiberRoot = window.SSR?.reactRoot?._internalRoot;
    const notHydrating = fiberRoot ? fiberRoot.isHydrating !== true : true;
    return hydratedOk && notHydrating;
  };

  // Non-sensitive React fiber / QueryClient discovery (zero cookie/token access)
  const findQueryClient = () => {
    const candidates = [window.SSR?.reactRoot?._internalRoot?.current];
    const docKey = Object.keys(document).find((k) => k.startsWith("__reactContainer$") || k.startsWith("__reactFiber$"));
    if (docKey) candidates.push(document[docKey]);
    const htmlKey = Object.keys(root).find((k) => k.startsWith("__reactContainer$") || k.startsWith("__reactFiber$"));
    if (htmlKey) candidates.push(root[htmlKey]);
    const app = document.getElementById("StoreTemplate");
    if (app) {
      const appKey = Object.keys(app).find((k) => k.startsWith("__reactContainer$") || k.startsWith("__reactFiber$"));
      if (appKey) candidates.push(app[appKey]);
    }
    for (const start of candidates) {
      if (!start) continue;
      const stack = [start];
      let steps = 0;
      while (stack.length && steps < 900) {
        const f = stack.pop();
        steps++;
        if (!f) continue;
        if (f.memoizedProps?.client && typeof f.memoizedProps.client.getQueryCache === "function") {
          return f.memoizedProps.client;
        }
        if (f.child) stack.push(f.child);
        if (f.sibling) stack.push(f.sibling);
      }
    }
    return null;
  };

  const findNativeListContainer = () => {
    const app = document.getElementById("StoreTemplate");
    if (!app) return null;
    const marked = app.querySelector('[data-faded-wl-native-list="1"]');
    if (marked) return marked;
    const tall = [...app.querySelectorAll("div")].find((d) => parseFloat(d.style.height || "0") > 1200 && d.querySelector(SELECTORS.rowCard));
    if (tall) return tall.parentElement?.classList?.contains("Panel") ? tall.parentElement : tall;
    const row = app.querySelector(SELECTORS.rowCard);
    if (!row) return null;
    let p = row.parentElement;
    while (p && p !== app) {
      if (parseFloat(p.style.height || "0") > 300) return p;
      p = p.parentElement;
    }
    return row.parentElement?.parentElement || null;
  };

  const findNativeVirtualizer = () => {
    const nl = (nativeListEl && nativeListEl.isConnected ? nativeListEl : null) || findNativeListContainer();
    if (nl) nativeListEl = nl;
    const app = document.getElementById("StoreTemplate");
    const candidates = [];
    if (nl?.firstElementChild) candidates.push(nl.firstElementChild);
    if (nl) candidates.push(nl);
    if (app && !nl) {
      const tall = [...app.querySelectorAll("div")].find((d) => parseFloat(d.style.height || "0") > 1200);
      if (tall) candidates.push(tall);
    }
    for (const el of candidates) {
      const fk = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
      let f = fk ? el[fk] : null;
      let depth = 0;
      while (f && depth < 30) {
        let s = f.memoizedState;
        let sc = 0;
        while (s && sc < 14) {
          const ms = s.memoizedState;
          if (ms && typeof ms === "object" && typeof ms.getVirtualItems === "function") {
            return ms;
          }
          s = s.next;
          sc++;
        }
        f = f.return;
        depth++;
      }
    }
    if (nativeTv && nativeTv.options && typeof nativeTv.getVirtualItems === "function" && nl?.isConnected) {
      return nativeTv;
    }
    return null;
  };

  const EMPTY_RANGE = () => [];

  const attachVirtualizerGuard = (tv) => {
    if (!tv) return null;
    if (tv !== nativeTv) {
      releaseNativeVirtualizer(false);
      nativeTv = tv;
    }
    if (typeof tv.setOptions === "function" && !tv.setOptions.__fadedPatched) {
      const origSet = tv.setOptions;
      nativeTvOrigSetOptions = origSet;
      if (typeof tv.options?.rangeExtractor === "function" && tv.options.rangeExtractor !== EMPTY_RANGE) {
        nativeTvOrigRangeExtractor = tv.options.rangeExtractor;
      }
      const patchedSetOptions = function patchedSetOptions(opts) {
        if (opts && typeof opts.rangeExtractor === "function" && opts.rangeExtractor !== EMPTY_RANGE) {
          nativeTvOrigRangeExtractor = opts.rangeExtractor;
        }
        if (nativeTvPaused && opts && typeof opts === "object") {
          return origSet.call(this, { ...opts, enabled: false, rangeExtractor: EMPTY_RANGE });
        }
        return origSet.call(this, opts);
      };
      patchedSetOptions.__fadedPatched = true;
      patchedSetOptions.__fadedOrig = origSet;
      tv.setOptions = patchedSetOptions;
    }
    return tv;
  };

  // Safely pause Steam's hidden native TanStack Virtualizer while Grid mode is active
  // (prevents 369-717 rows / 21k-41k DOM nodes from mounting & flipping at scrollTop=0/667px)
  // and cleanly restore it for List mode, action bridge, fallback, or destroy().
  const setNativeVirtualizerPaused = (paused) => {
    const next = Boolean(paused);
    const tv = attachVirtualizerGuard(findNativeVirtualizer());
    if (!tv) {
      if (!next) nativeTvPaused = false;
      return;
    }
    nativeTvPaused = next;
    try {
      if (next) {
        if (tv.options) {
          if (typeof tv.options.rangeExtractor === "function" && tv.options.rangeExtractor !== EMPTY_RANGE) {
            nativeTvOrigRangeExtractor = tv.options.rangeExtractor;
          }
          tv.options.enabled = false;
          tv.options.rangeExtractor = EMPTY_RANGE;
        }
        if (typeof tv._willUpdate === "function") tv._willUpdate();
        else if (typeof tv.cleanup === "function") tv.cleanup();
        if (typeof tv.notify === "function") tv.notify(false);
      } else {
        if (tv.options) {
          tv.options.enabled = true;
          if (nativeTvOrigRangeExtractor) tv.options.rangeExtractor = nativeTvOrigRangeExtractor;
        }
        try { tv.scrollOffset = getScrollY(); } catch {}
        if (typeof tv._willUpdate === "function") tv._willUpdate();
        if (typeof tv.measure === "function") tv.measure();
        else if (typeof tv.notify === "function") tv.notify(false);
      }
    } catch {}
  };

  const ensureNativeVirtualizerPaused = () => {
    if (stopped || viewMode !== "grid" || actionBusy) return;
    const liveTv = findNativeVirtualizer();
    if (!liveTv) return;
    const alreadyPaused =
      liveTv === nativeTv &&
      nativeTvPaused &&
      liveTv.options?.enabled === false &&
      liveTv.options?.rangeExtractor === EMPTY_RANGE &&
      liveTv.scrollElement === null &&
      Boolean(liveTv.setOptions?.__fadedPatched);
    if (!alreadyPaused) setNativeVirtualizerPaused(true);
  };

  const releaseNativeVirtualizer = (restoreActive = true) => {
    const tv = nativeTv;
    nativeTvPaused = false;
    if (!tv) return;
    try {
      const orig = tv.setOptions?.__fadedOrig || nativeTvOrigSetOptions;
      if (orig) tv.setOptions = orig;
      if (restoreActive) {
        if (tv.options) {
          tv.options.enabled = true;
          if (nativeTvOrigRangeExtractor) tv.options.rangeExtractor = nativeTvOrigRangeExtractor;
        }
        try { tv.scrollOffset = getScrollY(); } catch {}
        if (typeof tv._willUpdate === "function") tv._willUpdate();
        if (typeof tv.measure === "function") tv.measure();
      } else if (typeof tv.cleanup === "function") {
        tv.cleanup();
      }
    } catch {}
    nativeTv = null;
    nativeTvOrigSetOptions = null;
    nativeTvOrigRangeExtractor = null;
  };

  // Harvest currently mounted Steam rows into metadata/tag cache (fast initial paint)
  const harvestDomRows = () => {
    const app = document.getElementById("StoreTemplate");
    if (!app) return;
    for (const row of app.querySelectorAll(SELECTORS.rowCard)) {
      const link = row.querySelector('a[href*="/app/"]');
      if (!link) continue;
      const m = /\/app\/(\d+)/.exec(link.getAttribute("href") || "");
      if (!m) continue;
      const appid = Number(m[1]);
      const tags = [...row.querySelectorAll("button.U3ndjc3qoW8-")]
        .map((b) => (b.textContent || "").trim())
        .filter(Boolean);
      if (tags.length) domTagHarvest.set(appid, tags);
      if (!metaCache.has(appid)) {
        const name = (row.querySelector("a.SxMdVrGe9aY-:not(:empty)")?.textContent || link.textContent || "").trim();
        const img = row.querySelector("img.TaL3HQOZ35g-");
        const rel = (row.querySelector(".nqLMv8j-iBw-")?.textContent || "").trim();
        const rev = (row.querySelector("._0uIJq8Pia8Q-")?.textContent || "").trim();
        const disc = (row.querySelector(".hPiY1A-1izA-")?.textContent || "").trim();
        const orig = (row.querySelector("._9Rf9BwU0xAQ-")?.textContent || "").trim();
        const fin = (row.querySelector(".-HQzBzl6lqI-")?.textContent || "").trim();
        const isEA = Boolean(row.querySelector(".O7UR3Sc3EmM-"));
        const discNum = disc ? Math.abs(parseInt(disc, 10) || 0) : 0;
        const hasPrice = Boolean(fin);
        const isFree = hasPrice && /^(ücretsiz|free)/i.test(fin);
        if (name) {
          metaCache.set(appid, {
            appid,
            name,
            headerUrl: img?.src || `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
            releaseText: rel,
            isComingSoon: false,
            isEarlyAccess: isEA,
            isFree,
            isPrePurchase: false,
            reviewText: rev,
            tags,
            discountPct: discNum,
            finalPriceFormatted: formatPriceClean(fin),
            origPriceFormatted: formatPriceClean(orig),
            hasPrice,
            hasMultiplePurchaseOptions: false,
            _fromDomOnly: true,
          });
        }
      }
    }
  };

  const extractHeaderUrl = (item, appid) => {
    const assets = item.assets;
    if (assets?.header && assets?.asset_url_format) {
      const rel = assets.asset_url_format.replace("${FILENAME}", assets.header);
      if (/^https?:\/\//.test(rel)) return rel;
      return `https://shared.fastly.steamstatic.com/store_item_assets/${rel.replace(/^\/+/, "")}`;
    }
    return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`;
  };

  const normalizeBrowseItem = (item, isFull = true) => {
    const appid = Number(item.appid || item.id);
    if (!appid) return null;
    const rel = item.release || {};
    const isComingSoon = Boolean(item.is_coming_soon || rel.is_coming_soon);
    const rawTagIds = [];
    if (Array.isArray(item.tagids)) {
      for (const id of item.tagids) { const n = Number(id); if (n) rawTagIds.push(n); }
    }
    if (Array.isArray(item.tags)) {
      for (const t of item.tags) {
        const n = typeof t === "number" ? t : Number(t?.tagid || 0);
        if (n && !rawTagIds.includes(n)) rawTagIds.push(n);
      }
    }
    const tags = rawTagIds.map((id) => tagMap.get(id)).filter(Boolean);
    const finalTags = tags.length ? tags : (domTagHarvest.get(appid) || []);
    const isEarlyAccess = Boolean(
      item.is_early_access ||
      rel.is_early_access ||
      item.categories?.feature_ids?.includes(0) ||
      item.categories?.feature_categoryids?.includes(0) ||
      rawTagIds.includes(493)
    );
    const bp = item.best_purchase_option || null;
    const discPct = Number(bp?.discount_pct || 0);
    const rawFinal = bp?.formatted_final_price || "";
    const rawOrig = discPct > 0 ? (bp?.formatted_original_price || "") : "";
    const isFree = Boolean(item.is_free && !isComingSoon && !rawFinal);
    const hasPrice = Boolean(!isFree && rawFinal);
    const isPrePurchase = Boolean(isComingSoon && hasPrice && !isFree && !isEarlyAccess);

    let releaseText = (rel.custom_release_date_message || "").trim();
    if (!releaseText && rel.steam_release_date) releaseText = fmtUnix(rel.steam_release_date);

    let reviewText = "";
    const rv = item.reviews?.summary_filtered;
    if (rv) {
      if (rv.review_score_label) {
        reviewText = rv.review_score_label;
      } else if (rv.review_count === 0) {
        reviewText = L.noReviews;
      }
    }

    return {
      appid,
      name: (item.name || String(appid)).trim(),
      headerUrl: extractHeaderUrl(item, appid),
      releaseText,
      isComingSoon,
      isEarlyAccess,
      isFree,
      isPrePurchase,
      reviewText,
      tags: finalTags,
      discountPct: discPct,
      finalPriceFormatted: formatPriceClean(rawFinal),
      origPriceFormatted: formatPriceClean(rawOrig),
      hasPrice,
      hasMultiplePurchaseOptions: Array.isArray(item.purchase_options) && item.purchase_options.length > 1,
      _fromDomOnly: !isFull,
    };
  };

  // Fetch public unauthenticated store item metadata in batches of 40; returns updated appids.
  const fetchBatch = async (batchIds) => {
    const ids = batchIds.filter((id) => id && !inflightIds.has(id));
    if (!ids.length || stopped) return [];
    ids.forEach((id) => inflightIds.add(id));
    const updated = [];
    try {
      const input = {
        ids: ids.map((appid) => ({ appid })),
        context: getLocalization(),
        data_request: {
          include_assets: true,
          include_release: true,
          include_reviews: true,
          include_tag_count: 10,
          include_basic_info: true,
          include_all_purchase_options: true,
        },
      };
      const url = `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?origin=https://store.steampowered.com&input_json=${encodeURIComponent(JSON.stringify(input))}`;
      const res = await fetch(url, { signal, credentials: "omit" });
      if (!res.ok) return [];
      const json = await res.json();
      const items = json?.response?.store_items;
      if (Array.isArray(items)) {
        for (const it of items) {
          const norm = normalizeBrowseItem(it);
          if (norm) {
            metaCache.set(norm.appid, norm);
            updated.push(norm.appid);
          }
        }
        if (updated.length) saveSessionMetaCache();
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        // Silent degradation: keep DOM-harvested fallback metadata
      }
    } finally {
      ids.forEach((id) => inflightIds.delete(id));
    }
    return updated;
  };

  const patchMountedCards = (appids) => {
    if (!appids || !appids.length || viewMode !== "grid") return;
    for (let i = 0; i < appids.length; i++) {
      const aid = appids[i];
      const card = mountedCardByAppId.get(aid);
      const item = allItemsById.get(aid);
      if (card && item) hydrateCard(card, item);
    }
  };

  const runVisibleMetadataFetch = async (priorityFirst = false) => {
    if (stopped || viewMode !== "grid") return;
    const totalRows = Math.ceil(filteredItems.length / cols);
    if (!totalRows) return;
    const viewTop = getScrollY() - cachedStageTop;
    const firstRow = Math.max(0, Math.floor(viewTop / rowStride) - 2);
    const lastRow = Math.min(totalRows - 1, Math.ceil((viewTop + cachedViewportH) / rowStride) + 3);
    let need = [];
    for (let r = firstRow; r <= lastRow; r++) {
      for (let c = 0; c < cols; c++) {
        const it = filteredItems[r * cols + c];
        if (!it) break;
        const m = metaCache.get(it.appid);
        if ((!m || m._fromDomOnly) && !inflightIds.has(it.appid)) need.push(it.appid);
      }
    }
    if (!need.length) return;
    if (priorityFirst && need.length > 0) {
      const head = need.slice(0, PRIORITY_COUNT);
      need = need.slice(PRIORITY_COUNT);
      const updated = await fetchBatch(head);
      if (stopped) return;
      patchMountedCards(updated);
    }
    for (let i = 0; i < need.length; i += 40) {
      const updated = await fetchBatch(need.slice(i, i + 40));
      if (stopped) return;
      patchMountedCards(updated);
    }
  };

  const scheduleVisibleMetadataFetch = (immediate = false) => {
    clearTimeout(fetchDebounce);
    if (immediate) {
      fetchDebounce = 0;
      runVisibleMetadataFetch(true);
      return;
    }
    fetchDebounce = setTimeout(() => {
      fetchDebounce = 0;
      runVisibleMetadataFetch(false);
    }, 60);
  };

  const ensureAllMetadataForFilter = async () => {
    if (prefetchRunning || stopped) return;
    const missing = allItems
      .map((it) => it.appid)
      .filter((id) => {
        const m = metaCache.get(id);
        return (!m || m._fromDomOnly) && !inflightIds.has(id);
      });
    if (!missing.length) return;
    prefetchRunning = true;
    prefetchTotal = allItems.length;
    let cursor = 0;
    const worker = async () => {
      while (!stopped && cursor < missing.length) {
        const chunk = missing.slice(cursor, cursor + 40);
        cursor += 40;
        await fetchBatch(chunk);
        if (stopped) return;
        if (activeFilter !== "all" || activeCatId !== null) {
          applyFilters(false);
          updateFilterNote();
        }
      }
    };
    await Promise.all([worker(), worker()]);
    prefetchRunning = false;
    updateFilterNote();
    if (!stopped && (activeFilter !== "all" || activeCatId !== null)) {
      applyFilters(false);
    }
  };

  const updateFilterNote = () => {
    if (!elFilterNote) return;
    if (prefetchRunning && activeFilter !== "all") {
      let loaded = 0;
      for (const it of allItems) {
        const m = metaCache.get(it.appid);
        if (m && !m._fromDomOnly) loaded++;
      }
      elFilterNote.textContent = L.loadingMeta(loaded, prefetchTotal || allItems.length);
    } else {
      elFilterNote.textContent = "";
    }
  };

  // Read live real state from Steam's TanStack QueryClient.
  // Returns: "ready" | "ready-empty" | "fallback" | "pending".
  const readLiveState = () => {
    if (!qc) return "pending";
    const queries = qc.getQueryCache().getAll();

    // 1. Localized tag names
    if (!tagMap.size) {
      const qTags = queries.find((q) => String(q.queryKey?.[0]) === "LocalizedTagNames" && q.state?.data);
      const td = qTags?.state?.data;
      if (td) {
        if (Array.isArray(td)) {
          for (const t of td) if (t?.tagid && t?.name) tagMap.set(Number(t.tagid), String(t.name));
        } else if (td instanceof Map) {
          for (const [k, v] of td.entries()) tagMap.set(Number(k), String(v?.name || v));
        } else if (typeof td === "object") {
          for (const [k, v] of Object.entries(td)) {
            if (v && typeof v === "object" && v.name) tagMap.set(Number(k), String(v.name));
            else if (typeof v === "string") tagMap.set(Number(k), v);
          }
        }
      }
    }

    // 2. Real wishlist total count
    const qCnt = queries.find((q) => String(q.queryKey?.[0]) === "wishlistitemcount" && typeof q.state?.data === "number");
    if (qCnt) {
      totalCount = qCnt.state.data;
    } else {
      const navWl = document.querySelector('#StoreTemplate [role="navigation"] a[href*="/wishlist/"]');
      const m = navWl?.textContent?.match(/\d+/);
      if (m) totalCount = Number(m[0]);
    }

    // 3. Real cart count & appid set (never fake if unavailable)
    const qCart = queries.find((q) => String(q.queryKey?.[0]) === "shopping_cart" && q.state?.data);
    const nextCartIds = new Set();
    let nextCartCount = null;
    if (qCart?.state?.data) {
      const cd = qCart.state.data;
      const lines = cd.line_items || cd.items || [];
      if (Array.isArray(lines)) {
        nextCartCount = lines.length;
        for (const li of lines) {
          const aid = Number(li?.appid || li?.item?.appid || li?.package_item_appid || 0);
          if (aid) nextCartIds.add(aid);
          if (Array.isArray(li?.included_appids)) {
            for (const x of li.included_appids) nextCartIds.add(Number(x));
          }
        }
      }
    }
    if (nextCartCount === null) {
      const navCart = document.querySelector('#StoreTemplate [role="navigation"] a[href*="/cart/"]');
      const m = navCart?.textContent?.match(/\d+/);
      if (m) nextCartCount = Number(m[0]);
    }
    cartCount = nextCartCount;
    cartAppIds = nextCartIds;

    // 4. Active sorted/filtered Wishlist items array
    const SORT_SLUG_TO_ENUM = {
      rank: 0,
      name: 1,
      price: 2,
      discount: 3,
      dateadded: 4,
      topselling: 5,
      releasedate: 6,
      reviewscore: 7,
    };
    const inferSortEnum = (label) => {
      const s = (label || "").toLocaleLowerCase(localeCode);
      if (/sıralamanız|your rank|^rank$/.test(s)) return 0;
      if (/^ad$|^name$/.test(s)) return 1;
      if (/fiyat|price/.test(s)) return 2;
      if (/indirim|discount/.test(s)) return 3;
      if (/eklendiği|date added/.test(s)) return 4;
      if (/en çok satan|top selling/.test(s)) return 5;
      if (/yayınlanma|release/.test(s)) return 6;
      if (/inceleme|review/.test(s)) return 7;
      return null;
    };
    const readNativeDiState = () => {
      const ctrl = document.querySelector(`#StoreTemplate ${SELECTORS.controls}`);
      if (!ctrl) return null;
      const fk = Object.keys(ctrl).find((k) => k.startsWith("__reactFiber$"));
      let f = fk ? ctrl[fk] : null;
      for (let d = 0; d < 14 && f; d++) {
        const p = f.memoizedProps;
        if (p && "setFilters" in p && "setSort" in p) {
          return { sort: p.sort, filters: p.filters };
        }
        f = f.return;
      }
      return null;
    };
    const normalizeNativeFilters = (f) => {
      if (!f || typeof f !== "object") return {};
      const out = {};
      if (f.strPlatform && f.strPlatform !== "all") out.strPlatform = f.strPlatform;
      if (f.strMinDiscount) out.strMinDiscount = f.strMinDiscount;
      if (f.nMaxPriceStop != null && f.nMaxPriceStop !== "none") out.nMaxPriceStop = f.nMaxPriceStop;
      for (const k of ["rgTypeFilters", "rgDeckFilters", "rgTagFilters", "rgCategoryFilters", "rgWishlistNotificationGames"]) {
        if (Array.isArray(f[k]) && f[k].length) out[k] = [...f[k]].sort();
      }
      for (const k of ["bExcludeEarlyAccess", "bExcludePrerelease", "bExcludeVR", "bOnlyItemsWithDemos"]) {
        if (f[k]) out[k] = true;
      }
      return out;
    };
    // Also remove dead isSameFilterObj helper — keep normalizeNativeFilters tidy
    const getQueryArr = (q) => {
      const d = q?.state?.data;
      return Array.isArray(d) ? d : (Array.isArray(d?.items) ? d.items : (Array.isArray(d?.rgItems) ? d.rgItems : []));
    };
    const getEntryAppId = (e) => (typeof e === "number" ? e : Number(e?.appid || e?.id || 0));

    let firstNativeAppId = 0;
    const firstNativeRow = document.querySelector(`#StoreTemplate [data-index="0"] a[href*="/app/"]`)
      || document.querySelector(`#StoreTemplate ${SELECTORS.rowCard} a[href*="/app/"]`);
    if (firstNativeRow) {
      const mm = /\/app\/(\d+)/.exec(firstNativeRow.getAttribute("href") || "");
      if (mm) firstNativeAppId = Number(mm[1]);
    }
    const diState = readNativeDiState();
    const urlSortSlug = (() => {
      try { return new URLSearchParams(location.search).get("sort") || ""; } catch { return ""; }
    })();
    const activeSortSlug = (urlSortSlug && urlSortSlug in SORT_SLUG_TO_ENUM)
      ? urlSortSlug
      : (diState?.sort || "");
    const sortEnum = (activeSortSlug && activeSortSlug in SORT_SLUG_TO_ENUM)
      ? SORT_SLUG_TO_ENUM[activeSortSlug]
      : inferSortEnum(sortLabel);
    const hasNativeFilter = Boolean(diState?.filters && Object.keys(normalizeNativeFilters(diState.filters)).length > 0);

    const allWlQs = queries.filter((q) => String(q.queryKey?.[0]) === "WishlistSortedFiltered");
    const wlQs = allWlQs.filter((q) => q.state?.data && getQueryArr(q).length > 0);
    const pickNewest = (list) => [...list].sort((a, b) => {
      const ob = (b.observers?.length || 0) - (a.observers?.length || 0);
      if (ob !== 0) return ob;
      return (b.state.dataUpdatedAt || 0) - (a.state.dataUpdatedAt || 0);
    })[0] || null;

    // Steam keeps the rank query (enum 0) observed alongside the active query,
    // and drops stale sort/filter combinations to observers === 0.
    // So matching (observers > 0 && queryKey[2] === sortEnum) uniquely identifies
    // the exact live sorted+filtered list even though UI filter keys differ from API keys.
    const observedSuccess = allWlQs.filter((q) =>
      (q.observers?.length || 0) > 0 && q.state?.status === "success"
    );
    let chosenQ = null;
    if (sortEnum !== null) {
      chosenQ = pickNewest(observedSuccess.filter((q) => Number(q.queryKey?.[2]) === sortEnum));
    }
    if (!chosenQ && !hasNativeFilter && firstNativeAppId) {
      chosenQ = pickNewest(wlQs.filter((q) => getEntryAppId(getQueryArr(q)[0]) === firstNativeAppId));
    }
    if (!chosenQ && sortEnum !== null) {
      chosenQ = pickNewest(wlQs.filter((q) => Number(q.queryKey?.[2]) === sortEnum));
    }
    if (!chosenQ && observedSuccess.length) {
      chosenQ = pickNewest(observedSuccess);
    }
    if (!chosenQ && !hasNativeFilter && wlQs.length) {
      chosenQ = pickNewest(wlQs);
    }
    const chosenHasApiFilter = Boolean(
      chosenQ?.queryKey?.[3] &&
      typeof chosenQ.queryKey[3] === "object" &&
      Object.keys(chosenQ.queryKey[3]).length > 0
    );
    nativeFilteredActive = Boolean(hasNativeFilter || chosenHasApiFilter);

    const rawArr = chosenQ ? getQueryArr(chosenQ) : [];
    const parsed = [];
    for (let i = 0; i < rawArr.length; i++) {
      const entry = rawArr[i];
      if (typeof entry === "number") {
        parsed.push({ appid: entry, rank: rawArr.length - i, added: 0, steamIndex: i, categoryIds: [] });
      } else if (entry && typeof entry === "object") {
        const appid = Number(entry.appid || entry.id || 0);
        if (!appid) continue;
        const prio = Number(entry.priority || 0);
        parsed.push({
          appid,
          rank: prio > 0 ? prio : (rawArr.length - i),
          added: Number(entry.added || entry.date_added || 0),
          steamIndex: i,
          categoryIds: Array.isArray(entry.category_ids) ? entry.category_ids.map(Number).filter(Boolean) : [],
        });
      }
    }
    if (parsed.length || nativeFilteredActive || !allItems.length) {
      allItems = parsed;
      allItemsById.clear();
      for (let i = 0; i < allItems.length; i++) allItemsById.set(allItems[i].appid, allItems[i]);
      if (!totalCount && !nativeFilteredActive) totalCount = allItems.length;
    }

    // 5. Real user wishlist categories (hide pill if empty)
    const qCat = queries.find((q) => String(q.queryKey?.[0]) === "wishlistcategories" && q.state?.data);
    const nextCats = [];
    const cd = qCat?.state?.data;
    if (Array.isArray(cd)) {
      for (const c of cd) {
        if (!c || (!c.name && !c.strName)) continue;
        const set = new Set((c.apps || c.appids || []).map(Number).filter(Boolean));
        nextCats.push({ id: String(c.id ?? c.categoryid ?? c.name), name: String(c.name || c.strName), appSet: set });
      }
    } else if (cd && typeof cd === "object") {
      const arr = cd.categories || cd.rgCategories;
      if (Array.isArray(arr)) {
        for (const c of arr) {
          if (!c || (!c.name && !c.strName)) continue;
          const set = new Set((c.apps || c.appids || []).map(Number).filter(Boolean));
          nextCats.push({ id: String(c.id ?? c.categoryid ?? c.name), name: String(c.name || c.strName), appSet: set });
        }
      }
    }
    categories = nextCats;

    // 6. Harvest already-cached StoreItem queries as lightweight placeholders
    // (default_info lacks tags/release/purchase options, so mark _fromDomOnly: true
    //  to ensure fetchBatch() loads the full metadata for visible & filtered cards.)
    for (const q of queries) {
      const k0 = String(q.queryKey?.[0]);
      if (/^StoreItem/i.test(k0) && q.state?.data && typeof q.state.data === "object") {
        const d = q.state.data;
        if (d.appid && d.name && !metaCache.has(Number(d.appid))) {
          const isComplete = Boolean(d.tags?.length && (d.best_purchase_option || d.release));
          const norm = normalizeBrowseItem(d, isComplete);
          if (norm) metaCache.set(norm.appid, norm);
        }
      }
    }

    if (allItems.length > 0) return "ready";

    // Fast exit on private / failed wishlist queries (never stall for 3.5s)
    const anyWlError = queries.some((q) => /^wishlist/i.test(String(q.queryKey?.[0])) && q.state?.status === "error");
    if (anyWlError) return "fallback";

    // Fast handling for genuinely empty wishlists (0 items settled)
    const wlSettledEmpty = allWlQs.some((q) =>
      q.state?.status === "success" && q.state?.fetchStatus !== "fetching" && getQueryArr(q).length === 0
    ) && !(totalCount > 0);
    const cntSettledZero = Boolean(
      qCnt && qCnt.state?.status === "success" && qCnt.state?.fetchStatus !== "fetching" && qCnt.state?.data === 0
    );
    if (wlSettledEmpty || cntSettledZero) {
      const hasNativeWlChrome = Boolean(
        document.querySelector(`#StoreTemplate ${SELECTORS.header}`) ||
        document.querySelector(`#StoreTemplate ${SELECTORS.controls}`)
      );
      if (hasNativeWlChrome) {
        totalCount = 0;
        allItems = [];
        return "ready-empty";
      }
      return "fallback";
    }

    // Fast fallback when Steam finished hydrating a non-wishlist / private page with no wishlist queries
    if (
      isHydrationSettled(performance.now()) &&
      allWlQs.length === 0 &&
      !qCnt &&
      document.readyState === "complete" &&
      performance.now() - bootStartMs > 900 &&
      !document.querySelector(`#StoreTemplate ${SELECTORS.headerOuter}`) &&
      !document.querySelector(`#StoreTemplate ${SELECTORS.rowCard}`) &&
      queries.every((q) => q.state?.fetchStatus !== "fetching")
    ) {
      return "fallback";
    }

    return "pending";
  };

  // Whole-word max 2-line tag packer (no mid-word cuts ever; calm +N overflow pill)
  const estimatePillWidth = (text) => {
    let px = 0;
    for (const ch of text) {
      if ("ilIı.,:;!'| ".includes(ch)) px += 3.6;
      else if ("mwMWĞŞÖÜ".includes(ch)) px += 8.4;
      else if (ch >= "A" && ch <= "Z") px += 7.2;
      else px += 6.3;
    }
    return Math.ceil(px) + 18;
  };

  const packTagsForTwoLines = (tags, availWidth) => {
    if (!tags || !tags.length || availWidth <= 60) return { visible: [], more: 0 };
    const GAP = 6;
    const rows = [[], []];
    const rowUsed = [0, 0];
    let rowIdx = 0;
    let fitted = 0;

    for (let i = 0; i < tags.length; i++) {
      const t = tags[i];
      const w = estimatePillWidth(t);
      const sep = rowUsed[rowIdx] > 0 ? GAP : 0;
      if (rowUsed[rowIdx] + sep + w <= availWidth) {
        rows[rowIdx].push(t);
        rowUsed[rowIdx] += sep + w;
        fitted++;
      } else if (rowIdx === 0) {
        rowIdx = 1;
        if (w <= availWidth) {
          rows[1].push(t);
          rowUsed[1] = w;
          fitted++;
        } else {
          break;
        }
      } else {
        break;
      }
    }

    const remaining = tags.length - fitted;
    if (remaining > 0) {
      const moreW = estimatePillWidth(`+${remaining}`);
      while (rows[1].length > 0) {
        const sep = rowUsed[1] > 0 ? GAP : 0;
        if (rowUsed[1] + sep + moreW <= availWidth) break;
        const popped = rows[1].pop();
        rowUsed[1] = Math.max(0, rowUsed[1] - estimatePillWidth(popped) - (rows[1].length > 0 ? GAP : 0));
        fitted--;
      }
      return { visible: [...rows[0], ...rows[1]], more: tags.length - fitted };
    }
    return { visible: [...rows[0], ...rows[1]], more: 0 };
  };

  // Dual scroll container helpers: Steam's SSR #StoreTemplate uses height:100vh; overflow-y:auto
  const getScrollContainer = () => {
    const st = document.getElementById("StoreTemplate");
    if (st && st.scrollHeight > st.clientHeight + 2) return st;
    return null;
  };
  const getScrollY = () => {
    const sc = scrollEl && scrollEl.isConnected ? scrollEl : (scrollEl = getScrollContainer());
    return sc ? sc.scrollTop : window.scrollY;
  };
  const scrollPageTo = (y) => {
    const sc = scrollEl && scrollEl.isConnected ? scrollEl : (scrollEl = getScrollContainer());
    if (sc) sc.scrollTop = y;
    else window.scrollTo({ top: y, behavior: "instant" });
  };
  const refreshStageMetrics = () => {
    if (!elGridStage) return;
    scrollEl = getScrollContainer();
    if (scrollEl) {
      cachedStageTop = elGridStage.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop;
      cachedViewportH = scrollEl.clientHeight || window.innerHeight || 950;
    } else {
      cachedStageTop = elGridStage.getBoundingClientRect().top + window.scrollY;
      cachedViewportH = window.innerHeight || 950;
    }
  };

  // Layout geometry calculation (strictly locked row height for zero scroll jitter)
  const recomputeLayout = () => {
    if (!shell || !elGridStage) return;
    const w = shell.clientWidth || 1200;
    if (w >= 1420) { cols = 4; gap = 20; }
    else if (w >= 1020) { cols = 3; gap = 18; }
    else if (w >= 640) { cols = 2; gap = 16; }
    else { cols = 1; gap = 14; }

    cardW = Math.floor((w - gap * (cols - 1)) / cols);
    const coverH = Math.round((cardW * 215) / 460);
    cardH = coverH + 227; // body (169px) + footer (58px)
    rowStride = cardH + gap;

    const nextCols = String(cols);
    const nextGap = `${gap}px`;
    const nextCardH = `${cardH}px`;
    if (lastStageCols !== nextCols) { elGridStage.style.setProperty("--wl-cols", nextCols); lastStageCols = nextCols; }
    if (lastStageGap !== nextGap) { elGridStage.style.setProperty("--wl-gap", nextGap); lastStageGap = nextGap; }
    if (lastStageCardH !== nextCardH) { elGridStage.style.setProperty("--wl-card-h", nextCardH); lastStageCardH = nextCardH; }

    const totalRows = Math.ceil(filteredItems.length / cols);
    const nextHeight = totalRows ? `${totalRows * rowStride - gap}px` : "0px";
    if (lastStageHeight !== nextHeight) { elGridStage.style.height = nextHeight; lastStageHeight = nextHeight; }
    refreshStageMetrics();
  };

  // Reusable card shell (zero .faded-wl-ambient blur, zero per-card event listeners, cloned SVGs)
  const buildCardShell = () => {
    const card = document.createElement("article");
    card.className = "faded-wl-card";

    const cover = document.createElement("a");
    cover.className = "faded-wl-cover";
    const coverImg = document.createElement("img");
    coverImg.loading = "lazy";
    coverImg.decoding = "async";
    const rankBadge = document.createElement("span");
    rankBadge.className = "faded-wl-badge-rank";
    const flagBadge = document.createElement("span");
    flagBadge.className = "faded-wl-badge-flag";
    flagBadge.style.display = "none";
    cover.append(coverImg, rankBadge, flagBadge);

    const body = document.createElement("div");
    body.className = "faded-wl-body";

    const title = document.createElement("a");
    title.className = "faded-wl-card-title";
    const dates = document.createElement("div");
    dates.className = "faded-wl-dates";

    const metaRow = document.createElement("div");
    metaRow.className = "faded-wl-meta";
    const status = document.createElement("span");
    status.className = "faded-wl-status";

    const quick = document.createElement("div");
    quick.className = "faded-wl-quick-acts";
    const catBtn = document.createElement("button");
    catBtn.type = "button";
    catBtn.className = "faded-wl-mini-btn";
    catBtn.dataset.act = "category";
    catBtn.title = L.addCategory;
    catBtn.setAttribute("aria-label", L.addCategory);
    catBtn.append(SVG_PLUS.cloneNode(true));

    const remBtn = document.createElement("button");
    remBtn.type = "button";
    remBtn.className = "faded-wl-mini-btn is-remove";
    remBtn.dataset.act = "remove";
    remBtn.title = L.remove;
    remBtn.setAttribute("aria-label", L.remove);
    remBtn.append(SVG_CLOSE.cloneNode(true));
    quick.append(catBtn, remBtn);
    metaRow.append(status, quick);

    const tagsEl = document.createElement("div");
    tagsEl.className = "faded-wl-tags";
    body.append(title, dates, metaRow, tagsEl);

    const footer = document.createElement("div");
    footer.className = "faded-wl-footer";
    const priceGroup = document.createElement("div");
    priceGroup.className = "faded-wl-price-group";
    const priceFinal = document.createElement("span");
    priceFinal.className = "faded-wl-price-final";
    const priceOrig = document.createElement("span");
    priceOrig.className = "faded-wl-price-orig";
    const priceNone = document.createElement("span");
    priceNone.className = "faded-wl-price-none";
    priceNone.textContent = L.noPrice;
    priceGroup.append(priceFinal, priceOrig, priceNone);

    const ctaLink = document.createElement("a");
    ctaLink.className = "faded-wl-cta";
    const ctaBtn = document.createElement("button");
    ctaBtn.type = "button";
    ctaBtn.className = "faded-wl-cta is-buy";
    ctaBtn.dataset.act = "add_to_cart";
    ctaBtn.textContent = L.addToCart;
    footer.append(priceGroup, ctaLink, ctaBtn);

    card.append(cover, body, footer);
    card._wl = { cover, coverImg, rankBadge, flagBadge, title, dates, status, tagsEl, priceFinal, priceOrig, priceNone, ctaLink, ctaBtn };
    card._wlSrc = "";
    card._wlTagSig = "";
    return card;
  };

  // In-place card hydrator used for both initial mount, recycling, and metadata batch updates
  const hydrateCard = (card, item) => {
    const w = card._wl;
    const meta = metaCache.get(item.appid);
    const href = `https://store.steampowered.com/app/${item.appid}/`;
    const headerUrl = meta?.headerUrl || `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.appid}/header.jpg`;
    const name = meta?.name || `#${item.appid}`;
    const inCart = cartAppIds.has(item.appid);

    card.dataset.appid = String(item.appid);
    card.dataset.steamIdx = String(item.steamIndex);
    card.classList.remove("is-busy");

    w.cover.href = href;
    if (card._wlSrc !== headerUrl) {
      w.coverImg.src = headerUrl;
      card._wlSrc = headerUrl;
    }
    w.coverImg.alt = name;
    w.rankBadge.textContent = String(item.rank);

    if (meta?.discountPct > 0) {
      w.flagBadge.className = "faded-wl-badge-flag is-discount";
      w.flagBadge.textContent = `-${meta.discountPct}%`;
      w.flagBadge.style.display = "";
    } else if (meta?.isPrePurchase) {
      w.flagBadge.className = "faded-wl-badge-flag is-preorder";
      w.flagBadge.textContent = L.badgePreorder;
      w.flagBadge.style.display = "";
    } else if (meta?.isEarlyAccess) {
      w.flagBadge.className = "faded-wl-badge-flag is-ea";
      w.flagBadge.textContent = L.badgeEA;
      w.flagBadge.style.display = "";
    } else {
      w.flagBadge.style.display = "none";
    }

    w.title.href = href;
    w.title.title = name;
    w.title.textContent = name;

    const dateParts = [];
    if (meta?.releaseText) dateParts.push(meta.releaseText);
    if (item.added) dateParts.push(`${L.addedPrefix} ${fmtUnix(item.added)}`);
    w.dates.textContent = dateParts.join("  ·  ") || "\u00A0";

    if (meta?.reviewText && !meta.isPrePurchase) w.status.textContent = meta.reviewText;
    else if (meta?.isPrePurchase) w.status.textContent = L.preorderOpen;
    else if (meta?.isComingSoon) w.status.textContent = L.unreleased;
    else w.status.textContent = L.noReviews;

    const tagList = meta?.tags || [];
    const tagSig = `${cardW}|${tagList.join("\x1f")}`;
    if (card._wlTagSig !== tagSig) {
      card._wlTagSig = tagSig;
      w.tagsEl.textContent = "";
      const packed = packTagsForTwoLines(tagList, Math.max(120, cardW - 36));
      for (let i = 0; i < packed.visible.length; i++) {
        const tName = packed.visible[i];
        const tb = document.createElement("button");
        tb.type = "button";
        tb.className = "faded-wl-tag";
        tb.dataset.tag = tName;
        tb.textContent = tName;
        w.tagsEl.append(tb);
      }
      if (packed.more > 0) {
        const more = document.createElement("span");
        more.className = "faded-wl-tag is-more";
        more.textContent = `+${packed.more}`;
        w.tagsEl.append(more);
      }
    }

    if (meta?.isFree) {
      w.priceFinal.textContent = L.free;
      w.priceFinal.style.display = "";
      w.priceOrig.style.display = "none";
      w.priceNone.style.display = "none";
      w.ctaBtn.style.display = "none";
      w.ctaLink.className = "faded-wl-cta is-store";
      w.ctaLink.href = href;
      w.ctaLink.textContent = L.store;
      w.ctaLink.style.display = "";
    } else if (meta?.hasPrice) {
      w.priceFinal.textContent = meta.finalPriceFormatted;
      w.priceFinal.style.display = "";
      if (meta.discountPct > 0 && meta.origPriceFormatted) {
        w.priceOrig.textContent = meta.origPriceFormatted;
        w.priceOrig.style.display = "";
      } else {
        w.priceOrig.style.display = "none";
      }
      w.priceNone.style.display = "none";
      if (inCart) {
        w.ctaBtn.style.display = "none";
        w.ctaLink.className = "faded-wl-cta is-incart";
        w.ctaLink.href = "https://store.steampowered.com/cart/";
        w.ctaLink.textContent = L.inCart;
        w.ctaLink.style.display = "";
      } else if (meta.hasMultiplePurchaseOptions) {
        w.ctaBtn.style.display = "none";
        w.ctaLink.className = "faded-wl-cta is-buy";
        w.ctaLink.href = href;
        w.ctaLink.textContent = L.addToCart;
        w.ctaLink.style.display = "";
      } else {
        w.ctaLink.style.display = "none";
        w.ctaBtn.style.display = "";
      }
    } else {
      w.priceFinal.style.display = "none";
      w.priceOrig.style.display = "none";
      w.priceNone.style.display = "";
      w.ctaBtn.style.display = "none";
      w.ctaLink.className = "faded-wl-cta is-store";
      w.ctaLink.href = href;
      w.ctaLink.textContent = L.store;
      w.ctaLink.style.display = "";
    }
  };

  const acquireRow = () => {
    const r = rowPool.pop();
    if (r) return r;
    const el = document.createElement("div");
    el.className = "faded-wl-vrow";
    return el;
  };
  const acquireCard = () => cardPool.pop() || buildCardShell();
  const releaseRow = (rowEl) => {
    while (rowEl.firstChild) {
      const c = rowEl.firstChild;
      rowEl.removeChild(c);
      const aid = Number(c.dataset.appid);
      if (aid && mountedCardByAppId.get(aid) === c) mountedCardByAppId.delete(aid);
      c.classList.remove("is-busy");
      if (cardPool.length < 36) cardPool.push(c);
    }
    rowEl.remove();
    if (rowPool.length < 10) rowPool.push(rowEl);
  };

  // Virtualized row reconciler with DOM pooling (zero forced reflow on scroll)
  const renderVisibleRows = (forceRebuild = false) => {
    if (!elGridStage || viewMode !== "grid") return;
    const total = filteredItems.length;
    if (!total) {
      for (const node of mountedRows.values()) releaseRow(node);
      mountedRows.clear();
      elEmpty.style.display = "block";
      elEmpty.textContent = allItems.length ? L.emptyFiltered : (prefetchRunning ? L.loading : L.emptyList);
      return;
    }
    elEmpty.style.display = "none";

    const totalRows = Math.ceil(total / cols);
    const viewTop = getScrollY() - cachedStageTop;
    const startRow = Math.max(0, Math.floor(viewTop / rowStride) - 1);
    const endRow = Math.min(totalRows - 1, Math.ceil((viewTop + cachedViewportH) / rowStride) + 1);

    if (forceRebuild) {
      for (const node of mountedRows.values()) releaseRow(node);
      mountedRows.clear();
    } else {
      for (const [rIdx, node] of mountedRows.entries()) {
        if (rIdx < startRow || rIdx > endRow) {
          releaseRow(node);
          mountedRows.delete(rIdx);
        }
      }
    }

    const frag = document.createDocumentFragment();
    for (let r = startRow; r <= endRow; r++) {
      if (mountedRows.has(r)) continue;
      const rowEl = acquireRow();
      rowEl.dataset.wlRow = String(r);
      rowEl.style.transform = `translate3d(0, ${r * rowStride}px, 0)`;
      for (let c = 0; c < cols; c++) {
        const it = filteredItems[r * cols + c];
        if (!it) break;
        const card = acquireCard();
        hydrateCard(card, it);
        mountedCardByAppId.set(it.appid, card);
        rowEl.append(card);
      }
      mountedRows.set(r, rowEl);
      frag.append(rowEl);
    }
    if (frag.childNodes.length) elGridStage.append(frag);
    if (!didInitialPriorityFetch && viewMode === "grid") {
      didInitialPriorityFetch = true;
      scheduleVisibleMetadataFetch(true);
    } else {
      scheduleVisibleMetadataFetch(false);
    }
  };

  // Apply active filter pill + category filter + local search text match
  const applyFilters = (resetScroll = false) => {
    const cat = activeCatId ? categories.find((c) => c.id === activeCatId) : null;
    const q = searchText.trim().toLocaleLowerCase(localeCode);

    filteredItems = allItems.filter((item) => {
      if (cat && !(cat.appSet.has(item.appid) || (item.categoryIds && item.categoryIds.includes(Number(cat.id))))) return false;
      const meta = metaCache.get(item.appid);
      if (activeFilter !== "all") {
        if (!meta) return false;
        if (activeFilter === "sale" && !(meta.discountPct > 0)) return false;
        if (activeFilter === "ea" && !meta.isEarlyAccess) return false;
        if (activeFilter === "preorder" && !meta.isPrePurchase) return false;
        if (activeFilter === "released" && meta.isComingSoon) return false;
      }
      if (q) {
        const hay = `${meta?.name || ""} ${(meta?.tags || []).join(" ")}`.toLocaleLowerCase(localeCode);
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    updateHeaderAndStats();
    recomputeLayout();
    renderVisibleRows(true);
    if (resetScroll && getScrollY() > cachedStageTop) {
      scrollPageTo(Math.max(0, cachedStageTop - 96));
    }
  };

  const updateHeaderAndStats = () => {
    const isFiltered = activeFilter !== "all" || activeCatId !== null || Boolean(searchText.trim()) || nativeFilteredActive;
    const shownCount = isFiltered ? filteredItems.length : (totalCount || allItems.length);
    if (elCount) elCount.textContent = `(${totalCount || allItems.length})`;
    if (elTotalStat) {
      elTotalStat.textContent = isFiltered
        ? `${shownCount} / ${totalCount || allItems.length}`
        : L.gamesUnit(totalCount || allItems.length);
    }
    if (elCartStat && elCartVal) {
      if (cartCount !== null && Number.isFinite(cartCount)) {
        elCartStat.style.display = "flex";
        elCartVal.textContent = L.cartUnit(cartCount);
      } else {
        elCartStat.style.display = "none";
      }
    }
    if (elCatPill) {
      elCatPill.style.display = categories.length ? "inline-flex" : "none";
      const cat = activeCatId ? categories.find((c) => c.id === activeCatId) : null;
      elCatPill.textContent = cat ? cat.name : L.filterCats;
      elCatPill.classList.toggle("is-active", Boolean(activeCatId));
    }
    for (const [key, btn] of filterButtons.entries()) {
      btn.classList.toggle("is-active", activeFilter === key && !activeCatId);
    }
    if (elSortLabel) {
      elSortLabel.textContent = sortLabel || "—";
    }
  };

  // Sync search string to Steam's native input so Liste mode stays aligned too
  const syncSearchToNative = (val) => {
    if (val === lastNativeSyncQuery) return;
    lastNativeSyncQuery = val;
    const inp = [...document.querySelectorAll("#StoreTemplate input")].find((i) =>
      i.matches("input.QoJP0e0vzFA-") || (i.type === "text" && i.closest(SELECTORS.controls))
    );
    if (!inp) return;
    try {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (setter) setter.call(inp, val);
      else inp.value = val;
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    } catch {}
  };

  const setSearchValue = (val, immediate = false) => {
    searchText = val;
    if (elSearch && elSearch.value !== val) elSearch.value = val;
    elSearchWrap?.classList.toggle("has-value", Boolean(val.trim()));
    clearTimeout(searchTimer);
    if (immediate) {
      applyFilters(true);
      syncSearchToNative(val);
    } else {
      searchTimer = setTimeout(() => {
        applyFilters(true);
        syncSearchToNative(val);
      }, 180);
    }
  };

  // Popover helper: anchor Steam's native Options / Sort / Category popover beneath our button.
  // Steam renders Options & Sort popovers pre-mounted with popover="manual", so opening toggles
  // :popover-open instead of inserting a new DOM node, and closing requires invoking Steam's
  // React onCancel (plus hidePopover fallback) so React state stays synced.
  const isPopoverOpen = (el) => {
    if (!el || !el.isConnected) return false;
    try { if (el.matches(":popover-open")) return true; } catch {}
    return el.classList.contains(":popover-open");
  };

  const invokePopoverClose = (popoverEl) => {
    if (!popoverEl) return;
    let calledCancel = false;
    try {
      const fk = Object.keys(popoverEl).find((k) => k.startsWith("__reactFiber$"));
      let f = fk ? popoverEl[fk] : null;
      for (let d = 0; d < 8 && f; d++) {
        if (typeof f.memoizedProps?.onCancel === "function") {
          f.memoizedProps.onCancel();
          calledCancel = true;
          break;
        }
        f = f.return;
      }
    } catch {}
    if (!calledCancel || isPopoverOpen(popoverEl)) {
      try {
        popoverEl.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      } catch {}
    }
    if (isPopoverOpen(popoverEl)) {
      try { popoverEl.hidePopover(); } catch {}
    }
  };

  const closeActivePopover = (opts = {}) => {
    const { skipNativeClose = false } = opts;
    if (activePopoverCleanup) {
      const fn = activePopoverCleanup;
      activePopoverCleanup = null;
      fn(skipNativeClose);
    }
  };

  const closeCatMenu = () => {
    catMenuEl?.remove();
    catMenuEl = null;
  };

  const pinPopoverUnder = (popoverEl, anchorEl, onClose, opts = {}) => {
    const isRealAnchorEl = anchorEl instanceof Element;
    const minWidthFromAnchor = Boolean(opts.minWidthFromAnchor);
    closeActivePopover();
    activePopoverAnchor = isRealAnchorEl ? anchorEl : null;

    popoverEl.classList.add("faded-wl-popover-pinned");
    const place = () => {
      if (!popoverEl.isConnected) return;
      const r = anchorEl.getBoundingClientRect();
      const dockEl = isRealAnchorEl ? anchorEl.closest(".faded-wl-dock") : null;
      const bottomEdge = dockEl ? Math.max(r.bottom, dockEl.getBoundingClientRect().bottom) : r.bottom;
      if (minWidthFromAnchor && r.width > 0) {
        popoverEl.style.minWidth = `${Math.max(200, Math.round(r.width))}px`;
      }
      const pw = popoverEl.offsetWidth || (minWidthFromAnchor ? Math.max(200, Math.round(r.width)) : 320);
      const ph = popoverEl.offsetHeight || 240;
      const margin = 12;
      const left = Math.max(margin, Math.min(window.innerWidth - pw - margin, r.right - pw));
      const maxTop = Math.max(bottomEdge + 8, window.innerHeight - Math.min(ph, Math.round(window.innerHeight * 0.72)) - margin);
      const top = Math.max(margin, Math.min(maxTop, bottomEdge + 8));
      const availH = Math.max(160, window.innerHeight - top - margin);
      popoverEl.style.setProperty("left", `${Math.round(left)}px`, "important");
      popoverEl.style.setProperty("top", `${Math.round(top)}px`, "important");
      popoverEl.style.setProperty("right", "auto", "important");
      popoverEl.style.setProperty("bottom", "auto", "important");
      popoverEl.style.setProperty("margin", "0", "important");
      popoverEl.style.setProperty("max-height", `${Math.min(540, availH)}px`, "important");
    };
    place();
    requestAnimationFrame(place);

    let cleaning = false;
    const handleNativeClosed = () => {
      if (cleaning) return;
      lastPopoverClosedAnchor = activePopoverAnchor;
      lastPopoverClosedAt = performance.now();
      closeActivePopover({ skipNativeClose: true });
    };

    const watch = new MutationObserver(() => {
      if (!popoverEl.isConnected) handleNativeClosed();
    });
    if (popoverEl.parentElement) {
      watch.observe(popoverEl.parentElement, { childList: true, subtree: false });
    }
    watch.observe(document.body, { childList: true, subtree: false });

    const onToggle = (e) => {
      if (e.newState === "closed" || !isPopoverOpen(popoverEl)) {
        handleNativeClosed();
      } else {
        // Re-measure once :popover-open lays out its actual box size
        place();
      }
    };
    popoverEl.addEventListener("toggle", onToggle);

    const onEsc = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeActivePopover();
        if (isRealAnchorEl) {
          try { anchorEl.focus({ preventScroll: true }); } catch {}
        }
      }
    };
    const onPointerDown = (e) => {
      const t = e.target;
      if (popoverEl.contains(t)) return;
      if (isRealAnchorEl && anchorEl.contains(t)) return;
      closeActivePopover();
    };
    const onScrollOrResize = () => {
      if (isPopoverOpen(popoverEl)) place();
    };
    const onFilterMutate = () => {
      scheduleSync();
    };

    document.addEventListener("keydown", onEsc, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    const stEl = document.getElementById("StoreTemplate");
    stEl?.addEventListener("scroll", onScrollOrResize, { passive: true });
    popoverEl.addEventListener("change", onFilterMutate, true);
    popoverEl.addEventListener("input", onFilterMutate, true);

    activePopoverCleanup = (skipNativeClose = false) => {
      cleaning = true;
      watch.disconnect();
      popoverEl.removeEventListener("toggle", onToggle);
      document.removeEventListener("keydown", onEsc, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize);
      stEl?.removeEventListener("scroll", onScrollOrResize);
      popoverEl.removeEventListener("change", onFilterMutate, true);
      popoverEl.removeEventListener("input", onFilterMutate, true);
      activePopoverAnchor = null;
      if (!skipNativeClose) {
        invokePopoverClose(popoverEl);
      }
      popoverEl.classList.remove("faded-wl-popover-pinned");
      popoverEl.style.removeProperty("left");
      popoverEl.style.removeProperty("top");
      popoverEl.style.removeProperty("right");
      popoverEl.style.removeProperty("bottom");
      popoverEl.style.removeProperty("margin");
      popoverEl.style.removeProperty("max-height");
      if (minWidthFromAnchor) popoverEl.style.removeProperty("min-width");
      if (onClose) onClose();
    };
  };

  const waitForOpenedPopover = (nativeBtn, beforeSet, timeoutMs = 600) => new Promise((resolve) => {
    const start = performance.now();
    const siblingPop = nativeBtn?.nextElementSibling?.matches?.(SELECTORS.popover)
      ? nativeBtn.nextElementSibling
      : null;
    let done = false;
    const finish = (el) => {
      if (done) return;
      done = true;
      siblingPop?.removeEventListener("beforetoggle", onToggleOpen);
      siblingPop?.removeEventListener("toggle", onToggleOpen);
      resolve(el);
    };
    const onToggleOpen = (e) => {
      if (e.newState === "open" || isPopoverOpen(siblingPop)) finish(siblingPop);
    };
    if (siblingPop) {
      if (isPopoverOpen(siblingPop)) return finish(siblingPop);
      siblingPop.addEventListener("beforetoggle", onToggleOpen);
      siblingPop.addEventListener("toggle", onToggleOpen);
    }
    const poll = () => {
      if (done) return;
      if (siblingPop && isPopoverOpen(siblingPop)) return finish(siblingPop);
      const pops = [...document.querySelectorAll(SELECTORS.popover)];
      const opened = pops.find((p) => isPopoverOpen(p) && (!beforeSet || !beforeSet.has(p) || p === siblingPop));
      if (opened) return finish(opened);
      const fresh = beforeSet ? pops.find((p) => !beforeSet.has(p)) : null;
      if (fresh) return finish(fresh);
      if (performance.now() - start >= timeoutMs) return finish(null);
      setTimeout(poll, 20);
    };
    poll();
  });

  const findNativeCtrlButton = (kind) => {
    const app = document.getElementById("StoreTemplate");
    if (!app) return null;
    const scope = app.querySelector(SELECTORS.controls) || app;
    const btns = [...scope.querySelectorAll(SELECTORS.ctrlBtn)];
    if (kind === "options") {
      return btns.find((b) => /seçenek|option/i.test(b.textContent || "")) || btns[0] || null;
    }
    return btns.find((b) => /sırala|sort/i.test(b.textContent || "")) || btns[1] || null;
  };

  const SORT_PREFIX_RE = /^(?:sort(?:\s+by)?|sıralama(?:\s+ölçütü)?|sırala|sortieren(?:\s+nach)?|sort\.|trier(?:\s+par)?|tri|ordenar(?:\s+por)?|orden|ordem|сортировать(?:\s+по)?|сортировка|sortuj(?:\s+według)?|並べ替え|並替|排序(?:依据)?|정렬(?:\s+기준)?)\s*[:：]\s*/i;

  const readNativeSortLabel = () => {
    const btn = findNativeCtrlButton("sort");
    if (!btn) return;
    const raw = (btn.textContent || "").replace(/\s+/g, " ").trim();
    const clean = raw.replace(SORT_PREFIX_RE, "").trim();
    if (clean) sortLabel = clean;
  };

  const openNativeControlPopover = (kind, anchorEl) => {
    closeCatMenu();
    const btn = findNativeCtrlButton(kind);
    if (!btn) return;
    const siblingPop = btn.nextElementSibling?.matches?.(SELECTORS.popover)
      ? btn.nextElementSibling
      : null;
    // Toggle closed cleanly when clicking the same button again, even if Steam
    // opened the popover before our cleanup hook was bound.
    if (
      activePopoverAnchor === anchorEl ||
      (siblingPop && isPopoverOpen(siblingPop)) ||
      (lastPopoverClosedAnchor === anchorEl && performance.now() - lastPopoverClosedAt < 250)
    ) {
      lastPopoverClosedAnchor = null;
      closeActivePopover();
      if (siblingPop && isPopoverOpen(siblingPop)) invokePopoverClose(siblingPop);
      return;
    }
    closeActivePopover();
    const onSyncClose = () => {
      readNativeSortLabel();
      if (elSortLabel && sortLabel) elSortLabel.textContent = sortLabel;
      if (qc) {
        readLiveState();
        applyFilters(false);
      }
      scheduleSync();
    };
    const pinOpts = { minWidthFromAnchor: kind === "sort" };
    if (siblingPop) {
      // Pin synchronously in beforetoggle so Steam never paints a single frame at
      // top:38px or left:-99047px, and never stalls on background timer throttling.
      let pinned = false;
      const onOpenSync = (e) => {
        if (pinned) return;
        if (e.newState === "open" || isPopoverOpen(siblingPop)) {
          pinned = true;
          siblingPop.removeEventListener("beforetoggle", onOpenSync);
          siblingPop.removeEventListener("toggle", onOpenSync);
          pinPopoverUnder(siblingPop, anchorEl, onSyncClose, pinOpts);
        }
      };
      siblingPop.addEventListener("beforetoggle", onOpenSync);
      siblingPop.addEventListener("toggle", onOpenSync);
      btn.click();
      // Handle synchronous open (if beforetoggle already fired or open without event)
      if (!pinned && isPopoverOpen(siblingPop)) {
        pinned = true;
        siblingPop.removeEventListener("beforetoggle", onOpenSync);
        siblingPop.removeEventListener("toggle", onOpenSync);
        pinPopoverUnder(siblingPop, anchorEl, onSyncClose, pinOpts);
      } else if (!pinned) {
        // Fallback cleanup if Steam never opens the popover
        setTimeout(() => {
          if (pinned) return;
          siblingPop.removeEventListener("beforetoggle", onOpenSync);
          siblingPop.removeEventListener("toggle", onOpenSync);
        }, 700);
      }
      return;
    }
    const before = new Set(document.querySelectorAll(SELECTORS.popover));
    btn.click();
    waitForOpenedPopover(btn, before, 600).then((pop) => {
      if (pop) pinPopoverUnder(pop, anchorEl, onSyncClose, pinOpts);
    });
  };

  // User Rule #2: Offscreen Native Row Action Bridge (works for ANY row index, e.g. #300 or #717)
  const triggerNativeRowAction = async (item, actionType, anchorEl, cardEl) => {
    if (actionBusy || stopped) return;
    if (!nativeListEl) nativeListEl = findNativeListContainer();
    if (!nativeListEl) return;

    actionBusy = true;
    cardEl?.classList.add("is-busy");
    closeCatMenu();
    closeActivePopover();

    const savedScrollY = getScrollY();
    const shellRect = shell.getBoundingClientRect();
    const anchorRect = anchorEl.getBoundingClientRect();
    const wasGrid = viewMode === "grid";

    // Lock #faded-wl-shell visually so user sees zero jump during offscreen virtualization
    if (wasGrid) {
      shell.style.setProperty("--faded-wl-lock-top", `${shellRect.top}px`);
      shell.style.setProperty("--faded-wl-lock-left", `${shellRect.left}px`);
      shell.style.setProperty("--faded-wl-lock-width", `${shellRect.width}px`);
      root.classList.add("faded-wl-scroll-lock");
      nativeListEl.classList.add("faded-wl-action-probe");
      setNativeVirtualizerPaused(false);
    }

    let restored = false;
    const restore = () => {
      if (restored) return;
      restored = true;
      if (wasGrid) {
        if (viewMode === "grid") setNativeVirtualizerPaused(true);
        nativeListEl?.classList.remove("faded-wl-action-probe");
        root.classList.remove("faded-wl-scroll-lock");
        shell?.style.removeProperty("--faded-wl-lock-top");
        shell?.style.removeProperty("--faded-wl-lock-left");
        shell?.style.removeProperty("--faded-wl-lock-width");
        scrollPageTo(savedScrollY);
      }
      cardEl?.classList.remove("is-busy");
      actionBusy = false;
    };

    let deferredRestore = false;
    try {
      const findMountedRowByAppId = () => {
        const rows = nativeListEl.querySelectorAll(SELECTORS.rowCard);
        for (const r of rows) {
          const link = r.querySelector(`a[href*="/app/${item.appid}/"], a[href$="/app/${item.appid}"]`);
          if (link) return r;
        }
        return null;
      };

      let targetRow = findMountedRowByAppId();
      if (!targetRow) {
        // Compute current index from live QueryClient list
        const liveIdx = allItems.findIndex((x) => x.appid === item.appid);
        const targetIdx = liveIdx >= 0 ? liveIdx : item.steamIndex;
        const tv = findNativeVirtualizer();
        if (tv && typeof tv.scrollToIndex === "function") {
          try { tv.scrollToIndex(targetIdx, { align: "center" }); } catch {}
        }
        const listTop = nativeListEl.getBoundingClientRect().top + getScrollY();
        const estY = Math.max(0, listTop + targetIdx * 174 - Math.round(cachedViewportH * 0.4));
        scrollPageTo(estY);
        (scrollEl || window).dispatchEvent(new Event("scroll"));

        const deadline = performance.now() + 1100;
        while (!targetRow && performance.now() < deadline && !stopped) {
          await new Promise((r) => setTimeout(r, 30));
          targetRow = findMountedRowByAppId();
        }
      }

      if (!targetRow) return;

      if (actionType === "add_to_cart") {
        const btn = targetRow.querySelector(`${SELECTORS.addToCartWrap} button`)
          || [...targetRow.querySelectorAll("button")].find((b) => /sepete ekle|add to cart/i.test(b.textContent || ""));
        if (btn) btn.click();
        await new Promise((r) => setTimeout(r, 150));
        restore();
        scheduleSync();
      } else if (actionType === "remove") {
        const remIcon = targetRow.querySelector(SELECTORS.removeIcon);
        const btn = remIcon?.closest("button")
          || [...targetRow.querySelectorAll("button")].find((b) => /kaldır|remove/i.test(b.textContent || ""));
        if (btn) btn.click();
        await new Promise((r) => setTimeout(r, 150));
        restore();
        scheduleSync();
      } else if (actionType === "category") {
        const btn = targetRow.querySelector(SELECTORS.categoryBtn);
        if (!btn) return;
        const before = new Set(document.querySelectorAll(SELECTORS.popover));
        btn.click();
        const pop = await waitForOpenedPopover(btn, before, 650);
        if (pop) {
          // Keep native virtualizer & target row alive until the category popover closes
          deferredRestore = true;
          pinPopoverUnder(pop, { getBoundingClientRect: () => anchorRect }, () => {
            restore();
            scheduleSync();
          });
        }
      }
    } finally {
      if (!deferredRestore) restore();
    }
  };

  // Custom categories dropdown menu
  const toggleCatMenu = (anchorEl) => {
    if (catMenuEl) { closeCatMenu(); return; }
    closeActivePopover();
    if (!categories.length) return;
    const menu = document.createElement("div");
    menu.className = "faded-wl-cat-menu";

    const mkItem = (label, count, active, onClick) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "faded-wl-cat-item" + (active ? " is-active" : "");
      const s1 = document.createElement("span");
      s1.textContent = label;
      const s2 = document.createElement("span");
      s2.className = "faded-wl-cat-count";
      s2.textContent = String(count);
      b.append(s1, s2);
      b.addEventListener("click", () => { closeCatMenu(); onClick(); });
      return b;
    };

    menu.append(mkItem(L.allCats, totalCount || allItems.length, activeCatId === null, () => {
      activeCatId = null;
      applyFilters(true);
    }));
    for (const c of categories) {
      menu.append(mkItem(c.name, c.appSet.size, activeCatId === c.id, () => {
        activeCatId = c.id;
        activeFilter = "all";
        applyFilters(true);
      }));
    }

    const r = anchorEl.getBoundingClientRect();
    menu.style.left = `${Math.max(12, Math.min(window.innerWidth - 220, r.left))}px`;
    menu.style.top = `${Math.min(window.innerHeight - 160, r.bottom + 8)}px`;
    document.body.append(menu);
    catMenuEl = menu;

    const onOutside = (e) => {
      if (catMenuEl && !catMenuEl.contains(e.target) && e.target !== anchorEl) closeCatMenu();
    };
    const onEsc = (e) => {
      if (e.key === "Escape") closeCatMenu();
    };
    setTimeout(() => {
      document.addEventListener("mousedown", onOutside, { capture: true, signal });
      document.addEventListener("keydown", onEsc, { capture: true, signal });
    }, 0);
  };

  // Switch Grid / List mode
  const setViewMode = (mode) => {
    viewMode = mode === "list" ? "list" : "grid";
    try { localStorage.setItem(VIEW_KEY, viewMode); } catch {}
    closeCatMenu();
    closeActivePopover();
    if (viewMode === "grid") {
      if (!actionBusy) setNativeVirtualizerPaused(true);
      root.classList.add("faded-wl-mode-grid");
      root.classList.remove("faded-wl-mode-list");
      elViewGrid?.classList.add("is-active");
      elViewList?.classList.remove("is-active");
      recomputeLayout();
      renderVisibleRows(true);
    } else {
      root.classList.remove("faded-wl-mode-grid");
      root.classList.add("faded-wl-mode-list");
      elViewGrid?.classList.remove("is-active");
      elViewList?.classList.add("is-active");
      setNativeVirtualizerPaused(false);
    }
  };

  // Extract clean username + avatar from Steam's native header
  const readUserHeader = () => {
    const hdr = document.querySelector(`#StoreTemplate ${SELECTORS.header}`);
    const h2 = hdr?.querySelector("h2");
    const raw = (h2?.childNodes
      ? [...h2.childNodes].filter((n) => !(n.nodeType === 1 && n.classList?.contains("faded-wl-split"))).map((n) => n.textContent).join("")
      : (h2?.textContent || "")).replace(/\s+/g, " ").trim();
    const user = raw
      .replace(/\s*adlı kullanıcının [iİı]stek l[iİı]stes[iİı]\s*$/i, "")
      .replace(/\s*['’]s wishlist\s*$/i, "")
      .replace(/\s*[-–—:]\s*([iİı]stek\s+l[iİı]stes[iİı]|wishlist)\s*$/i, "")
      .trim();
    const imgs = [...(hdr?.querySelectorAll("img") || [])];
    const avatarImg = imgs.find((im) => im.naturalWidth > 0 && !/frame/i.test(im.src)) || imgs[0];
    return { user, avatarSrc: avatarImg?.src || "" };
  };

  const syncShellHeaderFromNative = () => {
    if (!shell) return;
    if (headerUserPopulated && headerAvatarPopulated) return;
    const { user, avatarSrc } = readUserHeader();
    if (!headerAvatarPopulated && avatarSrc) {
      const av = shell.querySelector(".faded-wl-avatar");
      if (av) {
        av.src = avatarSrc;
        if (user) av.alt = user;
        headerAvatarPopulated = true;
      }
    }
    if (!headerUserPopulated && user) {
      const hStack = shell.querySelector(".faded-wl-heading-stack");
      if (hStack && !hStack.querySelector(".faded-wl-user")) {
        const uEl = document.createElement("span");
        uEl.className = "faded-wl-user";
        uEl.textContent = user;
        hStack.prepend(uEl);
        headerUserPopulated = true;
      }
    }
  };

  // Build #faded-wl-shell DOM
  const buildShell = () => {
    const { user, avatarSrc } = readUserHeader();
    headerUserPopulated = Boolean(user);
    headerAvatarPopulated = Boolean(avatarSrc);

    shell = document.createElement("section");
    shell.id = "faded-wl-shell";
    shell.setAttribute("aria-label", L.title);

    // Header
    const header = document.createElement("header");
    header.className = "faded-wl-header";
    const avatar = document.createElement("img");
    avatar.className = "faded-wl-avatar";
    avatar.alt = user || L.title;
    if (avatarSrc) avatar.src = avatarSrc;

    const hStack = document.createElement("div");
    hStack.className = "faded-wl-heading-stack";
    if (user) {
      const uEl = document.createElement("span");
      uEl.className = "faded-wl-user";
      uEl.textContent = user;
      hStack.append(uEl);
    }
    const tRow = document.createElement("div");
    tRow.className = "faded-wl-title-row";
    const h1 = document.createElement("h1");
    h1.className = "faded-wl-title";
    h1.textContent = L.title;
    wlTextRefs.h1 = h1;
    elCount = document.createElement("span");
    elCount.className = "faded-wl-count";
    elCount.textContent = `(${totalCount || allItems.length})`;
    tRow.append(h1, elCount);
    hStack.append(tRow);
    header.append(avatar, hStack);

    // Floating Control Dock
    const dock = document.createElement("div");
    dock.className = "faded-wl-dock";

    elSearchWrap = document.createElement("div");
    elSearchWrap.className = "faded-wl-search-wrap";
    const sIco = document.createElement("span");
    sIco.className = "faded-wl-search-ico";
    sIco.innerHTML = ICONS.search;
    elSearch = document.createElement("input");
    elSearch.type = "search";
    elSearch.className = "faded-wl-search";
    elSearch.placeholder = L.searchPlaceholder;
    elSearch.setAttribute("aria-label", L.searchPlaceholder);
    wlTextRefs.search = elSearch;
    const sClear = document.createElement("button");
    sClear.type = "button";
    sClear.className = "faded-wl-search-clear";
    sClear.innerHTML = ICONS.close;
    sClear.addEventListener("click", () => { setSearchValue("", true); elSearch.focus(); });
    elSearch.addEventListener("input", () => setSearchValue(elSearch.value, false));
    elSearchWrap.append(sIco, elSearch, sClear);

    const stats = document.createElement("div");
    stats.className = "faded-wl-stats";

    const stTotal = document.createElement("div");
    stTotal.className = "faded-wl-stat";
    const stTotalLbl = document.createElement("span");
    stTotalLbl.className = "faded-wl-stat-label";
    stTotalLbl.textContent = L.totalLabel;
    wlTextRefs.totalLbl = stTotalLbl;
    elTotalStat = document.createElement("span");
    elTotalStat.className = "faded-wl-stat-val";
    stTotal.append(stTotalLbl, elTotalStat);

    elCartStat = document.createElement("div");
    elCartStat.className = "faded-wl-stat";
    const stCartLbl = document.createElement("span");
    stCartLbl.className = "faded-wl-stat-label";
    stCartLbl.textContent = L.cartLabel;
    wlTextRefs.cartLbl = stCartLbl;
    elCartVal = document.createElement("span");
    elCartVal.className = "faded-wl-stat-val";
    elCartStat.append(stCartLbl, elCartVal);
    stats.append(stTotal, elCartStat);

    const right = document.createElement("div");
    right.className = "faded-wl-dock-right";

    const optBtn = document.createElement("button");
    optBtn.type = "button";
    optBtn.className = "faded-wl-ctrl-btn";
    optBtn.innerHTML = `${ICONS.sliders}<span></span>`;
    wlTextRefs.optSpan = optBtn.querySelector("span");
    wlTextRefs.optSpan.textContent = L.options;
    optBtn.addEventListener("click", () => openNativeControlPopover("options", optBtn));

    const sortBtn = document.createElement("button");
    sortBtn.type = "button";
    sortBtn.className = "faded-wl-ctrl-btn";
    const sortPre = document.createElement("span");
    sortPre.className = "faded-wl-ctrl-prefix";
    sortPre.textContent = L.sortPrefix;
    wlTextRefs.sortPre = sortPre;
    elSortLabel = document.createElement("span");
    elSortLabel.textContent = sortLabel || "—";
    const chevWrap = document.createElement("span");
    chevWrap.style.display = "inline-flex";
    chevWrap.innerHTML = ICONS.chev;
    sortBtn.append(sortPre, elSortLabel, chevWrap);
    sortBtn.addEventListener("click", () => openNativeControlPopover("sort", sortBtn));

    const iconGroup = document.createElement("div");
    iconGroup.className = "faded-wl-icon-group";

    const shareBtn = document.createElement("button");
    shareBtn.type = "button";
    shareBtn.className = "faded-wl-icon-btn";
    shareBtn.title = L.share;
    shareBtn.setAttribute("aria-label", L.share);
    wlTextRefs.shareBtn = shareBtn;
    shareBtn.innerHTML = ICONS.share;
    shareBtn.addEventListener("click", async () => {
      const cleanUrl = location.origin + location.pathname;
      try { await navigator.clipboard.writeText(cleanUrl); } catch {}
      shareBtn.classList.add("is-copied");
      shareBtn.innerHTML = ICONS.check;
      setTimeout(() => {
        if (!stopped) {
          shareBtn.classList.remove("is-copied");
          shareBtn.innerHTML = ICONS.share;
        }
      }, 1400);
    });

    elViewGrid = document.createElement("button");
    elViewGrid.type = "button";
    elViewGrid.className = "faded-wl-icon-btn";
    elViewGrid.title = L.viewGrid;
    elViewGrid.setAttribute("aria-label", L.viewGrid);
    elViewGrid.innerHTML = ICONS.grid;
    elViewGrid.addEventListener("click", () => setViewMode("grid"));

    elViewList = document.createElement("button");
    elViewList.type = "button";
    elViewList.className = "faded-wl-icon-btn";
    elViewList.title = L.viewList;
    elViewList.setAttribute("aria-label", L.viewList);
    elViewList.innerHTML = ICONS.list;
    elViewList.addEventListener("click", () => setViewMode("list"));

    iconGroup.append(shareBtn, elViewGrid, elViewList);
    right.append(optBtn, sortBtn, iconGroup);
    dock.append(elSearchWrap, stats, right);

    // Filter pill strip
    const filters = document.createElement("div");
    filters.className = "faded-wl-filters";

    const filterDefs = [
      ["all", L.filterAll],
      ["sale", L.filterSale],
      ["ea", L.filterEA],
      ["preorder", L.filterPreorder],
      ["released", L.filterReleased],
    ];
    for (const [key, label] of filterDefs) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "faded-wl-pill" + (key === activeFilter ? " is-active" : "");
      b.textContent = label;
      b.addEventListener("click", () => {
        activeFilter = key;
        activeCatId = null;
        closeCatMenu();
        if (key !== "all") ensureAllMetadataForFilter();
        applyFilters(true);
        updateFilterNote();
      });
      filterButtons.set(key, b);
      filters.append(b);
    }

    elCatPill = document.createElement("button");
    elCatPill.type = "button";
    elCatPill.className = "faded-wl-pill";
    elCatPill.textContent = L.filterCats;
    elCatPill.style.display = categories.length ? "inline-flex" : "none";
    elCatPill.addEventListener("click", () => toggleCatMenu(elCatPill));
    filters.append(elCatPill);

    elFilterNote = document.createElement("span");
    elFilterNote.className = "faded-wl-filter-note";
    filters.append(elFilterNote);

    // Virtual grid wrapper
    elGridWrap = document.createElement("div");
    elGridWrap.id = "faded-wl-grid-wrap";
    elEmpty = document.createElement("div");
    elEmpty.className = "faded-wl-empty";
    elEmpty.style.display = "none";
    elGridStage = document.createElement("div");
    elGridStage.id = "faded-wl-grid-stage";
    // Single delegated click listener for all recycled cards (category, remove, add-to-cart, tag search)
    elGridStage.addEventListener("click", (e) => {
      const actEl = e.target?.closest?.("[data-act], .faded-wl-tag[data-tag]");
      if (!actEl || !elGridStage.contains(actEl)) return;
      const card = actEl.closest(".faded-wl-card");
      if (!card) return;
      const aid = Number(card.dataset.appid);
      if (actEl.dataset.tag) {
        e.preventDefault();
        e.stopPropagation();
        setSearchValue(actEl.dataset.tag, true);
        return;
      }
      const act = actEl.dataset.act;
      const item = allItemsById.get(aid);
      if (!act || !item) return;
      e.preventDefault();
      e.stopPropagation();
      triggerNativeRowAction(item, act, actEl, card);
    }, { signal });
    elGridWrap.append(elEmpty, elGridStage);

    shell.append(header, dock, filters, elGridWrap);

    // Mount cleanly right before native list outer block (never inside React's dynamic virtualizer!)
    const hdrOuter = document.querySelector(`#StoreTemplate ${SELECTORS.headerOuter}`)
      || document.querySelector(`#StoreTemplate ${SELECTORS.header}`)?.parentElement;
    if (hdrOuter && hdrOuter.parentElement) {
      hostEl = hdrOuter.parentElement;
      hostEl.setAttribute("data-faded-wl-host", "1");
      hostEl.insertBefore(shell, hdrOuter);
    } else {
      const app = document.getElementById("StoreTemplate") || document.body;
      app.append(shell);
    }
  };

  const markNativeNodes = () => {
    const app = document.getElementById("StoreTemplate");
    if (!app) return { hasHdr: false, hasCtrls: false, hasList: false };
    const hdrOuter = app.querySelector(SELECTORS.headerOuter) || app.querySelector(SELECTORS.header)?.parentElement;
    if (hdrOuter && hdrOuter.parentElement) {
      hostEl = hdrOuter.parentElement;
      if (hostEl.getAttribute("data-faded-wl-host") !== "1") {
        hostEl.setAttribute("data-faded-wl-host", "1");
      }
      if (shell && shell.parentElement !== hostEl) {
        hostEl.insertBefore(shell, hdrOuter);
      }
    }
    nativeUiNodes = [];
    const hdr = app.querySelector(SELECTORS.header);
    if (hdr) {
      if (hdr.getAttribute("data-faded-wl-native-ui") !== "1") hdr.setAttribute("data-faded-wl-native-ui", "1");
      nativeUiNodes.push(hdr);
    }
    const ctrls = app.querySelector(SELECTORS.controls);
    if (ctrls) {
      if (ctrls.getAttribute("data-faded-wl-native-ui") !== "1") ctrls.setAttribute("data-faded-wl-native-ui", "1");
      nativeUiNodes.push(ctrls);
    }
    nativeListEl = findNativeListContainer();
    if (nativeListEl && nativeListEl.getAttribute("data-faded-wl-native-list") !== "1") {
      nativeListEl.setAttribute("data-faded-wl-native-list", "1");
    }
    syncShellHeaderFromNative();
    return { hasHdr: Boolean(hdr), hasCtrls: Boolean(ctrls), hasList: Boolean(nativeListEl) };
  };

  // Self-healing guard: restores #faded-wl-shell, host/native marks, and <html> classes
  // if React replaces the #StoreTemplate subtree after boot. Protected against re-entrancy
  // and runaway loops via inEnsureMounted + 120ms cooldown.
  const ensureMounted = () => {
    if (stopped || !mounted || !shell || inEnsureMounted) return;
    const app = document.getElementById("StoreTemplate");
    if (!app) return;
    const hdrOuter = app.querySelector(SELECTORS.headerOuter) || app.querySelector(SELECTORS.header)?.parentElement;
    const hdr = app.querySelector(SELECTORS.header);
    const ctrls = app.querySelector(SELECTORS.controls);
    const listEl = findNativeListContainer();
    const shellNeedsAttach = Boolean(
      !shell.isConnected ||
      (hdrOuter?.parentElement && shell.parentElement !== hdrOuter.parentElement)
    );
    const hostNeedsMark = Boolean(
      hdrOuter?.parentElement && hdrOuter.parentElement.getAttribute("data-faded-wl-host") !== "1"
    );
    const uiNeedsMark = Boolean(
      (hdr && hdr.getAttribute("data-faded-wl-native-ui") !== "1") ||
      (ctrls && ctrls.getAttribute("data-faded-wl-native-ui") !== "1")
    );
    const listNeedsMark = Boolean(
      listEl && listEl.getAttribute("data-faded-wl-native-list") !== "1"
    );
    const classesNeedFix =
      !root.classList.contains("faded-wishlist-v2") ||
      !root.classList.contains("faded-wl-ready") ||
      root.classList.contains("faded-wl-booting") ||
      root.classList.contains("faded-wl-fallback") ||
      (viewMode === "grid"
        ? (!root.classList.contains("faded-wl-mode-grid") || root.classList.contains("faded-wl-mode-list"))
        : (!root.classList.contains("faded-wl-mode-list") || root.classList.contains("faded-wl-mode-grid")));

    if (!shellNeedsAttach && !hostNeedsMark && !uiNeedsMark && !listNeedsMark && !classesNeedFix) {
      ensureNativeVirtualizerPaused();
      syncShellHeaderFromNative();
      return;
    }

    const now = performance.now();
    if (now - lastHealAt < 120) {
      if (!healCooldownTimer) {
        healCooldownTimer = setTimeout(() => {
          healCooldownTimer = 0;
          ensureMounted();
        }, 125);
      }
      return;
    }

    inEnsureMounted = true;
    lastHealAt = now;
    try {
      root.classList.add("faded-wishlist-v2", "faded-wl-ready");
      root.classList.remove("faded-wl-booting", "faded-wl-fallback");
      root.classList.toggle("faded-wl-mode-grid", viewMode === "grid");
      root.classList.toggle("faded-wl-mode-list", viewMode === "list");
      markNativeNodes();
      ensureNativeVirtualizerPaused();
      harvestDomRows();
      readNativeSortLabel();
      if (elSortLabel && sortLabel) elSortLabel.textContent = sortLabel;
      if (shellNeedsAttach && viewMode === "grid") {
        rebindShallowObservers();
        recomputeLayout();
        renderVisibleRows(true);
      }
    } finally {
      inEnsureMounted = false;
    }
  };
  ensureMountedRef = ensureMounted;

  // Shallow childList-only observers (subtree: false, zero attributes) on #StoreTemplate
  // and the wishlist host chain — self-heals React subtree replacements while firing
  // 0 callbacks during virtualized card scrolling inside #faded-wl-grid-stage.
  const rebindShallowObservers = () => {
    const app = document.getElementById("StoreTemplate");
    if (!app || typeof MutationObserver === "undefined") return;
    nativeWatchObsList.forEach((o) => { try { o.disconnect(); } catch {} });
    nativeWatchObsList = [];
    const targets = new Set([app]);
    if (hostEl && hostEl.isConnected) {
      targets.add(hostEl);
      if (hostEl.parentElement && hostEl.parentElement !== document.body && hostEl.parentElement !== document.documentElement) {
        targets.add(hostEl.parentElement);
      }
    }
    if (nativeListEl && nativeListEl.isConnected) {
      targets.add(nativeListEl);
    }
    const onShallowMut = (mutations) => {
      if (stopped || inEnsureMounted || nativeWatchTimer) return;
      const shellDetached = Boolean(shell && !shell.isConnected);
      const hasExternal = shellDetached || mutations.some((m) => {
        const touched = [...m.addedNodes, ...m.removedNodes];
        return touched.some((n) => n !== shell);
      });
      if (!hasExternal) return;
      nativeWatchTimer = setTimeout(() => {
        nativeWatchTimer = 0;
        ensureMounted();
      }, 80);
    };
    for (const tgt of targets) {
      const mo = new MutationObserver(onShallowMut);
      mo.observe(tgt, { childList: true, subtree: false });
      nativeWatchObsList.push(mo);
    }
  };

  const watchNativeNodes = () => {
    markNativeNodes();
    rebindShallowObservers();
    healCheckTimers.forEach((id) => clearTimeout(id));
    healCheckTimers = [350, 1200].map((delay) => setTimeout(() => {
      if (!stopped) ensureMounted();
    }, delay));
  };

  const scheduleSync = () => {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      if (stopped || !qc) return;
      if (mounted) ensureMounted();
      readNativeSortLabel();
      readLiveState();
      harvestDomRows();
      applyFilters(false);
    }, 140);
  };

  const scheduleMountOnce = () => {
    if (stopped || mounted || mountTimer) return;
    mountTimer = setTimeout(() => {
      mountTimer = 0;
      if (!stopped && !mounted) mountFromLiveState();
    }, 16);
  };

  const startRecoveryWatch = () => {
    if (recoveryTimer || recoveryUnsub || stopped || mounted) return;
    recoveryDeadline = performance.now() + 15000;
    const tryRecover = () => {
      if (stopped || mounted) { stopRecovery(); return; }
      const now = performance.now();
      if (!qc) qc = findQueryClient();
      if (qc && isHydrationSettled(now)) {
        readNativeSortLabel();
        const state = readLiveState();
        if (state === "ready" || state === "ready-empty") {
          stopRecovery();
          scheduleMountOnce();
          return;
        }
        if (state === "fallback") {
          stopRecovery();
          return;
        }
      }
      if (now >= recoveryDeadline) {
        stopRecovery();
        return;
      }
      clearTimeout(recoveryTimer);
      recoveryTimer = setTimeout(tryRecover, 500);
    };
    if (qc && typeof qc.getQueryCache === "function") {
      try {
        recoveryUnsub = qc.getQueryCache().subscribe((event) => {
          const k0 = String(event?.query?.queryKey?.[0] || "");
          if (k0 === "WishlistSortedFiltered" || k0 === "wishlistitemcount") {
            tryRecover();
          }
        });
      } catch {}
    }
    recoveryTimer = setTimeout(tryRecover, 500);
  };

  const fallbackToNative = (allowRecover = false) => {
    if (stopped || mounted) return;
    clearTimeout(hydrateTimer);
    hydrateTimer = 0;
    setNativeVirtualizerPaused(false);
    root.classList.remove("faded-wl-booting", "faded-wishlist-v2", "faded-wl-ready");
    root.classList.add("faded-wl-fallback");
    if (allowRecover) startRecoveryWatch();
    else stopRecovery();
  };

  const mountFromLiveState = () => {
    if (stopped || mounted) return;
    mounted = true;
    stopRecovery();
    root.classList.add("faded-wishlist-v2");
    harvestDomRows();
    buildShell();
    markNativeNodes();
    root.classList.remove("faded-wl-booting", "faded-wl-fallback");
    root.classList.add("faded-wl-ready");
    setViewMode(viewMode);
    applyFilters(false);
    watchNativeNodes();

    // Subscribe to live QueryClient updates (cart, removals, sorting, categories)
    qcUnsub = qc.getQueryCache().subscribe((event) => {
      const k0 = String(event?.query?.queryKey?.[0] || "");
      if (
        k0 === "WishlistSortedFiltered" ||
        k0 === "wishlistitemcount" ||
        k0 === "shopping_cart" ||
        k0 === "wishlistcategories"
      ) {
        scheduleSync();
      }
    });

    // ResizeObserver for crisp 4 / 3 / 2 / 1 responsiveness
    if (typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver(() => {
        if (stopped || viewMode !== "grid") return;
        const prevCols = cols;
        const prevW = cardW;
        recomputeLayout();
        if (prevCols !== cols || Math.abs(prevW - cardW) > 6) renderVisibleRows(true);
      });
      resizeObs.observe(shell);
    }

    // Passive rAF-throttled scroll handler attached to BOTH #StoreTemplate and window
    const onScroll = () => {
      if (stopped || viewMode !== "grid" || root.classList.contains("faded-wl-scroll-lock")) return;
      if (!actionBusy) {
        const liveRowWrap = nativeListEl?.firstElementChild?.firstElementChild;
        if (!nativeTv || (liveRowWrap && liveRowWrap.childElementCount > 0)) {
          ensureNativeVirtualizerPaused();
        }
      }
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        renderVisibleRows(false);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true, signal });
    const stEl = document.getElementById("StoreTemplate");
    if (stEl) {
      stEl.addEventListener("scroll", onScroll, { passive: true, signal });
      scrollListenerTargets = [window, stEl];
    } else {
      scrollListenerTargets = [window];
    }
    window.addEventListener("resize", () => {
      if (!stopped && viewMode === "grid") refreshStageMetrics();
    }, { passive: true, signal });

    // "/" shortcut focuses search (zero visual keycap badge)
    const onKey = (e) => {
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (document.activeElement?.tagName || "").toLowerCase();
        if (tag === "input" || tag === "textarea" || document.activeElement?.isContentEditable) return;
        e.preventDefault();
        elSearch?.focus();
      }
    };
    document.addEventListener("keydown", onKey, { signal });

    // Re-sync layout & visible rows if v2 mounted while the tab was backgrounded/hidden
    const onVisibility = () => {
      if (stopped || document.visibilityState !== "visible") return;
      ensureMounted();
      if (viewMode === "grid") {
        const prevCols = cols;
        const prevW = cardW;
        recomputeLayout();
        if (prevCols !== cols || Math.abs(prevW - cardW) > 6 || (filteredItems.length > 0 && !elGridStage?.childElementCount)) {
          renderVisibleRows(true);
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility, { signal });
  };

  // Hydration-safe fast boot: waits for React 19 hydration (with 2s cap) before mutating #StoreTemplate
  const bootFast = () => {
    if (stopped || mounted) return;
    bootStartMs = performance.now();
    const deadline = bootStartMs + 3500;
    const poll = () => {
      hydrateTimer = 0;
      if (stopped || mounted) return;
      const now = performance.now();
      if (!isHydrationSettled(now)) {
        if (now >= deadline) {
          fallbackToNative(true);
          return;
        }
        hydrateTimer = setTimeout(poll, 35);
        return;
      }
      if (!qc) qc = findQueryClient();
      if (qc) {
        readNativeSortLabel();
        const state = readLiveState();
        if (state === "ready" || state === "ready-empty") {
          scheduleMountOnce();
          return;
        }
        if (state === "fallback") {
          fallbackToNative(false);
          return;
        }
      }
      if (now >= deadline) {
        fallbackToNative(true);
        return;
      }
      hydrateTimer = setTimeout(poll, 35);
    };
    poll();
  };

  if (document.readyState !== "loading") bootFast();
  else document.addEventListener("DOMContentLoaded", bootFast, { once: true, signal });
}

// Millennium also loads this entry directly on a full wishlist page load.
if (/^\/wishlist(?:\/|$)/.test(location.pathname)) startWishlist();
