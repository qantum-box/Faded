import './store-router.js';
if (location.hostname === 'steamcommunity.com' && /^\/market(?:\/|$)/.test(location.pathname)) import('./faded-market.js');

// url-capsule.js — the page address over store and community pages, in both
// header modes (author 2026-10-16). Attached by a Patch to store and community
// pages (skin.json); the look is components/url-capsule.css.
//
// The theme hides the client's address strip (sections/store.css, part 1).
// That strip is in the window's DOM, and these pages are a native layer above
// it, so nothing there can float over them — the address is drawn here,
// inside the page: top left, beside the store menu capsule. "URL visibility:
// no" hides it (options/hide-url.css).
//   reload — location.reload(); the address — a click copies it.
// The address shows up to 8 characters after ".com/" ("…" after them; the
// full one is in the tooltip), so the capsule is as wide as that.
// Loading: when the page starts leaving (reload, a link — beforeunload) the
// capsule turns .is-loading and the reload icon becomes "Heart Pulse"; while
// the next page loads, components/url-capsule.css shows a round placeholder
// with the pulse until this script marks <html> .faded-url-ready.
// The address follows in-page navigation (history.pushState / replaceState,
// popstate). The capsule takes the room left of the store menu and hides when
// there is too little (a narrow window).
(() => {
  "use strict";
  if (window.__fadedUrlCapsule || window.top !== window) return;
  window.__fadedUrlCapsule = true;

  const root = document.documentElement;
  const syncStoreRouteFlags = () => {
    const onStore = location.hostname === "store.steampowered.com";
    const onComm = location.hostname === "steamcommunity.com";
    const isNews = onStore && /^\/(?:news|newshub|events)(?:\/|$)/i.test(location.pathname);
    const isPoints = onStore && /^\/points(?:\/|$)/i.test(location.pathname);
    const isSsrRoute = onStore && (
      Boolean(document.getElementById("StoreTemplate")) ||
      /^\/(?:wishlist|points|news|newshub|events|charts|awards|replay)(?:\/|$)/i.test(location.pathname)
    );
    const isV6Body = onStore && (
      Boolean(document.body?.classList.contains("v6")) ||
      (!document.body && !isSsrRoute)
    );
    const isShots = onComm && /^\/(?:id|profiles)\/[^/]+\/screenshots\/?$/i.test(location.pathname);
    const isGamecards = onComm && /^\/(?:id|profiles)\/[^/]+\/gamecards\/\d+(?:\/|$)/i.test(location.pathname);
    const isMultiBuy = onComm && /^\/market\/multibuy(?:\/|$)/i.test(location.pathname);
    root.classList.toggle("faded-newshub", isNews);
    root.classList.toggle("faded-points", isPoints);
    root.classList.toggle("faded-store-ssr", isSsrRoute);
    root.classList.toggle("faded-store-v6", isV6Body);
    root.classList.toggle("faded-screenshots-active", isShots);
    root.classList.toggle("faded-comm-gamecards", isGamecards);
    root.classList.toggle("faded-mkt-multibuy", isMultiBuy);
  };
  syncStoreRouteFlags();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncStoreRouteFlags, { once: true });
  }
  let metricsCache = null, metricsAt = 0;
  const readMetrics = (force = false) => {
    const now = performance.now();
    if (!force && metricsCache && now - metricsAt < 3000) return metricsCache;
    metricsAt = now;
    const c = getComputedStyle(root);
    metricsCache = {
      left: parseFloat(c.getPropertyValue("--faded-url-capsule-left")) || 12,
      gap: parseFloat(c.getPropertyValue("--faded-space-3")) || 12,
      min: parseFloat(c.getPropertyValue("--faded-url-capsule-min")) || 180,
      pad: parseFloat(c.getPropertyValue("--faded-space-4")) || 16,
    };
    return metricsCache;
  };
  const timers = [];
  const trackTimeout = (fn, ms) => {
    const id = setTimeout(() => {
      const idx = timers.indexOf(id);
      if (idx >= 0) timers.splice(idx, 1);
      fn();
    }, ms);
    timers.push(id);
    return id;
  };
  const onVisualSetting = () => readMetrics(true);
  addEventListener("faded-visual-setting", onVisualSetting);

  const EN_URL = { reload: "Reload page", copy: "Copy address", copied: "Copied", extensions: "Extensions" };
  const T = { ...EN_URL };
  const applyUrlL10n = () => {
    reload.title = T.reload;
    reload.setAttribute("aria-label", T.reload);
    text.title = T.copy;
    const extBtn = box.querySelector(".faded-url-ext");
    if (extBtn) { extBtn.title = T.extensions; extBtn.setAttribute("aria-label", T.extensions); }
  };
  import("./l10n/resolve.js").then((mod) => {
    if (!mod) return;
    const code = mod.resolveLangCode(root) || "en";
    if (code === "en") return;
    return mod.loadUiPack(code).then((pack) => {
      if (pack && pack.urlCapsule) {
        Object.assign(T, EN_URL, pack.urlCapsule);
        applyUrlL10n();
      }
    });
  }).catch(() => {});

  const box = document.createElement("div");
  box.className = "faded-url-capsule";
  const reload = document.createElement("button");
  reload.type = "button";
  reload.className = "faded-url-reload";
  reload.title = T.reload;
  reload.setAttribute("aria-label", T.reload);
  const lock = document.createElement("span");
  lock.className = "faded-url-lock";
  lock.setAttribute("aria-hidden", "true");
  const text = document.createElement("button");
  text.type = "button";
  text.className = "faded-url-text";
  text.title = T.copy;
  box.append(reload, lock, text);

  // Extendium's button (when the plugin is installed — its page script registers
  // in PLUGIN_LIST, possibly after us): a click marks the address with
  // #faded-extensions for a moment; js/extendium-bridge.js in the main window
  // sees it in Steam's hidden address bar and presses Extendium's own button
  const EXT_MARK = "#faded-extensions";
  const addExtendium = () => {
    if (!window.PLUGIN_LIST?.extendium || box.querySelector(".faded-url-ext")) return;
    const ext = document.createElement("button");
    ext.type = "button";
    ext.className = "faded-url-ext";
    ext.title = T.extensions;
    ext.setAttribute("aria-label", T.extensions);
    ext.addEventListener("click", () => {
      const back = location.href;
      history.replaceState(history.state, "", back.split("#")[0] + EXT_MARK);
      trackTimeout(() => history.replaceState(history.state, "", back), 400);
    });
    reload.after(ext);
  };
  addExtendium();
  [1000, 3000].forEach((t) => trackTimeout(addExtendium, t));

  const TAIL = 8;   // characters shown after ".com/"
  const short = (href) => {
    const m = href.match(/^(.*?\.com\/)(.*)$/);
    if (!m) return href;
    return m[1] + (m[2].length > TAIL ? m[2].slice(0, TAIL) + "…" : m[2]);
  };
  const show = () => {
    syncStoreRouteFlags();
    text.title = T.copy + "\n" + location.href;
    if (!text.classList.contains("is-copied")) text.textContent = short(location.href);
  };

  // Leaving: the pulse in the reload button; back to normal if the navigation
  // never happens (a download, a steam:// link)
  let loadingTimer = 0;
  const loading = () => {
    box.classList.add("is-loading");
    clearTimeout(loadingTimer);
    loadingTimer = setTimeout(() => box.classList.remove("is-loading"), 10000);
  };
  const onBeforeUnload = loading;
  const onPageshow = (e) => { if (e.persisted) box.classList.remove("is-loading"); };
  addEventListener("beforeunload", onBeforeUnload);
  addEventListener("pageshow", onPageshow);
  reload.addEventListener("click", () => { loading(); location.reload(); });

  let copiedTimer = 0;
  text.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
    } catch {
      const area = document.createElement("textarea");
      area.value = location.href;
      area.style.cssText = "position:fixed;opacity:0";
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    text.classList.add("is-copied");
    text.textContent = T.copied;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => { text.classList.remove("is-copied"); show(); }, 1200);
  });

  // In-page navigation
  const origPush = history.pushState;
  const origReplace = history.replaceState;
  const wrappedPush = function (...args) { const r = origPush.apply(this, args); show(); onResize(); return r; };
  const wrappedReplace = function (...args) { const r = origReplace.apply(this, args); show(); onResize(); return r; };
  history.pushState = wrappedPush;
  history.replaceState = wrappedReplace;
  const onRouteChange = () => { show(); onResize(); };
  addEventListener("popstate", onRouteChange);
  addEventListener("hashchange", onRouteChange);

  // Align URL capsule beside the Store menu (keeping 12px on <=1920px Store)
  // or beside/above the active Community/Profile content container.
  const MENU = '[data-featuretarget="store-menu-v7"] [role="navigation"], #StoreTemplate [role="navigation"]';
  const CONTENT_ANCHORS = [
    "#faded-gc-shell",
    "#faded-mb-shell",
    ".profile_header_bg_texture",
    ".faded-mkt-ticker",
    "#BG_top",
    "#CommunityTemplate .Cq7FQuRHhs0-",
    "#blotter_page",
    ".profile_small_header_texture",
    "#BG_top_workshop",
    "#BG_top_sharedfiles",
    ".community_home_header",
    ".apphub_HeaderTop",
    ".maincontent",
  ];
  let lastRoom = "", lastHidden = null, lastX = "", lastContentLeft = "", lastDockTop = null, lastPostedLeft = -1;
  const setCapProp = (el, name, val, prev) => {
    if (prev === val) return val;
    if (val === "") el.style.removeProperty(name);
    else el.style.setProperty(name, val);
    return val;
  };
  const postCapsuleLeft = x => {
    const rounded = Math.round(x);
    if (rounded === lastPostedLeft) return;
    lastPostedLeft = rounded;
    try {
      const bridge = window.SteamClient && window.SteamClient.BrowserView;
      if (bridge && typeof bridge.PostMessageToParent === "function") {
        bridge.PostMessageToParent("faded-url-capsule-metrics", JSON.stringify({ left: rounded }));
      }
    } catch (e) {}
  };
  const fit = () => {
    // Batch all layout reads before any style writes
    const menus = [...document.querySelectorAll(MENU)].map((m) => {
      const p = m.parentElement.getBoundingClientRect();
      return p.width > 0 && p.width < innerWidth - 32 ? p : m.getBoundingClientRect();
    }).filter((r) => r.width > 0 && r.top < 120);
    const boxRect = !box.hidden ? box.getBoundingClientRect() : null;
    const measuredW = boxRect && boxRect.width > 40 ? Math.round(boxRect.width) : 0;
    let contentLeft = 0;
    if (!menus.length) {
      for (const sel of CONTENT_ANCHORS) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width >= 200) {
          contentLeft = Math.max(12, Math.round(r.left));
          break;
        }
      }
      if (!contentLeft) contentLeft = Math.max(12, Math.round((innerWidth - 976) / 2));
    }

    const { left: baseLeft, gap, min, pad } = readMetrics();
    if (!menus.length) {
      lastContentLeft = setCapProp(root, "--faded-content-left", contentLeft + "px", lastContentLeft);
      const sideRoom = contentLeft - gap - baseLeft;
      const capW = Math.min(measuredW || 250, 340);
      if (sideRoom >= min) {
        const x = Math.max(baseLeft, Math.round(contentLeft - gap - Math.min(capW, sideRoom)));
        const roomPx = Math.min(340, Math.round(sideRoom)) + "px";
        if (lastDockTop !== false) { root.classList.remove("faded-url-dock-top"); lastDockTop = false; }
        if (lastHidden !== false) { box.hidden = false; lastHidden = false; }
        lastRoom = setCapProp(box, "--faded-url-room", roomPx, lastRoom);
        lastX = setCapProp(box, "--faded-url-capsule-x", x + "px", lastX);
        postCapsuleLeft(x);
      } else {
        const x = Math.max(12, Math.min(contentLeft, innerWidth - 200));
        const roomPx = Math.max(160, Math.min(340, innerWidth - x - 12)) + "px";
        if (lastDockTop !== true) { root.classList.add("faded-url-dock-top"); lastDockTop = true; }
        if (lastHidden !== false) { box.hidden = false; lastHidden = false; }
        lastRoom = setCapProp(box, "--faded-url-room", roomPx, lastRoom);
        lastX = setCapProp(box, "--faded-url-capsule-x", x + "px", lastX);
        postCapsuleLeft(x);
      }
      return;
    }

    // Store pages: keep exact 12px anchor on <=1920px, dock beside menu bar on >1920px
    const menuLeft = Math.min(...menus.map((r) => r.left));
    const room = menuLeft - pad - gap - baseLeft;
    const hide = room < min;
    const roomPx = Math.round(room) + "px";
    if (lastDockTop !== false) { root.classList.remove("faded-url-dock-top"); lastDockTop = false; }
    if (lastHidden !== hide) { box.hidden = hide; lastHidden = hide; }
    lastRoom = setCapProp(box, "--faded-url-room", roomPx, lastRoom);
    if (!hide) {
      const capW = Math.min(measuredW || 260, room);
      const x = innerWidth > 1920
        ? Math.max(baseLeft, Math.round(menuLeft - pad - gap - capW))
        : baseLeft;
      lastX = setCapProp(box, "--faded-url-capsule-x", x + "px", lastX);
      postCapsuleLeft(x);
    }
  };

  const isSsrDoc = () => Boolean(
    document.getElementById("CommunityTemplate") ||
    document.getElementById("StoreTemplate") ||
    document.getElementById("valve-ssr-data") ||
    document.querySelector("script#_R_")
  );
  const isReactDocHydrated = () => {
    if (!isSsrDoc()) return true;
    return Object.keys(root).some((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactProps$"))
      || Object.keys(document).some((k) => k.startsWith("__reactContainer$"));
  };
  const mountBox = () => {
    if (!document.body) return;
    show();
    if (!box.isConnected) document.body.append(box);
    root.classList.add("faded-url-ready");
    fit();
  };
  let frame = 0, ro = null, dprMq = null;
  const onResize = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; fit(); }); };
  const bindDpr = () => {
    if (typeof matchMedia !== "function") return;
    try {
      if (dprMq) dprMq.removeEventListener("change", onDprChange);
      dprMq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      dprMq.addEventListener("change", onDprChange, { once: true });
    } catch (e) {}
  };
  const onDprChange = () => { bindDpr(); readMetrics(true); onResize(); };
  const start = () => {
    mountBox();
    // Re-attach if React SSR reconciles <html>/<body> shortly after mount
    [600, 1500].forEach((t) => trackTimeout(() => {
      if (!box.isConnected || !root.classList.contains("faded-url-ready")) mountBox();
      else fit();
    }, t));
    // the store menu is React and mounts after the page — look again a few times
    if (location.hostname === 'store.steampowered.com') [500, 1500, 3000].forEach((t) => trackTimeout(fit, t));
    addEventListener("resize", onResize, { passive: true });
    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(onResize);
      ro.observe(root);
    }
    bindDpr();
  };
  const boot = () => {
    if (isReactDocHydrated()) {
      trackTimeout(start, 16);
      return;
    }
    const deadline = Date.now() + 1800;
    const waitHydrate = () => {
      if (isReactDocHydrated() || Date.now() >= deadline) trackTimeout(start, 16);
      else trackTimeout(waitHydrate, 40);
    };
    trackTimeout(waitHydrate, 40);
  };
  addEventListener("pagehide", () => {
    while (timers.length) clearTimeout(timers.pop());
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    if (loadingTimer) { clearTimeout(loadingTimer); loadingTimer = 0; }
    if (copiedTimer) { clearTimeout(copiedTimer); copiedTimer = 0; }
    if (ro) { ro.disconnect(); ro = null; }
    if (dprMq) { try { dprMq.removeEventListener("change", onDprChange); } catch (e) {} dprMq = null; }
    removeEventListener("resize", onResize);
    removeEventListener("beforeunload", onBeforeUnload);
    removeEventListener("pageshow", onPageshow);
    removeEventListener("popstate", onRouteChange);
    removeEventListener("hashchange", onRouteChange);
    removeEventListener("faded-visual-setting", onVisualSetting);
    if (history.pushState === wrappedPush) history.pushState = origPush;
    if (history.replaceState === wrappedReplace) history.replaceState = origReplace;
  }, { once: true });
  if (document.body) boot();
  else document.addEventListener("DOMContentLoaded", boot, { once: true });
})();
