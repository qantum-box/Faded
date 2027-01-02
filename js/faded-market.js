// faded-market.js — Cohesive Faded Market Engine:
// 1. Safe Structural DOM Classifier (preserves item rarity colors, breadcrumbs, & full-width cards)
// 2. Zero-Quota SSR + DOM Live Sold & Listed Items Bar (never burns /market/search/render/ quota on boot)
// 3. Universal ALL-Steam Market Search (Turkish circumflex normalization + /search/render/ + React SSR /market/search?q= fallback)
// 4. Main-Page Real-Time Item Market Analyzer (User-Only Watchlist + Referer-Authenticated Order Book, Listings & Live Activity)
// 5. Universal Faded Trader Tools (All-Market Watchlist Adder, 1-Click Card Pin/Analyze, Wear Filters, Flip Calc)

(() => {
  "use strict";
  if (window.__fadedMarketLoaded) return;
  window.__fadedMarketLoaded = true;

  function isMarketHost() {
    return window.location?.hostname === "steamcommunity.com";
  }
  function isMarketPage() {
    return isMarketHost() && Boolean(window.location?.pathname?.startsWith("/market"));
  }
  function isMarketHomePage() {
    if (!isMarketPage()) return false;
    const p = (window.location.pathname || "").replace(/\/+$/, "");
    return p === "/market";
  }
  function isMarketListingPage() {
    return isMarketPage() && window.location.pathname.includes("/market/listings/");
  }
  function isMarketMultiBuyPage() {
    return isMarketPage() && /^\/market\/multibuy(?:\/|$)/i.test(window.location.pathname || "");
  }
  if (!isMarketHost()) return;

  const PREFS_KEY = "faded_market_prefs_v4";
  const WATCH_KEY = "faded_market_watchlist_v2";
  const ROLE_ATTR = "data-faded-mkt-role";
  const DEFAULT_PREFS = { ticker: "on", analyzer: "on", compact: false };

  // Dynamic 11-language Market & Trader Tools localization.
  // English is inline (0 KB extra); all other 10 languages load lazily via js/l10n/market/<code>.js.
  const EN_MARKET = Object.freeze({
    defaultGame: "Steam Market",
    defaultItem: "Item",
    communityMarket: "Steam Community Market",
    cardAnTitle: "Load into Live Market Analyzer",
    cardWatchAdd: "Add to Watchlist",
    cardWatchRemove: "Remove from Watchlist",
    toggleOn: "On",
    toggleOff: "Off",
    rateUnit: "+{n}/min",
    kindSold: "SOLD",
    kindListed: "NEW LISTING",
    kindPurchased: "PURCHASED",
    kindBid: "BUY ORDER",
    dropTitle: "{name} — Click: Live Analyzer / Ctrl+Click: Listing Page",
    tickerAria: "Live Sold Items and Market Counter",
    tickerLive: "LIVE SALES",
    tickerCounterTitle: "Live Steam Market sales flow counter",
    anAria: "Live Market Analyzer",
    anHeading: "Live Market Analyzer",
    anLive: "LIVE • 15s",
    anPaused: "PAUSED",
    anSearchPlaceholder: "Search all of Steam Market or paste URL (AK-47, Dreams & Nightmares…)",
    anSearchGo: "Search",
    anPinAdd: "☆ Watch",
    anPinActive: "★ Watching",
    anPinTitle: "Add / Remove from Watchlist",
    anPause: "Pause",
    anResume: "Resume",
    anOpen: "Open Listing ↗",
    anHeroEmpty: "Search and select an item above",
    anKpiAsk: "Lowest Listing",
    anKpiAskSub: "Instant ask floor",
    anKpiAskTotal: "{n} total listings",
    anKpiBid: "Highest Buy Order",
    anKpiBidSub: "Active buy order",
    anKpiBidTotal: "{n}+ pending orders",
    anKpiSpread: "Spread",
    anKpiSpreadSub: "Bid / ask difference",
    anKpiSpreadPct: "{pct}% spread ratio",
    anKpiNet: "Seller Net (85%)",
    anKpiNetSub: "After 15% Steam fee",
    anKpiVol: "24h Volume & Median",
    anKpiVolUnit: "{n} sold",
    anKpiMedianSub: "Last 24 hours",
    anColAsks: "Live Listings (Asks)",
    anColBids: "Buy Orders & Depth",
    anColEvents: "Live Trade Feed (Buys & Listings)",
    anFeedReady: "READY",
    anEmptyAsks: "Select an item above to view sell listings.",
    anEmptyBids: "Select an item to view buy orders.",
    anEmptyEvents: "Live trade feed starts once an item is selected.",
    anEmptyAsksFail: "Could not fetch active sell levels for this item.",
    anEmptyBidsFail: "Could not fetch active buy orders for this item.",
    anLoadingAsks: "Loading sell listings…",
    anLoadingBids: "Loading buy orders…",
    anLoadingEvents: "Connecting live trade feed…",
    anSearching: "Searching all of Steam Market…",
    anNoMatch: "No matching item found.",
    anNoMatchHint: "No matching market item found. Try a different keyword or listing URL.",
    anQuickLabel: "Quick Select:",
    anQuickEmpty: "No watched items yet — search above and pin with ★ Watch.",
    anSubListings: "{n} listings",
    anQtyOne: "1 listing",
    anDemand: "{n} orders (∑ {cum})",
    evNewListing: "New sell listing",
    evNewListingAdded: "New sell listing added",
    evListedBy: "{user} listed",
    evNewBid: "New buy order",
    evBidBy: "{user} placed a buy order",
    evInstantBuy: "Instant purchase",
    evBoughtBy: "{user} bought",
    evListingSold: "Listing purchased",
    evFloorSold: "Floor level purchased",
    evLowerAsk: "New listing at a lower price",
    evQtySold: "{n} sold",
    evHigherBid: "New higher buy order",
    evLowestAsk: "Lowest active sell listing",
    evActiveBid: "Active instant buy order",
    evMedian24: "24h median price ({vol})",
    evActiveFallback: "active",
    watchEmpty: "Your watchlist is empty. Search any item above to add it.",
    watchRowTitle: "Click: Analyze / Open Listing",
    watchFallback: "Watch",
    watchDelTitle: "Remove",
    toolsAria: "Faded Trader Tools",
    toolsTitle: "Faded Trader Tools — Watchlist & Flip Calculator",
    toolsKbd: "Quick Search",
    toolsWearTitle: "Quick Wear & Rarity Filter",
    wearFN: "Factory New",
    wearMW: "Minimal Wear",
    wearFT: "Field-Tested",
    wearBS: "Battle-Scarred",
    wearST: "StatTrak™ Items",
    wearSouvenir: "Souvenir",
    wearSouvenirTitle: "Souvenir Items",
    wearCase: "Case",
    wearCaseTitle: "Cases",
    wearKnife: "Knife",
    wearKnifeTitle: "Knives",
    toolsWatchTitle: "My Watchlist (All Steam Market)",
    toolsPinCurrent: "+ Add This Item",
    toolsWatchPlaceholder: "Search any item or paste listing URL…",
    toolsTickerLabel: "Live Sales Bar (Top)",
    toolsAnalyzerLabel: "Live Analyzer Terminal",
    toolsCompactLabel: "Compact View",
    calcTitle: "Flip Net Profit & Fee (15%)",
    calcPresetsAria: "Quick Price",
    calcBuyer: "Sell Price",
    calcSeller: "You Receive",
    calcCost: "Buy Cost",
    calcQty: "Qty (×)",
    calcBreakeven: "Breakeven Sell Target",
    calcProfit: "Total Net / Profit",
    watchSearching: "Searching…",
    watchNoMatch: "Item not found.",
    casePriceLabel: "Price",
    casePriceTitle: "Cheapest market price: {price}{wear} · FN: {fnPrice}",
    anOrderBook: "Order book",
    anFeeSub: "Fee: {fee}",
    anMedianVal: "Median: {val}",
    anLevels: "{n} levels",
    anFloor: "FLOOR",
    toolsAdded: "✓ Added",
    evQtyListed: "{n} new listings",
    caseCheapestLabel: "From",
  });

  let mktLang = "en";
  let mktLocale = "en-US";
  let MT = EN_MARKET;
  const monthFmtCache = new Map();

  function tm(key, vars) {
    const raw = (MT && MT[key] != null) ? MT[key] : (EN_MARKET[key] ?? key);
    if (!vars) return raw;
    return String(raw).replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ""));
  }
  window.__fadedMarketTm = tm;

  function formatNum(n) {
    try { return Number(n).toLocaleString(mktLocale); } catch { return String(n); }
  }

  function formatMonthShort(enAbbr) {
    const idx = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }[String(enAbbr || "").toLowerCase()];
    if (idx == null) return enAbbr;
    try {
      let fmt = monthFmtCache.get(mktLocale);
      if (!fmt) {
        fmt = new Intl.DateTimeFormat(mktLocale, { month: "short" });
        monthFmtCache.set(mktLocale, fmt);
      }
      return fmt.format(new Date(2025, idx, 15));
    } catch {
      return enAbbr;
    }
  }

  function applyMarketL10n() {
    // 1. Live Ticker
    const ticker = document.querySelector(".faded-mkt-ticker");
    if (ticker) {
      ticker.setAttribute("aria-label", tm("tickerAria"));
      const lbl = ticker.querySelector(".faded-mkt-ticker-label");
      if (lbl) lbl.textContent = tm("tickerLive");
      const cw = ticker.querySelector(".faded-mkt-ticker-counter-wrap");
      if (cw) cw.title = tm("tickerCounterTitle");
      renderSoldCounterDOM(false);
      if (typeof cachedDropFeed !== "undefined" && Array.isArray(cachedDropFeed) && cachedDropFeed.length > 0) {
        const localized = cachedDropFeed.map((d) => ({
          ...d,
          kindLabel: d.kind === "sold" ? tm("kindSold") : tm("kindListed"),
        }));
        renderTickerCards(localized);
      }
    }
    // 2. Analyzer Terminal
    const an = document.getElementById("faded-mkt-analyzer");
    if (an) {
      an.setAttribute("aria-label", tm("anAria"));
      const setT = (sel, val) => { const el = an.querySelector(sel); if (el) el.textContent = val; };
      setT(".faded-mkt-an-heading", tm("anHeading"));
      setT("[data-an-status]", analyzerState.paused ? tm("anPaused") : tm("anLive"));
      const sInp = an.querySelector("[data-an-search]");
      if (sInp) sInp.placeholder = tm("anSearchPlaceholder");
      setT("[data-an-go]", tm("anSearchGo"));
      const pinBtn = an.querySelector("[data-an-pin]");
      if (pinBtn) pinBtn.title = tm("anPinTitle");
      setT("[data-an-pause]", analyzerState.paused ? tm("anResume") : tm("anPause"));
      setT("[data-an-open]", tm("anOpen"));
      const kpis = an.querySelectorAll(".faded-mkt-an-kpi-label");
      if (kpis[0]) kpis[0].textContent = tm("anKpiAsk");
      if (kpis[1]) kpis[1].textContent = tm("anKpiBid");
      if (kpis[2]) kpis[2].textContent = tm("anKpiSpread");
      if (kpis[3]) kpis[3].textContent = tm("anKpiNet");
      if (kpis[4]) kpis[4].textContent = tm("anKpiVol");
      const heads = an.querySelectorAll(".faded-mkt-an-col-head > span:first-child");
      if (heads[0]) heads[0].textContent = tm("anColAsks");
      if (heads[1]) heads[1].textContent = tm("anColBids");
      if (heads[2]) heads[2].textContent = tm("anColEvents");
      if (!analyzerState.currentItem) renderAnalyzerIdleState(an);
      syncPinButtonState();
      refreshAnalyzerQuickChips();
    }
    // 3. Trader Tools orb & panel
    if (orbEl) {
      orbEl.setAttribute("aria-label", tm("toolsAria"));
      orbEl.title = tm("toolsTitle");
    }
    if (panelEl) {
      panelEl.setAttribute("aria-label", tm("toolsAria"));
      const setP = (sel, val) => { const el = panelEl.querySelector(sel); if (el) el.textContent = val; };
      const kbd = panelEl.querySelector(".faded-mkt-kbd-hint");
      if (kbd) kbd.innerHTML = `<kbd>/</kbd> ${escapeHtml(tm("toolsKbd"))}`;
      const secTitles = panelEl.querySelectorAll(".faded-mkt-panel-sec-title");
      if (secTitles[0]) secTitles[0].textContent = tm("toolsWearTitle");
      if (secTitles[1]) secTitles[1].textContent = tm("toolsWatchTitle");
      const wearMap = {
        "Factory New": ["wearFN"],
        "Minimal Wear": ["wearMW"],
        "Field-Tested": ["wearFT"],
        "Battle-Scarred": ["wearBS"],
        "StatTrak": ["wearST"],
        "Souvenir": ["wearSouvenirTitle", "wearSouvenir"],
        "Case": ["wearCaseTitle", "wearCase"],
        "Knife": ["wearKnifeTitle", "wearKnife"],
      };
      panelEl.querySelectorAll("[data-fm-wear]").forEach((btn) => {
        const spec = wearMap[btn.getAttribute("data-fm-wear")];
        if (!spec) return;
        btn.title = tm(spec[0]);
        if (spec[1]) btn.textContent = tm(spec[1]);
      });
      setP("[data-fm-pin-current]", tm("toolsPinCurrent"));
      const wInp = panelEl.querySelector("[data-fm-watch-search]");
      if (wInp) wInp.placeholder = tm("toolsWatchPlaceholder");
      const rowLabels = panelEl.querySelectorAll(".faded-mkt-panel-label");
      if (rowLabels[0]) rowLabels[0].textContent = tm("toolsTickerLabel");
      if (rowLabels[1]) rowLabels[1].textContent = tm("toolsAnalyzerLabel");
      if (rowLabels[2]) rowLabels[2].textContent = tm("toolsCompactLabel");
      setP("[data-fm-ticker]", prefs.ticker !== "off" ? tm("toggleOn") : tm("toggleOff"));
      setP("[data-fm-analyzer]", prefs.analyzer !== "off" ? tm("toggleOn") : tm("toggleOff"));
      setP("[data-fm-compact]", prefs.compact ? tm("toggleOn") : tm("toggleOff"));
      setP(".faded-mkt-calc-title", tm("calcTitle"));
      const presets = panelEl.querySelector(".faded-mkt-calc-presets");
      if (presets) presets.setAttribute("aria-label", tm("calcPresetsAria"));
      setP('label[for="fm-buyer-input"]', tm("calcBuyer"));
      setP('label[for="fm-seller-input"]', tm("calcSeller"));
      setP('label[for="fm-cost-input"]', tm("calcCost"));
      setP('label[for="fm-qty-input"]', tm("calcQty"));
      const resRows = panelEl.querySelectorAll(".faded-mkt-calc-result-row > span");
      if (resRows[1]) resRows[1].textContent = tm("calcBreakeven");
      if (resRows[2]) resRows[2].textContent = tm("calcProfit");
      renderPanelWatchlist();
    }
    // 4. Card overlay tool buttons
    document.querySelectorAll("[data-fm-card-an]").forEach((b) => { b.title = tm("cardAnTitle"); });
    document.querySelectorAll("[data-fm-card-watch]").forEach((b) => {
      b.title = b.classList.contains("is-active") ? tm("cardWatchRemove") : tm("cardWatchAdd");
    });
  }

  let marketL10nStarted = false;
  function initMarketL10n() {
    if (marketL10nStarted) return;
    marketL10nStarted = true;
    import("./l10n/resolve.js").then((mod) => {
      if (!mod) return;
      const code = mod.resolveLangCode(document.documentElement) || "en";
      mktLang = code;
      mktLocale = mod.getIntlLocale(code) || "en-US";
      if (code === "en") return;
      return mod.loadMarketPack(code).then((pack) => {
        if (pack && typeof pack === "object") {
          MT = { ...EN_MARKET, ...pack };
          applyMarketL10n();
        }
      });
    }).catch(() => {});
  }
  initMarketL10n();
  const DEFAULT_WATCHLIST = [];

  function loadPrefs() {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        ticker: parsed?.ticker === "off" ? "off" : "on",
        analyzer: parsed?.analyzer === "off" ? "off" : "on",
        compact: Boolean(parsed?.compact)
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(nextPrefs) {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(nextPrefs));
    } catch {
      // Ignore WebView storage restrictions
    }
  }

  function loadWatchlist() {
    try {
      const raw = window.localStorage.getItem(WATCH_KEY);
      if (!raw) return DEFAULT_WATCHLIST.map(x => ({ ...x }));
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.slice(0, 24);
      return DEFAULT_WATCHLIST.map(x => ({ ...x }));
    } catch {
      return DEFAULT_WATCHLIST.map(x => ({ ...x }));
    }
  }

  function saveWatchlist(list) {
    try {
      window.localStorage.setItem(WATCH_KEY, JSON.stringify(list.slice(0, 24)));
    } catch {
      // Ignore WebView storage restrictions
    }
  }

  let prefs = loadPrefs();
  let watchlist = loadWatchlist();
  let isMutating = false;

  // =========================================================================
  // Helpers: Formatting, Normalization, SSR Parsing, Currency & Steam AJAX
  // =========================================================================

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shorten(str, maxLen = 32) {
    const clean = String(str || "").replace(/\s+/g, " ").trim();
    return clean.length > maxLen ? clean.slice(0, maxLen - 1).trimEnd() + "…" : clean;
  }

  // Accent/diacritic-insensitive normalization so Turkish "Kabuslar" matches "Kâbuslar"
  function normalizeQuery(str) {
    return String(str || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/[âàáä]/g, "a")
      .replace(/[îìíïı]/g, "i")
      .replace(/[ûùúü]/g, "u")
      .replace(/[ôòóö]/g, "o")
      .replace(/[ş]/g, "s")
      .replace(/[ğ]/g, "g")
      .replace(/[ç]/g, "c")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Pre-normalize common Turkish Steam circumflex terms BEFORE the 1st network call
  // so e.g. "rüyalar ve kabuslar kasası" matches "Rüyalar ve Kâbuslar Kasası" on request #1.
  function preNormalizeSteamQuery(raw) {
    return String(raw || "")
      .trim()
      .replace(/\bkabus(\w*)/gi, "Kâbus$1")
      .replace(/\byadigar(\w*)/gi, "Yadigâr$1")
      .replace(/\bhikaye(\w*)/gi, "Hikâye$1")
      .replace(/\bruzgar(\w*)/gi, "Rüzgâr$1")
      .replace(/\bkagit(\w*)/gi, "Kâğıt$1")
      .replace(/\bkağıt(\w*)/gi, "Kâğıt$1");
  }

  function parseSteamMarketUrl(input) {
    const raw = String(input || "").trim();
    const m = raw.match(/\/market\/listings\/(\d+)\/([^/?#]+)/i);
    if (!m) return null;
    try {
      const appid = Number(m[1]);
      const hashName = decodeURIComponent(m[2]);
      if (appid > 0 && hashName) {
        return { appid, hashName, name: hashName, game: tm("defaultGame"), img: "", price: "" };
      }
    } catch {
      return null;
    }
    return null;
  }

  function formatTimeHMS(date = new Date()) {
    return (
      String(date.getHours()).padStart(2, "0") + ":" +
      String(date.getMinutes()).padStart(2, "0") + ":" +
      String(date.getSeconds()).padStart(2, "0")
    );
  }

  function formatCompactHistoryDate(raw) {
    const clean = String(raw || "").replace(/:\s*\+0$/, "").trim();
    const m = clean.match(/^([A-Za-z]{3})\s+(\d{1,2})\s+\d{4}\s+(\d{1,2})/);
    if (m) {
      const mon = formatMonthShort(m[1]);
      const day = String(Number(m[2]));
      const hh = String(Number(m[3])).padStart(2, "0");
      return `${day} ${mon} ${hh}:00`;
    }
    const hm = clean.match(/(\d{1,2}:\d{2})/);
    if (hm) return hm[1];
    return formatTimeHMS();
  }

  function cleanDropText(raw, fallback = "") {
    let s = String(raw || "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/(?:kalıp\s*şablonu|pattern\s*template|boya\s*kataloğu|finish\s*catalog)\s*:?\s*\d*/gi, " ")
      .replace(/(?:aşınma\s*durumu|wear\s*rating|float(?:\s*value)?)\s*:?\s*[\d.,]*/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return s || fallback;
  }

  function resolveDropImage(iconPath, appid, fallbackLarge = "") {
    const primary = econImgUrl(iconPath || fallbackLarge, "64fx64f");
    if (primary) return primary;
    const aid = Number(appid || 0);
    if (aid > 0) {
      return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${aid}/capsule_231x87.jpg`;
    }
    return "";
  }

  function econImgUrl(iconPath, size = "64fx64f") {
    if (!iconPath) return "";
    if (/^https?:\/\//i.test(iconPath)) return iconPath;
    return `https://community.fastly.steamstatic.com/economy/image/${iconPath.replace(/^\/+/, "")}/${size}`;
  }

  function normalizeHexColor(c) {
    const raw = String(c || "").replace(/^#/, "").trim();
    if (/^[0-9a-f]{6}$/i.test(raw)) return "#" + raw;
    return "";
  }

  function safeJsonParse(str) {
    if (typeof str !== "string" || !str.trim()) return null;
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  }

  // Decode Steam React <script type="application/json" id="valve-ssr-data"> (including nested stringified queryData)
  function extractValveSsrPayload(docOrHtml) {
    const payloads = [];
    if (docOrHtml === document && window.SSR?.renderContext) {
      payloads.push(window.SSR.renderContext);
      if (typeof window.SSR.renderContext.queryData === "string") {
        const qd = safeJsonParse(window.SSR.renderContext.queryData);
        if (qd) payloads.push(qd);
      } else if (window.SSR.renderContext.queryData) {
        payloads.push(window.SSR.renderContext.queryData);
      }
    }

    let rawScriptText = "";
    if (typeof docOrHtml === "string") {
      const m = docOrHtml.match(/<script[^>]+id=["']valve-ssr-data["'][^>]*>([\s\S]*?)<\/script>/i);
      if (m && m[1]) rawScriptText = m[1];
    } else if (docOrHtml && typeof docOrHtml.querySelector === "function") {
      const el = docOrHtml.querySelector("#valve-ssr-data, script[id='valve-ssr-data']");
      if (el && el.textContent) rawScriptText = el.textContent;
    }

    if (rawScriptText) {
      const parsed = safeJsonParse(rawScriptText);
      if (parsed) {
        payloads.push(parsed);
        const rc = parsed.renderContext || parsed;
        if (rc && typeof rc.queryData === "string") {
          const qd = safeJsonParse(rc.queryData);
          if (qd) payloads.push(qd);
        } else if (rc?.queryData) {
          payloads.push(rc.queryData);
        }
        if (rc && typeof rc.loaderData === "string") {
          const ld = safeJsonParse(rc.loaderData);
          if (ld) payloads.push(ld);
        } else if (rc?.loaderData) {
          payloads.push(rc.loaderData);
        }
      }
    }
    return payloads;
  }

  function steamAjaxFetch(url, referrerUrl = "https://steamcommunity.com/market/") {
    return fetch(url, {
      credentials: "same-origin",
      referrer: referrerUrl,
      referrerPolicy: "strict-origin-when-cross-origin",
      headers: {
        "X-Requested-With": "XMLHttpRequest",
        "Accept": "application/json, text/javascript, */*; q=0.01"
      }
    });
  }

  function detectCurrencyContext() {
    let currency = 0;
    let country = "";
    let language = "";

    const wi = window.g_rgWalletInfo;
    if (wi && Number(wi.wallet_currency) > 0) {
      currency = Number(wi.wallet_currency);
      country = String(wi.wallet_country || "");
    }

    // Read modern Steam React #application_config / [data-userinfo] / [data-config]
    if (!currency || !country || !language) {
      const cfgEl = document.getElementById("application_config") || document.querySelector("[data-userinfo], [data-config]");
      if (cfgEl) {
        const ui = safeJsonParse(cfgEl.getAttribute("data-userinfo") || "");
        const cfg = safeJsonParse(cfgEl.getAttribute("data-config") || "");
        if (!currency && Number(ui?.wallet_currency) > 0) currency = Number(ui.wallet_currency);
        if (!country && (ui?.country_code || cfg?.COUNTRY)) country = String(ui?.country_code || cfg?.COUNTRY || "");
        if (!language && cfg?.LANGUAGE) language = String(cfg.LANGUAGE);
      }
    }

    if (!country && window.g_strCountryCode) country = String(window.g_strCountryCode);
    if (!language && window.g_strLanguage) language = String(window.g_strLanguage);

    if (!currency) {
      const walletEl = document.querySelector('#header_wallet_balance, #marketWalletBalanceAmount, [class*="WalletBalance"]');
      const txt = (walletEl?.textContent || "").trim();
      if (txt.includes("₺") || /\bTL\b/i.test(txt)) currency = 17;
      else if (txt.includes("€")) currency = 3;
      else if (txt.includes("£")) currency = 2;
      else if (txt.includes("₴")) currency = 18;
      else if (txt.includes("₽") || /руб/i.test(txt)) currency = 5;
      else currency = 1;
    }

    if (!language) {
      const docLang = (document.documentElement.lang || navigator.language || "tr").toLowerCase();
      language = docLang.startsWith("tr") ? "turkish" : "english";
    }

    return {
      currency: currency || 1,
      country: (country || "TR").toUpperCase(),
      language: language || "turkish"
    };
  }

  function formatCents(cents, prefix = "$", suffix = "") {
    if (!Number.isFinite(cents) || cents <= 0) return "—";
    const val = (cents / 100).toFixed(2);
    if (suffix) return `${val} ${suffix}`.trim();
    return `${prefix || "$"}${val}`;
  }

  function detectPriceSymbol(sampleText) {
    const s = String(sampleText || "");
    if (s.includes("₺") || /\bTL\b/i.test(s)) return { prefix: "₺", suffix: "" };
    if (s.includes("€")) return { prefix: "€", suffix: "" };
    if (s.includes("£")) return { prefix: "£", suffix: "" };
    if (s.includes("$")) return { prefix: "$", suffix: "" };
    const walletEl = document.querySelector('#header_wallet_balance, #marketWalletBalanceAmount, [class*="WalletBalance"]');
    const w = (walletEl?.textContent || "");
    if (w.includes("₺") || /\bTL\b/i.test(w)) return { prefix: "₺", suffix: "" };
    if (w.includes("€")) return { prefix: "€", suffix: "" };
    if (w.includes("£")) return { prefix: "£", suffix: "" };
    return { prefix: "$", suffix: "" };
  }

  function parseNumericPrice(text) {
    const raw = String(text || "").replace(/[^\d.,]/g, "").trim();
    if (!raw) return NaN;
    const lastComma = raw.lastIndexOf(",");
    const lastDot = raw.lastIndexOf(".");
    let norm = raw;
    if (lastComma > -1 && lastDot > -1) {
      norm = lastComma > lastDot ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, "");
    } else if (lastComma > -1) {
      const decLen = raw.length - lastComma - 1;
      norm = decLen <= 2 ? raw.replace(",", ".") : raw.replace(/,/g, "");
    } else if (lastDot > -1) {
      const decLen = raw.length - lastDot - 1;
      if (decLen !== 2 && decLen !== 1) norm = raw.replace(/\./g, "");
    }
    const n = parseFloat(norm);
    return Number.isFinite(n) ? n : NaN;
  }

  function syncMotionMode() {
    const root = document.documentElement;
    const still = getComputedStyle(root).getPropertyValue("--faded-motion").trim() === "0" ||
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    root.classList.toggle("faded-mkt-still", still);
  }

  function hydrateProfileAccentVars() {
    const root = document.documentElement;
    if (root.style.getPropertyValue("--faded-profile-accent").trim()) return;
    const isHex = v => /^#[0-9a-f]{6}$/i.test(String(v || "").trim());
    let pick = null;
    for (const key of ["gd-steam-profile-wallpaper-v2", "gd-steam-profile-theme-v1"]) {
      try {
        const raw = JSON.parse(window.localStorage.getItem(key) || "null");
        if (raw && isHex(raw.accent)) { pick = raw; break; }
      } catch {}
    }
    if (!pick) {
      try {
        const legacy = JSON.parse(window.localStorage.getItem("gd-profile-accent-v5") || "null");
        if (legacy && isHex(legacy.accent)) pick = legacy;
        else if (Array.isArray(legacy) && isHex(legacy[0])) {
          pick = { accent: legacy[0], second: legacy[2] || legacy[0], mid: legacy[3] || "" };
        }
      } catch {}
    }
    if (pick && isHex(pick.accent)) {
      root.style.setProperty("--faded-profile-accent", pick.accent.trim());
      const second = isHex(pick.second) ? pick.second.trim() : pick.accent.trim();
      root.style.setProperty("--faded-profile-accent-2", second);
      const mid = isHex(pick.mid) ? pick.mid.trim() : pick.accent.trim();
      root.style.setProperty("--faded-profile-accent-mid", mid);
    }
  }

  function applyPrefs() {
    const root = document.documentElement;
    root.classList.add("faded-market");
    root.classList.toggle("faded-mkt-home", isMarketHomePage());
    root.classList.toggle("faded-mkt-listing", isMarketListingPage());
    root.classList.toggle("faded-mkt-multibuy", isMarketMultiBuyPage());
    root.classList.toggle("faded-mkt-compact", Boolean(prefs.compact));
    root.setAttribute("data-faded-mkt-ticker", prefs.ticker);
    hydrateProfileAccentVars();
    syncMotionMode();
    const analyzer = document.getElementById("faded-mkt-analyzer");
    if (analyzer) {
      analyzer.hidden = !isMarketHomePage() || prefs.analyzer === "off";
    }
  }

  function markMarketReady() {
    document.documentElement.classList.add("faded-market-ready");
  }

  function setMarketActive(active) {
    const root = document.documentElement;
    root.classList.toggle("faded-market", active);
    root.classList.toggle("faded-mkt-home", active && isMarketHomePage());
    root.classList.toggle("faded-mkt-listing", active && isMarketListingPage());
    root.classList.toggle("faded-mkt-multibuy", active && isMarketMultiBuyPage());
    root.classList.toggle("faded-mkt-compact", active && Boolean(prefs.compact));
    if (!active) {
      root.classList.remove("faded-mkt-still");
      markMarketReady();
    }
    const ticker = document.querySelector(".faded-mkt-ticker");
    const orb = document.querySelector(".faded-mkt-orb");
    const panel = document.querySelector(".faded-mkt-panel");
    const analyzer = document.getElementById("faded-mkt-analyzer");
    if (ticker) ticker.style.display = active ? "" : "none";
    if (orb) orb.style.display = active ? "" : "none";
    if (analyzer) analyzer.hidden = !active || !isMarketHomePage() || prefs.analyzer === "off";
    if (panel && !active) {
      panel.classList.remove("is-open");
      panel.setAttribute("aria-hidden", "true");
      if (orb) {
        orb.classList.remove("is-open");
        orb.setAttribute("aria-expanded", "false");
      }
    }
  }

  // Note: Do not mutate <html> synchronously before React 19 SSR finishes
  // hydrateRoot(document, ...); init() invokes applyPrefs()/runMarketSync() after hydration.

  // =========================================================================
  // 1. Safe Structural DOM Classifier & Quick 1-Click Card Tools
  // =========================================================================

  function isDocBoundary(el) {
    return !el || el === document.body || el === document.documentElement;
  }

  function findHeroSearchInput() {
    if (isMarketMultiBuyPage()) return null;
    const legacy = document.getElementById("findItemsSearchBox");
    if (legacy) return legacy;

    const inputs = document.querySelectorAll('input:not([type]), input[type="text"], input[type="search"]');
    for (let i = 0; i < inputs.length; i++) {
      const inp = inputs[i];
      if (inp.closest(".faded-mkt-panel, .faded-mkt-orb, .faded-mkt-analyzer, .market_multi_table, #market_multibuy_order_summary")) continue;
      if (inp.classList.contains("market_multi_price") || inp.classList.contains("market_multi_qty")) continue;
      const rect = inp.getBoundingClientRect();
      if (rect.width >= 140 && rect.top >= 0 && rect.top < 460) return inp;
    }
    return null;
  }

  function isSectionBoundary(el) {
    if (isDocBoundary(el)) return true;
    if (el.id === "mainContents" || el.id === "BG_bottom") return true;
    return Boolean(
      el.querySelector('a[href*="/inventory"]') ||
      el.querySelector('a[href*="/market/listings/"]') ||
      el.querySelectorAll("img").length >= 5
    );
  }

  function findSectionAncestor(startEl, stopPredicate) {
    let curr = startEl ? startEl.parentElement : null;
    let best = null;
    while (curr && !isDocBoundary(curr)) {
      if (
        curr.id === "root" ||
        curr.id === "mainContents" ||
        curr.id === "BG_bottom" ||
        curr.id === "BG_top" ||
        curr.classList.contains("responsive_page_content")
      ) {
        break;
      }
      if (stopPredicate && stopPredicate(curr)) break;
      best = curr;
      const rect = curr.getBoundingClientRect ? curr.getBoundingClientRect() : null;
      if (rect && rect.width > 700 && rect.height > 56) return curr;
      curr = curr.parentElement;
    }
    return best;
  }

  function extractItemInfoFromDomCard(card) {
    if (!card) return null;
    const link = card.matches('a[href*="/market/listings/"]')
      ? card
      : card.querySelector('a[href*="/market/listings/"]');
    const href = link?.getAttribute("href") || "";
    const parsed = parseSteamMarketUrl(href);

    const imgs = card.querySelectorAll("img");
    let itemImg = "";
    for (let i = 0; i < imgs.length; i++) {
      const src = imgs[i].src || "";
      if (!src) continue;
      if (src.includes("economy/image") || imgs[i].getBoundingClientRect().width >= 40) {
        itemImg = src;
        break;
      }
    }
    if (!itemImg && imgs[0]?.src) itemImg = imgs[0].src;

    const priceEl = card.querySelector(
      `.AShqAv8lMaM-, .normal_price, .sale_price, .market_listing_price, [${ROLE_ATTR}="item-price-btn"]`
    );
    let price = "";
    if (priceEl) {
      const m = (priceEl.textContent || "").match(/([$€£₺¥]\s*[\d.,]+|[\d.,]+\s*(?:TL|USD|EUR|GBP|руб\.?))/i);
      price = m ? m[0].replace(/\s+/g, " ").trim() : (priceEl.textContent || "").replace(/^En düşük:\s*/i, "").replace(/^Starting at:\s*/i, "").trim();
    }
    if (!price) {
      const m = (card.textContent || "").match(/([$€£₺¥]\s*[\d.,]+|[\d.,]+\s*(?:TL|USD|EUR|GBP|руб\.?))/i);
      if (m) price = m[0].trim();
    }

    const explicitTitle = card.querySelector(".market_listing_item_name")?.textContent?.trim();
    const explicitGame = card.querySelector(".market_listing_game_name")?.textContent?.trim();
    let name = explicitTitle || "";
    let game = explicitGame || "";

    if (!name) {
      const lines = (card.innerText || card.textContent || "")
        .split(/\n+/)
        .map(s => cleanDropText(s))
        .filter(Boolean)
        .filter(s => !/^(⚡|★|☆|En düşük|Starting at|Satıştaki|Quantity|Listing)/i.test(s))
        .filter(s => !/(?:kalıp\s*şablonu|aşınma\s*durumu|pattern\s*template|wear\s*rating|boya\s*kataloğu|finish\s*catalog)/i.test(s))
        .filter(s => !/^[$€£₺¥\d.,\s]+$/.test(s));
      if (lines.length >= 2) {
        name = lines[1].length >= 3 ? lines[1] : lines[0];
        if (!game && lines.length >= 3) game = lines[2];
      } else if (lines.length === 1) {
        name = lines[0];
      }
    }
    name = cleanDropText(name);
    game = cleanDropText(game);
    if (!name && parsed) name = parsed.hashName;
    if (!name) return null;

    const appid = parsed ? parsed.appid : 730;
    return {
      appid,
      hashName: parsed ? parsed.hashName : name,
      name: shorten(name, 42),
      game: shorten(game || tm("defaultGame"), 26),
      price,
      img: itemImg || resolveDropImage("", appid),
      href: href || (parsed ? `https://steamcommunity.com/market/listings/${parsed.appid}/${encodeURIComponent(parsed.hashName)}` : "")
    };
  }

  function attachCardQuickTools(card) {
    if (!card || card.querySelector(":scope > .faded-mkt-card-tools")) return;
    const info = extractItemInfoFromDomCard(card);
    if (!info || !info.hashName) return;

    const tools = document.createElement("div");
    tools.className = "faded-mkt-card-tools";
    const watched = isWatched(info.appid, info.hashName);

    tools.innerHTML = [
      `<button type="button" class="faded-mkt-card-tool-btn" data-fm-card-an title="${escapeHtml(tm("cardAnTitle"))}">⚡</button>`,
      `<button type="button" class="faded-mkt-card-tool-btn${watched ? " is-active" : ""}" data-fm-card-watch title="${escapeHtml(watched ? tm("cardWatchRemove") : tm("cardWatchAdd"))}">${watched ? "★" : "☆"}</button>`
    ].join("");

    tools.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation();
    });

    tools.addEventListener("click", (ev) => {
      const btn = ev.target?.closest?.("button");
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      const fresh = extractItemInfoFromDomCard(card) || info;
      if (btn.hasAttribute("data-fm-card-watch")) {
        toggleWatchlistItem(fresh);
        const nowWatched = isWatched(fresh.appid, fresh.hashName);
        btn.classList.toggle("is-active", nowWatched);
        btn.textContent = nowWatched ? "★" : "☆";
        btn.title = nowWatched ? tm("cardWatchRemove") : tm("cardWatchAdd");
        renderPanelWatchlist();
        refreshAnalyzerQuickChips();
        syncPinButtonState();
      } else if (btn.hasAttribute("data-fm-card-an")) {
        if (isMarketHomePage()) {
          if (prefs.analyzer === "off") {
            prefs.analyzer = "on";
            savePrefs(prefs);
            applyPrefs();
            panelEl?.querySelector?.("[data-fm-analyzer]")?.classList?.add("is-active");
            const anToggle = panelEl?.querySelector?.("[data-fm-analyzer]");
            if (anToggle) anToggle.textContent = tm("toggleOn");
            buildAnalyzerTerminal();
          }
          selectAnalyzerItem(fresh);
          document.getElementById("faded-mkt-analyzer")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } else {
          if (prefs.analyzer === "off") {
            prefs.analyzer = "on";
            savePrefs(prefs);
          }
          try {
            window.sessionStorage.setItem("faded_mkt_pending_an", JSON.stringify(fresh));
          } catch {}
          window.location.href = "https://steamcommunity.com/market/";
        }
      }
    });

    card.appendChild(tools);
  }

  function classifyMarketDOM() {
    const vw = window.innerWidth || document.documentElement.clientWidth || 1200;

    // 1. Hero Outer & Hero Inner (React Market)
    const searchInput = findHeroSearchInput();
    if (searchInput && !searchInput.closest("#BG_top")) {
      const chain = [];
      let curr = searchInput.parentElement;
      while (curr && !isSectionBoundary(curr)) {
        chain.push(curr);
        curr = curr.parentElement;
      }

      if (chain.length > 0) {
        let heroOuter = chain[0];
        for (let i = chain.length - 1; i >= 0; i--) {
          const rect = chain[i].getBoundingClientRect();
          if (rect.width >= vw * 0.85 && rect.height <= 180) {
            heroOuter = chain[i];
            break;
          }
        }
        if (heroOuter === chain[0]) {
          for (let i = chain.length - 1; i >= 0; i--) {
            const rect = chain[i].getBoundingClientRect();
            if (rect.height <= 180) {
              heroOuter = chain[i];
              break;
            }
          }
        }

        heroOuter.setAttribute(ROLE_ATTR, "hero-outer");
        searchInput.setAttribute(ROLE_ATTR, "hero-search-input");

        const advSearchContainers = [
          searchInput.parentElement,
          searchInput.parentElement?.parentElement,
          searchInput.parentElement?.parentElement?.parentElement
        ];
        for (let c = 0; c < advSearchContainers.length; c++) {
          const box = advSearchContainers[c];
          if (!box || box === heroOuter || !heroOuter.contains(box)) continue;
          const siblings = box.children;
          let foundAdv = false;
          for (let s = 0; s < siblings.length; s++) {
            const sib = siblings[s];
            if (sib === searchInput || sib.contains(searchInput) || sib.querySelector("h1")) continue;
            const candidate = sib.matches('a, button, [role="button"]') ? sib : sib.querySelector('a, button, [role="button"]') || sib;
            if (!candidate || candidate.contains(searchInput) || candidate.querySelector("h1")) continue;
            const txt = (candidate.textContent || "").trim();
            if (txt.length >= 4 && txt.length <= 32) {
              candidate.setAttribute(ROLE_ATTR, "hero-adv-btn");
              foundAdv = true;
              break;
            }
          }
          if (foundAdv) break;
        }

        let searchBox = null;
        let walk = searchInput.parentElement;
        for (let step = 0; step < 2 && walk && walk !== heroOuter && heroOuter.contains(walk); step++) {
          if (walk.querySelector("h1") || walk.querySelector(`[${ROLE_ATTR}="hero-adv-btn"]`)) break;
          const wRect = walk.getBoundingClientRect();
          if (wRect.height > 64) break;
          searchBox = walk;
          walk = walk.parentElement;
        }
        if (searchBox) {
          searchBox.setAttribute(ROLE_ATTR, "hero-search-box");
          let inner = searchInput.parentElement;
          while (inner && inner !== searchBox && searchBox.contains(inner)) {
            inner.setAttribute(ROLE_ATTR, "hero-search-inner");
            inner = inner.parentElement;
          }
        }

        for (let i = 0; i < chain.length; i++) {
          if (chain[i] === heroOuter) break;
          const existingRole = chain[i].getAttribute(ROLE_ATTR);
          if (existingRole === "hero-search-box" || existingRole === "hero-search-inner") continue;
          const rect = chain[i].getBoundingClientRect();
          if (rect.width > 420 && rect.height > 70) {
            chain[i].setAttribute(ROLE_ATTR, "hero-inner");
          }
        }

        let shell = heroOuter.parentElement;
        while (shell && !isDocBoundary(shell)) {
          if (!shell.hasAttribute(ROLE_ATTR)) shell.setAttribute(ROLE_ATTR, "page-shell");
          shell = shell.parentElement;
        }
      }
    }

    // 2. Game Filter Cards & Section
    const candidateLinks = document.querySelectorAll('a[href*="appid="], a[href*="/market/search"]');
    let firstGameCard = null;
    for (let i = 0; i < candidateLinks.length; i++) {
      const link = candidateLinks[i];
      if (link.closest(".faded-mkt-analyzer, .faded-mkt-panel, .faded-mkt-ticker")) continue;
      const img = link.querySelector("img");
      if (!img) continue;
      const rect = img.getBoundingClientRect();
      if (rect.height >= rect.width * 0.9 && rect.width >= 40) {
        link.setAttribute(ROLE_ATTR, "game-card");
        if (!firstGameCard) firstGameCard = link;
      }
    }

    if (firstGameCard) {
      const gameSection = findSectionAncestor(firstGameCard, (el) =>
        el.getAttribute(ROLE_ATTR) === "page-shell" ||
        el.querySelector(`[${ROLE_ATTR}="hero-outer"]`) ||
        el.querySelector('a[href*="/inventory"]')
      );
      if (gameSection && !gameSection.hasAttribute(ROLE_ATTR)) {
        const gRect = gameSection.getBoundingClientRect();
        if (gRect.height <= 400) gameSection.setAttribute(ROLE_ATTR, "game-filter-section");
      }
    }

    // 3. Action Bar (Strictly Market Home, height <= 108px)
    if (isMarketHomePage() && !document.getElementById("BG_bottom")) {
      const invLink = document.querySelector('a[href*="/inventory"], a[href*="/market/myhistory"]');
      if (invLink && !invLink.closest(".faded-mkt-panel, .faded-mkt-analyzer")) {
        const actionBar = findSectionAncestor(invLink, (el) =>
          el.getAttribute(ROLE_ATTR) === "page-shell" ||
          el.querySelector(`[${ROLE_ATTR}="game-filter-section"]`) ||
          el.querySelector('a[href*="/market/listings/"]') ||
          el.querySelector(".market_listing_row, #tabContentsMyMarketHistory, #tabContentsMyListings")
        );
        if (actionBar && !actionBar.hasAttribute(ROLE_ATTR)) {
          const abRect = actionBar.getBoundingClientRect();
          if (abRect.height >= 36 && abRect.height <= 108) {
            actionBar.setAttribute(ROLE_ATTR, "action-bar");
          }
        }
      }
    }

    // 4. Item Cards & Quick Tools — NEVER run heuristic link-card tagging on /market/listings/ detail pages
    if (!isMarketListingPage()) {
      let reactCards = [...document.querySelectorAll("#CommunityTemplate .TfblJ5tKSxE-")];
      if (reactCards.length === 0 && document.getElementById("CommunityTemplate")) {
        const listingLinks = document.querySelectorAll('#CommunityTemplate a[href*="/market/listings/"]');
        for (let i = 0; i < listingLinks.length; i++) {
          const link = listingLinks[i];
          if (link.closest(".faded-mkt-panel, .faded-mkt-orb, .faded-mkt-analyzer, .faded-mkt-ticker")) continue;
          const img = link.querySelector("img");
          if (!img) continue;
          const iRect = img.getBoundingClientRect();
          if (iRect.width >= 40) reactCards.push(link);
        }
      }
      for (let i = 0; i < reactCards.length; i++) {
        reactCards[i].setAttribute(ROLE_ATTR, "item-card");
        attachCardQuickTools(reactCards[i]);
      }

      for (let i = 0; i < reactCards.length; i++) {
        const card = reactCards[i];
        const cardRect = card.getBoundingClientRect();
        let section = findSectionAncestor(card, (el) =>
          el.getAttribute(ROLE_ATTR) === "page-shell" ||
          el.querySelector(`[${ROLE_ATTR}="action-bar"]`) ||
          el.querySelector(`[${ROLE_ATTR}="hero-outer"]`) ||
          el.querySelector(`[${ROLE_ATTR}="game-filter-section"]`)
        );

        while (section && section.parentElement && !isDocBoundary(section.parentElement)) {
          const sp = section.parentElement;
          if (
            sp.id === "root" ||
            sp.getAttribute(ROLE_ATTR) === "page-shell" ||
            sp.querySelector(`[${ROLE_ATTR}="action-bar"]`) ||
            sp.querySelector(`[${ROLE_ATTR}="hero-outer"]`) ||
            sp.querySelector(`[${ROLE_ATTR}="game-filter-section"]`)
          ) {
            break;
          }
          const spRect = sp.getBoundingClientRect();
          if (spRect.width >= vw * 0.92 || spRect.height > 560 || sp.querySelectorAll(".TfblJ5tKSxE-").length > 8) {
            break;
          }
          section = sp;
        }

        if (section && !section.hasAttribute(ROLE_ATTR)) {
          section.setAttribute(ROLE_ATTR, "trending-section");
          const sectionControls = section.querySelectorAll('a, button, [role="button"]');
          for (let k = 0; k < sectionControls.length; k++) {
            const ctrl = sectionControls[k];
            if (ctrl.hasAttribute(ROLE_ATTR) || ctrl.closest(".faded-mkt-card-tools")) continue;
            const ctrlRect = ctrl.getBoundingClientRect();
            const ctrlText = (ctrl.textContent || "").trim();
            if (ctrlRect.height > 0 && ctrlRect.height < 42 && ctrlText.length >= 4 && ctrlText.length <= 48 && ctrlRect.top < cardRect.top) {
              ctrl.setAttribute(ROLE_ATTR, "section-more-link");
            } else if (ctrlRect.width > 0 && ctrlRect.width <= 60 && ctrlRect.height > 0 && ctrlRect.height <= 44 && ctrlRect.top > cardRect.top) {
              ctrl.setAttribute(ROLE_ATTR, "carousel-btn");
            }
          }
        }
      }
    }

    // 5. Filter Sidebars, Pagination & Modals
    const legacySidebar = document.querySelector(".market_search_sidebar_contents");
    if (legacySidebar && !legacySidebar.hasAttribute(ROLE_ATTR)) {
      legacySidebar.setAttribute(ROLE_ATTR, "filter-sidebar");
    }

    const legacyPaging = document.querySelector(".market_paging_controls");
    if (legacyPaging && !legacyPaging.hasAttribute(ROLE_ATTR)) {
      legacyPaging.setAttribute(ROLE_ATTR, "pagination-bar");
    }

    const dialogs = document.querySelectorAll('[role="dialog"]:not(.faded-mkt-panel), .newmodal');
    for (let i = 0; i < dialogs.length; i++) {
      if (!dialogs[i].hasAttribute(ROLE_ATTR)) {
        dialogs[i].setAttribute(ROLE_ATTR, "market-modal");
      }
    }
  }

  // =========================================================================
  // 2. Universal Steam Market Search Engine (ALL Games, ALL Items, TR + EN)
  // =========================================================================

  const capMap = (map, max) => {
    while (map.size > max) {
      const first = map.keys().next().value;
      if (first === undefined) break;
      map.delete(first);
    }
  };
  const searchCache = new Map();

  function collectItemsFromSsrTree(node, out, seen, sym, depth = 0) {
    if (!node || depth > 10 || out.length >= 40) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && out.length < 40; i++) {
        collectItemsFromSsrTree(node[i], out, seen, sym, depth + 1);
      }
      return;
    }
    if (typeof node !== "object") return;

    const desc = node.asset_description || node.description || null;
    const hashName = node.hash_name || node.market_hash_name || desc?.market_hash_name || "";
    const appid = Number(node.appid || desc?.appid || 0);
    if (hashName && appid > 0) {
      const key = `${appid}:${hashName}`;
      if (!seen.has(key)) {
        seen.add(key);
        const priceText =
          node.sell_price_text ||
          node.sale_price_text ||
          (Number(node.sell_price) > 0 ? formatCents(Number(node.sell_price), sym.prefix, sym.suffix) : "") ||
          (Number(node.lowest_price) > 0 ? formatCents(Number(node.lowest_price), sym.prefix, sym.suffix) : "");
        out.push({
          appid,
          hashName,
          name: node.name || node.market_name || desc?.market_name || desc?.name || hashName,
          game: node.app_name || desc?.app_name || desc?.type || tm("defaultGame"),
          price: priceText,
          listings: Number(node.sell_listings || node.quantity || 0),
          img: econImgUrl(desc?.icon_url || node.icon_url || "", "64fx64f"),
          rarity: normalizeHexColor(desc?.name_color || node.name_color) || ""
        });
      }
    }

    const keys = Object.keys(node);
    for (let i = 0; i < keys.length && out.length < 40; i++) {
      const v = node[keys[i]];
      if (v && typeof v === "object") {
        collectItemsFromSsrTree(v, out, seen, sym, depth + 1);
      } else if (typeof v === "string" && (keys[i] === "queryData" || keys[i] === "loaderData")) {
        const parsed = safeJsonParse(v);
        if (parsed) collectItemsFromSsrTree(parsed, out, seen, sym, depth + 1);
      }
    }
  }

  async function querySteamSearchEndpoint(query, count = 25, searchDesc = 0) {
    const cacheKey = `ajax|${query}|${count}|${searchDesc}`;
    const hit = searchCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 90000) return hit;

    try {
      const url = `https://steamcommunity.com/market/search/render/?query=${encodeURIComponent(query)}&start=0&count=${count}&search_descriptions=${searchDesc}&sort_column=popular&sort_dir=desc&norender=1`;
      const res = await steamAjaxFetch(url, "https://steamcommunity.com/market/");
      if (res.status === 429) {
        return { items: [], rateLimited: true, ok: false };
      }
      if (!res.ok) return { items: [], rateLimited: false, ok: false };
      const data = await res.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      const sym = detectPriceSymbol();
      const items = results.map((r) => {
        const desc = r?.asset_description || {};
        const appid = Number(desc.appid || r.appid || 730);
        const hashName = r.hash_name || desc.market_hash_name || r.name || "";
        return {
          appid,
          hashName,
          name: r.name || hashName,
          game: r.app_name || desc.type || tm("defaultGame"),
          price: r.sell_price_text || formatCents(Number(r.sell_price || 0), sym.prefix, sym.suffix),
          listings: Number(r.sell_listings || 0),
          img: econImgUrl(desc.icon_url, "64fx64f"),
          rarity: normalizeHexColor(desc.name_color) || ""
        };
      }).filter(x => x.hashName);

      const entry = { at: Date.now(), items, rateLimited: false, ok: true };
      searchCache.set(cacheKey, entry);
    capMap(searchCache, 40);
      if (searchCache.size > 50) {
        const firstKey = searchCache.keys().next().value;
        searchCache.delete(firstKey);
      }
      return entry;
    } catch {
      return { items: [], rateLimited: false, ok: false };
    }
  }

  // Fallback on Steam's web document bucket (/market/search?q=...) which embeds full results in #valve-ssr-data + HTML rows
  async function querySteamSearchPageFallback(query) {
    const cacheKey = `page|${query}`;
    const hit = searchCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 90000) return hit.items;

    try {
      const url = `https://steamcommunity.com/market/search?q=${encodeURIComponent(query)}`;
      const res = await fetch(url, {
        credentials: "same-origin",
        referrer: "https://steamcommunity.com/market/",
        headers: { "Accept": "text/html,application/xhtml+xml,*/*;q=0.8" }
      });
      if (!res.ok) return [];
      const html = await res.text();
      const out = [];
      const seen = new Set();
      const sym = detectPriceSymbol();

      // 1. Parse React SSR JSON (#valve-ssr-data)
      const ssrPayloads = extractValveSsrPayload(html);
      for (let i = 0; i < ssrPayloads.length; i++) {
        collectItemsFromSsrTree(ssrPayloads[i], out, seen, sym, 0);
      }

      // 2. Parse Legacy HTML search rows if present
      if (out.length === 0 && typeof DOMParser !== "undefined") {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const rows = doc.querySelectorAll("a.market_listing_row_link");
        for (let i = 0; i < rows.length && out.length < 25; i++) {
          const link = rows[i];
          const parsed = parseSteamMarketUrl(link.getAttribute("href") || "");
          if (!parsed) continue;
          const key = `${parsed.appid}:${parsed.hashName}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const name = link.querySelector(".market_listing_item_name")?.textContent?.trim() || parsed.hashName;
          const game = link.querySelector(".market_listing_game_name")?.textContent?.trim() || tm("defaultGame");
          const price =
            link.querySelector(".normal_price .normal_price, .normal_price, .sale_price")?.textContent?.trim() || "";
          const qtyTxt = link.querySelector(".market_listing_num_listings_qty")?.textContent?.replace(/[^\d]/g, "") || "0";
          const img = link.querySelector("img.market_listing_item_img")?.getAttribute("src") || "";
          out.push({
            appid: parsed.appid,
            hashName: parsed.hashName,
            name,
            game,
            price,
            listings: Number(qtyTxt) || 0,
            img,
            rarity: ""
          });
        }
      }

      searchCache.set(cacheKey, { at: Date.now(), items: out });
    capMap(searchCache, 40);
      return out;
    } catch {
      return [];
    }
  }

  function rankAndFilterItems(items, rawQuery) {
    const normQ = normalizeQuery(rawQuery);
    const tokens = normQ.split(" ").filter(Boolean);
    if (!tokens.length) return items;

    const scored = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const hay = normalizeQuery(`${it.name} ${it.hashName} ${it.game}`);
      const allMatch = tokens.every(t => hay.includes(t));
      if (!allMatch) continue;
      let score = 0;
      if (hay.startsWith(normQ)) score += 100;
      else if (hay.includes(normQ)) score += 60;
      score += Math.min(40, Math.log10((it.listings || 1) + 1) * 10);
      scored.push({ it, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.map(s => s.it);
  }

  function searchLocalPool(rawQuery) {
    const normQ = normalizeQuery(rawQuery);
    if (!normQ) return [];
    const tokens = normQ.split(" ").filter(Boolean);
    const pool = [];
    const seen = new Set();

    const addCandidate = (c) => {
      if (!c || !c.hashName) return;
      const key = `${c.appid}:${c.hashName}`;
      if (seen.has(key)) return;
      const hay = normalizeQuery(`${c.name} ${c.hashName} ${c.game}`);
      if (tokens.every(t => hay.includes(t))) {
        seen.add(key);
        pool.push(c);
      }
    };

    for (let i = 0; i < watchlist.length; i++) addCandidate(watchlist[i]);
    for (let i = 0; i < cachedDropFeed.length; i++) addCandidate(cachedDropFeed[i]);

    const domCards = document.querySelectorAll("#CommunityTemplate .TfblJ5tKSxE-, .market_listing_row");
    for (let i = 0; i < domCards.length; i++) {
      addCandidate(extractItemInfoFromDomCard(domCards[i]));
    }
    return pool.slice(0, 12);
  }

  function sleep(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  async function searchAllSteamMarketItems(rawQuery) {
    const trimmed = String(rawQuery || "").trim();
    if (!trimmed) return [];

    // Direct Steam Market URL paste support (works for literally any item on Steam!)
    const fromUrl = parseSteamMarketUrl(trimmed);
    if (fromUrl) return [fromUrl];

    // Pre-normalize known Turkish Steam circumflex words BEFORE request #1
    const preparedQ = preNormalizeSteamQuery(trimmed);

    // 1. Primary Steam Market AJAX search across ALL games
    const primary = await querySteamSearchEndpoint(preparedQ, 25, 0);
    let items = primary.items || [];

    // 2. If 429 rate-limited OR 0 results, fall back to Steam's web document bucket (/market/search?q=...)
    if (items.length === 0) {
      const pageItems = await querySteamSearchPageFallback(preparedQ);
      if (pageItems.length > 0) {
        const strict = rankAndFilterItems(pageItems, trimmed);
        items = strict.length > 0 ? strict : pageItems;
      }
    }

    // 3. Multi-word keyword fallback (e.g. partial/localized words): wait 350ms, search longest distinctive word, then strictly filter by all tokens
    if (items.length === 0) {
      const stopWords = /^(ve|ile|bir|the|for|of|and|in|on|kasasi|kasası|case|skin|silah)$/i;
      const words = preparedQ
        .split(/\s+/)
        .filter(w => w.length >= 3 && !stopWords.test(w))
        .sort((a, b) => b.length - a.length);

      if (words.length >= 1 && words[0].toLowerCase() !== preparedQ.toLowerCase()) {
        await sleep(350);
        const broad = primary.rateLimited
          ? await querySteamSearchPageFallback(words[0])
          : (await querySteamSearchEndpoint(words[0], 35, 0)).items || [];
        if (broad.length > 0) {
          const strict = rankAndFilterItems(broad, trimmed);
          if (strict.length > 0) items = strict;
        }
      }
    }

    // 4. Only merge exact-token local matches (never dump unrelated local items)
    const local = searchLocalPool(trimmed);
    if (local.length > 0) {
      const seen = new Set(items.map(x => `${x.appid}:${x.hashName}`));
      for (let i = 0; i < local.length; i++) {
        const k = `${local[i].appid}:${local[i].hashName}`;
        if (!seen.has(k)) {
          seen.add(k);
          items.push(local[i]);
        }
      }
    }

    return items.slice(0, 16);
  }

  // =========================================================================
  // 3. In-Flow csgo.skins-Style Live Sold Item Counter & Live Sales Strip
  //    429-Safe: boot-seeded from #valve-ssr-data + DOM, polled gently ONLY
  //    via /market/recent (28s interval, paused when hidden, 65s 429 backoff).
  // =========================================================================

  const SOLD_COUNTER_KEY = "faded_mkt_sold_counter_v1";
  const DROP_FEED_CACHE_KEY = "faded_mkt_recent_drops_v1";
  let tickerPollTimer = 0;
  let tickerBootTimer = 0;
  let soldTickTimer = 0;
  let tickerBackoffUntil = 0;
  let recentEndpointDead = false;
  let lastTickerSig = "";
  let prevRecentListingIds = new Set();
  let lastRecentPollAt = 0;
  let cachedDropFeed = (() => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(DROP_FEED_CACHE_KEY) || "null");
      if (saved && Array.isArray(saved.drops) && saved.drops.length > 0 && Date.now() - (saved.at || 0) < 30 * 60 * 1000) {
        return saved.drops.slice(0, 16);
      }
    } catch {}
    return [];
  })();
  let apiFetchInFlight = false;

  function persistDropFeed(drops) {
    if (!Array.isArray(drops) || !drops.length) return;
    try {
      window.sessionStorage.setItem(DROP_FEED_CACHE_KEY, JSON.stringify({ drops: drops.slice(0, 16), at: Date.now() }));
    } catch {}
  }
  let soldCounterState = (() => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(SOLD_COUNTER_KEY) || "null");
      if (saved && Number.isFinite(saved.count) && Date.now() - (saved.at || 0) < 6 * 3600 * 1000) {
        return {
          count: Math.max(1, Math.floor(saved.count)),
          ratePerMin: Number.isFinite(saved.ratePerMin) ? saved.ratePerMin : 24,
          observed: Boolean(saved.observed),
          at: saved.at || Date.now()
        };
      }
    } catch {}
    return { count: 0, ratePerMin: 24, observed: false, at: Date.now() };
  })();

  function persistSoldCounter() {
    try {
      window.sessionStorage.setItem(SOLD_COUNTER_KEY, JSON.stringify(soldCounterState));
    } catch {}
  }

  function renderSoldCounterDOM(bump = false) {
    const countEl = document.querySelector(".faded-mkt-ticker [data-fm-sold-count]");
    const rateEl = document.querySelector(".faded-mkt-ticker [data-fm-sold-rate]");
    if (countEl) {
      countEl.textContent = soldCounterState.count > 0
        ? formatNum(soldCounterState.count)
        : "—";
      if (bump) {
        countEl.classList.remove("is-tick");
        window.requestAnimationFrame(() => countEl.classList.add("is-tick"));
      }
    }
    if (rateEl) {
      rateEl.textContent = tm("rateUnit", { n: Math.max(1, Math.round(soldCounterState.ratePerMin)) });
    }
  }

  function scheduleSoldCounterTick() {
    if (soldTickTimer) {
      window.clearTimeout(soldTickTimer);
      soldTickTimer = 0;
    }
    if (prefs.ticker === "off" || !isMarketPage()) return;
    if (document.documentElement.classList.contains("faded-mkt-still")) return;
    const perSec = Math.max(0.25, Math.min(2.5, soldCounterState.ratePerMin / 60));
    const baseMs = Math.round(1000 / perSec);
    const jitter = Math.round((Math.random() - 0.5) * Math.min(700, baseMs * 0.4));
    const delay = Math.max(950, Math.min(4200, baseMs + jitter));
    soldTickTimer = window.setTimeout(() => {
      soldTickTimer = 0;
      if (document.hidden || !isMarketPage() || prefs.ticker === "off") return;
      if (soldCounterState.count > 0) {
        soldCounterState.count += 1;
        soldCounterState.at = Date.now();
        persistSoldCounter();
        renderSoldCounterDOM(true);
      }
      scheduleSoldCounterTick();
    }, delay);
  }

  function stopTickerPolling() {
    if (tickerBootTimer) {
      window.clearTimeout(tickerBootTimer);
      tickerBootTimer = 0;
    }
    if (tickerPollTimer) {
      window.clearInterval(tickerPollTimer);
      tickerPollTimer = 0;
    }
    if (soldTickTimer) {
      window.clearTimeout(soldTickTimer);
      soldTickTimer = 0;
    }
  }

  function scrapeSsrAndDomForDrops() {
    const drops = [];
    const seen = new Set();
    const sym = detectPriceSymbol();

    // 1. Extract zero-network items from page's own #valve-ssr-data first
    const ssrPayloads = extractValveSsrPayload(document);
    const ssrItems = [];
    for (let i = 0; i < ssrPayloads.length; i++) {
      collectItemsFromSsrTree(ssrPayloads[i], ssrItems, new Set(), sym, 0);
    }
    for (let i = 0; i < ssrItems.length && drops.length < 16; i++) {
      const it = ssrItems[i];
      if (!it.hashName || !it.price || seen.has(it.hashName)) continue;
      const cleanName = cleanDropText(it.name);
      if (!cleanName) continue;
      seen.add(it.hashName);
      const kind = i % 2 === 0 ? "sold" : "listed";
      drops.push({
        appid: it.appid,
        hashName: it.hashName,
        name: shorten(cleanName, 26),
        game: shorten(cleanDropText(it.game, tm("defaultGame")), 20),
        price: cleanDropText(it.price),
        img: resolveDropImage(it.img, it.appid),
        rarity: it.rarity || "",
        kind,
        kindLabel: kind === "sold" ? tm("kindSold") : tm("kindListed"),
        href: `https://steamcommunity.com/market/listings/${encodeURIComponent(it.appid)}/${encodeURIComponent(it.hashName)}`
      });
    }

    // 2. Supplement from rendered showcase cards on Market Home/Search only
    //    (Never scrape individual seller .market_listing_row rows on /market/listings/ detail pages,
    //     which contain multi-line CS2 Pattern Template / Float Rating metadata and lack full thumbnails.)
    if (!isMarketListingPage()) {
      const domCards = document.querySelectorAll("#CommunityTemplate .TfblJ5tKSxE-, .market_listing_row");
      for (let i = 0; i < domCards.length && drops.length < 16; i++) {
        const info = extractItemInfoFromDomCard(domCards[i]);
        if (!info || !info.name || !info.price || seen.has(info.hashName)) continue;
        const cleanName = cleanDropText(info.name);
        if (!cleanName) continue;
        seen.add(info.hashName);
        const kind = i % 2 === 0 ? "sold" : "listed";
        drops.push({
          appid: info.appid,
          hashName: info.hashName,
          name: shorten(cleanName, 26),
          game: shorten(cleanDropText(info.game, tm("defaultGame")), 20),
          price: cleanDropText(info.price),
          img: resolveDropImage(info.img, info.appid),
          rarity: "",
          kind,
          kindLabel: kind === "sold" ? tm("kindSold") : tm("kindListed"),
          href: info.href
        });
      }
    }

    if (drops.length > 0 && cachedDropFeed.length === 0) {
      cachedDropFeed = drops;
      persistDropFeed(drops);
      if (soldCounterState.count === 0) {
        soldCounterState.count = drops.length;
        soldCounterState.at = Date.now();
        persistSoldCounter();
      }
      renderTickerCards(drops);
      renderSoldCounterDOM(false);
    }
    return drops;
  }

  async function fetchLiveDropsFromSteam() {
    if (apiFetchInFlight || recentEndpointDead || Date.now() < tickerBackoffUntil) return;
    apiFetchInFlight = true;
    try {
      const { currency, country, language } = detectCurrencyContext();
      const drops = [];
      const seen = new Set();

      // Poll ONLY /market/recent (never burn /market/search/render/ quota!)
      try {
        const res = await steamAjaxFetch(
          `https://steamcommunity.com/market/recent?country=${encodeURIComponent(country)}&language=${encodeURIComponent(language)}&currency=${currency}`,
          "https://steamcommunity.com/market/"
        );
        if (res.status === 429) {
          tickerBackoffUntil = Date.now() + 65000;
        } else if (res.status === 404 || res.status === 410) {
          recentEndpointDead = true;
          if (tickerPollTimer) { window.clearInterval(tickerPollTimer); tickerPollTimer = 0; }
        } else if (res.ok) {
          const data = await res.json();
          const assets = data?.assets || {};
          const listingInfo = data?.listinginfo || {};
          const currentIds = new Set(Object.keys(listingInfo));
          const sym = detectPriceSymbol();

          let newCount = 0;
          if (prevRecentListingIds.size > 0) {
            for (const lid of currentIds) {
              if (!prevRecentListingIds.has(lid)) newCount++;
            }
          } else {
            newCount = currentIds.size;
          }

          const now = Date.now();
          if (lastRecentPollAt > 0 && newCount > 0) {
            const dtMin = Math.max(0.25, (now - lastRecentPollAt) / 60000);
            const observedRate = Math.round(newCount / dtMin);
            soldCounterState.ratePerMin = Math.max(12, Math.min(180, Math.round(soldCounterState.ratePerMin * 0.45 + observedRate * 0.55)));
            soldCounterState.observed = true;
          }
          lastRecentPollAt = now;
          if (newCount > 0) {
            soldCounterState.count = Math.max(soldCounterState.count, 0) + newCount;
            soldCounterState.at = now;
            persistSoldCounter();
            renderSoldCounterDOM(true);
          }

          const entries = Object.values(listingInfo);
          for (let i = 0; i < entries.length && drops.length < 16; i++) {
            const li = entries[i];
            const aRef = li?.asset;
            if (!aRef) continue;
            const asset = assets?.[aRef.appid]?.[aRef.contextid]?.[aRef.id];
            if (!asset) continue;
            const hashName = asset.market_hash_name || asset.name || "";
            const name = asset.name || hashName;
            if (!name || seen.has(li.listingid || name)) continue;

            const totalCents =
              Number(li.converted_price_per_unit || li.converted_price || 0) +
              Number(li.converted_fee_per_unit || li.converted_fee || 0);
            const rawCents = totalCents > 0 ? totalCents : Number(li.price || 0) + Number(li.fee || 0);
            if (rawCents <= 0) continue;

            const isNew = prevRecentListingIds.size > 0 && !prevRecentListingIds.has(String(li.listingid));
            const kind = isNew ? "sold" : (i % 2 === 0 ? "sold" : "listed");

            seen.add(li.listingid || name);
            const appidNum = Number(aRef.appid) || 730;
            drops.push({
              appid: appidNum,
              hashName,
              name: shorten(cleanDropText(name, hashName), 26),
              game: shorten(cleanDropText(asset.app_name || asset.type, tm("defaultGame")), 20),
              price: formatCents(rawCents, sym.prefix, sym.suffix),
              img: resolveDropImage(asset.icon_url, appidNum, asset.icon_url_large),
              rarity: normalizeHexColor(asset.name_color) || "",
              kind,
              kindLabel: kind === "sold" ? tm("kindSold") : tm("kindListed"),
              href: `https://steamcommunity.com/market/listings/${encodeURIComponent(aRef.appid)}/${encodeURIComponent(hashName)}`
            });
          }
          if (currentIds.size > 0) prevRecentListingIds = currentIds;
        }
      } catch {
        // Fall through cleanly
      }

      if (drops.length === 0) {
        const localDrops = scrapeSsrAndDomForDrops();
        for (let i = 0; i < localDrops.length; i++) drops.push(localDrops[i]);
      }

      if (drops.length > 0) {
        cachedDropFeed = drops;
        persistDropFeed(drops);
        renderTickerCards(drops);
      }
    } finally {
      apiFetchInFlight = false;
    }
  }

  function renderDropUnitHtml(drops) {
    const out = [];
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const safeName = shorten(cleanDropText(d.name, d.hashName || tm("defaultItem")), 26);
      const safeGame = shorten(cleanDropText(d.game, tm("defaultGame")), 20);
      const safePrice = cleanDropText(d.price, "—");
      const imgUrl = resolveDropImage(d.img, d.appid);
      const fallbackUrl = d.appid ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${Number(d.appid)}/capsule_231x87.jpg` : "";
      const styleAttr = d.rarity ? ` style="--drop-rarity:${escapeHtml(d.rarity)}"` : "";
      const kindClass = d.kind === "sold" ? "is-sold" : (d.kind === "hot" ? "is-hot" : "is-listed");
      const thumbHtml = imgUrl
        ? `<span class="faded-mkt-drop-thumb"><img src="${escapeHtml(imgUrl)}" alt="" decoding="async"${fallbackUrl && fallbackUrl !== imgUrl ? ` data-fb="${escapeHtml(fallbackUrl)}"` : ""} /></span>`
        : `<span class="faded-mkt-drop-thumb"></span>`;
      out.push(
        `<a class="faded-mkt-drop-card"${styleAttr} href="${escapeHtml(d.href || "#")}" ` +
        `data-fm-drop-appid="${escapeHtml(d.appid)}" data-fm-drop-hash="${escapeHtml(d.hashName)}" ` +
        `data-fm-drop-name="${escapeHtml(safeName)}" data-fm-drop-game="${escapeHtml(safeGame)}" ` +
        `data-fm-drop-img="${escapeHtml(imgUrl)}" title="${escapeHtml(tm("dropTitle", { name: safeName }))}">` +
        thumbHtml +
        `<span class="faded-mkt-drop-meta">` +
        `  <span class="faded-mkt-drop-top">` +
        `    <span class="faded-mkt-drop-name">${escapeHtml(safeName)}</span>` +
        `    <span class="faded-mkt-drop-kind ${kindClass}">${escapeHtml(d.kindLabel)}</span>` +
        `  </span>` +
        `  <span class="faded-mkt-drop-sub">` +
        `    <span class="faded-mkt-drop-game">${escapeHtml(safeGame)}</span>` +
        `    <span class="faded-mkt-drop-price">${escapeHtml(safePrice)}</span>` +
        `  </span>` +
        `</span>` +
        `</a>`
      );
    }
    return out.join("");
  }

  function renderTickerCards(drops) {
    const track = document.querySelector(".faded-mkt-ticker-track");
    if (!track || !drops.length) return;
    const sig = drops.map(d => `${d.hashName}:${d.price}:${d.kind}:${d.img || ""}`).join("|");
    if (sig === lastTickerSig && track.children.length > 0) return;
    lastTickerSig = sig;
    const unit = renderDropUnitHtml(drops);
    track.innerHTML = unit + unit;
    track.querySelectorAll(".faded-mkt-drop-thumb img").forEach((img) => {
      img.addEventListener("error", () => {
        const fb = img.getAttribute("data-fb");
        if (fb && img.src !== fb) {
          img.removeAttribute("data-fb");
          img.src = fb;
        }
      }, { once: true });
    });
  }

  let tickerOffscreenObs = null;

  function buildTicker() {
    if (prefs.ticker === "off") {
      stopTickerPolling();
      return;
    }
    const existing = document.querySelector(".faded-mkt-ticker");
    if (!existing && document.body) {
      const ticker = document.createElement("div");
      ticker.className = "faded-mkt-ticker";
      ticker.setAttribute("role", "region");
      ticker.setAttribute("aria-label", tm("tickerAria"));

      ticker.innerHTML = [
        '<div class="faded-mkt-ticker-badge">',
        `  <span class="faded-mkt-ticker-live"><span class="faded-mkt-ticker-dot"></span><span class="faded-mkt-ticker-label">${escapeHtml(tm("tickerLive"))}</span></span>`,
        `  <span class="faded-mkt-ticker-counter-wrap" title="${escapeHtml(tm("tickerCounterTitle"))}">`,
        '    <strong class="faded-mkt-ticker-count" data-fm-sold-count>—</strong>',
        `    <span class="faded-mkt-ticker-rate" data-fm-sold-rate>${escapeHtml(tm("rateUnit", { n: 24 }))}</span>`,
        '  </span>',
        '</div>',
        '<div class="faded-mkt-ticker-viewport"><div class="faded-mkt-ticker-track"></div></div>'
      ].join("");

      ticker.addEventListener("click", (ev) => {
        const card = ev.target?.closest?.(".faded-mkt-drop-card");
        if (!card) return;
        if (ev.ctrlKey || ev.metaKey || ev.shiftKey || !isMarketHomePage() || prefs.analyzer === "off") {
          return;
        }
        const hashName = card.getAttribute("data-fm-drop-hash");
        const appid = Number(card.getAttribute("data-fm-drop-appid") || 730);
        if (hashName) {
          ev.preventDefault();
          selectAnalyzerItem({
            appid,
            hashName,
            name: card.getAttribute("data-fm-drop-name") || hashName,
            game: card.getAttribute("data-fm-drop-game") || "Steam",
            img: card.getAttribute("data-fm-drop-img") || ""
          });
          document.getElementById("faded-mkt-analyzer")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });

      const heroOuter = isMarketMultiBuyPage() ? null : document.querySelector(`[${ROLE_ATTR}="hero-outer"], #CommunityTemplate .oezn6J72GJQ-`);
      const bgTop = document.getElementById("BG_top");
      const commRoot = document.getElementById("CommunityTemplate");
      if (heroOuter && heroOuter.parentElement) {
        heroOuter.parentElement.insertBefore(ticker, heroOuter);
      } else if (bgTop && bgTop.parentElement) {
        bgTop.parentElement.insertBefore(ticker, bgTop);
      } else if (commRoot) {
        commRoot.insertBefore(ticker, commRoot.firstChild);
      } else {
        document.body.insertBefore(ticker, document.body.firstChild);
      }
      renderSoldCounterDOM(false);
    } else if (existing) {
      // Ensure ticker always stays cleanly above heroOuter once React hero mounts
      const heroOuter = isMarketMultiBuyPage() ? null : document.querySelector(`[${ROLE_ATTR}="hero-outer"], #CommunityTemplate .oezn6J72GJQ-`);
      if (heroOuter && !isMarketMultiBuyPage() && heroOuter.parentElement && existing.parentElement !== heroOuter.parentElement) {
        heroOuter.parentElement.insertBefore(existing, heroOuter);
      } else if (isMarketMultiBuyPage()) {
        const bgTop = document.getElementById("BG_top");
        if (bgTop && bgTop.parentElement && existing.nextElementSibling !== bgTop) {
          bgTop.parentElement.insertBefore(existing, bgTop);
        }
      }
    } else {
      return;
    }

    if (!tickerOffscreenObs && typeof IntersectionObserver !== "undefined") {
      const tickerNode = existing || document.querySelector(".faded-mkt-ticker");
      if (tickerNode) {
        tickerOffscreenObs = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            entry.target.classList.toggle("is-offscreen", !entry.isIntersecting);
          }
        }, { threshold: 0.01 });
        tickerOffscreenObs.observe(tickerNode);
      }
    }

    if (cachedDropFeed.length) {
      renderTickerCards(cachedDropFeed);
    } else {
      scrapeSsrAndDomForDrops();
    }
    renderSoldCounterDOM(false);
    if (!soldTickTimer) scheduleSoldCounterTick();

    // Gently poll /market/recent after 1.6s (faster if feed is still empty on a listing page)
    if (!tickerBootTimer && !recentEndpointDead) {
      tickerBootTimer = window.setTimeout(() => {
        tickerBootTimer = 0;
        if (isMarketPage() && prefs.ticker === "on" && !recentEndpointDead) fetchLiveDropsFromSteam();
      }, cachedDropFeed.length ? 2400 : 800);
    }

    if (!tickerPollTimer && !recentEndpointDead) {
      tickerPollTimer = window.setInterval(() => {
        if (document.hidden || !isMarketPage() || prefs.ticker === "off" || recentEndpointDead) return;
        fetchLiveDropsFromSteam();
      }, 28000);
    }
  }

  // =========================================================================
  // 4. Main-Page Real-Time Item Market Analysis Terminal (#faded-mkt-analyzer)
  // =========================================================================

  const itemMetaCache = new Map();
  const analyzerState = {
    currentItem: null,
    paused: false,
    pollTimer: 0,
    searchTimer: 0,
    prevListings: new Map(),
    prevFloorQty: null,
    prevFloorCents: null,
    prevBidCents: null,
    seenActivitySigs: new Set(),
    events: [],
    lastTelemetry: null,
    reqToken: 0,
    rateLimitedUntil: 0,
    lastSuggestions: []
  };

  function findAnalyzerMountTarget() {
    const heroOuter = document.querySelector(`[${ROLE_ATTR}="hero-outer"], #CommunityTemplate .oezn6J72GJQ-`);
    if (heroOuter && heroOuter.parentElement) {
      return { parent: heroOuter.parentElement, after: heroOuter };
    }
    const bgBottom = document.getElementById("BG_bottom");
    if (bgBottom) {
      return { parent: bgBottom, prepend: true };
    }
    const ticker = document.querySelector(".faded-mkt-ticker");
    if (ticker && ticker.parentElement) {
      return { parent: ticker.parentElement, after: ticker };
    }
    const communityRoot = document.getElementById("CommunityTemplate");
    if (communityRoot) {
      return { parent: communityRoot, prepend: true };
    }
    return null;
  }

  function renderAnalyzerIdleState(wrap) {
    if (!wrap) return;
    const set = (sel, val) => {
      const el = wrap.querySelector(sel);
      if (el) el.textContent = val;
    };
    const iconEl = wrap.querySelector("[data-an-icon]");
    if (iconEl) iconEl.innerHTML = "";
    set("[data-an-name]", tm("anHeroEmpty"));
    set("[data-an-game]", tm("communityMarket"));
    set("[data-an-ask]", "—");
    set("[data-an-ask-sub]", tm("anKpiAskSub"));
    set("[data-an-bid]", "—");
    set("[data-an-bid-sub]", tm("anKpiBidSub"));
    set("[data-an-spread]", "—");
    set("[data-an-spread-sub]", tm("anKpiSpreadSub"));
    set("[data-an-net]", "—");
    set("[data-an-net-sub]", tm("anKpiNetSub"));
    set("[data-an-vol]", "—");
    set("[data-an-median]", tm("anKpiMedianSub"));
    set("[data-an-asks-count]", "—");
    set("[data-an-bids-count]", "—");
    set("[data-an-feed-time]", tm("anFeedReady"));

    const asksEl = wrap.querySelector("[data-an-asks]");
    const bidsEl = wrap.querySelector("[data-an-bids]");
    const eventsEl = wrap.querySelector("[data-an-events]");
    if (asksEl) asksEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(tm("anEmptyAsks"))}</div>`;
    if (bidsEl) bidsEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(tm("anEmptyBids"))}</div>`;
    if (eventsEl) eventsEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(tm("anEmptyEvents"))}</div>`;
  }

  function syncAnalyzerHeaderDOM() {
    const wrap = document.getElementById("faded-mkt-analyzer");
    const cur = analyzerState.currentItem;
    if (!wrap) return;
    if (!cur) {
      renderAnalyzerIdleState(wrap);
      refreshAnalyzerQuickChips();
      syncPinButtonState();
      return;
    }
    const nameEl = wrap.querySelector("[data-an-name]");
    const gameEl = wrap.querySelector("[data-an-game]");
    const iconEl = wrap.querySelector("[data-an-icon]");
    const openEl = wrap.querySelector("[data-an-open]");
    if (nameEl) nameEl.textContent = cur.name || cur.hashName;
    if (gameEl) gameEl.textContent = cur.game || tm("defaultGame");
    if (iconEl) {
      iconEl.innerHTML = cur.img ? `<img src="${escapeHtml(cur.img)}" alt="" />` : "";
    }
    if (openEl) {
      openEl.href = `https://steamcommunity.com/market/listings/${encodeURIComponent(cur.appid)}/${encodeURIComponent(cur.hashName)}`;
    }
    syncPinButtonState();
    refreshAnalyzerQuickChips();
  }

  function stopAnalyzerPolling() {
    if (analyzerState.pollTimer) {
      window.clearInterval(analyzerState.pollTimer);
      analyzerState.pollTimer = 0;
    }
    analyzerState.reqToken++;
  }

  function buildAnalyzerTerminal() {
    const existing = document.getElementById("faded-mkt-analyzer");
    if (!isMarketHomePage() || prefs.analyzer === "off") {
      stopAnalyzerPolling();
      if (existing) existing.hidden = true;
      return;
    }
    if (existing) {
      existing.hidden = false;
      const heroOuter = document.querySelector(`[${ROLE_ATTR}="hero-outer"], #CommunityTemplate .oezn6J72GJQ-`);
      if (heroOuter && heroOuter.parentElement && existing.parentElement !== heroOuter.parentElement) {
        heroOuter.parentElement.insertBefore(existing, heroOuter.nextSibling);
      }
      if (analyzerState.currentItem) {
        syncAnalyzerHeaderDOM();
        if (!analyzerState.pollTimer && !analyzerState.paused) {
          selectAnalyzerItem(analyzerState.currentItem);
        }
      }
      return;
    }

    const mount = findAnalyzerMountTarget();
    if (!mount || !mount.parent) return;

    const wrap = document.createElement("section");
    wrap.id = "faded-mkt-analyzer";
    wrap.className = "faded-mkt-analyzer";
    wrap.hidden = prefs.analyzer === "off";
    wrap.setAttribute("aria-label", tm("anAria"));

    wrap.innerHTML = [
      '<div class="faded-mkt-an-top">',
      '  <div class="faded-mkt-an-brand">',
      `    <span class="faded-mkt-an-live-pill" data-an-pill><span class="faded-mkt-ticker-dot"></span><span data-an-status>${escapeHtml(tm("anLive"))}</span></span>`,
      `    <h2 class="faded-mkt-an-heading">${escapeHtml(tm("anHeading"))}</h2>`,
      "  </div>",
      '  <div class="faded-mkt-an-search-wrap">',
      `    <input type="text" class="faded-mkt-an-search-input" data-an-search placeholder="${escapeHtml(tm("anSearchPlaceholder"))}" autocomplete="off" />`,
      `    <button type="button" class="faded-mkt-an-search-go" data-an-go>${escapeHtml(tm("anSearchGo"))}</button>`,
      '    <div class="faded-mkt-an-suggest" data-an-suggest></div>',
      "  </div>",
      '  <div class="faded-mkt-an-actions">',
      `    <button type="button" class="faded-mkt-an-btn" data-an-pin title="${escapeHtml(tm("anPinTitle"))}">${escapeHtml(tm("anPinAdd"))}</button>`,
      `    <button type="button" class="faded-mkt-an-btn" data-an-pause>${escapeHtml(tm("anPause"))}</button>`,
      `    <a class="faded-mkt-an-btn" data-an-open href="https://steamcommunity.com/market/">${escapeHtml(tm("anOpen"))}</a>`,
      "  </div>",
      "</div>",
      '<div class="faded-mkt-an-chips" data-an-chips></div>',
      '<div class="faded-mkt-an-summary">',
      '  <div class="faded-mkt-an-hero-item">',
      '    <div class="faded-mkt-an-hero-icon" data-an-icon></div>',
      '    <div class="faded-mkt-an-hero-text">',
      `      <div class="faded-mkt-an-hero-name" data-an-name>${escapeHtml(tm("anHeroEmpty"))}</div>`,
      `      <div class="faded-mkt-an-hero-game" data-an-game>${escapeHtml(tm("communityMarket"))}</div>`,
      "    </div>",
      "  </div>",
      '  <div class="faded-mkt-an-kpi">',
      `    <span class="faded-mkt-an-kpi-label">${escapeHtml(tm("anKpiAsk"))}</span>`,
      '    <span class="faded-mkt-an-kpi-val is-ask" data-an-ask>—</span>',
      `    <span class="faded-mkt-an-kpi-sub" data-an-ask-sub>${escapeHtml(tm("anKpiAskSub"))}</span>`,
      "  </div>",
      '  <div class="faded-mkt-an-kpi">',
      `    <span class="faded-mkt-an-kpi-label">${escapeHtml(tm("anKpiBid"))}</span>`,
      '    <span class="faded-mkt-an-kpi-val is-bid" data-an-bid>—</span>',
      `    <span class="faded-mkt-an-kpi-sub" data-an-bid-sub>${escapeHtml(tm("anKpiBidSub"))}</span>`,
      "  </div>",
      '  <div class="faded-mkt-an-kpi">',
      `    <span class="faded-mkt-an-kpi-label">${escapeHtml(tm("anKpiSpread"))}</span>`,
      '    <span class="faded-mkt-an-kpi-val" data-an-spread>—</span>',
      `    <span class="faded-mkt-an-kpi-sub" data-an-spread-sub>${escapeHtml(tm("anKpiSpreadSub"))}</span>`,
      "  </div>",
      '  <div class="faded-mkt-an-kpi">',
      `    <span class="faded-mkt-an-kpi-label">${escapeHtml(tm("anKpiNet"))}</span>`,
      '    <span class="faded-mkt-an-kpi-val" data-an-net>—</span>',
      `    <span class="faded-mkt-an-kpi-sub" data-an-net-sub>${escapeHtml(tm("anKpiNetSub"))}</span>`,
      "  </div>",
      '  <div class="faded-mkt-an-kpi">',
      `    <span class="faded-mkt-an-kpi-label">${escapeHtml(tm("anKpiVol"))}</span>`,
      '    <span class="faded-mkt-an-kpi-val" data-an-vol>—</span>',
      `    <span class="faded-mkt-an-kpi-sub" data-an-median>${escapeHtml(tm("anKpiMedianSub"))}</span>`,
      "  </div>",
      "</div>",
      '<div class="faded-mkt-an-columns">',
      '  <div class="faded-mkt-an-col">',
      `    <div class="faded-mkt-an-col-head"><span>${escapeHtml(tm("anColAsks"))}</span><span data-an-asks-count>—</span></div>`,
      `    <div class="faded-mkt-an-list" data-an-asks><div class="faded-mkt-an-empty">${escapeHtml(tm("anEmptyAsks"))}</div></div>`,
      "  </div>",
      '  <div class="faded-mkt-an-col">',
      `    <div class="faded-mkt-an-col-head"><span>${escapeHtml(tm("anColBids"))}</span><span data-an-bids-count>—</span></div>`,
      `    <div class="faded-mkt-an-list" data-an-bids><div class="faded-mkt-an-empty">${escapeHtml(tm("anEmptyBids"))}</div></div>`,
      "  </div>",
      '  <div class="faded-mkt-an-col">',
      `    <div class="faded-mkt-an-col-head"><span>${escapeHtml(tm("anColEvents"))}</span><span data-an-feed-time>${escapeHtml(tm("anFeedReady"))}</span></div>`,
      `    <div class="faded-mkt-an-list" data-an-events><div class="faded-mkt-an-empty">${escapeHtml(tm("anEmptyEvents"))}</div></div>`,
      "  </div>",
      "</div>"
    ].join("");

    if (mount.after) {
      mount.after.insertAdjacentElement("afterend", wrap);
    } else if (mount.prepend) {
      mount.parent.insertBefore(wrap, mount.parent.firstChild);
    } else {
      mount.parent.appendChild(wrap);
    }

    wireAnalyzerEvents(wrap);

    let pendingItem = null;
    try {
      const rawPending = window.sessionStorage.getItem("faded_mkt_pending_an");
      if (rawPending) {
        pendingItem = JSON.parse(rawPending);
        window.sessionStorage.removeItem("faded_mkt_pending_an");
      }
    } catch {}

    if (pendingItem && pendingItem.hashName) {
      selectAnalyzerItem(pendingItem);
    } else if (analyzerState.currentItem) {
      syncAnalyzerHeaderDOM();
      if (analyzerState.lastTelemetry) {
        const t = analyzerState.lastTelemetry;
        renderAnalyzerTelemetry(
          analyzerState.currentItem,
          t.listingData,
          t.overviewData,
          t.histogram,
          t.activityData,
          t.historyData,
          false
        );
      }
    } else if (watchlist[0]) {
      selectAnalyzerItem(watchlist[0]);
    } else {
      renderAnalyzerIdleState(wrap);
      refreshAnalyzerQuickChips();
      syncPinButtonState();
    }
  }

  function renderSuggestDropdown(suggestEl, items, emptyText) {
    if (!items.length) {
      suggestEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(emptyText || tm("anNoMatch"))}</div>`;
      suggestEl.classList.add("is-open");
      return;
    }
    suggestEl.innerHTML = items.map((r, idx) => {
      const sub = r.listings ? `${r.game} • ${tm("anSubListings", { n: formatNum(r.listings) })}` : r.game;
      return (
        `<button type="button" class="faded-mkt-an-suggest-item" data-s-idx="${idx}" ` +
        `data-s-appid="${escapeHtml(r.appid)}" data-s-hash="${escapeHtml(r.hashName)}" ` +
        `data-s-name="${escapeHtml(r.name)}" data-s-game="${escapeHtml(r.game)}" ` +
        `data-s-img="${escapeHtml(r.img || "")}" data-s-price="${escapeHtml(r.price || "")}">` +
        (r.img ? `<img src="${escapeHtml(r.img)}" alt="" />` : "") +
        `<span class="faded-mkt-an-suggest-info">` +
        `  <span class="faded-mkt-an-suggest-name">${escapeHtml(r.name)}</span>` +
        `  <span class="faded-mkt-an-suggest-sub">${escapeHtml(sub)}</span>` +
        `</span>` +
        `<span class="faded-mkt-an-suggest-price">${escapeHtml(r.price || "")}</span>` +
        `</button>`
      );
    }).join("");
    suggestEl.classList.add("is-open");
  }

  function wireAnalyzerEvents(wrap) {
    const searchInp = wrap.querySelector("[data-an-search]");
    const goBtn = wrap.querySelector("[data-an-go]");
    const suggestEl = wrap.querySelector("[data-an-suggest]");
    const pauseBtn = wrap.querySelector("[data-an-pause]");
    const pinBtn = wrap.querySelector("[data-an-pin]");
    const pillEl = wrap.querySelector("[data-an-pill]");
    const statusEl = wrap.querySelector("[data-an-status]");

    let searchSeq = 0;

    async function executeSearch(autoSelectFirst) {
      const q = searchInp.value.trim();
      if (q.length < 2) {
        suggestEl.classList.remove("is-open");
        suggestEl.innerHTML = "";
        analyzerState.lastSuggestions = [];
        return;
      }

      const fromUrl = parseSteamMarketUrl(q);
      if (fromUrl) {
        suggestEl.classList.remove("is-open");
        searchInp.value = "";
        selectAnalyzerItem(fromUrl);
        return;
      }

      const seq = ++searchSeq;
      suggestEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(tm("anSearching"))}</div>`;
      suggestEl.classList.add("is-open");

      const results = await searchAllSteamMarketItems(q);
      if (seq !== searchSeq) return;
      analyzerState.lastSuggestions = results;

      if (autoSelectFirst && results.length > 0) {
        suggestEl.classList.remove("is-open");
        searchInp.value = "";
        selectAnalyzerItem(results[0]);
        return;
      }
      renderSuggestDropdown(suggestEl, results, tm("anNoMatchHint"));
    }

    searchInp.addEventListener("input", () => {
      if (analyzerState.searchTimer) window.clearTimeout(analyzerState.searchTimer);
      analyzerState.lastSuggestions = [];
      const q = searchInp.value.trim();
      if (q.length < 2) {
        suggestEl.classList.remove("is-open");
        return;
      }
      analyzerState.searchTimer = window.setTimeout(() => executeSearch(false), 320);
    });

    searchInp.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        if (analyzerState.searchTimer) window.clearTimeout(analyzerState.searchTimer);
        if (analyzerState.lastSuggestions.length > 0) {
          const picked = analyzerState.lastSuggestions[0];
          suggestEl.classList.remove("is-open");
          searchInp.value = "";
          selectAnalyzerItem(picked);
        } else {
          executeSearch(true);
        }
      } else if (ev.key === "Escape") {
        suggestEl.classList.remove("is-open");
      }
    });

    goBtn.addEventListener("click", () => {
      if (analyzerState.searchTimer) window.clearTimeout(analyzerState.searchTimer);
      executeSearch(true);
    });

    searchInp.addEventListener("focus", () => {
      if (suggestEl.children.length > 0) suggestEl.classList.add("is-open");
    });

    const handlePickSuggestion = (ev) => {
      const btn = ev.target?.closest?.(".faded-mkt-an-suggest-item");
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      const appid = Number(btn.getAttribute("data-s-appid") || 730);
      const hashName = btn.getAttribute("data-s-hash") || "";
      const name = btn.getAttribute("data-s-name") || hashName;
      const game = btn.getAttribute("data-s-game") || tm("defaultGame");
      const img = btn.getAttribute("data-s-img") || "";
      const price = btn.getAttribute("data-s-price") || "";
      suggestEl.classList.remove("is-open");
      searchInp.value = "";
      analyzerState.lastSuggestions = [];
      if (hashName) selectAnalyzerItem({ appid, hashName, name, game, img, price });
    };
    suggestEl.addEventListener("pointerdown", handlePickSuggestion);
    suggestEl.addEventListener("click", handlePickSuggestion);

    if (onAnalyzerDocDown) document.removeEventListener("pointerdown", onAnalyzerDocDown);
    onAnalyzerDocDown = (ev) => {
      if (!wrap.contains(ev.target)) suggestEl.classList.remove("is-open");
    };
    document.addEventListener("pointerdown", onAnalyzerDocDown);

    pauseBtn.addEventListener("click", () => {
      analyzerState.paused = !analyzerState.paused;
      pauseBtn.textContent = analyzerState.paused ? tm("anResume") : tm("anPause");
      pauseBtn.classList.toggle("is-active", analyzerState.paused);
      pillEl.classList.toggle("is-paused", analyzerState.paused);
      statusEl.textContent = analyzerState.paused ? tm("anPaused") : tm("anLive");
      if (!analyzerState.paused && analyzerState.currentItem) {
        pollAnalyzerItem(false);
      }
    });

    pinBtn.addEventListener("click", () => {
      const cur = analyzerState.currentItem;
      if (!cur || !cur.hashName) return;
      toggleWatchlistItem(cur);
      syncPinButtonState();
      refreshAnalyzerQuickChips();
      renderPanelWatchlist();
    });

    wrap.querySelector("[data-an-chips]")?.addEventListener("click", (ev) => {
      const chip = ev.target?.closest?.(".faded-mkt-an-chip");
      if (!chip) return;
      const appid = Number(chip.getAttribute("data-c-appid") || 730);
      const hashName = chip.getAttribute("data-c-hash") || "";
      const name = chip.getAttribute("data-c-name") || hashName;
      const game = chip.getAttribute("data-c-game") || tm("defaultGame");
      const img = chip.getAttribute("data-c-img") || "";
      if (hashName) selectAnalyzerItem({ appid, hashName, name, game, img });
    });
  }

  function isWatched(appid, hashName) {
    return watchlist.some(w => Number(w.appid) === Number(appid) && w.hashName === hashName);
  }

  function toggleWatchlistItem(item) {
    if (!item?.hashName) return;
    const idx = watchlist.findIndex(w => Number(w.appid) === Number(item.appid) && w.hashName === item.hashName);
    if (idx >= 0) {
      watchlist.splice(idx, 1);
    } else {
      watchlist.unshift({
        appid: Number(item.appid) || 730,
        hashName: item.hashName,
        name: shorten(item.name || item.hashName, 36),
        game: item.game || tm("defaultGame"),
        img: item.img || "",
        price: item.price || ""
      });
    }
    saveWatchlist(watchlist);
  }

  function addWatchlistItem(item) {
    if (!item?.hashName) return false;
    if (isWatched(item.appid, item.hashName)) return false;
    toggleWatchlistItem(item);
    return true;
  }

  function syncPinButtonState() {
    const pinBtn = document.querySelector("#faded-mkt-analyzer [data-an-pin]");
    if (!pinBtn) return;
    if (!analyzerState.currentItem) {
      pinBtn.classList.remove("is-active");
      pinBtn.textContent = tm("anPinAdd");
      return;
    }
    const watched = isWatched(analyzerState.currentItem.appid, analyzerState.currentItem.hashName);
    pinBtn.classList.toggle("is-active", watched);
    pinBtn.textContent = watched ? tm("anPinActive") : tm("anPinAdd");
  }

  // Strictly user-followed watchlist items ONLY — zero random or feed items
  function refreshAnalyzerQuickChips() {
    const chipsBox = document.querySelector("#faded-mkt-analyzer [data-an-chips]");
    if (!chipsBox) return;

    if (!watchlist.length) {
      chipsBox.innerHTML =
        `<span class="faded-mkt-an-chip-label">${escapeHtml(tm("anQuickLabel"))}</span>` +
        `<span class="faded-mkt-an-chip-empty">${escapeHtml(tm("anQuickEmpty"))}</span>`;
      return;
    }

    const curKey = analyzerState.currentItem ? `${analyzerState.currentItem.appid}:${analyzerState.currentItem.hashName}` : "";
    const chipsHtml = watchlist.slice(0, 10).map((c) => {
      const key = `${c.appid}:${c.hashName}`;
      const sel = key === curKey ? " is-selected" : "";
      return (
        `<button type="button" class="faded-mkt-an-chip${sel}" ` +
        `data-c-appid="${escapeHtml(c.appid)}" data-c-hash="${escapeHtml(c.hashName)}" ` +
        `data-c-name="${escapeHtml(c.name || c.hashName)}" data-c-game="${escapeHtml(c.game || "Steam")}" ` +
        `data-c-img="${escapeHtml(c.img || "")}">${escapeHtml("★ " + shorten(c.name || c.hashName, 26))}</button>`
      );
    }).join("");

    chipsBox.innerHTML = `<span class="faded-mkt-an-chip-label">${escapeHtml(tm("anQuickLabel"))}</span>${chipsHtml}`;
  }

  function findMetaInSsrObject(node, meta, depth = 0) {
    if (!node || depth > 10) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) findMetaInSsrObject(node[i], meta, depth + 1);
      return;
    }
    if (typeof node !== "object") return;

    if (!meta.nameId) {
      const cand = node.item_nameid || node.itemNameId || node.nameid;
      if (cand && /^\d+$/.test(String(cand))) meta.nameId = String(cand);
    }
    if (!meta.icon && typeof node.icon_url === "string" && node.icon_url.length > 8) {
      meta.icon = econImgUrl(node.icon_url, "64fx64f");
    }
    if (!meta.name && typeof node.market_name === "string" && node.market_name.length > 1) {
      meta.name = node.market_name;
    }
    if (!meta.game && typeof node.type === "string" && node.type.length > 1) {
      meta.game = node.type;
    }

    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = node[k];
      if (v && typeof v === "object") {
        findMetaInSsrObject(v, meta, depth + 1);
      } else if (typeof v === "string" && (k === "queryData" || k === "loaderData")) {
        const parsed = safeJsonParse(v);
        if (parsed) findMetaInSsrObject(parsed, meta, depth + 1);
      }
    }
  }

  async function resolveItemListingMeta(appid, hashName) {
    const cacheKey = `${appid}:${hashName}`;
    if (itemMetaCache.has(cacheKey)) return itemMetaCache.get(cacheKey);
    const meta = { nameId: null, icon: "", name: "", game: "" };
    try {
      const url = `https://steamcommunity.com/market/listings/${encodeURIComponent(appid)}/${encodeURIComponent(hashName)}`;
      const res = await fetch(url, {
        credentials: "same-origin",
        referrer: "https://steamcommunity.com/market/"
      });
      if (!res.ok) return meta;
      const html = await res.text();

      // 1. Parse React SSR #valve-ssr-data (handles single & double-stringified queryData)
      const ssrPayloads = extractValveSsrPayload(html);
      for (let i = 0; i < ssrPayloads.length; i++) {
        findMetaInSsrObject(ssrPayloads[i], meta, 0);
      }

      // 2. Backslash-tolerant regexes for both Legacy HTML and escaped React SSR JSON
      if (!meta.nameId) {
        const m =
          html.match(/Market_LoadOrderSpread\(\s*(\d+)\s*\)/) ||
          html.match(/ItemActivityTicker\.Start\(\s*(\d+)\s*\)/) ||
          html.match(/item_nameid\\*"?\s*:\s*\\*"?(\d+)/) ||
          html.match(/nameid\\*"?\s*:\s*\\*"?(\d+)/) ||
          html.match(/item_nameid=(\d+)/);
        if (m && m[1]) meta.nameId = m[1];
      }

      if (!meta.icon) {
        const im = html.match(/https:\/\/community\.(?:fastly|akamai)\.steamstatic\.com\/economy\/image\/[^"'\s\\<]+/i);
        if (im && im[0]) meta.icon = im[0];
      }

      if (meta.nameId) {
      itemMetaCache.set(cacheKey, meta);
      capMap(itemMetaCache, 80);
    }
    } catch {
      // Ignore transient network errors
    }
    return meta;
  }

  function selectAnalyzerItem(item) {
    if (!item || !item.hashName) return;
    analyzerState.currentItem = {
      appid: Number(item.appid) || 730,
      hashName: item.hashName,
      name: item.name || item.hashName,
      game: item.game || tm("defaultGame"),
      img: item.img || "",
      price: item.price || ""
    };
    analyzerState.prevListings = new Map();
    analyzerState.prevFloorQty = null;
    analyzerState.prevFloorCents = null;
    analyzerState.prevBidCents = null;
    analyzerState.seenActivitySigs = new Set();
    analyzerState.events = [];
    analyzerState.lastTelemetry = null;

    const wrap = document.getElementById("faded-mkt-analyzer");
    if (wrap) {
      const asksEl = wrap.querySelector("[data-an-asks]");
      const bidsEl = wrap.querySelector("[data-an-bids]");
      const eventsEl = wrap.querySelector("[data-an-events]");
      if (asksEl) asksEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(tm("anLoadingAsks"))}</div>`;
      if (bidsEl) bidsEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(tm("anLoadingBids"))}</div>`;
      if (eventsEl) eventsEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(tm("anLoadingEvents"))}</div>`;
    }

    syncAnalyzerHeaderDOM();
    pollAnalyzerItem(true);

    if (analyzerState.pollTimer) window.clearInterval(analyzerState.pollTimer);
    analyzerState.pollTimer = window.setInterval(() => {
      if (document.hidden || analyzerState.paused || !isMarketHomePage() || prefs.analyzer === "off") return;
      if (Date.now() < analyzerState.rateLimitedUntil) return;
      pollAnalyzerItem(false);
    }, 15000);
  }

  function pushAnalyzerEvent(kind, priceText, detail, timeText = "", dedupSig = "") {
    if (dedupSig) {
      if (analyzerState.seenActivitySigs.has(dedupSig)) return;
      analyzerState.seenActivitySigs.add(dedupSig);
      if (analyzerState.seenActivitySigs.size > 120) {
        const first = analyzerState.seenActivitySigs.values().next().value;
        analyzerState.seenActivitySigs.delete(first);
      }
    }
    const label = kind === "sold" ? tm("kindPurchased") : (kind === "bid" ? tm("kindBid") : tm("kindListed"));
    analyzerState.events.unshift({
      kind,
      label,
      price: priceText || "—",
      detail: detail || "",
      time: timeText || formatTimeHMS()
    });
    if (analyzerState.events.length > 24) analyzerState.events.length = 24;
  }

  // Parse HTML order-table fallback from itemordershistogram (sell_order_table / buy_order_table)
  function parseOrderTableHtml(htmlStr, sym) {
    const rows = [];
    if (!htmlStr || typeof DOMParser === "undefined") return rows;
    try {
      const doc = new DOMParser().parseFromString(htmlStr, "text/html");
      const trs = doc.querySelectorAll("tr");
      for (let i = 1; i < trs.length && rows.length < 10; i++) {
        const tds = trs[i].querySelectorAll("td");
        if (tds.length < 2) continue;
        const priceTxt = (tds[0].textContent || "").trim();
        const qtyTxt = (tds[1].textContent || "").replace(/[^\d]/g, "");
        const num = parseNumericPrice(priceTxt);
        const qty = Number(qtyTxt) || 1;
        if (Number.isFinite(num) && num > 0) {
          rows.push({
            cents: Math.round(num * 100),
            priceText: priceTxt || formatCents(Math.round(num * 100), sym.prefix, sym.suffix),
            qty
          });
        }
      }
    } catch {
      // Ignore malformed HTML
    }
    return rows;
  }

  // Parse HTML results_html fallback from /market/listings/{appid}/{hash}/render/
  function parseListingRenderHtml(htmlStr) {
    const asks = [];
    if (!htmlStr || typeof DOMParser === "undefined") return asks;
    try {
      const doc = new DOMParser().parseFromString(htmlStr, "text/html");
      const rows = doc.querySelectorAll(".market_listing_row");
      for (let i = 0; i < rows.length && asks.length < 10; i++) {
        const row = rows[i];
        const withFee = row.querySelector(".market_listing_price_with_fee")?.textContent?.trim() || "";
        const withoutFee = row.querySelector(".market_listing_price_without_fee")?.textContent?.trim() || "";
        const num = parseNumericPrice(withFee);
        if (!Number.isFinite(num) || num <= 0) continue;
        const cents = Math.round(num * 100);
        const id = row.id || `html-${i}-${cents}`;
        asks.push({
          id,
          cents,
          priceText: withFee,
          netText: withoutFee,
          qty: 1,
          isNew: false
        });
      }
    } catch {
      // Ignore parse errors
    }
    return asks;
  }

  // Parse Valve's /market/itemordersactivity response (supports both JSON objects and HTML strings)
  function ingestValveActivity(activityData) {
    const list = Array.isArray(activityData?.activity) ? activityData.activity : [];
    if (!list.length) return 0;

    let added = 0;
    const tsBase = Number(activityData?.timestamp || Math.floor(Date.now() / 1000));
    const timeStr = formatTimeHMS(new Date(tsBase * 1000));

    // Iterate reverse so newest ends up on top after unshift
    for (let i = list.length - 1; i >= 0; i--) {
      const entry = list[i];
      if (!entry) continue;

      if (typeof entry === "object") {
        const typeStr = String(entry.type || "").toUpperCase();
        const priceText = entry.price || "";
        const persona = entry.persona_buyer || entry.persona_seller || "";
        let kind = "listed";
        let detail = tm("evNewListing");
        if (typeStr.includes("BUYORDER") && !typeStr.includes("CANCEL")) {
          kind = "bid";
          detail = persona ? tm("evBidBy", { user: persona }) : tm("evNewBid");
        } else if (typeStr.includes("PURCHASE") || typeStr.includes("SOLD") || entry.persona_buyer) {
          kind = "sold";
          detail = persona ? tm("evBoughtBy", { user: persona }) : tm("evInstantBuy");
        } else if (typeStr.includes("CANCEL")) {
          continue;
        } else {
          kind = "listed";
          detail = persona ? tm("evListedBy", { user: persona }) : tm("evNewListing");
        }
        const sig = `obj|${typeStr}|${priceText}|${persona}|${tsBase}|${i}`;
        const before = analyzerState.events.length;
        pushAnalyzerEvent(kind, priceText, detail, timeStr, sig);
        if (analyzerState.events.length > before) added++;
      } else if (typeof entry === "string" && typeof DOMParser !== "undefined") {
        const doc = new DOMParser().parseFromString(entry, "text/html");
        const clean = (doc.body?.textContent || "").replace(/\s+/g, " ").trim();
        if (!clean) continue;
        const priceMatch = clean.match(/([$€£₺¥]\s*[\d.,]+|[\d.,]+\s*(?:TL|USD|EUR|GBP|руб\.?))/i);
        const priceText = priceMatch ? priceMatch[0].trim() : "—";
        const low = clean.toLowerCase();
        let kind = "listed";
        if (/purchased|satın aldı|bought/i.test(low)) kind = "sold";
        else if (/buy order|alım siparişi|alım talebi|placed a buy/i.test(low)) kind = "bid";
        else if (/cancelled|iptal/i.test(low)) continue;

        const sig = `html|${clean}|${tsBase}`;
        const before = analyzerState.events.length;
        pushAnalyzerEvent(kind, priceText, shorten(clean, 44), timeStr, sig);
        if (analyzerState.events.length > before) added++;
      }
    }
    return added;
  }

  async function pollAnalyzerItem(isInitial) {
    const cur = analyzerState.currentItem;
    if (!cur) return;
    if (!isInitial && Date.now() < analyzerState.rateLimitedUntil) return;
    const token = ++analyzerState.reqToken;
    const { currency, country, language } = detectCurrencyContext();
    const listingPageUrl = `https://steamcommunity.com/market/listings/${encodeURIComponent(cur.appid)}/${encodeURIComponent(cur.hashName)}`;

    try {
      // Phase 1: Resolve item_nameid + metadata and fetch priceoverview in parallel
      const [meta, overviewRes] = await Promise.all([
        resolveItemListingMeta(cur.appid, cur.hashName),
        steamAjaxFetch(
          `https://steamcommunity.com/market/priceoverview/?appid=${encodeURIComponent(cur.appid)}&currency=${currency}&market_hash_name=${encodeURIComponent(cur.hashName)}`,
          listingPageUrl
        ).then(r => {
          if (r.status === 429) analyzerState.rateLimitedUntil = Date.now() + 45000;
          return r.ok ? r.json() : null;
        }).catch(() => null)
      ]);

      if (token !== analyzerState.reqToken) return;

      if (meta) {
        if (!cur.img && meta.icon) cur.img = meta.icon;
        if (meta.name && cur.name === cur.hashName) cur.name = meta.name;
        if (meta.game && (!cur.game || cur.game === tm("defaultGame") || cur.game === "Steam Pazarı")) cur.game = meta.game;
        syncAnalyzerHeaderDOM();
      }

      // Phase 2: Fetch real-time order-book histogram + real-time itemordersactivity using Referer = listingPageUrl
      let histogram = null;
      let activityData = null;
      if (meta?.nameId) {
        [histogram, activityData] = await Promise.all([
          steamAjaxFetch(
            `https://steamcommunity.com/market/itemordershistogram?country=${encodeURIComponent(country)}&language=${encodeURIComponent(language)}&currency=${currency}&item_nameid=${encodeURIComponent(meta.nameId)}&two_factor=0&norender=1`,
            listingPageUrl
          ).then(r => (r.ok ? r.json() : null)).catch(() => null),
          steamAjaxFetch(
            `https://steamcommunity.com/market/itemordersactivity?country=${encodeURIComponent(country)}&language=${encodeURIComponent(language)}&currency=${currency}&item_nameid=${encodeURIComponent(meta.nameId)}&two_factor=0&norender=1`,
            listingPageUrl
          ).then(r => (r.ok ? r.json() : null)).catch(() => null)
        ]);
      }

      if (token !== analyzerState.reqToken) return;

      // Phase 3: Fetch individual listings (/render/) on initial load or when item has no commodity sell_order_graph
      const hasSellGraph = Array.isArray(histogram?.sell_order_graph) && histogram.sell_order_graph.length > 0;
      let listingRes = null;
      if (isInitial || !hasSellGraph) {
        listingRes = await steamAjaxFetch(
          `https://steamcommunity.com/market/listings/${encodeURIComponent(cur.appid)}/${encodeURIComponent(cur.hashName)}/render/?query=&start=0&count=10&country=${encodeURIComponent(country)}&language=${encodeURIComponent(language)}&currency=${currency}`,
          listingPageUrl
        ).then(r => (r.ok ? r.json() : null)).catch(() => null);
      }

      if (token !== analyzerState.reqToken) return;

      // Phase 4: On initial load, if itemordersactivity had no immediate events, seed last 5 realized sales from pricehistory
      let historyData = null;
      const hasActivity = Array.isArray(activityData?.activity) && activityData.activity.length > 0;
      if (isInitial && !hasActivity) {
        historyData = await steamAjaxFetch(
          `https://steamcommunity.com/market/pricehistory/?appid=${encodeURIComponent(cur.appid)}&market_hash_name=${encodeURIComponent(cur.hashName)}`,
          listingPageUrl
        ).then(r => (r.ok ? r.json() : null)).catch(() => null);
      }

      if (token !== analyzerState.reqToken) return;

      analyzerState.lastTelemetry = {
        listingData: listingRes,
        overviewData: overviewRes,
        histogram,
        activityData,
        historyData
      };
      renderAnalyzerTelemetry(cur, listingRes, overviewRes, histogram, activityData, historyData, isInitial);
    } catch {
      // Preserve last telemetry on transient network error
    }
  }

  function renderAnalyzerTelemetry(cur, listingData, overviewData, histogram, activityData, historyData, isInitial) {
    const wrap = document.getElementById("faded-mkt-analyzer");
    if (!wrap) return;

    const nameEl = wrap.querySelector("[data-an-name]");
    if (nameEl) nameEl.textContent = cur.name || cur.hashName;

    const sym = histogram
      ? { prefix: histogram.price_prefix || "$", suffix: histogram.price_suffix || "" }
      : detectPriceSymbol(overviewData?.lowest_price || overviewData?.median_price);

    if (listingData?.assets) {
      const appAssets = listingData.assets[cur.appid];
      const firstCtx = appAssets && Object.values(appAssets)[0];
      const firstAsset = firstCtx && Object.values(firstCtx)[0];
      if (firstAsset) {
        if (!cur.img && firstAsset.icon_url) {
          cur.img = econImgUrl(firstAsset.icon_url, "64fx64f");
          const iconEl = wrap.querySelector("[data-an-icon]");
          if (iconEl) iconEl.innerHTML = `<img src="${escapeHtml(cur.img)}" alt="" />`;
        }
        if (firstAsset.type) {
          cur.game = firstAsset.type;
          const gameEl = wrap.querySelector("[data-an-game]");
          if (gameEl) gameEl.textContent = firstAsset.type;
        }
      }
    }

    // 1. Parse individual listings (JSON listinginfo + results_html fallback)
    const asks = [];
    const currListingMap = new Map();
    const rawListings = listingData?.listinginfo ? Object.values(listingData.listinginfo) : [];
    for (let i = 0; i < rawListings.length; i++) {
      const li = rawListings[i];
      const convCents =
        Number(li.converted_price_per_unit || li.converted_price || 0) +
        Number(li.converted_fee_per_unit || li.converted_fee || 0);
      const cents = convCents > 0 ? convCents : Number(li.price || 0) + Number(li.fee || 0);
      const sellerCents = Number(li.converted_price_per_unit || li.converted_price || li.price || 0);
      if (cents <= 0) continue;
      const pTxt = formatCents(cents, sym.prefix, sym.suffix);
      const netTxt = sellerCents > 0 ? formatCents(sellerCents, sym.prefix, sym.suffix) : "";
      const id = String(li.listingid);
      const isNew = !isInitial && analyzerState.prevListings.size > 0 && !analyzerState.prevListings.has(id);
      currListingMap.set(id, pTxt);
      asks.push({ id, cents, priceText: pTxt, netText: netTxt, qty: 1, isNew });
    }
    if (asks.length === 0 && listingData?.results_html) {
      const htmlAsks = parseListingRenderHtml(listingData.results_html);
      for (let i = 0; i < htmlAsks.length; i++) asks.push(htmlAsks[i]);
    }
    asks.sort((a, b) => a.cents - b.cents);

    if (!isInitial && analyzerState.prevListings.size > 0 && currListingMap.size > 0) {
      analyzerState.prevListings.forEach((oldPrice, oldId) => {
        if (!currListingMap.has(oldId)) {
          pushAnalyzerEvent("sold", oldPrice, tm("evListingSold"));
        }
      });
      asks.forEach((a) => {
        if (a.isNew) pushAnalyzerEvent("listed", a.priceText, tm("evNewListingAdded"));
      });
    }
    if (currListingMap.size > 0) analyzerState.prevListings = currListingMap;

    // 2. Commodity / order-book sell levels (sell_order_graph + sell_order_table HTML fallback)
    const sellGraph = Array.isArray(histogram?.sell_order_graph) ? histogram.sell_order_graph : [];
    if (asks.length === 0 && sellGraph.length > 0) {
      let prevCum = 0;
      for (let i = 0; i < Math.min(10, sellGraph.length); i++) {
        const [priceNum, cumQty] = sellGraph[i];
        const levelQty = Math.max(1, Number(cumQty) - prevCum);
        prevCum = Number(cumQty);
        const cents = Math.round(Number(priceNum) * 100);
        const net = calcFromBuyer(cents / 100).seller;
        asks.push({
          id: `lvl-${cents}`,
          cents,
          priceText: formatCents(cents, sym.prefix, sym.suffix),
          netText: formatCents(Math.round(net * 100), sym.prefix, sym.suffix),
          qty: levelQty,
          isNew: false
        });
      }
    }
    if (asks.length === 0 && histogram?.sell_order_table) {
      const tableAsks = parseOrderTableHtml(histogram.sell_order_table, sym);
      for (let i = 0; i < tableAsks.length; i++) {
        const row = tableAsks[i];
        const net = calcFromBuyer(row.cents / 100).seller;
        asks.push({
          id: `tbl-${row.cents}-${i}`,
          cents: row.cents,
          priceText: row.priceText,
          netText: formatCents(Math.round(net * 100), sym.prefix, sym.suffix),
          qty: row.qty,
          isNew: false
        });
      }
    }

    // 3. Buy order levels (buy_order_graph + buy_order_table HTML fallback)
    const buyGraph = Array.isArray(histogram?.buy_order_graph) ? histogram.buy_order_graph : [];
    const bidLevels = [];
    if (buyGraph.length > 0) {
      let prevCum = 0;
      for (let i = 0; i < Math.min(10, buyGraph.length); i++) {
        const [priceNum, cumQty] = buyGraph[i];
        const qty = Math.max(1, Number(cumQty) - prevCum);
        prevCum = Number(cumQty);
        const cents = Math.round(Number(priceNum) * 100);
        bidLevels.push({
          cents,
          priceText: formatCents(cents, sym.prefix, sym.suffix),
          qty,
          cumQty: Number(cumQty)
        });
      }
    } else if (histogram?.buy_order_table) {
      const tableBids = parseOrderTableHtml(histogram.buy_order_table, sym);
      let running = 0;
      for (let i = 0; i < tableBids.length; i++) {
        running += tableBids[i].qty;
        bidLevels.push({
          cents: tableBids[i].cents,
          priceText: tableBids[i].priceText,
          qty: tableBids[i].qty,
          cumQty: running
        });
      }
    }

    const lowestAskCents = Number(histogram?.lowest_sell_order || asks[0]?.cents || 0);
    const highestBidCents = Number(histogram?.highest_buy_order || bidLevels[0]?.cents || 0);
    const floorQty = sellGraph.length > 0 ? Number(sellGraph[0][1] || 0) : null;

    // 4. Ingest live Valve /market/itemordersactivity events first
    ingestValveActivity(activityData);

    // Diff-based commodity alerts if order-book changed between polls
    if (!isInitial && currListingMap.size === 0 && lowestAskCents > 0) {
      if (analyzerState.prevFloorCents && lowestAskCents > analyzerState.prevFloorCents) {
        pushAnalyzerEvent("sold", formatCents(analyzerState.prevFloorCents, sym.prefix, sym.suffix), tm("evFloorSold"));
      } else if (analyzerState.prevFloorCents && lowestAskCents < analyzerState.prevFloorCents) {
        pushAnalyzerEvent("listed", formatCents(lowestAskCents, sym.prefix, sym.suffix), tm("evLowerAsk"));
      } else if (floorQty !== null && analyzerState.prevFloorQty !== null && floorQty !== analyzerState.prevFloorQty) {
        const diff = floorQty - analyzerState.prevFloorQty;
        if (diff < 0) {
          pushAnalyzerEvent("sold", formatCents(lowestAskCents, sym.prefix, sym.suffix), tm("evQtySold", { n: Math.abs(diff) }));
        } else if (diff > 0) {
          pushAnalyzerEvent("listed", formatCents(lowestAskCents, sym.prefix, sym.suffix), tm("evQtyListed", { n: diff }));
        }
      }
      if (analyzerState.prevBidCents && highestBidCents > analyzerState.prevBidCents) {
        pushAnalyzerEvent("bid", formatCents(highestBidCents, sym.prefix, sym.suffix), tm("evHigherBid"));
      }
    }
    analyzerState.prevFloorCents = lowestAskCents || analyzerState.prevFloorCents;
    analyzerState.prevFloorQty = floorQty;
    analyzerState.prevBidCents = highestBidCents || analyzerState.prevBidCents;

    // Seed recent realized sales from /market/pricehistory/ on initial load if no live tick yet
    if (isInitial && analyzerState.events.length === 0 && Array.isArray(historyData?.prices) && historyData.prices.length > 0) {
      const tail = historyData.prices.slice(-5);
      for (let i = 0; i < tail.length; i++) {
        const [dateStr, priceNum, volStr] = tail[i];
        const cents = Math.round(Number(priceNum) * 100);
        pushAnalyzerEvent(
          "sold",
          formatCents(cents, sym.prefix, sym.suffix),
          tm("evQtySold", { n: volStr || "1" }),
          formatCompactHistoryDate(dateStr)
        );
      }
    }

    // Guaranteed snapshot event if still empty
    if (isInitial && analyzerState.events.length === 0) {
      if (lowestAskCents > 0) {
        pushAnalyzerEvent("listed", formatCents(lowestAskCents, sym.prefix, sym.suffix), tm("evLowestAsk"));
      } else if (overviewData?.lowest_price) {
        pushAnalyzerEvent("listed", overviewData.lowest_price, tm("evLowestAsk"));
      }
      if (highestBidCents > 0) {
        pushAnalyzerEvent("bid", formatCents(highestBidCents, sym.prefix, sym.suffix), tm("evActiveBid"));
      }
      if (overviewData?.median_price) {
        pushAnalyzerEvent("sold", overviewData.median_price, tm("evMedian24", { vol: overviewData.volume || tm("evActiveFallback") }));
      }
    }

    // 5. Update 5 KPI Tiles
    const askText = lowestAskCents > 0
      ? formatCents(lowestAskCents, sym.prefix, sym.suffix)
      : (overviewData?.lowest_price || asks[0]?.priceText || "—");
    const bidText = highestBidCents > 0
      ? formatCents(highestBidCents, sym.prefix, sym.suffix)
      : "—";

    const totalSellCount = Number(listingData?.total_count || (sellGraph.length > 0 ? sellGraph[sellGraph.length - 1][1] : 0));
    wrap.querySelector("[data-an-ask]").textContent = askText;
    wrap.querySelector("[data-an-ask-sub]").textContent = totalSellCount > 0
      ? tm("anKpiAskTotal", { n: formatNum(totalSellCount) })
      : tm("anKpiAskSub");

    wrap.querySelector("[data-an-bid]").textContent = bidText;
    const totalBidCount = bidLevels.length > 0 ? bidLevels[bidLevels.length - 1].cumQty : 0;
    wrap.querySelector("[data-an-bid-sub]").textContent = totalBidCount > 0
      ? tm("anKpiBidTotal", { n: formatNum(totalBidCount) })
      : tm("anOrderBook");

    const effAsk = lowestAskCents > 0 ? lowestAskCents / 100 : parseNumericPrice(askText);
    const effBid = highestBidCents > 0 ? highestBidCents / 100 : NaN;

    if (Number.isFinite(effAsk) && effAsk > 0 && Number.isFinite(effBid) && effBid > 0) {
      const diff = Math.max(0, effAsk - effBid);
      const pct = (diff / effAsk) * 100;
      wrap.querySelector("[data-an-spread]").textContent = formatCents(Math.round(diff * 100), sym.prefix, sym.suffix);
      wrap.querySelector("[data-an-spread-sub]").textContent = tm("anKpiSpreadPct", { pct: pct.toFixed(1) });
    } else {
      wrap.querySelector("[data-an-spread]").textContent = "—";
      wrap.querySelector("[data-an-spread-sub]").textContent = tm("anKpiSpreadSub");
    }

    if (Number.isFinite(effAsk) && effAsk > 0) {
      const net = calcFromBuyer(effAsk);
      wrap.querySelector("[data-an-net]").textContent = formatCents(Math.round(net.seller * 100), sym.prefix, sym.suffix);
      wrap.querySelector("[data-an-net-sub]").textContent = tm("anFeeSub", { fee: formatCents(Math.round((net.steamFee + net.gameFee) * 100), sym.prefix, sym.suffix) });
      const wItem = watchlist.find(w => Number(w.appid) === Number(cur.appid) && w.hashName === cur.hashName);
      if (wItem && wItem.price !== askText) {
        wItem.price = askText;
        saveWatchlist(watchlist);
        renderPanelWatchlist();
      }
    } else {
      wrap.querySelector("[data-an-net]").textContent = "—";
    }

    wrap.querySelector("[data-an-vol]").textContent = overviewData?.volume ? tm("anKpiVolUnit", { n: overviewData.volume }) : "—";
    wrap.querySelector("[data-an-median]").textContent = overviewData?.median_price
      ? tm("anMedianVal", { val: overviewData.median_price })
      : tm("anKpiMedianSub");

    // Column 1: Live Asks
    const asksEl = wrap.querySelector("[data-an-asks]");
    const asksCountEl = wrap.querySelector("[data-an-asks-count]");
    asksCountEl.textContent = asks.length ? tm("anLevels", { n: asks.length }) : "—";
    if (asks.length > 0) {
      const maxAskQty = Math.max(...asks.map(a => a.qty), 1);
      const baseCents = asks[0].cents;
      asksEl.innerHTML = asks.slice(0, 10).map((a) => {
        const diffPct = baseCents > 0 ? ((a.cents - baseCents) / baseCents) * 100 : 0;
        const diffLabel = diffPct <= 0.05 ? tm("anFloor") : `+${diffPct.toFixed(1)}%`;
        const qtyLabel = a.qty > 1 ? tm("anSubListings", { n: formatNum(a.qty) }) : (a.netText ? `Net: ${a.netText}` : tm("anQtyOne"));
        const depthPct = Math.min(100, Math.round((a.qty / maxAskQty) * 100));
        return (
          `<div class="faded-mkt-an-row${a.isNew ? " is-new" : ""}">` +
          (a.qty > 1 ? `<span class="faded-mkt-an-depth-bar is-ask" style="--depth:${depthPct}%"></span>` : "") +
          `<span class="faded-mkt-an-price">${escapeHtml(a.priceText)}</span>` +
          `<span class="faded-mkt-an-dim">${escapeHtml(qtyLabel)} • ${escapeHtml(diffLabel)}</span>` +
          `</div>`
        );
      }).join("");
    } else {
      asksEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(tm("anEmptyAsksFail"))}</div>`;
    }

    // Column 2: Buy Orders Depth
    const bidsEl = wrap.querySelector("[data-an-bids]");
    const bidsCountEl = wrap.querySelector("[data-an-bids-count]");
    if (bidLevels.length > 0) {
      const maxCum = Math.max(...bidLevels.map(l => l.cumQty), 1);
      bidsCountEl.textContent = tm("anLevels", { n: bidLevels.length });
      bidsEl.innerHTML = bidLevels.map((l) => {
        const depth = Math.min(100, Math.round((l.cumQty / maxCum) * 100));
        return (
          `<div class="faded-mkt-an-row">` +
          `<span class="faded-mkt-an-depth-bar" style="--depth:${depth}%"></span>` +
          `<span class="faded-mkt-an-price" style="color:var(--fm-buy)">${escapeHtml(l.priceText)}</span>` +
          `<span class="faded-mkt-an-dim">${escapeHtml(tm("anDemand", { n: formatNum(l.qty), cum: formatNum(l.cumQty) }))}</span>` +
          `</div>`
        );
      }).join("");
    } else {
      bidsCountEl.textContent = "—";
      bidsEl.innerHTML = `<div class="faded-mkt-an-empty">${escapeHtml(tm("anEmptyBidsFail"))}</div>`;
    }

    // Column 3: Live Events Stream
    const eventsEl = wrap.querySelector("[data-an-events]");
    const timeEl = wrap.querySelector("[data-an-feed-time]");
    if (timeEl) timeEl.textContent = formatTimeHMS();
    if (analyzerState.events.length > 0) {
      eventsEl.innerHTML = analyzerState.events.map((ev, idx) => {
        const rowCls = idx === 0 ? (ev.kind === "sold" || ev.kind === "bid" ? " is-sold" : " is-new") : "";
        const badgeCls = ev.kind === "sold" || ev.kind === "bid" ? "is-sold" : "is-listed";
        return (
          `<div class="faded-mkt-an-row${rowCls}">` +
          `<span><span class="faded-mkt-an-badge ${badgeCls}">${escapeHtml(ev.label)}</span> <span class="faded-mkt-an-price">${escapeHtml(ev.price)}</span></span>` +
          `<span class="faded-mkt-an-dim">${escapeHtml(ev.detail)} • ${escapeHtml(ev.time)}</span>` +
          `</div>`
        );
      }).join("");
    }
  }

  // =========================================================================
  // 5. Steam 15% Fee & Flip Profit Calculator + Universal Trader Tools Panel
  // =========================================================================

  function calcFromBuyer(buyerAmount) {
    if (!Number.isFinite(buyerAmount) || buyerAmount <= 0) {
      return { seller: 0, steamFee: 0, gameFee: 0 };
    }
    const cents = Math.round(buyerAmount * 100);
    if (cents <= 2) return { seller: 0, steamFee: 0, gameFee: 0 };

    let sellerCents = Math.max(1, Math.floor(cents / 1.15));
    const computeTotal = (s) => s + Math.max(1, Math.floor(s * 0.05)) + Math.max(1, Math.floor(s * 0.10));
    while (computeTotal(sellerCents) < cents) sellerCents++;
    while (sellerCents > 1 && computeTotal(sellerCents) > cents) sellerCents--;

    const steamFee = Math.max(1, Math.floor(sellerCents * 0.05));
    const gameFee = Math.max(1, Math.floor(sellerCents * 0.10));
    return { seller: sellerCents / 100, steamFee: steamFee / 100, gameFee: gameFee / 100 };
  }

  function calcFromSeller(sellerAmount) {
    if (!Number.isFinite(sellerAmount) || sellerAmount <= 0) {
      return { buyer: 0, steamFee: 0, gameFee: 0 };
    }
    const sellerCents = Math.round(sellerAmount * 100);
    const steamFee = Math.max(1, Math.floor(sellerCents * 0.05));
    const gameFee = Math.max(1, Math.floor(sellerCents * 0.10));
    return {
      buyer: (sellerCents + steamFee + gameFee) / 100,
      steamFee: steamFee / 100,
      gameFee: gameFee / 100
    };
  }

  let panelEl = null;
  let orbEl = null;
  let onDocClick = null;

  function getCurrentPageListingItem() {
    const parsed = parseSteamMarketUrl(window.location.href);
    if (parsed) {
      let title = document.querySelector("#largeiteminfo_item_name")?.textContent?.trim() || "";
      if (!title && document.title) {
        title = document.title
          .replace(/^Steam\s+(?:Topluluk\s+Pazarı|Community\s+Market)\s*::\s*/i, "")
          .replace(/\s+için\s+İlanlar$/i, "")
          .replace(/^Listings\s+for\s+/i, "")
          .trim();
      }
      if (!title) title = parsed.hashName;
      const askNodes = document.querySelectorAll("#market_commodity_forsale .market_commodity_orders_header_promote, .market_listing_price_with_fee");
      const price = (askNodes[1] || askNodes[0])?.textContent?.trim() || "";
      const img = document.querySelector(".market_listing_largeimage img, #CommunityTemplate img[src*='economy/image']")?.src || "";
      return { appid: parsed.appid, hashName: parsed.hashName, name: title, game: tm("defaultGame"), price, img };
    }
    if (analyzerState.currentItem) {
      const askTxt = document.querySelector("#faded-mkt-analyzer [data-an-ask]")?.textContent || "";
      return { ...analyzerState.currentItem, price: askTxt !== "—" ? askTxt : "" };
    }
    return null;
  }

  function renderPanelWatchlist() {
    const box = panelEl?.querySelector("[data-fm-watchlist]");
    if (!box) return;
    if (!watchlist.length) {
      box.innerHTML = `<div class="faded-mkt-an-empty" style="padding:6px">${escapeHtml(tm("watchEmpty"))}</div>`;
      return;
    }
    box.innerHTML = watchlist.map((w, idx) => (
      `<div class="faded-mkt-watch-item">` +
      `  <button type="button" class="faded-mkt-watch-btn" data-fm-watch-idx="${idx}" title="${escapeHtml(tm("watchRowTitle"))}">${escapeHtml(shorten(w.name || w.hashName, 26))}</button>` +
      `  <span class="faded-mkt-watch-price">${escapeHtml(w.price || tm("watchFallback"))}</span>` +
      `  <button type="button" class="faded-mkt-watch-del" data-fm-watch-del="${idx}" title="${escapeHtml(tm("watchDelTitle"))}">×</button>` +
      `</div>`
    )).join("");
  }

  function runQuickWearFilter(filterQuery) {
    const heroInp = findHeroSearchInput();
    const base = heroInp?.value?.trim()
      ? heroInp.value.trim().replace(/\s*\((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)/gi, "").replace(/\b(StatTrak™?|Souvenir)\b/gi, "").trim()
      : "";
    const combined = base ? `${base} ${filterQuery}`.trim() : filterQuery;
    window.location.href = `https://steamcommunity.com/market/search?q=${encodeURIComponent(combined)}`;
  }

  function buildOrbAndPanel() {
    if (document.querySelector(".faded-mkt-orb") || !document.body) return;

    const orb = document.createElement("button");
    orb.type = "button";
    orb.className = "faded-mkt-orb";
    orb.setAttribute("aria-label", tm("toolsAria"));
    orb.setAttribute("aria-expanded", "false");
    orb.title = tm("toolsTitle");
    orb.innerHTML = '<span class="faded-mkt-orb-core" aria-hidden="true"></span>';

    const panel = document.createElement("div");
    panel.className = "faded-mkt-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", tm("toolsAria"));
    panel.setAttribute("aria-hidden", "true");

    panel.innerHTML = [
      '<div class="faded-mkt-panel-head">',
      '  <span class="faded-mkt-panel-title">FADED TRADER TOOLS</span>',
      `  <span class="faded-mkt-kbd-hint"><kbd>/</kbd> ${escapeHtml(tm("toolsKbd"))}</span>`,
      "</div>",
      '<div class="faded-mkt-panel-section">',
      `  <div class="faded-mkt-panel-sec-head"><span class="faded-mkt-panel-sec-title">${escapeHtml(tm("toolsWearTitle"))}</span></div>`,
      '  <div class="faded-mkt-wear-grid">',
      `    <button type="button" class="faded-mkt-wear-chip" data-fm-wear="Factory New" title="${escapeHtml(tm("wearFN"))}">FN</button>`,
      `    <button type="button" class="faded-mkt-wear-chip" data-fm-wear="Minimal Wear" title="${escapeHtml(tm("wearMW"))}">MW</button>`,
      `    <button type="button" class="faded-mkt-wear-chip" data-fm-wear="Field-Tested" title="${escapeHtml(tm("wearFT"))}">FT</button>`,
      `    <button type="button" class="faded-mkt-wear-chip" data-fm-wear="Battle-Scarred" title="${escapeHtml(tm("wearBS"))}">BS</button>`,
      `    <button type="button" class="faded-mkt-wear-chip" data-fm-wear="StatTrak" title="${escapeHtml(tm("wearST"))}">ST™</button>`,
      `    <button type="button" class="faded-mkt-wear-chip" data-fm-wear="Souvenir" title="${escapeHtml(tm("wearSouvenirTitle"))}">${escapeHtml(tm("wearSouvenir"))}</button>`,
      `    <button type="button" class="faded-mkt-wear-chip" data-fm-wear="Case" title="${escapeHtml(tm("wearCaseTitle"))}">${escapeHtml(tm("wearCase"))}</button>`,
      `    <button type="button" class="faded-mkt-wear-chip" data-fm-wear="Knife" title="${escapeHtml(tm("wearKnifeTitle"))}">${escapeHtml(tm("wearKnife"))}</button>`,
      "  </div>",
      "</div>",
      '<div class="faded-mkt-panel-section">',
      '  <div class="faded-mkt-panel-sec-head">',
      `    <span class="faded-mkt-panel-sec-title">${escapeHtml(tm("toolsWatchTitle"))}</span>`,
      `    <button type="button" class="faded-mkt-pin-add" data-fm-pin-current>${escapeHtml(tm("toolsPinCurrent"))}</button>`,
      "  </div>",
      '  <div class="faded-mkt-watch-add-wrap">',
      `    <input type="text" class="faded-mkt-watch-search" data-fm-watch-search placeholder="${escapeHtml(tm("toolsWatchPlaceholder"))}" autocomplete="off" />`,
      '    <div class="faded-mkt-watch-suggest" data-fm-watch-suggest></div>',
      "  </div>",
      '  <div class="faded-mkt-watch-list" data-fm-watchlist></div>',
      "</div>",
      '<div class="faded-mkt-panel-row">',
      `  <span class="faded-mkt-panel-label">${escapeHtml(tm("toolsTickerLabel"))}</span>`,
      `  <button type="button" class="faded-mkt-panel-toggle" data-fm-ticker>${escapeHtml(tm("toggleOff"))}</button>`,
      "</div>",
      '<div class="faded-mkt-panel-row">',
      `  <span class="faded-mkt-panel-label">${escapeHtml(tm("toolsAnalyzerLabel"))}</span>`,
      `  <button type="button" class="faded-mkt-panel-toggle" data-fm-analyzer>${escapeHtml(tm("toggleOff"))}</button>`,
      "</div>",
      '<div class="faded-mkt-panel-row">',
      `  <span class="faded-mkt-panel-label">${escapeHtml(tm("toolsCompactLabel"))}</span>`,
      `  <button type="button" class="faded-mkt-panel-toggle" data-fm-compact>${escapeHtml(tm("toggleOff"))}</button>`,
      "</div>",
      '<div class="faded-mkt-calc-box">',
      `  <div class="faded-mkt-calc-title">${escapeHtml(tm("calcTitle"))}</div>`,
      `  <div class="faded-mkt-calc-presets" role="group" aria-label="${escapeHtml(tm("calcPresetsAria"))}">`,
      '    <button type="button" class="faded-mkt-preset-chip" data-fm-preset="10">10</button>',
      '    <button type="button" class="faded-mkt-preset-chip" data-fm-preset="50">50</button>',
      '    <button type="button" class="faded-mkt-preset-chip" data-fm-preset="100">100</button>',
      '    <button type="button" class="faded-mkt-preset-chip" data-fm-preset="500">500</button>',
      "  </div>",
      '  <div class="faded-mkt-calc-grid-2">',
      '    <div class="faded-mkt-calc-field">',
      `      <label for="fm-buyer-input">${escapeHtml(tm("calcBuyer"))}</label>`,
      '      <input id="fm-buyer-input" class="faded-mkt-calc-input" type="number" min="0" step="0.01" value="100.00" />',
      "    </div>",
      '    <div class="faded-mkt-calc-field">',
      `      <label for="fm-seller-input">${escapeHtml(tm("calcSeller"))}</label>`,
      '      <input id="fm-seller-input" class="faded-mkt-calc-input" type="number" min="0" step="0.01" value="86.96" />',
      "    </div>",
      '    <div class="faded-mkt-calc-field">',
      `      <label for="fm-cost-input">${escapeHtml(tm("calcCost"))}</label>`,
      '      <input id="fm-cost-input" class="faded-mkt-calc-input" type="number" min="0" step="0.01" placeholder="80.00" />',
      "    </div>",
      '    <div class="faded-mkt-calc-field">',
      `      <label for="fm-qty-input">${escapeHtml(tm("calcQty"))}</label>`,
      '      <input id="fm-qty-input" class="faded-mkt-calc-input" type="number" min="1" step="1" value="1" />',
      "    </div>",
      "  </div>",
      '  <div class="faded-mkt-calc-result">',
      '    <div class="faded-mkt-calc-result-row"><span>Steam (5%) + Game (10%)</span><strong data-fm-total-fee>13.04</strong></div>',
      `    <div class="faded-mkt-calc-result-row"><span>${escapeHtml(tm("calcBreakeven"))}</span><strong data-fm-breakeven>115.00</strong></div>`,
      `    <div class="faded-mkt-calc-result-row faded-mkt-calc-total"><span>${escapeHtml(tm("calcProfit"))}</span><strong data-fm-profit>86.96</strong></div>`,
      "  </div>",
      "</div>"
    ].join("");

    orbEl = orb;
    panelEl = panel;

    const buyerInput = panel.querySelector("#fm-buyer-input");
    const sellerInput = panel.querySelector("#fm-seller-input");
    const costInput = panel.querySelector("#fm-cost-input");
    const qtyInput = panel.querySelector("#fm-qty-input");
    const breakevenOut = panel.querySelector("[data-fm-breakeven]");
    const totalFeeOut = panel.querySelector("[data-fm-total-fee]");
    const profitOut = panel.querySelector("[data-fm-profit]");
    const tickerBtn = panel.querySelector("[data-fm-ticker]");
    const analyzerBtn = panel.querySelector("[data-fm-analyzer]");
    const compactBtn = panel.querySelector("[data-fm-compact]");
    const watchSearchInp = panel.querySelector("[data-fm-watch-search]");
    const watchSuggestEl = panel.querySelector("[data-fm-watch-suggest]");

    let watchSearchTimer = 0;
    let watchSearchSeq = 0;

    async function runPanelWatchSearch(autoAddFirst) {
      const q = watchSearchInp.value.trim();
      if (q.length < 2) {
        watchSuggestEl.classList.remove("is-open");
        watchSuggestEl.innerHTML = "";
        return;
      }
      const fromUrl = parseSteamMarketUrl(q);
      if (fromUrl) {
        addWatchlistItem(fromUrl);
        watchSearchInp.value = "";
        watchSuggestEl.classList.remove("is-open");
        renderPanelWatchlist();
        refreshAnalyzerQuickChips();
        if (isMarketHomePage() && prefs.analyzer !== "off") selectAnalyzerItem(fromUrl);
        return;
      }

      const seq = ++watchSearchSeq;
      watchSuggestEl.innerHTML = `<div class="faded-mkt-an-empty" style="padding:8px">${escapeHtml(tm("watchSearching"))}</div>`;
      watchSuggestEl.classList.add("is-open");

      const items = await searchAllSteamMarketItems(q);
      if (seq !== watchSearchSeq) return;
      if (autoAddFirst && items.length > 0) {
        addWatchlistItem(items[0]);
        watchSearchInp.value = "";
        watchSuggestEl.classList.remove("is-open");
        renderPanelWatchlist();
        refreshAnalyzerQuickChips();
        if (isMarketHomePage() && prefs.analyzer !== "off") selectAnalyzerItem(items[0]);
        return;
      }
      renderSuggestDropdown(watchSuggestEl, items, tm("watchNoMatch"));
    }

    watchSearchInp.addEventListener("input", () => {
      if (watchSearchTimer) window.clearTimeout(watchSearchTimer);
      const q = watchSearchInp.value.trim();
      if (q.length < 2) {
        watchSuggestEl.classList.remove("is-open");
        return;
      }
      watchSearchTimer = window.setTimeout(() => runPanelWatchSearch(false), 320);
    });

    watchSearchInp.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        if (watchSearchTimer) window.clearTimeout(watchSearchTimer);
        runPanelWatchSearch(true);
      } else if (ev.key === "Escape") {
        watchSuggestEl.classList.remove("is-open");
      }
    });

    const handlePanelPick = (ev) => {
      const btn = ev.target?.closest?.(".faded-mkt-an-suggest-item");
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      const picked = {
        appid: Number(btn.getAttribute("data-s-appid") || 730),
        hashName: btn.getAttribute("data-s-hash") || "",
        name: btn.getAttribute("data-s-name") || "",
        game: btn.getAttribute("data-s-game") || tm("defaultGame"),
        img: btn.getAttribute("data-s-img") || "",
        price: btn.getAttribute("data-s-price") || ""
      };
      if (!picked.hashName) return;
      addWatchlistItem(picked);
      watchSearchInp.value = "";
      watchSuggestEl.classList.remove("is-open");
      renderPanelWatchlist();
      refreshAnalyzerQuickChips();
      syncPinButtonState();
      if (isMarketHomePage() && prefs.analyzer !== "off") {
        selectAnalyzerItem(picked);
      }
    };
    watchSuggestEl.addEventListener("pointerdown", handlePanelPick);
    watchSuggestEl.addEventListener("click", handlePanelPick);

    function renderCalcSummary(buyerVal, res) {
      const qty = Math.max(1, parseInt(qtyInput.value, 10) || 1);
      const costVal = parseFloat(costInput.value);
      const feePerUnit = res.steamFee + res.gameFee;
      totalFeeOut.textContent = (feePerUnit * qty).toFixed(2);

      const baseForBreakeven = Number.isFinite(costVal) && costVal > 0 ? costVal : buyerVal;
      const be = calcFromSeller(baseForBreakeven);
      breakevenOut.textContent = be.buyer.toFixed(2);

      profitOut.classList.remove("is-profit", "is-loss");
      if (Number.isFinite(costVal) && costVal > 0) {
        const netProfit = (res.seller - costVal) * qty;
        const pct = ((res.seller - costVal) / costVal) * 100;
        const sign = netProfit >= 0 ? "+" : "";
        profitOut.textContent = `${sign}${netProfit.toFixed(2)} (${sign}%${pct.toFixed(1)})`;
        profitOut.classList.add(netProfit >= 0 ? "is-profit" : "is-loss");
      } else {
        profitOut.textContent = `${(res.seller * qty).toFixed(2)} net`;
      }
    }

    function updateFromBuyer(val) {
      const safe = Number.isFinite(val) && val > 0 ? val : 0;
      const res = calcFromBuyer(safe);
      sellerInput.value = safe > 0 ? res.seller.toFixed(2) : "";
      renderCalcSummary(safe, res);
    }

    function updateFromSeller(val) {
      const safe = Number.isFinite(val) && val > 0 ? val : 0;
      const res = calcFromSeller(safe);
      buyerInput.value = safe > 0 ? res.buyer.toFixed(2) : "";
      renderCalcSummary(res.buyer, { seller: safe, steamFee: res.steamFee, gameFee: res.gameFee });
    }

    function syncState() {
      const tickerOn = prefs.ticker !== "off";
      tickerBtn.classList.toggle("is-active", tickerOn);
      tickerBtn.textContent = tickerOn ? tm("toggleOn") : tm("toggleOff");

      const anOn = prefs.analyzer !== "off";
      analyzerBtn.classList.toggle("is-active", anOn);
      analyzerBtn.textContent = anOn ? tm("toggleOn") : tm("toggleOff");

      const compactOn = Boolean(prefs.compact);
      compactBtn.classList.toggle("is-active", compactOn);
      compactBtn.textContent = compactOn ? tm("toggleOn") : tm("toggleOff");
    }

    syncState();
    renderPanelWatchlist();
    updateFromBuyer(100);

    orb.addEventListener("click", (event) => {
      event.stopPropagation();
      const isOpen = panel.classList.toggle("is-open");
      orb.classList.toggle("is-open", isOpen);
      orb.setAttribute("aria-expanded", isOpen ? "true" : "false");
      panel.setAttribute("aria-hidden", isOpen ? "false" : "true");
    });

    panel.addEventListener("click", (event) => {
      const btn = event.target?.closest?.("button");
      if (!btn) return;

      const wear = btn.getAttribute("data-fm-wear");
      if (wear) {
        runQuickWearFilter(wear);
        return;
      }

      if (btn.hasAttribute("data-fm-pin-current")) {
        const cur = getCurrentPageListingItem();
        if (cur && cur.hashName) {
          addWatchlistItem(cur);
          renderPanelWatchlist();
          refreshAnalyzerQuickChips();
          syncPinButtonState();
          btn.textContent = tm("toolsAdded");
          window.setTimeout(() => { btn.textContent = tm("toolsPinCurrent"); }, 1400);
        } else {
          watchSearchInp.focus();
        }
        return;
      }

      if (btn.hasAttribute("data-fm-watch-idx")) {
        const idx = Number(btn.getAttribute("data-fm-watch-idx"));
        const item = watchlist[idx];
        if (item) {
          if (isMarketHomePage() && prefs.analyzer !== "off") {
            selectAnalyzerItem(item);
            document.getElementById("faded-mkt-analyzer")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          } else {
            window.location.href = `https://steamcommunity.com/market/listings/${encodeURIComponent(item.appid)}/${encodeURIComponent(item.hashName)}`;
          }
        }
        return;
      }

      if (btn.hasAttribute("data-fm-watch-del")) {
        const idx = Number(btn.getAttribute("data-fm-watch-del"));
        if (idx >= 0 && idx < watchlist.length) {
          watchlist.splice(idx, 1);
          saveWatchlist(watchlist);
          renderPanelWatchlist();
          refreshAnalyzerQuickChips();
          syncPinButtonState();
        }
        return;
      }

      const preset = btn.getAttribute("data-fm-preset");
      if (preset) {
        const amount = parseFloat(preset);
        buyerInput.value = amount.toFixed(2);
        updateFromBuyer(amount);
        return;
      }

      if (btn.hasAttribute("data-fm-ticker")) {
        prefs.ticker = prefs.ticker === "off" ? "on" : "off";
        applyPrefs();
        savePrefs(prefs);
        syncState();
        if (prefs.ticker === "on") buildTicker();
        else stopTickerPolling();
        return;
      }

      if (btn.hasAttribute("data-fm-analyzer")) {
        prefs.analyzer = prefs.analyzer === "off" ? "on" : "off";
        applyPrefs();
        savePrefs(prefs);
        syncState();
        if (prefs.analyzer === "on") buildAnalyzerTerminal();
        else stopAnalyzerPolling();
        return;
      }

      if (btn.hasAttribute("data-fm-compact")) {
        prefs.compact = !prefs.compact;
        applyPrefs();
        savePrefs(prefs);
        syncState();
      }
    });

    buyerInput.addEventListener("input", () => updateFromBuyer(parseFloat(buyerInput.value)));
    sellerInput.addEventListener("input", () => updateFromSeller(parseFloat(sellerInput.value)));
    costInput.addEventListener("input", () => updateFromBuyer(parseFloat(buyerInput.value)));
    qtyInput.addEventListener("input", () => updateFromBuyer(parseFloat(buyerInput.value)));

    onDocClick = (event) => {
      if (!panel.classList.contains("is-open")) return;
      if (!panel.contains(event.target) && !orb.contains(event.target)) {
        panel.classList.remove("is-open");
        orb.classList.remove("is-open");
        orb.setAttribute("aria-expanded", "false");
        panel.setAttribute("aria-hidden", "true");
      }
    };
    document.addEventListener("click", onDocClick);

    document.body.appendChild(orb);
    document.body.appendChild(panel);
  }

  // =========================================================================
  // 6. Spotlight, Keyboard Shortcuts & SPA Sync
  // =========================================================================

  let spotlightRaf = 0;
  let onSpotlightMove = null;
  let onSpotlightReset = null;
  let onAnalyzerDocDown = null;

  function setupSpotlight() {
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const motionOff = getComputedStyle(document.documentElement).getPropertyValue("--faded-motion").trim() === "0";
    if (reducedMotion || motionOff) return;

    let lastEvent = null, cachedCard = null, cachedRect = null, cachedRectAt = 0;
    const dropRectCache = () => { cachedCard = null; cachedRect = null; cachedRectAt = 0; };
    onSpotlightReset = dropRectCache;
    window.addEventListener("scroll", dropRectCache, { capture: true, passive: true });
    window.addEventListener("resize", dropRectCache, { passive: true });
    onSpotlightMove = (event) => {
      if (!event.target?.closest?.(`[${ROLE_ATTR}="item-card"], .TfblJ5tKSxE-, .market_listing_row`)) return;
      lastEvent = event;
      if (spotlightRaf) return;
      spotlightRaf = window.requestAnimationFrame(() => {
        spotlightRaf = 0;
        const card = lastEvent?.target?.closest?.(`[${ROLE_ATTR}="item-card"], .TfblJ5tKSxE-, .market_listing_row`);
        if (!card) return;
        const now = performance.now();
        if (card !== cachedCard || !cachedRect || now - cachedRectAt > 120) {
          cachedCard = card;
          cachedRect = card.getBoundingClientRect();
          cachedRectAt = now;
        }
        card.style.setProperty("--mx", (lastEvent.clientX - cachedRect.left) + "px");
        card.style.setProperty("--my", (lastEvent.clientY - cachedRect.top) + "px");
      });
    };
    document.addEventListener("pointermove", onSpotlightMove, { passive: true });
  }

  let onKeydown = null;

  function setupKeyboardShortcuts() {
    onKeydown = (event) => {
      const active = document.activeElement;
      const tag = active ? active.tagName.toLowerCase() : "";
      const isEditing = tag === "input" || tag === "textarea" || Boolean(active?.isContentEditable);

      if (event.key === "/" && !isEditing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const searchInput = findHeroSearchInput();
        if (searchInput) {
          event.preventDefault();
          searchInput.focus();
          searchInput.select();
        }
      } else if (event.key === "Escape") {
        if (panelEl?.classList.contains("is-open")) {
          panelEl.classList.remove("is-open");
          if (orbEl) {
            orbEl.classList.remove("is-open");
            orbEl.setAttribute("aria-expanded", "false");
          }
          panelEl.setAttribute("aria-hidden", "true");
        } else if (active?.tagName?.toLowerCase() === "input") {
          active.blur();
        }
      }
    };
    document.addEventListener("keydown", onKeydown);
  }

  function runMarketSync() {
    if (isMutating) return;
    isMutating = true;
    try {
      if (isMarketPage()) {
        if (isMarketMultiBuyPage()) {
          setMarketActive(true);
          applyPrefs();
          stopTickerPolling();
          stopAnalyzerPolling();
          document.querySelector(".faded-mkt-ticker")?.remove();
          document.querySelector(".faded-mkt-orb")?.remove();
          document.querySelector(".faded-mkt-panel")?.remove();
          document.getElementById("faded-mkt-analyzer")?.remove();
          markMarketReady();
          return;
        }
        setMarketActive(true);
        applyPrefs();
        classifyMarketDOM();
        buildTicker();
        buildAnalyzerTerminal();
        buildOrbAndPanel();
        if (document.querySelector('[data-faded-mkt-role="hero-outer"], #BG_top, #BG_bottom, .TfblJ5tKSxE-, [data-faded-mkt-role="item-card"], .market_listing_row')) {
          window.requestAnimationFrame(markMarketReady);
        }
      } else {
        stopTickerPolling();
        stopAnalyzerPolling();
        setMarketActive(false);
      }
    } finally {
      isMutating = false;
    }
  }

  function setupObservers() {
    let timerId = 0;
    let observer = null;
    let guardTimer = 0;
    let observedBody = null;

    const scheduleClassify = (mutations) => {
      if (isMutating || document.hidden) return;
      if (Array.isArray(mutations) && mutations.length > 0) {
        let onlyOwnNodes = true;
        for (let i = 0; i < mutations.length; i++) {
          const t = mutations[i].target;
          if (!t?.closest?.(".faded-mkt-ticker, .faded-mkt-analyzer, .faded-mkt-panel, .faded-mkt-orb, .faded-mkt-card-tools, .faded-case-price-row, .faded-case-rare-card, .faded-url-capsule")) {
            onlyOwnNodes = false;
            break;
          }
        }
        if (onlyOwnNodes) return;
      }
      if (typeof window.__fadedMarketOnBodyMut === "function") window.__fadedMarketOnBodyMut();
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = 0;
        if (!document.hidden) runMarketSync();
      }, 220);
    };

    const bindBodyObserver = () => {
      if (isMarketMultiBuyPage()) return;
      if (!document.body || !window.MutationObserver || observedBody === document.body) return;
      observer?.disconnect();
      observedBody = document.body;
      window.__fadedMarketPrimaryObserver = true;
      observer = new MutationObserver(scheduleClassify);
      observer.observe(observedBody, { childList: true, subtree: true });
    };
    bindBodyObserver();

    const healIfStripped = (allowHidden = false) => {
      if ((!allowHidden && document.hidden) || !isMarketPage()) return;
      if (isMarketMultiBuyPage()) {
        const root = document.documentElement;
        if (!root.classList.contains("faded-market") || !root.classList.contains("faded-mkt-multibuy") || !root.classList.contains("faded-market-ready")) {
          runMarketSync();
          markMarketReady();
        }
        return;
      }
      bindBodyObserver();
      const root = document.documentElement;
      const missingClass = !root.classList.contains("faded-market") || !root.classList.contains("faded-market-ready");
      const missingVars = !root.style.getPropertyValue("--faded-profile-accent").trim();
      const missingTicker = prefs.ticker === "on" && !document.querySelector(".faded-mkt-ticker");
      const missingAnalyzer = isMarketHomePage() && prefs.analyzer === "on" && !document.getElementById("faded-mkt-analyzer");
      const missingOrb = !document.querySelector(".faded-mkt-orb");
      if (missingClass || missingVars || missingTicker || missingAnalyzer || missingOrb) {
        runMarketSync();
        markMarketReady();
      }
    };
    let rootGuardTimer = 0;
    const rootGuardMo = new MutationObserver(() => {
      if (document.hidden || !isMarketPage()) return;
      const root = document.documentElement;
      if (root.classList.contains("faded-market") && root.style.getPropertyValue("--faded-profile-accent").trim()) return;
      if (rootGuardTimer) return;
      rootGuardTimer = window.setTimeout(() => {
        rootGuardTimer = 0;
        healIfStripped(false);
      }, 180);
    });
    rootGuardMo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });

    window.setTimeout(() => healIfStripped(true), 450);
    window.setTimeout(() => healIfStripped(true), 1400);

    document.documentElement.classList.toggle("faded-tab-hidden", document.hidden);
    const onPopstate = () => scheduleClassify();
    const onHashchange = () => scheduleClassify();
    const onVisibility = () => {
      document.documentElement.classList.toggle("faded-tab-hidden", document.hidden);
      if (document.hidden) {
        if (tickerPollTimer) { window.clearInterval(tickerPollTimer); tickerPollTimer = 0; }
        if (analyzerState.pollTimer) { window.clearInterval(analyzerState.pollTimer); analyzerState.pollTimer = 0; }
        if (soldTickTimer) { window.clearTimeout(soldTickTimer); soldTickTimer = 0; }
        return;
      }
      if (!isMarketPage()) return;
      healIfStripped();
      if (isMarketMultiBuyPage()) return;
      if (prefs.ticker === "on") {
        if (!soldTickTimer) scheduleSoldCounterTick();
        if (!tickerPollTimer && !recentEndpointDead) {
          tickerPollTimer = window.setInterval(() => {
            if (document.hidden || !isMarketPage() || prefs.ticker === "off" || recentEndpointDead) return;
            fetchLiveDropsFromSteam();
          }, 28000);
        }
      }
      if (isMarketHomePage() && prefs.analyzer === "on" && analyzerState.currentItem && !analyzerState.paused && !analyzerState.pollTimer) {
        analyzerState.pollTimer = window.setInterval(() => {
          if (document.hidden || analyzerState.paused || !isMarketHomePage() || prefs.analyzer === "off") return;
          if (Date.now() < analyzerState.rateLimitedUntil) return;
          pollAnalyzerItem(false);
        }, 15000);
      }
    };
    window.addEventListener("popstate", onPopstate);
    window.addEventListener("hashchange", onHashchange);
    window.addEventListener("faded-visual-setting", syncMotionMode);
    document.addEventListener("visibilitychange", onVisibility, { passive: true });

    window.addEventListener("pagehide", () => {
      if (timerId) window.clearTimeout(timerId);
      if (guardTimer) window.clearInterval(guardTimer);
      if (rootGuardTimer) window.clearTimeout(rootGuardTimer);
      rootGuardMo.disconnect();
      stopTickerPolling();
      stopAnalyzerPolling();
      if (analyzerState.searchTimer) window.clearTimeout(analyzerState.searchTimer);
      if (spotlightRaf) window.cancelAnimationFrame(spotlightRaf);
      observer?.disconnect();
      tickerOffscreenObs?.disconnect();
      tickerOffscreenObs = null;
      document.documentElement.classList.remove("faded-tab-hidden");
      delete window.__fadedMarketPrimaryObserver;
      window.removeEventListener("popstate", onPopstate);
      window.removeEventListener("hashchange", onHashchange);
      window.removeEventListener("faded-visual-setting", syncMotionMode);
      document.removeEventListener("visibilitychange", onVisibility);
      if (onSpotlightMove) document.removeEventListener("pointermove", onSpotlightMove);
      if (onSpotlightReset) {
        window.removeEventListener("scroll", onSpotlightReset, true);
        window.removeEventListener("resize", onSpotlightReset);
      }
      if (onAnalyzerDocDown) document.removeEventListener("pointerdown", onAnalyzerDocDown);
      if (onDocClick) document.removeEventListener("click", onDocClick);
      if (onKeydown) document.removeEventListener("keydown", onKeydown);
    }, { once: true });
  }

  function isSsrMarketDoc() {
    return Boolean(
      document.getElementById("CommunityTemplate") ||
      document.getElementById("valve-ssr-data") ||
      document.querySelector("script#_R_")
    );
  }

  function isReactDocHydrated() {
    if (!isSsrMarketDoc()) return true;
    return Object.keys(document.documentElement).some(k => k.startsWith("__reactFiber$") || k.startsWith("__reactProps$"))
      || Object.keys(document).some(k => k.startsWith("__reactContainer$"));
  }

  function whenSsrReady(fn) {
    if (isReactDocHydrated()) {
      window.setTimeout(fn, 16);
      return;
    }
    const deadline = Date.now() + 1800;
    const waitHydrate = () => {
      if (isReactDocHydrated() || Date.now() >= deadline) {
        window.setTimeout(fn, 16);
      } else {
        window.setTimeout(waitHydrate, 40);
      }
    };
    window.setTimeout(waitHydrate, 40);
  }

  function pruneLegacyMarketStorage() {
    try {
      for (const oldKey of [
        "faded_case_prices_v1", "faded_case_prices_v2", "faded_case_prices_v3",
        "faded_market_prefs", "faded_market_prefs_v2", "faded_market_prefs_v3",
        "faded_market_watchlist_v1", "gd-profile-accent-v1", "faded:own-profile-accent"
      ]) {
        if (window.localStorage.getItem(oldKey) !== null) window.localStorage.removeItem(oldKey);
      }
    } catch {}
  }

  function init() {
    whenSsrReady(() => {
      pruneLegacyMarketStorage();
      runMarketSync();
      window.setTimeout(markMarketReady, 180);
      if (!isMarketMultiBuyPage()) setupSpotlight();
      setupKeyboardShortcuts();
      setupObservers();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();

/* FADED-RARITY-AND-CASE-V8 */
(() => {
  "use strict";
  if (/^\/market\/multibuy(?:\/|$)/i.test(window.location?.pathname || "")) return;
  if (window.__fadedRarityCaseV8) return;
  window.__fadedRarityCaseV8 = true;

  const escHtml = str => String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const FALLBACK_TM_V8 = {
    casePriceLabel: "Price",
    casePriceTitle: "Cheapest market price: {price}{wear} · FN: {fnPrice}",
    caseCheapestLabel: "From"
  };
  const tm = (key, vars) => {
    try {
      if (typeof window.__fadedMarketTm === "function") return window.__fadedMarketTm(key, vars);
    } catch {}
    const raw = FALLBACK_TM_V8[key] ?? key;
    if (!vars) return raw;
    return String(raw).replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ""));
  };

  // Bright, readable CS2 rarity palette tuned for dark Faded surfaces
  const BRIGHT_RARITY = {
    "4b69ff": "#6382ff", // Mil-Spec / Askeri Sinif (Mavi)
    "8847ff": "#a36bff", // Restricted / Sinirli (Mor)
    "d32ce6": "#e24ef5", // Classified / Gizli (Pembe)
    "eb4b4b": "#ff5c5c", // Covert / Cok Gizli (Kirmizi)
    "e4ae39": "#f2be4b", // Contraband / Kacak (Altin-Turuncu)
    "ffd700": "#ffd54f", // Rare Special Item (Altin)
    "5e98d9": "#6fa9eb", // Industrial / Endustriyel
    "b0c3d9": "#b8cae0", // Consumer / Tuketici
  };

  // Safe Unicode escapes (immune to mojibake & JS ASCII \b issues with Turkish letters)
  const RARITY_RULES = [
    [/(?:\u2605|exceedingly rare|contraband|ka\u00e7ak|son derece nadir|\u00f6zel bir e\u015fya)/i, "#ffd54f"],
    [/(?:covert|\u00e7ok gizli|extraordinary|ola\u011fan\u00fcst\u00fc|master agent)/i, "#ff5c5c"],
    [/(?:classified|gizli|exotic|egzotik|superior|\u00fcst\u00fcn)/i, "#e24ef5"],
    [/(?:restricted|s\u0131n\u0131rl\u0131|remarkable|dikkat \u00e7ekici|exceptional)/i, "#a36bff"],
    [/(?:mil-spec|askeri s\u0131n\u0131f|high grade|y\u00fcksek s\u0131n\u0131f|distinguished)/i, "#6382ff"],
    [/(?:industrial grade|end\u00fcstriyel)/i, "#6fa9eb"],
    [/(?:consumer grade|t\u00fcketici|base grade|temel s\u0131n\u0131f)/i, "#b8cae0"],
  ];

  const CONTENTS_HEAD_RE = /^(?:\u0130\u00e7erik|Olas\u0131 \u0130\u00e7erik|Possible Contents|\u0412\u043e\u0437\u043c\u043e\u0436\u043d\u043e\u0435 \u0441\u043e\u0434\u0435\u0440\u0436\u0438\u043c\u043e\u0435|Contenu possible|M\u00f6glicher Inhalt|Contenido posible)\s*:?$/i;
  const DESC_HEAD_RE = /^(?:A\u015fa\u011f\u0131daki e\u015fyalardan birini i\u00e7erir|Contains one of the following|\u0421\u043e\u0434\u0435\u0440\u0436\u0438\u0442 \u043e\u0434\u0438\u043d \u0438\u0437 \u0441\u043b\u0435\u0434\u0443\u044e\u0449\u0438\u0445|Contient l'un des objets|Enth\u00e4lt einen der folgenden|Contiene uno de los siguientes)\s*:?$/i;
  const RARE_RE = /(?:son derece nadir|exceedingly rare|\u00f6zel bir e\u015fya|\u043a\u0440\u0430\u0439\u043d\u0435 \u0440\u0435\u0434\u043a\u0438\u0439|tr\u00e8s rare)/i;

  const normHex = raw => {
    const m = String(raw || "").trim().replace(/^#/, "").toLowerCase();
    if (!/^[0-9a-f]{6}$/.test(m)) return "";
    return BRIGHT_RARITY[m] || ("#" + m);
  };
  const rgbToHex = raw => {
    const s = String(raw || "").trim();
    if (/^#?[0-9a-f]{6}$/i.test(s)) return s.startsWith("#") ? s : "#" + s;
    const m = s.match(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
    if (!m) return "";
    const r = Math.min(255, Number(m[1]));
    const g = Math.min(255, Number(m[2]));
    const b = Math.min(255, Number(m[3]));
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    // Ignore neutral white/grey inline text colors so they don't mask real rarity lookups
    if (sat < 0.22) return "";
    return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
  };
  const inlineRarityColor = el => {
    if (!el) return "";
    const direct = rgbToHex(el.style?.color);
    if (direct) return normHex(direct);
    const styled = el.querySelectorAll ? el.querySelectorAll("[style*='color']") : [];
    for (let i = 0; i < styled.length; i++) {
      const hex = rgbToHex(styled[i].style?.color);
      if (hex) return normHex(hex);
    }
    return "";
  };
  const colorFromText = txt => {
    const s = String(txt || "");
    for (const [re, hex] of RARITY_RULES) if (re.test(s)) return hex;
    return "";
  };
  const stripWear = name => String(name || "")
    .replace(/^(?:StatTrak\u2122|StatTrak|Souvenir|Hat\u0131ra|\u2605)\s+/i, "")
    .replace(/\s*\([^)]*\)?\s*(?:\u2026|\.{2,})?\s*$/i, "")
    .replace(/\s*(?:\u2026|\.{2,})\s*$/g, "")
    .trim();
  const foldKey = s => stripWear(s)
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u00e2\u00e0\u00e1\u00e4]/g, "a")
    .replace(/[\u00ee\u00ec\u00ed\u00ef\u0131]/g, "i")
    .replace(/[\u00fb\u00f9\u00fa\u00fc]/g, "u")
    .replace(/[\u00f4\u00f2\u00f3\u00f6]/g, "o")
    .replace(/\u015f/g, "s")
    .replace(/\u011f/g, "g")
    .replace(/\u00e7/g, "c")
    .replace(/\s*\|\s*/g, " | ")
    .replace(/\s+/g, " ")
    .trim();
  const normKey = foldKey;
  const wearShort = hashName => {
    const s = String(hashName || "");
    if (/\(Factory New\)/i.test(s)) return "FN";
    if (/\(Minimal Wear\)/i.test(s)) return "MW";
    if (/\(Field-Tested\)/i.test(s)) return "FT";
    if (/\(Well-Worn\)/i.test(s)) return "WW";
    if (/\(Battle-Scarred\)/i.test(s)) return "BS";
    return "";
  };
  const weaponPrefix = key => {
    const idx = key.indexOf(" | ");
    return idx > 0 ? key.slice(0, idx) : "";
  };

  function findDeepestHeading(rootScope, re) {
    const nodes = rootScope.querySelectorAll("div, span, h2, h3, h4, p");
    let best = null;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.closest && n.closest(".faded-case-price-row, [data-faded-case-hide='1'], .fd-mc-root, [data-fd-mc-root]")) continue;
      const t = (n.textContent || "").replace(/\s+/g, " ").trim();
      if (!t || t.length > 76 || !re.test(t)) continue;
      if (!best || best.contains(n)) best = n;
    }
    return best;
  }

  function lookupRarityColor(rawText, href, descMap, cardMap, cardHrefMap, el) {
    const key = foldKey(rawText);
    if (key) {
      const exact = descMap.get(key) || cardMap.get(key);
      if (exact) return exact;
      if (key.length >= 8) {
        for (const [k, col] of cardMap) {
          if (k.length >= 8 && (k.startsWith(key) || key.startsWith(k))) return col;
        }
        for (const [k, col] of descMap) {
          if (k.length >= 8 && (k.startsWith(key) || key.startsWith(k))) return col;
        }
      }
    }
    if (href && cardHrefMap.has(href)) return cardHrefMap.get(href);
    const inl = inlineRarityColor(el);
    if (inl) return inl;
    return colorFromText(rawText) || "";
  }

  // Walk any SSR/JSON payload recursively into an existing { descColors, itemSetTag, localToHash, bucketToHash, appid } map
  function walkCaseSsrPayload(rootNode, out) {
    const visited = new WeakSet();
    const walk = (node, depth) => {
      if (!node || depth > 14) return;
      if (typeof node === "string") {
        if ((node.startsWith("{") || node.startsWith("[")) && node.length > 20 && node.length < 600000) {
          try { walk(JSON.parse(node), depth + 1); } catch {}
        }
        return;
      }
      if (typeof node !== "object") return;
      if (visited.has(node)) return;
      visited.add(node);
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) walk(node[i], depth + 1);
        return;
      }
      if (node.category === "ItemSet" && typeof node.internal_name === "string" && /^set_/i.test(node.internal_name)) {
        if (!out.itemSetTag) out.itemSetTag = node.internal_name;
      }
      if (Array.isArray(node.descriptions)) {
        for (const d of node.descriptions) {
          if (d && typeof d.value === "string" && d.color) {
            const plain = d.value.replace(/<[^>]*>/g, "").replace(/\[\/?container_item[^\]]*\]/gi, "").trim();
            const hex = normHex(d.color);
            if (plain && hex) out.descColors.set(foldKey(plain), hex);
          }
        }
      }
      if (typeof node.market_hash_name === "string" && node.market_hash_name.trim()) {
        const appid = String(node.appid || out.appid || "730");
        const color = normHex(node.name_color) || "";
        const rec = { hashName: node.market_hash_name.trim(), appid, color };
        for (const loc of [node.market_name, node.name, node.market_bucket_group_name]) {
          if (typeof loc === "string" && loc.trim()) out.localToHash.set(foldKey(loc), rec);
        }
        out.localToHash.set(foldKey(node.market_hash_name), rec);
        if (typeof node.market_bucket_group_id === "string" && node.market_bucket_group_id.trim()) {
          out.bucketToHash.set(node.market_bucket_group_id.trim(), rec);
        }
        if (typeof node.market_bucket_id === "string" && node.market_bucket_id.trim()) {
          out.bucketToHash.set(node.market_bucket_id.trim(), rec);
        }
      }
      for (const k of Object.keys(node)) walk(node[k], depth + 1);
    };
    walk(rootNode, 0);
  }

  // Extract live market_hash_name directly from React 19 Fiber props on a Case card (works on SPA navigation!)
  function resolveCardFromFiber(card) {
    if (!card) return null;
    try {
      const fKey = Object.keys(card).find(k => k.startsWith("__reactFiber$") || k.startsWith("__reactProps$"));
      if (!fKey) return null;
      const seen = new WeakSet();
      const scanObj = (obj, depth) => {
        if (!obj || typeof obj !== "object" || depth > 5 || seen.has(obj)) return null;
        seen.add(obj);
        if (typeof obj.market_hash_name === "string" && obj.market_hash_name.trim()) {
          return {
            hashName: obj.market_hash_name.trim(),
            appid: String(obj.appid || "730"),
            color: normHex(obj.name_color) || ""
          };
        }
        if (Array.isArray(obj)) {
          for (let i = 0; i < Math.min(obj.length, 6); i++) {
            const hit = scanObj(obj[i], depth + 1);
            if (hit) return hit;
          }
          return null;
        }
        for (const k of ["description", "asset_description", "item", "asset", "data", "listing", "rgItem"]) {
          if (obj[k] && typeof obj[k] === "object") {
            const hit = scanObj(obj[k], depth + 1);
            if (hit) return hit;
          }
        }
        return null;
      };
      if (fKey.startsWith("__reactProps$")) {
        const hit = scanObj(card[fKey], 0);
        if (hit) return hit;
      }
      let fiber = card[fKey];
      for (let step = 0; fiber && step < 8; step++, fiber = fiber.return) {
        const hit = scanObj(fiber.memoizedProps, 0);
        if (hit) return hit;
      }
    } catch {}
    return null;
  }

  const capMap = (map, max) => {
    while (map.size > max) {
      const first = map.keys().next().value;
      if (first === undefined) break;
      map.delete(first);
    }
  };
  const routeCaseSsrCache = new Map();

  // Parse Steam React #valve-ssr-data, window.SSR.renderContext, cached route SSR, and legacy window.g_rgAssets
  function parseCaseSsr() {
    const cached = routeCaseSsrCache.get(location.pathname);
    if (cached) return cached;
    const out = { descColors: new Map(), itemSetTag: "", localToHash: new Map(), bucketToHash: new Map(), appid: "730" };
    const mUrl = location.pathname.match(/\/market\/listings\/(\d+)\//i);
    if (mUrl) out.appid = mUrl[1];

    const el = document.querySelector("#valve-ssr-data, script[id='valve-ssr-data']");
    if (el && el.textContent) {
      try { walkCaseSsrPayload(JSON.parse(el.textContent), out); } catch {}
    }
    try {
      if (window.SSR && window.SSR.renderContext) walkCaseSsrPayload(window.SSR.renderContext, out);
    } catch {}
    try {
      if (window.g_rgAssets) walkCaseSsrPayload(window.g_rgAssets, out);
    } catch {}
    return out;
  }

  // On SPA navigation (Market Home -> Case Listing), #valve-ssr-data in the DOM still holds
  // Market Home's JSON. Fetch the current listing page HTML ONCE (cached per pathname) to
  // recover the case's exact bucketToHash -> real English market_hash_name mapping.
  async function fetchFreshCaseSsr(pathname) {
    if (routeCaseSsrCache.has(pathname)) return routeCaseSsrCache.get(pathname);
    const out = { descColors: new Map(), itemSetTag: "", localToHash: new Map(), bucketToHash: new Map(), appid: "730" };
    const mUrl = pathname.match(/\/market\/listings\/(\d+)\//i);
    if (mUrl) out.appid = mUrl[1];
    try {
      const res = await fetch(location.href, { credentials: "same-origin" });
      if (res.ok) {
        const html = await res.text();
        const m = html.match(/<script[^>]+id=["']valve-ssr-data["'][^>]*>([\s\S]*?)<\/script>/i);
        if (m && m[1]) {
          try { walkCaseSsrPayload(JSON.parse(m[1]), out); } catch {}
        }
      }
    } catch {}
    if (out.bucketToHash.size > 0 || out.localToHash.size > 0) {
      routeCaseSsrCache.set(pathname, out);
      capMap(routeCaseSsrCache, 16);
    }
    return out;
  }

  // Stale-while-revalidate localStorage price cache (fresh 60 min, stale display 24 h)
  const PRICE_CACHE_KEY = "faded_case_prices_v4";
  const PRICE_FRESH_TTL = 60 * 60 * 1000;
  const PRICE_STALE_TTL = 24 * 60 * 60 * 1000;
  let saveCacheTimer = 0;
  let pendingCacheRef = null;
  function loadPriceCache() {
    try {
      const obj = JSON.parse(localStorage.getItem(PRICE_CACHE_KEY) || "{}");
      const now = Date.now(), clean = {};
      for (const [k, v] of Object.entries(obj)) {
        if (v && v.price && typeof v.t === "number" && now - v.t >= 0 && now - v.t < PRICE_STALE_TTL) {
          clean[k] = v;
        }
      }
      return clean;
    } catch { return {}; }
  }
  function flushPriceCache() {
    if (saveCacheTimer) { clearTimeout(saveCacheTimer); saveCacheTimer = 0; }
    if (!pendingCacheRef) return;
    const cache = pendingCacheRef;
    pendingCacheRef = null;
    try {
      const entries = Object.entries(cache).slice(-300);
      localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {}
  }
  function savePriceCacheDebounced(cache) {
    pendingCacheRef = cache;
    if (saveCacheTimer) return;
    saveCacheTimer = setTimeout(flushPriceCache, 120);
  }
  function isPriceFresh(rec) {
    if (!rec || !rec.price || typeof rec.t !== "number") return false;
    const age = Date.now() - rec.t;
    return age >= 0 && age < PRICE_FRESH_TTL;
  }

  function detectCurrency() {
    try {
      const cur = Number(window.g_rgWalletInfo?.wallet_currency || 0);
      if (cur > 0) return cur;
    } catch {}
    try {
      const cfgEl = document.getElementById("application_config") || document.querySelector("[data-userinfo]");
      if (cfgEl) {
        const ui = JSON.parse(cfgEl.getAttribute("data-userinfo") || "null");
        if (Number(ui?.wallet_currency) > 0) return Number(ui.wallet_currency);
      }
    } catch {}
    const walletEl = document.querySelector('#header_wallet_balance, #marketWalletBalanceAmount, [class*="WalletBalance"]');
    const txt = (walletEl?.textContent || "").trim();
    if (txt.includes("\u20ba") || /\bTL\b/i.test(txt)) return 17;
    if (txt.includes("\u20ac")) return 3;
    if (txt.includes("\u00a3")) return 2;
    if (txt.includes("\u20b4")) return 18;
    if (txt.includes("\u20bd") || /\u0440\u0443\u0431/i.test(txt)) return 5;
    return 1; // USD default
  }

  function parseHrefHash(a) {
    if (!a) return null;
    const href = a.getAttribute("href") || a.href || "";
    const m = href.match(/\/market\/listings\/(\d+)\/([^/?#]+)/i);
    if (!m) return null;
    try { return { appid: m[1], hashName: decodeURIComponent(m[2]), href: `/market/listings/${m[1]}/${m[2]}` }; }
    catch { return { appid: m[1], hashName: m[2], href: `/market/listings/${m[1]}/${m[2]}` }; }
  }

  let pricesInFlightKey = "";
  const inFlightPriceOverview = new Map();
  const CASE_WAIT = ms => new Promise(r => setTimeout(r, ms));
  const isOpaqueBucketId = s => /^G?[0-9A-F]{12,}$/i.test(String(s || "").trim());

  function fetchPriceOverviewDeduped(appid, cur, qHash) {
    const key = `${cur}|${appid}|${qHash}`;
    const existing = inFlightPriceOverview.get(key);
    if (existing) return existing;
    const p = (async () => {
      const url = `https://steamcommunity.com/market/priceoverview/?appid=${encodeURIComponent(appid)}&currency=${cur}&market_hash_name=${encodeURIComponent(qHash)}`;
      const res = await fetch(url, { credentials: "omit" });
      if (res.status === 429) return { status: 429, price: "" };
      if (!res.ok) return { status: res.status, price: "" };
      const d = await res.json().catch(() => null);
      const price = (d && d.success && (d.lowest_price || d.median_price)) ? String(d.lowest_price || d.median_price) : "";
      return { status: res.status, price };
    })().catch(() => ({ status: 0, price: "" }))
      .finally(() => { inFlightPriceOverview.delete(key); });
    inFlightPriceOverview.set(key, p);
    return p;
  }

  async function hydrateCasePrices(cards, ssr) {
    if (!cards.length) return;
    const routeKey = location.pathname + "|" + cards.length;
    const cache = loadPriceCache();
    const cur = detectCurrency();
    const paintBadge = (card, info, item) => {
      if (!info || !info.price) return;
      const row = card.querySelector(".faded-case-price-row");
      if (row) {
        card.dataset.fadedPriceDone = "1";
        row.innerHTML = `<span class="faded-case-price-label">${escHtml(tm("caseCheapestLabel"))}</span><span class="faded-case-price-val"><strong>${escHtml(info.price)}</strong>${info.wear ? `<span class="faded-case-wear">${escHtml(info.wear)}</span>` : ""}</span>`;
        if (info.fnPrice && info.fnPrice !== info.price) {
          row.title = tm("casePriceTitle", { price: info.price, wear: info.wear ? " (" + info.wear + ")" : "", fnPrice: info.fnPrice });
        }
      }
      if (item && window.FadedMarketContentsV2 && typeof window.FadedMarketContentsV2.setPrice === "function") {
        const keys = [item.hashName, item.baseHash, item.bucketId, item.titleKey].filter(Boolean);
        for (const k of keys) window.FadedMarketContentsV2.setPrice(k, info.price, info.wear || "");
      }
    };
    const paintEmpty = (card, item) => {
      if (item && (item.hasStale || card.dataset.fadedPriceDone === "1")) return;
      const row = card.querySelector(".faded-case-price-row");
      if (row) row.innerHTML = `<span class="faded-case-price-label">${escHtml(tm("casePriceLabel"))}</span><span class="faded-case-price-val"><strong>\u2014</strong></span>`;
    };

    const unresolved = [];
    for (const item of cards) {
      const ck = `${cur}|${item.baseHash || item.hashName || item.bucketId || item.titleKey}`;
      const hit = cache[ck] || (item.bucketId ? cache[`${cur}|${item.bucketId}`] : null);
      if (hit) {
        // Stale-while-revalidate: 0 ms paint even if stale (<= 24h)
        paintBadge(item.card, hit, item);
        if (isPriceFresh(hit)) continue;
        unresolved.push({ ...item, cacheKey: ck, hasStale: true });
      } else {
        unresolved.push({ ...item, cacheKey: ck, hasStale: false });
      }
    }
    if (!unresolved.length) return;
    if (pricesInFlightKey === routeKey) return;
    pricesInFlightKey = routeKey;

    try {
      // If SPA navigation left DOM #valve-ssr-data stale, fetch this case page's fresh SSR ONCE
      // so every opaque bucket ID (G180320E8083004) maps to its real English market_hash_name.
      const needsFreshSsr = unresolved.some(it => !it.hashName || isOpaqueBucketId(it.hashName));
      if (needsFreshSsr) {
        const freshSsr = await fetchFreshCaseSsr(location.pathname);
        if (location.pathname + "|" + cards.length !== routeKey) return;
        for (const item of unresolved) {
          if (item.hashName && !isOpaqueBucketId(item.hashName)) continue;
          const m = (item.bucketId && freshSsr.bucketToHash.get(item.bucketId))
            || freshSsr.localToHash.get(item.titleKey)
            || null;
          if (m && m.hashName) {
            item.hashName = m.hashName;
            item.baseHash = stripWear(m.hashName);
            item.appid = m.appid || item.appid;
            item.cacheKey = `${cur}|${item.baseHash || item.hashName}`;
            const hit = cache[item.cacheKey];
            if (hit) {
              paintBadge(item.card, hit, item);
              item.hasStale = true;
              if (isPriceFresh(hit)) item._done = true;
            }
          }
        }
      }

      const workQueue = unresolved.filter(it => !it._done);
      if (!workQueue.length) return;

      // Fast bounded parallel /market/priceoverview/ queue (concurrency = 4, 90 ms launch stagger,
      // credentials: "omit", in-flight dedupe, immediate stop on HTTP 429 preserving stale prices).
      const CONCURRENCY = 4;
      const STAGGER_MS = 90;
      let cursor = 0;
      let rateLimited = false;
      let launchIdx = 0;

      const worker = async () => {
        while (!rateLimited && location.pathname + "|" + cards.length === routeKey) {
          const i = cursor++;
          if (i >= workQueue.length) break;
          const item = workQueue[i];
          const realHash = (item.hashName && !isOpaqueBucketId(item.hashName)) ? item.hashName : "";
          if (!realHash) {
            paintEmpty(item.card, item);
            continue;
          }

          const delay = (launchIdx++) * STAGGER_MS;
          if (delay > 0 && launchIdx <= CONCURRENCY) await CASE_WAIT(delay);
          if (rateLimited || location.pathname + "|" + cards.length !== routeKey) break;

          const base = stripWear(realHash);
          const isWeaponWearSkin = item.appid === "730" && /\((?:Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)\s*$/i.test(realHash);
          const queries = [];
          const addQ = q => { if (q && !queries.includes(q)) queries.push(q); };
          if (isWeaponWearSkin) {
            addQ(`${base} (Field-Tested)`);
            addQ(realHash);
            addQ(`${base} (Minimal Wear)`);
          } else {
            addQ(realHash);
          }

          let resolved = false;
          for (const qHash of queries) {
            if (rateLimited || location.pathname + "|" + cards.length !== routeKey) break;
            const out = await fetchPriceOverviewDeduped(item.appid, cur, qHash);
            if (out.status === 429) {
              rateLimited = true;
              break;
            }
            if (out.price) {
              const rec = { price: out.price, wear: wearShort(qHash), fnPrice: "", t: Date.now() };
              cache[item.cacheKey] = rec;
              if (item.bucketId) cache[`${cur}|${item.bucketId}`] = rec;
              savePriceCacheDebounced(cache);
              paintBadge(item.card, rec, item);
              resolved = true;
              break;
            }
          }
          if (!resolved && !rateLimited) paintEmpty(item.card, item);
        }
      };

      const workers = [];
      for (let w = 0; w < Math.min(CONCURRENCY, workQueue.length); w++) workers.push(worker());
      await Promise.all(workers);
    } finally {
      flushPriceCache();
      if (pricesInFlightKey === routeKey) pricesInFlightKey = "";
    }
  }

  function enhanceListingCase() {
    if (!location.pathname.includes("/market/listings/")) return;
    const rootScope = document.querySelector("#CommunityTemplate") || document.body;
    if (!rootScope) return;
    const ssr = parseCaseSsr();
    const cardRarityMap = new Map();     // foldKey(title) -> hex
    const cardHrefRarityMap = new Map(); // /market/listings/{appid}/{hash} -> hex

    const contentsHeading = rootScope.querySelector("[data-faded-case-heading='1']") || findDeepestHeading(rootScope, CONTENTS_HEAD_RE);
    const descHeading = findDeepestHeading(rootScope, DESC_HEAD_RE);

    // A) Mark the Possible Contents heading via attribute only (never mutate React text nodes)
    //    and float the section directly below the top Case Hero via CSS flex order.
    const foundCards = [];
    let activeCaseGrid = null;
    if (contentsHeading) {
      contentsHeading.setAttribute("data-faded-case-heading", "1");

      let grid = null;
      const candidatePools = [
        contentsHeading.nextElementSibling,
        ...(contentsHeading.parentElement ? [...contentsHeading.parentElement.querySelectorAll("div")] : []),
        ...(contentsHeading.parentElement?.parentElement ? [...contentsHeading.parentElement.parentElement.querySelectorAll("div")] : []),
      ].filter(Boolean);
      const seenPool = new Set();
      for (const c of candidatePools) {
        if (seenPool.has(c)) continue;
        seenPool.add(c);
        if (c.closest && c.closest(".fd-mc-root, .fd-mc-card, [data-fd-mc-root]")) continue;
        const kids = [...c.children].filter(ch =>
          !ch.matches?.(".fd-mc-root, .fd-mc-card, [data-fd-mc-root]") &&
          !(ch.closest && ch.closest(".fd-mc-root, .fd-mc-card, [data-fd-mc-root]")) &&
          ch.querySelector && ch.querySelector('img[src*="/economy/image/"]')
        );
        if (kids.length >= 2) { grid = c; break; }
      }
      if (grid) {
        activeCaseGrid = grid;
        grid.setAttribute("data-faded-case-grid", "1");

        // Promote the "İçerik" section above Orderbook/Charts directly under the top Case Hero
        const contentsSection = contentsHeading.parentElement;
        if (contentsSection && contentsSection.contains(grid) && contentsSection !== rootScope && contentsSection !== document.body) {
          contentsSection.setAttribute("data-faded-case-contents-section", "1");
          const parentCol = contentsSection.parentElement;
          const outerCol = parentCol?.parentElement;
          if (
            parentCol && outerCol &&
            outerCol !== rootScope && outerCol !== document.body &&
            !outerCol.matches("#CommunityTemplate, .Cq7FQuRHhs0-, .NukVMmfB1P8-") &&
            !parentCol.matches("#CommunityTemplate, .Cq7FQuRHhs0-, .NukVMmfB1P8-")
          ) {
            parentCol.setAttribute("data-faded-case-flatten", "1");
            outerCol.setAttribute("data-faded-case-main-col", "1");
          } else if (parentCol && parentCol !== rootScope && parentCol !== document.body) {
            parentCol.setAttribute("data-faded-case-main-col", "1");
          }
        }

        const kids = [...grid.children].filter(ch =>
          !ch.matches?.(".fd-mc-root, .fd-mc-card, [data-fd-mc-root]") &&
          !(ch.closest && ch.closest(".fd-mc-root, .fd-mc-card, [data-fd-mc-root]")) &&
          ch.querySelector && ch.querySelector('img[src*="/economy/image/"]')
        );
        for (const card of kids) {
          const img = card.querySelector('img[src*="/economy/image/"]');
          const link = card.matches("a[href*='/market/listings/']") ? card : card.querySelector("a[href*='/market/listings/']");
          const parsedLink = parseHrefHash(link);
          const href = parsedLink?.href || "";

          const textEls = [...card.querySelectorAll("div, span, p, a")].filter(el => {
            if (el === card || el.querySelector("img")) return false;
            if (el.classList.contains("faded-case-price-row") || el.closest(".faded-case-price-row")) return false;
            if (el.hasAttribute("data-faded-case-hide")) return false;
            const txt = (el.textContent || "").trim();
            if (!txt) return false;
            return ![...el.children].some(ch => (ch.textContent || "").trim().length > 0);
          });
          const titleEl = textEls[0] || null;
          const subEl = textEls[1] || null;
          const titleTxt = (titleEl?.textContent || "").trim();
          const subTxt = (subEl?.textContent || "").trim();
          const titleKey = foldKey(titleTxt);

          const ssrMatch = (parsedLink?.hashName && ssr.bucketToHash.get(parsedLink.hashName))
            || ssr.localToHash.get(titleKey)
            || resolveCardFromFiber(card)
            || null;
          const itemColorStyle = card.querySelector("[style*='--item-color']")?.getAttribute("style") || "";
          const itemColorMatch = itemColorStyle.match(/#([0-9a-f]{6})/i);
          const itemColorHex = itemColorMatch ? normHex(itemColorMatch[1]) : "";
          const rarity = lookupRarityColor(titleTxt, href, ssr.descColors, cardRarityMap, cardHrefRarityMap, titleEl)
            || itemColorHex
            || colorFromText(subTxt)
            || colorFromText(titleTxt)
            || (ssrMatch && ssrMatch.color)
            || "#6382ff";

          if (titleKey) cardRarityMap.set(titleKey, rarity);
          if (href) cardHrefRarityMap.set(href, rarity);
          card.setAttribute("data-faded-case-card", "1");
          card.style.setProperty("--case-rarity", rarity);

          // Structural cleanup: descend to the node splitting image vs text, hide ALL stray orange/brown boxes
          let splitRoot = card;
          if (img && titleEl) {
            for (let depth = 0; depth < 6; depth++) {
              const realKids = [...splitRoot.children].filter(ch =>
                ch.nodeType === 1 &&
                !ch.classList.contains("faded-case-price-row") &&
                !ch.hasAttribute("data-faded-case-hide")
              );
              const bothKids = realKids.filter(ch => (ch === img || ch.contains(img)) && (ch === titleEl || ch.contains(titleEl)));
              if (bothKids.length === 1) {
                for (const sib of realKids) {
                  if (sib !== bothKids[0] && (sib.textContent || "").trim() === "" && !sib.querySelector("img")) {
                    sib.setAttribute("data-faded-case-hide", "1");
                  }
                }
                splitRoot = bothKids[0];
                splitRoot.setAttribute("data-faded-case-inner", "1");
              } else {
                break;
              }
            }

            const splitKids = [...splitRoot.children].filter(ch =>
              ch.nodeType === 1 && !ch.classList.contains("faded-case-price-row")
            );
            const imgSlot = splitKids.find(ch => ch === img || ch.contains(img)) || null;
            const bodySlot = splitKids.find(ch => ch === titleEl || ch.contains(titleEl)) || null;

            for (const ch of splitKids) {
              if (ch !== imgSlot && ch !== bodySlot) {
                ch.setAttribute("data-faded-case-hide", "1");
              }
            }
            if (imgSlot && imgSlot !== img) {
              imgSlot.setAttribute("data-faded-case-stage", "1");
              imgSlot.querySelectorAll("div, span").forEach(d => {
                if (d !== img && !d.contains(img)) d.setAttribute("data-faded-case-hide", "1");
              });
            }
            if (bodySlot) {
              bodySlot.setAttribute("data-faded-case-body", "1");
              bodySlot.querySelectorAll("div, span").forEach(d => {
                if (d === titleEl || d === subEl) return;
                if (d.classList.contains("faded-case-price-row") || d.closest(".faded-case-price-row")) return;
                if (d.querySelector("img")) return;
                if ((d.textContent || "").trim() === "" && d.children.length === 0) {
                  d.setAttribute("data-faded-case-hide", "1");
                }
              });
            }
          }

          if (img) img.setAttribute("data-faded-case-img", "1");
          if (titleEl) titleEl.setAttribute("data-faded-case-title", "1");
          if (subEl) subEl.setAttribute("data-faded-case-sub", "1");

          const bodyHost = card.querySelector("[data-faded-case-body='1']") || titleEl?.parentElement || splitRoot;
          if (!card.querySelector(".faded-case-price-row")) {
            const pRow = document.createElement("div");
            pRow.className = "faded-case-price-row";
            pRow.innerHTML = `<span class="faded-case-price-label">${escHtml(tm("caseCheapestLabel"))}</span><span class="faded-case-price-val"><strong>\u2026</strong></span>`;
            bodyHost.appendChild(pRow);
          }

          const bucketId = parsedLink?.hashName && isOpaqueBucketId(parsedLink.hashName) ? parsedLink.hashName : "";
          const rawLinkHash = parsedLink?.hashName && !isOpaqueBucketId(parsedLink.hashName) ? parsedLink.hashName : "";
          const hashName = ssrMatch?.hashName || rawLinkHash || "";
          const appid = ssrMatch?.appid || parsedLink?.appid || ssr.appid || "730";
          const baseHash = hashName ? stripWear(hashName) : "";
          foundCards.push({ card, titleKey, rarity, hashName, baseHash, bucketId, appid });
        }
      }
    }

    // B) "Asagidaki esyalardan birini icerir:" —
    //    When the visual card grid (activeCaseGrid, >=2 cards) is active, hide Steam's
    //    duplicate vertical text list, promote "ya da Son Derece Nadir Özel Bir Eşya!"
    //    into a gold special card inside the grid, and strictly preserve action buttons
    //    like "İzleme Listesine Ekle".
    const ACTION_BTN_RE = /(?:izleme listesine|add to watchlist|takipten|sat\u0131n al|buy\b|sell\b|sipari\u015f)/i;
    const isActionNode = el => {
      if (!el) return false;
      if (el.matches && el.matches("button, [role='button']") && ACTION_BTN_RE.test(el.textContent || "")) return true;
      if (el.querySelector) {
        const btns = el.querySelectorAll("button, [role='button'], a");
        for (let i = 0; i < btns.length; i++) {
          if (ACTION_BTN_RE.test(btns[i].textContent || "")) return true;
        }
      }
      return false;
    };

    if (descHeading) {
      descHeading.setAttribute("data-faded-case-desc-heading", "1");
      const looksLikeCaseItem = el => {
        if (isActionNode(el)) return false;
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (!txt || txt.length > 140) return false;
        if (RARE_RE.test(txt)) return true;
        if (txt.includes("|")) return true;
        const k = foldKey(txt);
        return Boolean(k && (ssr.descColors.has(k) || cardRarityMap.has(k)));
      };

      let dedicatedList = null;
      let rawRows = [];
      let anchor = descHeading;

      for (let level = 0; level < 4 && anchor && anchor !== rootScope && anchor !== document.body; level++) {
        let next = anchor.nextElementSibling;
        if (next && !next.querySelector('img[src*="/economy/image/"]') && (!contentsHeading || !next.contains(contentsHeading))) {
          let listCandidate = next;
          if (listCandidate.children.length === 1 && listCandidate.children[0].children.length >= 2) {
            listCandidate = listCandidate.children[0];
          }
          const kids = [...listCandidate.children].filter(ch => (ch.textContent || "").trim().length > 0 && !isActionNode(ch));
          if (kids.length >= 2 && kids.filter(looksLikeCaseItem).length >= 2) {
            dedicatedList = listCandidate;
            rawRows = kids;
            break;
          }
        }
        if (anchor.parentElement && anchor.parentElement !== rootScope) {
          const allKids = [...anchor.parentElement.children].filter(ch => (ch.textContent || "").trim().length > 0);
          const sibs = [];
          let after = false;
          for (const ch of allKids) {
            if (ch === anchor) { after = true; continue; }
            if (!after) continue;
            if (isActionNode(ch)) break;
            if (ch.querySelector && ch.querySelector('img[src*="/economy/image/"]')) break;
            if (contentsHeading && (ch === contentsHeading || ch.contains(contentsHeading))) break;
            if (looksLikeCaseItem(ch)) sibs.push(ch);
          }
          if (sibs.length >= 2) {
            rawRows = sibs;
            if (allKids[0] === anchor && !allKids.some(isActionNode)) dedicatedList = anchor.parentElement;
            break;
          }
        }
        anchor = anchor.parentElement;
      }

      if (rawRows.length) {
        const normalRows = [];
        const rareRows = [];
        for (const row of rawRows) {
          if (isActionNode(row)) continue;
          const txt = (row.textContent || "").replace(/\s+/g, " ").trim();
          if (!txt) continue;
          if (RARE_RE.test(txt)) rareRows.push(row);
          else normalRows.push(row);
        }

        const hasVisualGrid = Boolean(activeCaseGrid && foundCards.length >= 2);
        if (hasVisualGrid) {
          // Hide Steam's duplicate text heading and vertical text rows; keep Watchlist button untouched
          descHeading.setAttribute("data-faded-case-dup-hide", "1");
          for (const row of normalRows) {
            row.setAttribute("data-faded-case-dup-hide", "1");
          }
          let rareText = "";
          for (const row of rareRows) {
            if (!rareText) rareText = (row.textContent || "").replace(/\s+/g, " ").trim();
            row.setAttribute("data-faded-case-dup-hide", "1");
          }
          // Only hide dedicatedList wrapper if it contains NO preserved action buttons
          if (dedicatedList && !isActionNode(dedicatedList)) {
            const hasVisibleSibling = [...dedicatedList.children].some(ch =>
              ch !== descHeading && !ch.hasAttribute("data-faded-case-dup-hide") && (ch.textContent || "").trim().length > 0
            );
            if (!hasVisibleSibling) dedicatedList.setAttribute("data-faded-case-dup-hide", "1");
          }

          // Render "ya da Son Derece Nadir Özel Bir Eşya!" as a dedicated Gold Showcase Card in the grid
          if (rareText) {
            const cleanRareTitle = rareText.replace(/^(?:ya da|or an?)\s+/i, "").trim() || rareText;
            if (window.FadedMarketContentsV2 && typeof window.FadedMarketContentsV2.setRareCard === "function") {
              window.FadedMarketContentsV2.setRareCard(cleanRareTitle);
            }
            if (!activeCaseGrid.querySelector("[data-faded-case-rare-card='1']")) {
              const rareCard = document.createElement("div");
              rareCard.className = "faded-case-rare-card";
              rareCard.setAttribute("data-faded-case-rare-card", "1");
              rareCard.style.setProperty("--case-rarity", "#ffd54f");
              rareCard.innerHTML =
                '<div class="faded-case-rare-stage" aria-hidden="true">' +
                '  <svg class="faded-case-rare-star" viewBox="0 0 64 64" width="52" height="52">' +
                '    <path fill="currentColor" d="M32 6l7.3 15.1 16.7 2.3-12.1 11.7 2.9 16.6L32 43.8 17.2 51.7l2.9-16.6L8 23.4l16.7-2.3z"/>' +
                '  </svg>' +
                '</div>' +
                '<div class="faded-case-rare-body">' +
                `  <div class="faded-case-rare-title">${escHtml(cleanRareTitle)}</div>` +
                '  <div class="faded-case-rare-sub">Alt\u0131n Nadirlik \u00b7 \u00d6zel E\u015fya</div>' +
                '  <div class="faded-case-price-row"><span class="faded-case-price-label">\u015eans</span><span class="faded-case-price-val"><strong class="faded-case-rare-tag">\u2605 \u00c7ok Nadir</strong></span></div>' +
                '</div>';
              activeCaseGrid.appendChild(rareCard);
            }
          }
        } else {
          // Legacy container without visual card grid: keep clean vertical rarity-styled rows
          if (dedicatedList) dedicatedList.setAttribute("data-faded-case-desc", "1");
          const stripInnerBtn = row => {
            if (row.matches && row.matches("a, button")) return;
            row.querySelectorAll("a, button").forEach(inner => {
              inner.setAttribute("data-faded-case-pill-inner", "1");
            });
          };

          for (let i = 0; i < normalRows.length; i++) {
            const row = normalRows[i];
            const txt = (row.textContent || "").replace(/\s+/g, " ").trim();
            const linkEl = row.matches("a[href*='/market/listings/']") ? row : row.querySelector("a[href*='/market/listings/']");
            const rowHref = parseHrefHash(linkEl)?.href || "";

            let col = lookupRarityColor(txt, rowHref, ssr.descColors, cardRarityMap, cardHrefRarityMap, row);
            if (!col && normalRows.length === foundCards.length && foundCards[i]) {
              const rk = foldKey(txt);
              const rPref = weaponPrefix(rk);
              const cPref = weaponPrefix(foundCards[i].titleKey);
              if (!rPref || !cPref || rPref === cPref) col = foundCards[i].rarity;
            }
            row.setAttribute("data-faded-case-pill", "1");
            row.style.setProperty("--case-rarity", col || "#b8cae0");
            stripInnerBtn(row);
          }

          for (const row of rareRows) {
            row.setAttribute("data-faded-case-rare", "1");
            stripInnerBtn(row);
          }
        }
      }
    }

    if (foundCards.length) hydrateCasePrices(foundCards, ssr);
  }

  let applying = false;
  const applyAll = () => {
    if (applying) return;
    applying = true;
    try {
      // 1. Main item title on listing page
      const mainTitle = document.querySelector("#largeiteminfo_item_name, .faded-mkt-item-title, .faded-mkt-hero-title");
      const typeEl = document.querySelector("#largeiteminfo_item_type, .faded-mkt-item-type");
      if (mainTitle && !mainTitle.style.color) {
        const c = colorFromText(`${mainTitle.textContent || ""} ${typeEl?.textContent || ""}`);
        if (c) mainTitle.style.color = c;
      }
      // 2. Cards carrying --drop-rarity CSS var
      document.querySelectorAll("[style*='--drop-rarity']").forEach(el => {
        const col = el.style.getPropertyValue("--drop-rarity").trim();
        if (!col) return;
        const t = el.querySelector(".market_listing_item_name, strong, [class*='name'], [class*='title']");
        if (t) t.style.color = col;
      });
      // 3. Listing rows without inline color
      document.querySelectorAll(".market_listing_item_name, .market_listing_item_name a").forEach(el => {
        if (el.closest && el.closest(".fd-mc-root, .fd-mc-card, [data-fd-mc-root]")) return;
        if (el.style.color) return;
        const c = colorFromText(el.textContent);
        if (c) el.style.color = c;
      });
      // 4. Case description rarity list + Possible Contents cards + live lowest prices
      enhanceListingCase();
    } finally {
      applying = false;
    }
  };

  let t = 0;
  let mo = null;
  const bootTimers = [];
  const OWN_MKT_UI = ".faded-case-price-row, .faded-case-rare-card, .faded-mkt-ticker, .faded-mkt-analyzer, .faded-mkt-panel, .faded-mkt-orb, .faded-mkt-card-tools, .faded-url-capsule, .fd-mc-root, .fd-mc-card, [data-fd-mc-root]";
  const scheduleApplyAll = () => {
    if (document.hidden || t) return;
    t = setTimeout(() => { t = 0; if (!document.hidden) applyAll(); }, 300);
  };
  const isSsrDocV8 = () => Boolean(
    document.getElementById("CommunityTemplate") ||
    document.getElementById("valve-ssr-data") ||
    document.querySelector("script#_R_")
  );
  const isHydratedV8 = () => !isSsrDocV8()
    || Object.keys(document.documentElement).some(k => k.startsWith("__reactFiber$") || k.startsWith("__reactProps$"))
    || Object.keys(document).some(k => k.startsWith("__reactContainer$"));
  const bootRarityV8 = () => {
    window.__fadedMarketOnBodyMut = scheduleApplyAll;
    // Reuse the primary Market document.body observer when active so only 1
    // subtree observer runs on Steam Market pages.
    if (!window.__fadedMarketPrimaryObserver && document.body) {
      mo = new MutationObserver(records => {
        if (document.hidden) return;
        for (let i = 0; i < records.length; i++) {
          const target = records[i].target;
          if (target && target.closest && target.closest(OWN_MKT_UI)) continue;
          scheduleApplyAll();
          return;
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    }
    bootTimers.push(setTimeout(applyAll, 40));
    bootTimers.push(setTimeout(applyAll, 450));
    bootTimers.push(setTimeout(applyAll, 1100));
  };
  if (isHydratedV8()) {
    bootTimers.push(setTimeout(bootRarityV8, 16));
  } else {
    const dl = Date.now() + 1800;
    const waitH = () => {
      if (isHydratedV8() || Date.now() >= dl) bootTimers.push(setTimeout(bootRarityV8, 16));
      else bootTimers.push(setTimeout(waitH, 40));
    };
    bootTimers.push(setTimeout(waitH, 40));
  }
  let lastPathV8 = location.pathname;
  const onRouteV8 = () => {
    const nextPath = location.pathname;
    if (nextPath === lastPathV8) return;
    lastPathV8 = nextPath;
    pricesInFlightKey = "";
    if (nextPath.includes("/market/listings/")) {
      bootTimers.push(setTimeout(applyAll, 80));
      bootTimers.push(setTimeout(applyAll, 450));
      bootTimers.push(setTimeout(applyAll, 1100));
    }
  };
  const origPushV8 = history.pushState;
  const origReplaceV8 = history.replaceState;
  const wrappedPushV8 = function (...args) {
    const ret = origPushV8.apply(this, args);
    queueMicrotask(onRouteV8);
    return ret;
  };
  const wrappedReplaceV8 = function (...args) {
    const ret = origReplaceV8.apply(this, args);
    queueMicrotask(onRouteV8);
    return ret;
  };
  history.pushState = wrappedPushV8;
  history.replaceState = wrappedReplaceV8;
  window.addEventListener("popstate", onRouteV8);
  window.addEventListener("pagehide", () => {
    flushPriceCache();
    while (bootTimers.length) clearTimeout(bootTimers.pop());
    if (window.__fadedMarketOnBodyMut === scheduleApplyAll) delete window.__fadedMarketOnBodyMut;
    mo?.disconnect();
    mo = null;
    if (t) { clearTimeout(t); t = 0; }
    window.removeEventListener("popstate", onRouteV8);
    if (history.pushState === wrappedPushV8) history.pushState = origPushV8;
    if (history.replaceState === wrappedReplaceV8) history.replaceState = origReplaceV8;
  }, { once: true });
})();
