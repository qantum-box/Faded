// settings-l10n.js — lightweight dynamic 11-language router for Faded theme settings.
// English ("en") loads 0 KB extra. All other languages are fetched on demand via
// await import("./l10n/<code>.js") only when the Millennium settings editor opens.
// Only text nodes are updated (no DOM nodes added/removed), keeping React intact.
import { resolveLangCode, loadSettingsPack } from "./l10n/resolve.js";

(() => {
  "use strict";
  if (window.__fadedSettingsL10n) return;
  window.__fadedSettingsL10n = true;

  const rootEl = document.documentElement;
  const CONDITION_KEYS = new Set([
    "Color mode", "Custom accent", "Top bar button opacity", "Top bar button size",
    "Top bar button spacing", "Panel opacity", "Font", "Top bar", "Compact header",
    "Top menu reveal", "Classic Steam menu", "Header wordmark", "Preloader",
    "Startup screen", "Offline friends", "Friends background", "Friends background opacity",
    "Friends profile opacity", "Friends list wallpaper", "Friends list layout",
    "In-game friends card", "Friends game banners", "Friends on startup", "Friend search",
    "Wallet visibility", "URL visibility", "What's New visibility", "Add Shelf visibility",
    "Steam News visibility", "Friends button", "Downloads button", "Add Game button",
    "Performance", "Store", "Library scrolling", "Library covers", "Cover press",
    "Cursor glow", "Cursor glow radius", "Privacy blur", "Notification opacity",
    "Game list side", "Language", "System accent color", "Corner roundness",
    "Window controls", "Navigation buttons", "Scrollbars", "Store clutter",
    "Compact What's New", "Store search view toggle", "Badges 2-column grid",
    "Game banner badges", "Game banner focus", "Game banner size", "Game banner brightness",
    "Game info box", "Game page sidebar", "Play bar alignment", "Sidebar friend icon",
    "Library cover glare", "Group chats section", "Chat message style",
    "Game list text scroll", "Menu animation", "Millennium settings layout",
    "VAC ban badge", "Notification style", "Notification background",
    "Notification background vertical", "Notification background horizontal",
    "Notification background opacity",
  ]);
  const COLOR_KEYS = ["Background", "Text & secondary", "Accent"];

  const loadedDicts = new Map(); // code -> pack
  const INV = Object.create(null); // localized text -> English
  const COLOR_KEY = Object.create(null);
  for (const k of COLOR_KEYS) COLOR_KEY[k] = k;

  const ORIG_TEXT = new WeakMap();
  const EN_DESC = Object.create(null);
  const EN_COLOR_DESC = Object.create(null);
  const ALL_DICTS = [];

  let activeCode = resolveLangCode(rootEl);
  let activeDict = null;
  let loadingCode = "";
  let touched = false;
  let hookedSide = null;

  const registerPack = (code, pack) => {
    if (!pack || loadedDicts.has(code)) return;
    loadedDicts.set(code, pack);
    ALL_DICTS.push(pack);
    if (pack.TEXT) {
      for (const [en, loc] of Object.entries(pack.TEXT)) {
        if (loc && !Object.hasOwn(INV, loc)) INV[loc] = en;
      }
    }
    for (const k of COLOR_KEYS) {
      if (pack.TEXT?.[k]) COLOR_KEY[pack.TEXT[k]] = k;
    }
  };

  // Expose reverse lookup so js/live-settings.js translates any active dropdown label back to English
  window.__fadedL10nToEn = (label, cond) => {
    if (!label) return label;
    if (cond === "Friends list layout") {
      const denseLoc = activeDict?.TEXT?.["Dense"];
      if (denseLoc && label === denseLoc) return "Dense";
    }
    if (activeDict?.TEXT) {
      for (const [en, loc] of Object.entries(activeDict.TEXT)) {
        if (loc === label) return en;
      }
    }
    return INV[label] || label;
  };

  const ensurePack = (code) => {
    activeCode = code || "en";
    if (activeCode === "en") {
      activeDict = null;
      return;
    }
    if (loadedDicts.has(activeCode)) {
      activeDict = loadedDicts.get(activeCode);
      return;
    }
    if (loadingCode === activeCode) return;
    loadingCode = activeCode;
    loadSettingsPack(activeCode).then((pack) => {
      if (loadingCode === activeCode) loadingCode = "";
      if (!pack) return;
      registerPack(code, pack);
      if (resolveLangCode(rootEl) === code) {
        activeCode = code;
        activeDict = pack;
        if (hookedSide?.isConnected) apply(hookedSide);
      }
    }).catch(() => {
      if (loadingCode === activeCode) loadingCode = "";
    });
  };

  const setText = (el, text) => {
    if (!el || text == null || el.textContent === text) return;
    const nodes = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
    if (!nodes.length) return;
    nodes[0].nodeValue = text;
    for (let i = 1; i < nodes.length; i++) nodes[i].nodeValue = "";
  };

  const byText = (el) => {
    const t = el?.textContent.trim();
    if (!t) return;
    const prevEn = ORIG_TEXT.get(el);
    const d = activeDict;
    if (d) {
      const sameItem = prevEn && (t === prevEn || t === d.TEXT[prevEn]);
      const en = sameItem ? prevEn : (d.TEXT[t] ? t : INV[t]);
      if (en && d.TEXT[en]) {
        ORIG_TEXT.set(el, en);
        touched = true;
        setText(el, d.TEXT[en]);
      }
    } else if (touched) {
      const sameItem = prevEn && (t === prevEn || ALL_DICTS.some((x) => x.TEXT[prevEn] === t));
      const en = sameItem ? prevEn : INV[t];
      if (en) setText(el, en);
    }
  };

  const isFaded = (side) => {
    const title = side?.querySelector(".MillenniumDesktopSidebar_Title")?.textContent.trim();
    if (title === "Faded") return true;
    const keys = [...side.querySelectorAll(".MillenniumDesktopSidebar_EditorContent [data-condition]")].map((f) => f.dataset.condition);
    if (keys.length) return keys.some((k) => CONDITION_KEYS.has(k));
    const colors = [...side.querySelectorAll(".MillenniumDesktopSidebar_EditorContent .Field .FieldLabel")].map((l) => l.textContent.trim());
    return colors.length > 0 && colors.some((c) => c in COLOR_KEY);
  };

  const syncGradientLock = (side) => {
    let mode = "";
    try {
      mode = (rootEl.style.getPropertyValue("--faded-color-mode") || getComputedStyle(rootEl).getPropertyValue("--faded-color-mode") || "")
        .trim().replace(/["']/g, "").toLowerCase();
    } catch {}
    const isGrad = rootEl.classList.contains("faded-color-gradient")
      || (!rootEl.classList.contains("faded-color-flat") && mode !== "flat");
    const lockNote = activeDict ? activeDict.GRADIENT_LOCK_NOTE : "Disabled in Gradient mode";
    for (const f of side.querySelectorAll(".Field")) {
      const cond = f.dataset.condition || "";
      const labelText = f.querySelector(".FieldLabel")?.textContent?.trim() || "";
      const lock = cond === "Custom accent" || cond === "System accent color" || (!cond && Boolean(COLOR_KEY[labelText]));
      const activeLock = lock && isGrad;
      f.classList.toggle("faded-gradient-locked", activeLock);
      if (activeLock) {
        f.setAttribute("aria-disabled", "true");
        f.setAttribute("data-faded-lock-note", lockNote);
      } else {
        f.removeAttribute("aria-disabled");
        f.removeAttribute("data-faded-lock-note");
      }
    }
  };

  const apply = (side) => {
    if (!isFaded(side)) return;
    const nextCode = resolveLangCode(rootEl);
    if (nextCode !== activeCode || (nextCode !== "en" && !loadedDicts.has(nextCode))) {
      ensurePack(nextCode);
    } else if (nextCode === "en") {
      activeDict = null;
    } else {
      activeDict = loadedDicts.get(nextCode) || null;
    }
    syncGradientLock(side);
    const d = activeDict;
    if (!d && !touched) return;
    for (const f of side.querySelectorAll("[data-condition]")) {
      const key = f.dataset.condition;
      const label = f.querySelector(".FieldLabel");
      const desc = f.querySelector(".FieldDescription");
      const text = desc?.textContent;
      if (text && !ALL_DICTS.some((x) => x.DESCRIPTIONS[key] === text)) EN_DESC[key] = text;
      if (d) {
        touched = true;
        if (d.NAMES[key]) setText(label, d.NAMES[key]);
        if (d.DESCRIPTIONS[key]) setText(desc, d.DESCRIPTIONS[key]);
      } else {
        if (CONDITION_KEYS.has(key)) setText(label, key);
        if (EN_DESC[key]) setText(desc, EN_DESC[key]);
      }
      f.querySelectorAll(".DialogDropDown_CurrentDisplay").forEach(byText);
    }
    side.querySelectorAll(".MillenniumDesktopSidebar_EditorHeader .DialogDropDown_CurrentDisplay").forEach(byText);
    for (const label of side.querySelectorAll(".Field:not([data-condition]) .FieldLabel")) {
      const key = COLOR_KEY[label.textContent.trim()];
      if (!key) continue;
      const desc = label.closest(".Field").querySelector(".FieldDescription");
      const text = desc?.textContent;
      if (text && !ALL_DICTS.some((x) => x.COLOR_DESCRIPTIONS[key] === text)) EN_COLOR_DESC[key] = text;
      setText(label, d ? d.TEXT[key] : key);
      setText(desc, d ? d.COLOR_DESCRIPTIONS[key] : EN_COLOR_DESC[key]);
    }
  };

  const MENU_ITEM_SEL = '.DialogMenuPosition [role="option"], .DialogDropDownMenu [role="option"], .DialogDropDownMenu .DialogDropDownMenu_Item';
  const menus = () => {
    const until = performance.now() + 1200;
    const step = () => {
      document.querySelectorAll(MENU_ITEM_SEL).forEach(byText);
      if (performance.now() < until) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  let activeTeardown = null, clickTimer = 0;
  const bootTimers = [];
  const clearBootTimers = () => {
    while (bootTimers.length) clearTimeout(bootTimers.pop());
  };

  const hook = (side) => {
    hookedSide = side;
    clearBootTimers();
    let frame = 0;
    let poll = 0;
    let seen = resolveLangCode(rootEl);
    ensurePack(seen);
    const opened = (e) => { if (isFaded(side) && e.target.closest?.(".DialogDropDown")) menus(); };
    const blockLocked = (e) => {
      if (!isFaded(side)) return;
      if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
      if (e.target.closest?.(".Field.faded-gradient-locked")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const mo = new MutationObserver(queue);
    function queue() {
      if (!side.isConnected) { teardown(); return; }
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (side.isConnected) apply(side); });
    }
    const stopPoll = () => { if (poll) { clearInterval(poll); poll = 0; } };
    const startPoll = () => {
      if (poll || document.hidden || !side.isConnected) return;
      poll = setInterval(() => {
        if (!side.isConnected) { teardown(); return; }
        if (document.hidden) { stopPoll(); return; }
        const now = resolveLangCode(rootEl);
        if (now !== seen) { seen = now; queue(); }
      }, 1500);
    };
    const onSideVis = () => {
      if (!side.isConnected) { teardown(); return; }
      if (document.hidden) stopPoll();
      else {
        const now = resolveLangCode(rootEl);
        if (now !== seen) { seen = now; queue(); }
        startPoll();
      }
    };
    function teardown() {
      mo.disconnect();
      stopPoll();
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      side.removeEventListener("click", opened, true);
      side.removeEventListener("click", blockLocked, true);
      side.removeEventListener("pointerdown", blockLocked, true);
      side.removeEventListener("mousedown", blockLocked, true);
      side.removeEventListener("keydown", blockLocked, true);
      side.removeEventListener("keydown", opened, true);
      document.removeEventListener("visibilitychange", onSideVis);
      if (hookedSide === side) { hookedSide = null; activeTeardown = null; }
    }
    activeTeardown = teardown;
    mo.observe(side, { childList: true, subtree: true, characterData: true });
    side.addEventListener("click", blockLocked, true);
    side.addEventListener("pointerdown", blockLocked, true);
    side.addEventListener("mousedown", blockLocked, true);
    side.addEventListener("keydown", blockLocked, true);
    side.addEventListener("click", opened, true);
    side.addEventListener("keydown", opened, true);
    document.addEventListener("visibilitychange", onSideVis);
    startPoll();
    queue();
  };

  const find = () => {
    const side = document.querySelector(".MillenniumDesktopSidebar");
    if (side && side !== hookedSide) { hook(side); return true; }
    return Boolean(side);
  };
  const onVisualSetting = (e) => {
    if (e?.detail?.key === "Language") ensurePack(resolveLangCode(rootEl));
    if (hookedSide?.isConnected) apply(hookedSide);
    else find();
  };
  const onClick = () => {
    if (hookedSide?.isConnected || clickTimer) return;
    clickTimer = setTimeout(() => { clickTimer = 0; if (!document.hidden) find(); }, 150);
  };
  const onVis = () => {
    if (!document.hidden && !hookedSide?.isConnected) find();
  };
  window.addEventListener("faded-visual-setting", onVisualSetting);
  document.addEventListener("click", onClick, { capture: true, passive: true });
  document.addEventListener("visibilitychange", onVis);
  if (!find()) {
    for (const ms of [300, 1200, 3000]) {
      bootTimers.push(setTimeout(() => { if (!hookedSide?.isConnected && !document.hidden) find(); }, ms));
    }
  }
  window.addEventListener("pagehide", () => {
    clearBootTimers();
    if (clickTimer) { clearTimeout(clickTimer); clickTimer = 0; }
    activeTeardown?.();
    window.removeEventListener("faded-visual-setting", onVisualSetting);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("visibilitychange", onVis);
    delete window.__fadedL10nToEn;
  }, { once: true });
})();
