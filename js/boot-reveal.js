// boot-reveal.js — Fast, soft, full-left Hacknet Faded theme boot stream (zero 48% stall, zero hash mangling).
(() => {
  "use strict";
  const root = document.documentElement;
  const shared = window.opener;
  if (shared && !shared.__fadedSessionStart) shared.__fadedSessionStart = Date.now();
  if (!shared || shared.__fadedBootShown || window.__fadedBoot) {
    root.classList.add("faded-boot-done");
    return;
  }
  shared.__fadedBootShown = true;
  window.__fadedBoot = true;

  const cs = getComputedStyle(root);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || cs.getPropertyValue("--faded-motion").trim() === "0") {
    root.classList.add("faded-boot-done");
    return;
  }

  const cssNum = (name, fallback) => {
    const v = parseFloat(cs.getPropertyValue(name));
    return Number.isFinite(v) ? v : fallback;
  };
  const bootStyle = cs.getPropertyValue("--faded-boot-style").trim().replace(/["']/g, "");
  const isHacknet = bootStyle === "hacknet";

  let box = document.createElement("div");
  box.className = isHacknet ? "faded-boot faded-boot--hacknet" : "faded-boot";
  box.setAttribute("aria-hidden", "true");

  let parts = null;
  let logEl = null, fillEl = null, pctEl = null, stageEl = null, metaEl = null, countEl = null;

  if (isHacknet) {
    box.innerHTML =
      '<div class="faded-boot__shell">'
      + '<div class="faded-boot__hdr">'
      +   '<span class="faded-boot__hdr-title">FADED // OS BOOTLOADER v0.6.0</span>'
      +   '<span class="faded-boot__hdr-count">000/180 MODULES</span>'
      +   '<span class="faded-boot__hdr-meta">T+0.000s</span>'
      + '</div>'
      + '<div class="faded-boot__log"></div>'
      + '<div class="faded-boot__foot">'
      +   '<span class="faded-boot__stage">INITIALIZING</span>'
      +   '<div class="faded-boot__track"><div class="faded-boot__fill"></div></div>'
      +   '<span class="faded-boot__pct">0%</span>'
      + '</div>'
      + '</div>';
    const shell = box.firstChild;
    const hdr = shell.children[0];
    countEl = hdr.children[1];
    metaEl = hdr.children[2];
    logEl = shell.children[1];
    const foot = shell.children[2];
    stageEl = foot.children[0];
    fillEl = foot.children[1].firstChild;
    pctEl = foot.children[2];
  } else {
    box.innerHTML = '<div class="faded-boot__shade"></div><div class="faded-boot__curtain">'
      + '<div class="faded-boot__part faded-boot__part--l"></div><div class="faded-boot__part faded-boot__part--r"></div>'
      + '<div class="faded-boot__part faded-boot__part--t"></div><div class="faded-boot__part faded-boot__part--b"></div></div>';
    const curtain = box.lastChild;
    parts = { l: curtain.children[0], r: curtain.children[1], t: curtain.children[2], b: curtain.children[3] };
  }
  root.append(box);
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("faded-boot-done")));

  // --- Bulletproof Steam readiness detection (never depends on removed/renamed FocusNavigationRoot!) ---
  const manager = () => shared.MainWindowBrowserManager;
  const browserRoute = () => {
    try {
      const p = manager()?.m_history?.location?.pathname || "";
      if (/^\/browser(?:\/|$)/i.test(p)) return true;
    } catch {}
    return Boolean(document.querySelector(".BrowserWrapper"));
  };
  let viewHiddenByBoot = false;
  const hideView = () => {
    if (viewHiddenByBoot) return;
    try {
      if (manager()?.m_browser?.SetVisible) {
        manager().m_browser.SetVisible(false);
        viewHiddenByBoot = true;
      }
    } catch {}
  };
  const showView = () => {
    if (!viewHiddenByBoot && !browserRoute()) return;
    viewHiddenByBoot = false;
    try { manager()?.m_browser?.SetVisible(true); } catch {}
  };
  addEventListener("pagehide", showView, { once: true });

  const divCount = () => {
    const pt = document.getElementById("popup_target") || document.body;
    return pt ? pt.getElementsByTagName("div").length : 0;
  };

  let sawLoading = false, frameAt = 0, readyAt = 0;
  const uiReady = (now) => {
    if (browserRoute()) {
      const m = manager();
      if (m?.m_bLoading) sawLoading = true;
      const hasRealUrl = Boolean(m?.m_URL && !/^data:/i.test(m.m_URL));
      if (hasRealUrl && (!m.m_bLoading || sawLoading || now - frameAt > 160)) return true;
      if (frameAt && now - frameAt > 650) return true;
    }
    if (document.querySelector(".LibraryHome, .AppDetailsMain, .LeftListSizableContainer, .MainPanel") || divCount() > 75) {
      if (!readyAt) readyAt = now;
      return now - readyAt > 40;
    }
    return false;
  };

  const STEPS = [
    { at: 0.16, stage: "MOUNTING VFS",   done: () => true },
    { at: 0.38, stage: "LOADING STYLES", done: () => divCount() > 8 || !!document.body },
    { at: 0.62, stage: "BINDING SHELL",  done: () => !!document.querySelector(".TitleBar, .TopBar, .SuperNav") || divCount() > 22 },
    { at: 0.82, stage: "MOUNTING UI",    done: (now) => { const ok = !!document.querySelector(".ContentFrame, .BrowserWrapper, .MainPanel") || divCount() > 45; if (ok && !frameAt) frameAt = now; return ok; } },
    { at: 1.00, stage: "SESSION READY",  done: uiReady },
  ];

  // Live telemetry
  const cores = navigator.hardwareConcurrency || 8;
  const res = `${screen.width}x${screen.height}@${Math.round((window.devicePixelRatio || 1) * 100)}%`;
  const lang = (() => { try { return cs.getPropertyValue("--faded-lang").trim() || "tr"; } catch { return "tr"; } })();
  const isFlatBoot = cs.getPropertyValue("--faded-color-mode").trim().replace(/["']/g, "").toLowerCase() === "flat";
  let savedAccent = isFlatBoot
    ? (cs.getPropertyValue("--faded-user-accent").trim() || "#9A9A9E")
    : (cs.getPropertyValue("--faded-accent").trim() || "#9A9A9E");
  try { savedAccent = localStorage.getItem("gd-accent") || savedAccent; } catch {}
  const getAppCount = () => { try { return shared?.appStore?.allApps?.length || 0; } catch { return 0; } };

  // IMPORTANT: No leading "." before Steam class names in display text, so Millennium reclass
  // never rewrites human-readable boot logs into obfuscated webpack hashes!
  const buildFadedLogs = () => [
    ["[BOOT]", "boot", "FADED//OS v0.6.0 (Millennium CEF Runtime) :: boot_sequence"],
    ["[SYS ]", "info", `display=${res} | cpu_threads=${cores} | locale=${lang}`],
    ["[SYS ]", "info", "origin=https://steamloopback.host | compositor=gpu-accelerated"],
    ["[VFS ]", "vfs",  "mount /steamui/skins/Faded -> overlayfs (rw, fast-mmap)"],
    ["[VFS ]", "vfs",  "parse skin.json (name=\"Faded\", ver=\"0.6.0\", patches=29, options=71)"],
    ["[ OK ]", "ok",   "manifest verified: RootColors=root-colors.css | WebKit=webkit.css"],
    ["[CSS ]", "css",  "cascade [1/4] -> foundation layer (main.css)"],
    ["[CSS ]", "css",  "  + root-colors.css       (user palette & custom accent slots)"],
    ["[CSS ]", "css",  "  + colors.css            (oklch & color-mix semantic tokens)"],
    ["[CSS ]", "css",  "  + dynamic-accent.css    (atomic live palette --faded-live-*)"],
    ["[CSS ]", "css",  "  + tokens.css            (1003 spacing, radius & motion tokens)"],
    ["[CSS ]", "css",  "  + base.css              (typography reset & scrollbars)"],
    ["[CSS ]", "css",  "  + background.css        (static ambient gradient, 0ms blur)"],
    ["[ OK ]", "ok",   `foundation palette locked -> active accent ${savedAccent}`],
    ["[CSS ]", "css",  "cascade [2/4] -> component primitives"],
    ["[CSS ]", "css",  "  + components/button.css   (primary / secondary / pill controls)"],
    ["[CSS ]", "css",  "  + components/card.css     (cover elevation & press fx)"],
    ["[CSS ]", "css",  "  + components/panel.css    (smoked glass cards, zero reflow)"],
    ["[CSS ]", "css",  "  + components/status.css   (online / in-game / away rings)"],
    ["[CSS ]", "css",  "  + components/input.css    (search capsule & Family PIN slots)"],
    ["[CSS ]", "css",  "  + components/nav.css      (SuperNav tabs & sidebar rows)"],
    ["[CSS ]", "css",  "  + components/menu.css     (context menus & AddGame FAB)"],
    ["[CSS ]", "css",  "  + components/progress.css (download & achievement tracks)"],
    ["[CSS ]", "css",  "  + components/window.css   (titlebar, drag-area & win controls)"],
    ["[CSS ]", "css",  "  + components/toast.css    (desktop notification glass shell)"],
    ["[ OK ]", "ok",   "11 UI component sheets compiled to Blink StyleEngine"],
    ["[CSS ]", "css",  "cascade [3/4] -> client section layers"],
    ["[CSS ]", "css",  "  + sections/library.css      (dock, home shelves & scroll-top)"],
    ["[CSS ]", "css",  "  + sections/downloads.css    (throughput graph & queue rows)"],
    ["[CSS ]", "css",  "  + sections/store.css        (browser view & store chrome)"],
    ["[CSS ]", "css",  "  + sections/friends.css      (chat tabs & message bubbles)"],
    ["[CSS ]", "css",  "  + sections/friends-list.css (avatar cards & lobby banners)"],
    ["[CSS ]", "css",  "  + sections/settings.css     (paged dialog & toggles)"],
    ["[CSS ]", "css",  "  + sections/boot.css         (hacknet terminal bootloader)"],
    ["[CSS ]", "css",  "  + sections/plugins.css      (Extendium / HLTB / Auto-Claim)"],
    ["[CSS ]", "css",  "  + sections/millennium.css   (theme editor sidebar)"],
    ["[CSS ]", "css",  "  + sections/overlay.css      (in-game overlay backdrop)"],
    ["[CSS ]", "css",  "cascade [4/4] -> glass engine & compatibility map"],
    ["[CSS ]", "css",  "  + selectors.css             (Steam build selector adapter)"],
    ["[CSS ]", "css",  "  + sections/faded-root.css   (--gd-glass #0C0D13, --gd-card #08090E)"],
    ["[CSS ]", "css",  "  + sections/faded-library.css [172.7 KB] (dual-pane smoked glass)"],
    ["[CODE]", "code", "    AppDetailsTransitionGroup -> smoked-glass (44% / 52% / 60%)"],
    ["[CODE]", "code", "    ReactVirtualized__List row -> 0ms hover & ellipsis clipping"],
    ["[CODE]", "code", "    #gd-art / #gd-art-prev     -> contain: strict, will-change: opacity"],
    ["[ OK ]", "ok",   "faded-library.css mounted (0 live backdrop-filter, 0 sidebar :has)"],
    ["[VFS ]", "vfs",  "link active user presets (options/*)"],
    ["[CSS ]", "css",  "  + options/presets/faded.css       (warm dark accent stops)"],
    ["[CSS ]", "css",  "  + options/perf-balanced.css       (--faded-decor: 0, 30fps WebGL)"],
    ["[CSS ]", "css",  "  + options/tabs-center.css         (centered SuperNav pills)"],
    ["[CSS ]", "css",  "  + options/menu-vhs.css            (VHS RGB menu hover reveal)"],
    ["[CSS ]", "css",  "  + options/faded-list-left.css     (left-docked game sidebar)"],
    ["[CSS ]", "css",  "  + options/lang-tr.css             (Turkish localization active)"],
    ["[CSS ]", "css",  "  + options/boot-hacknet.css        (Hacknet boot mode active)"],
    ["[CSS ]", "css",  "  + web-fonts.css                   (Inter-Variable.ttf, swap)"],
    ["[ OK ]", "ok",   "condition stylesheets scoped per target window"],
    ["[VFS ]", "vfs",  "index webkit.css -> Store & Community webview bundle"],
    ["[CSS ]", "css",  "  + store-home.css + store-explore.css + store-search.css"],
    ["[CSS ]", "css",  "  + store-wishlist.css + store-checkout.css + store-app.css"],
    ["[CSS ]", "css",  "  + community.css + community-profile.css + community-inventory.css"],
    ["[CSS ]", "css",  "  + community-market.css + community-workshop.css + url-capsule.css"],
    ["[ OK ]", "ok",   "WebKit stylesheet graph ready (Store / Market / Profile)"],
    ["[JS  ]", "js",   "exec js/client-main.js -> ES module bootstrap"],
    ["[JS  ]", "js",   "  import js/boot-reveal.js          (active framebuffer bootloader)"],
    ["[JS  ]", "js",   "  import js/client-classes.js       (win32 native Millennium reclass)"],
    ["[JS  ]", "js",   "  import js/main.js                 (17 client runtime modules)"],
    ["[JS  ]", "js",   "  -> js/dynamic-accent.js           (atomic :root palette bridge)"],
    ["[CODE]", "code", "     __fadedSyncDynamicAccent() :: single-frame variable commit"],
    ["[JS  ]", "js",   "  -> js/spotlight.js                (cursor glow controller)"],
    ["[JS  ]", "js",   "  -> js/menu-gap.js                 (scoped submenu gap aligner)"],
    ["[JS  ]", "js",   "  -> js/pin-slots.js                (Family View 4-cell PIN UI)"],
    ["[JS  ]", "js",   "  -> js/cover-tilt.js               (cover lift / 3D perspective)"],
    ["[JS  ]", "js",   "  -> js/cover-hold.js               (cover press fx handler)"],
    ["[JS  ]", "js",   "  -> js/library-scroll.js           (native/smooth wheel physics)"],
    ["[JS  ]", "js",   "  -> js/achievement-progress.js     (GPU translateX progress bars)"],
    ["[JS  ]", "js",   "  -> js/page-curtain.js             (0ms instant tab pass-through)"],
    ["[JS  ]", "js",   "  -> js/fab.js                      (BroadcastChannel AddGame bridge)"],
    ["[JS  ]", "js",   "  -> js/header-compact.js           (SuperNav ResizeObserver sync)"],
    ["[JS  ]", "js",   "  -> js/settings-l10n.js            (11-language dynamic l10n)"],
    ["[JS  ]", "js",   "  -> js/live-settings.js            (real-time condition broadcast)"],
    ["[JS  ]", "js",   "  -> js/custom-wordmark.js          (header wordmark store)"],
    ["[JS  ]", "js",   "  -> js/extendium-bridge.js         (URLBar extension bridge)"],
    ["[JS  ]", "js",   "  -> js/plugin-toolbar.js           (Auto-Claim slot observer)"],
    ["[ OK ]", "ok",   "main.js runtime graph linked (0 syntax errors)"],
    ["[MEM ]", "mem",  "init js/faded-cache.js -> GPU/RAM LRU allocator"],
    ["[CODE]", "code", "  BUDGET = 32 MB (~145 pre-blurred 320x180 ImageBitmaps)"],
    ["[CODE]", "code", "  MAX_PERSIST = 600 (IndexedDB compressed WebP q=0.72)"],
    ["[MEM ]", "mem",  "open IndexedDB://faded-theme-cache (store=art, index=t)"],
    ["[ OK ]", "ok",   "faded-cache online (evict=92%, idle_concurrency=1)"],
    ["[JS  ]", "js",   "init js/faded-library.js [193.8 KB] -> artwork & accent engine"],
    ["[GPU ]", "gpu",  "alloc #gd-art-prev <canvas 320x180 alpha:false> (back plane)"],
    ["[GPU ]", "gpu",  "alloc #gd-art      <canvas 320x180 alpha:false> (front plane)"],
    ["[CODE]", "code", "  bakeBlurredArt(): blur(7px) saturate(1.48) -> ImageBitmap"],
    ["[CODE]", "code", "  paint(): double-rAF GPU opacity crossfade (0 forced reflows)"],
    ["[CODE]", "code", "  readCssOpts(): 3000ms cached option snapshot (23 tokens)"],
    ["[JS  ]", "js",   "load localStorage[gd-app-accents-v9] -> 0ms game accent map"],
    ["[JS  ]", "js",   "load localStorage[gd-last-accent-v9] -> fallback palette"],
    ["[JS  ]", "js",   "attach pointerover (GameListEntry -> row --gd-own tint)"],
    ["[JS  ]", "js",   "attach TopQuickButtons (AddGame, Downloads, Friends)"],
    ["[JS  ]", "js",   "attach HomeBuilder (greeting, stats, fortnight bar, Continue)"],
    ["[JS  ]", "js",   "attach IdleStillEngine (#gd-still clock & artwork drift)"],
    ["[JS  ]", "js",   "defer warmRecent(8) -> T+20s idle | reclassCheck -> T+10s idle"],
    ["[ OK ]", "ok",   "faded-library runtime bound to SharedJSContext"],
    ["[JS  ]", "js",   "init js/library-hero-gif.js -> custom hero & crop editor"],
    ["[MEM ]", "mem",  "open IndexedDB://faded-theme-media (store=media, max=50MB)"],
    ["[CODE]", "code", "  knownKeys = Set(getAllKeys) // O(1) instant skip on switch"],
    ["[ OK ]", "ok",   "custom hero & animated GIF pipeline armed"],
    ["[SYNC]", "sync", "register WebKit hooks -> store.steampowered.com / steamcommunity.com"],
    ["[JS  ]", "js",   "  bind js/url-capsule.js         (address bar + lazy market loader)"],
    ["[JS  ]", "js",   "  bind js/store-router.js        (SPA wishlist navigation watcher)"],
    ["[JS  ]", "js",   "  bind js/store-app.js           (store-app library hero & playbar)"],
    ["[JS  ]", "js",   "  bind js/store-home.js          (split-title & featured layout)"],
    ["[JS  ]", "js",   "  bind js/store-search.js        (aurora header & filters)"],
    ["[JS  ]", "js",   "  bind js/store-wishlist.js      (virtualized wishlist palette)"],
    ["[JS  ]", "js",   "  bind js/screen-accent-page.js  (Oklab 36-bin chromatic sampler)"],
    ["[JS  ]", "js",   "  bind js/faded-market.js        (CS2 orderbook & TR search)"],
    ["[JS  ]", "js",   "  bind js/client-friends.js      (halftone canvas & presence)"],
    ["[JS  ]", "js",   "  bind js/client-toast.js        (smoked glass toast + mini-profile)"],
    ["[ OK ]", "ok",   "all 21 skin.json patch hooks active"],
    ["[GPU ]", "gpu",  "verify Chromium Skia / ANGLE D3D11 compositor surface"],
    ["[GPU ]", "gpu",  "  rasterizer=hardware | subpixel-aa=on | vsync=locked"],
    ["[GPU ]", "gpu",  "  backdrop-filter audit: Library=0, Dock=0, ScrollTop=0 -> PASS"],
    ["[GPU ]", "gpu",  "  invalidation audit: StoreTemplate=0, OuterFrame=0 -> PASS"],
    ["[GPU ]", "gpu",  "  virtual-list audit: sidebar :has()=0, hover=0ms -> PASS"],
    ["[GPU ]", "gpu",  "  menu-gap audit: body style-attr observer=OFF -> PASS"],
    ["[SYNC]", "sync", "connect SharedJSContext::SteamUIStore.WindowStore"],
    ["[SYNC]", "sync", "connect SharedJSContext::appStore.GetAppOverviewByAppID()"],
    ["[SYNC]", "sync", "connect SharedJSContext::appDetailsStore.GetHeroImages()"],
    ["[SYNC]", "sync", "connect SharedJSContext::appAchievementProgressCache"],
    ["[SYNC]", "sync", "connect SharedJSContext::downloadsStore.m_DownloadOverview"],
    ["[SYNC]", "sync", "connect SharedJSContext::collectionStore.BIsHidden()"],
    ["[SYNC]", "sync", "connect SharedJSContext::MainWindowBrowserManager"],
    ["[CODE]", "code", "  browser.on('message') -> faded-visible-screen-accent OK"],
    ["[CODE]", "code", "  IPC bridge: SteamClient.BrowserView.PostMessageToParent OK"],
    ["[ OK ]", "ok",   "SharedJSContext telemetry & IPC channels established"],
    ["[VFS ]", "vfs",  "verify Inter-Variable.ttf [856 KB] & Unbounded-Variable.ttf [760 KB]"],
    ["[VFS ]", "vfs",  "verify SVG vector mask atlas (SuperNav x5, TitleBar x6, PlayBar x3)"],
    ["[MEM ]", "mem",  "hydrating Oklab perceptual chroma curve (55% preservation)"],
    ["[CODE]", "code", "  rgbToOklab -> [L, a, b] -> hsl2rgb -> WCAG contrast check"],
    ["[CODE]", "code", "  --gd-accent-fill: linear-gradient(135deg in oklab, c1, mid, c2)"],
    ["[ OK ]", "ok",   "perceptual two-tone accent math online"],
    ["[SYNC]", "sync", "binding keyboard navigation (ArrowUp/ArrowDown -> 45ms navOnly)"],
    ["[SYNC]", "sync", "binding BroadcastChannel mesh (visual-settings, wordmark, fab)"],
    ["[CSS ]", "css",  "applying smoked-glass game pane (44% -> 52% -> 60% translucency)"],
    ["[CSS ]", "css",  "clearing opaque Steam game-page wrappers (OverviewPanel / Scroll)"],
    ["[CSS ]", "css",  "enabling TopCapsule hero fade mask & aligned ColumnContainer"],
    ["[CSS ]", "css",  "styling PlayBar, LinksSection chips & floating Activity cards"],
    ["[CSS ]", "css",  "styling left game sidebar & Millennium settings smoked panes"],
    ["[ OK ]", "ok",   "all client visual surfaces painted & composited"],
    ["[JS  ]", "js",   "Market TR diacritic normalizer (kabus->Kâbus, kagit->Kâğıt) OK"],
    ["[JS  ]", "js",   "Market SSR parser (#valve-ssr-data -> item_nameid + depth) OK"],
    ["[GPU ]", "gpu",  "preflight: frame_time < 4.2ms | forced_reflows = 0 -> PASS"],
    ["[ OK ]", "ok",   "Faded v0.6.0 subsystems nominal — handing off to Steam Desktop"],
  ];

  const LOGS = isHacknet ? buildFadedLogs() : [];

  const setSlit = (p, ms, ease) => {
    if (isHacknet) {
      if (fillEl) fillEl.style.transform = `scaleX(${Math.max(0, Math.min(1, p)).toFixed(3)})`;
      if (pctEl) pctEl.textContent = `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`;
      return;
    }
    const cap = `scaleY(${(1 - p).toFixed(3)})`;
    for (const k of ["t", "b"]) {
      parts[k].style.transitionDuration = `${ms}ms`;
      parts[k].style.transitionTimingFunction = ease;
      parts[k].style.transform = cap;
    }
  };
  const setOpen = (o, ms, ease) => {
    if (isHacknet) return;
    const side = `scaleX(${(1 - o).toFixed(3)})`;
    for (const k of ["l", "r"]) {
      parts[k].style.transitionDuration = `${ms}ms`;
      parts[k].style.transitionTimingFunction = ease;
      parts[k].style.transform = side;
    }
  };
  setSlit(0, 0, "linear");
  setOpen(0, 0, "linear");

  const MAX_VISIBLE_LINES = 58;
  const makeLineNode = (tag, kind, msg, tsSec, withCursor = false) => {
    const line = document.createElement("div");
    line.className = kind === "code" ? "faded-boot__line faded-boot__line--code" : "faded-boot__line";
    if (kind === "prompt") {
      const pSpan = document.createElement("span");
      pSpan.className = "faded-boot__prompt";
      pSpan.textContent = tag;
      line.append(pSpan, document.createTextNode(" " + msg));
    } else {
      const ts = document.createElement("span");
      ts.className = "faded-boot__ts";
      ts.textContent = `[${tsSec}] `;
      line.append(ts);
      if (tag) {
        const badge = document.createElement("span");
        badge.className = `faded-boot__${kind}`;
        badge.textContent = tag;
        line.append(badge, document.createTextNode(" "));
      }
      line.append(document.createTextNode(msg));
    }
    if (withCursor) {
      const cur = document.createElement("span");
      cur.className = "faded-boot__cursor";
      line.append(cur);
    }
    return line;
  };

  const t0 = performance.now();
  const minShow = cssNum("--faded-boot-min", 220);
  // Soft, fast boot cascade that releases Store/WebView on first DOM/URL commit (never waits for window.load)
  const effectiveMinShow = isHacknet ? 650 : Math.min(minShow, 240);
  const limit = 1200; // hard fail-safe cap so Store/Steam never hangs behind boot screen
  const OPEN_MS = Math.min(Math.round(cssNum("--faded-boot-open", 0.24) * 1000), 260);
  const EASE_SLIT = "cubic-bezier(0.22, 1, 0.36, 1)";
  const EASE_OPEN = "cubic-bezier(0.65, 0, 0.35, 1)";

  let reached = 0, progress = 0, shownP = 0, opening = false, lastHide = 0, rafId = 0;
  let logIdx = 0, liveEmitted = false;

  // Populate initial 14 lines synchronously so frame 0 is NEVER a blank black screen!
  if (isHacknet && logEl) {
    const initFrag = document.createDocumentFragment();
    while (logIdx < 14 && logIdx < LOGS.length) {
      const [t, k, m] = LOGS[logIdx++];
      initFrag.append(makeLineNode(t, k, m, "  0.000"));
    }
    logEl.append(initFrag);
    if (countEl) countEl.textContent = `${String(logIdx).padStart(3, "0")}/${LOGS.length} MODULES`;
    setSlit(0.08, 0, "linear");
  }

  const finish = () => {
    if (opening) return;
    opening = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }

    if (isHacknet) {
      const elapsed = ((performance.now() - t0) / 1000).toFixed(3);
      const frag = document.createDocumentFragment();
      // Flush any last few lines smoothly
      const remStart = Math.max(logIdx, LOGS.length - 4);
      for (let i = remStart; i < LOGS.length; i++) {
        const [t, k, m] = LOGS[i];
        frag.append(makeLineNode(t, k, m, elapsed.padStart(7, " ")));
      }
      const apps = getAppCount();
      const sheets = document.styleSheets ? document.styleSheets.length : 0;
      const totalLogs = LOGS.length;
      frag.append(makeLineNode("[SYNC]", "sync", `stylesheets=${sheets} | library_apps=${apps || "ready"} | boot=${elapsed}s`, elapsed.padStart(7, " ")));
      frag.append(makeLineNode("root@faded-steam:~#", "prompt", "exec steam_ui --theme=Faded --ready", elapsed.padStart(7, " "), true));
      logEl.append(frag);
      while (logEl.children.length > MAX_VISIBLE_LINES) logEl.firstChild.remove();
      if (metaEl) metaEl.textContent = `T+${elapsed}s`;
      if (countEl) countEl.textContent = `${totalLogs}/${totalLogs} MODULES`;
      if (stageEl) stageEl.textContent = "SESSION READY";
      LOGS.length = 0;
      STEPS.length = 0;
      setSlit(1, 140, EASE_SLIT);

      // Soft, silky 340ms dissolve into the fully mounted Steam Library
      setTimeout(() => {
        box.classList.add("is-open");
        showView();
        setTimeout(() => {
          box.remove();
          logEl = null;
          metaEl = null;
          countEl = null;
          stageEl = null;
          box = null;
        }, 360);
      }, 60);
      return;
    }

    LOGS.length = 0;
    STEPS.length = 0;
    setSlit(1, OPEN_MS, EASE_OPEN);
    setOpen(1, OPEN_MS, EASE_OPEN);
    box.classList.add("is-open");
    setTimeout(() => { showView(); box.remove(); box = null; }, OPEN_MS + 40);
  };

  const fuse = setTimeout(finish, limit);

  const frame = (now) => {
    if (opening) return;
    const elapsed = now - t0;

    // Advance milestones cleanly without ever getting blocked by a missing class
    for (let i = reached; i < STEPS.length; i++) {
      if (STEPS[i].done(now)) reached = i + 1;
      else break;
    }
    const readyNow = uiReady(now);
    if (readyNow) reached = STEPS.length;

    const stageIdx = Math.min(reached, STEPS.length - 1);
    const timeFrac = Math.min(1, elapsed / effectiveMinShow);
    const stepFrac = reached > 0 ? STEPS[reached - 1].at : 0.1;
    // Smooth continuous glide 0 -> 98% over ~850ms (never stalls at 48%!)
    const targetP = readyNow
      ? Math.min(1, Math.max(0.2, timeFrac))
      : Math.min(0.94, Math.max(stepFrac, timeFrac * 0.92));
    progress = Math.max(progress, targetP);

    if (isHacknet) {
      const tsSec = (elapsed / 1000).toFixed(3).padStart(7, " ");
      if (metaEl) metaEl.textContent = `T+${(elapsed / 1000).toFixed(3)}s`;
      if (stageEl) stageEl.textContent = STEPS[stageIdx].stage;

      // Smooth continuous ~200 lines/sec stream across the full ~850ms boot (4-5 pages total!)
      const desiredIdx = Math.min(LOGS.length, 14 + Math.floor(elapsed * 0.21));
      if (desiredIdx > logIdx) {
        const frag = document.createDocumentFragment();
        let pushed = 0;
        while (logIdx < desiredIdx && pushed < 8) {
          const [t, k, m] = LOGS[logIdx++];
          frag.append(makeLineNode(t, k, m, tsSec));
          pushed++;
        }
        if (!liveEmitted && logIdx >= Math.floor(LOGS.length * 0.55)) {
          const apps = getAppCount();
          if (apps > 0) {
            liveEmitted = true;
            frag.append(makeLineNode("[ OK ]", "ok", `Steam appStore hydrated -> ${apps} library entries indexed.`, tsSec));
          }
        }
        logEl.append(frag);
        while (logEl.children.length > MAX_VISIBLE_LINES) logEl.firstChild.remove();
        if (countEl) countEl.textContent = `${String(logIdx).padStart(3, "0")}/${LOGS.length} MODULES`;
      }
    }

    if (progress - shownP > 0.01 || progress >= 1) {
      shownP = progress;
      setSlit(progress, isHacknet ? 110 : 200, EASE_SLIT);
    }

    if (now - lastHide > 180) {
      lastHide = now;
      if (browserRoute()) hideView();
    }

    if ((readyNow && elapsed >= effectiveMinShow) || elapsed >= limit) {
      clearTimeout(fuse);
      finish();
      return;
    }
    rafId = requestAnimationFrame(frame);
  };

  rafId = requestAnimationFrame(frame);
})();