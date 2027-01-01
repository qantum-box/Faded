// custom-wordmark.js — lets the user customize the top-left "Faded" wordmark
// (max 8 characters) directly from the Faded theme settings ("Main" / "Genel" tab,
// right below "Header wordmark"). Saved in localStorage and synced live.
import { resolveLangCode, loadUiPack } from "./l10n/resolve.js";
(() => {
  "use strict";
  if (window.__fadedCustomWordmark) return;
  window.__fadedCustomWordmark = true;

  const STORAGE_KEY = "faded-custom-wordmark";
  const MAX_LEN = 8;
  const CHANNEL_NAME = "faded-custom-wordmark";
  const FIELD_ID = "faded-custom-wordmark-field";

  const root = document.documentElement;
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL_NAME) : null;

  const sanitize = (raw) => String(raw || "").replace(/[\r\n\t]/g, "").trim().slice(0, MAX_LEN);
  const cssEscapeString = (str) => '"' + str.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';

  const readStored = () => {
    try { return sanitize(localStorage.getItem(STORAGE_KEY) || ""); } catch { return ""; }
  };

  const applyWordmark = (value) => {
    const clean = sanitize(value);
    if (clean) {
      root.style.setProperty("--faded-custom-wordmark", cssEscapeString(clean));
      root.setAttribute("data-faded-wordmark", "");
    } else {
      root.style.removeProperty("--faded-custom-wordmark");
      root.removeAttribute("data-faded-wordmark");
    }
  };

  const saveWordmark = (value) => {
    const clean = sanitize(value);
    try {
      if (clean) localStorage.setItem(STORAGE_KEY, clean);
      else localStorage.removeItem(STORAGE_KEY);
    } catch { /* storage unavailable */ }
    applyWordmark(clean);
    if (channel) {
      try { channel.postMessage({ value: clean }); } catch { /* ignore */ }
    }
    return clean;
  };

  const EN_STRINGS = {
    label: "Custom wordmark text",
    desc: "Replace the top-left \"Faded\" header wordmark with your own text (max 8 characters). Leave empty to use the default \"Faded\" text.",
    placeholder: "Faded",
    reset: "Reset",
  };
  let activeLang = "en";
  let activeStrings = EN_STRINGS;
  const loadedStrings = new Map([["en", EN_STRINGS]]);
  let pendingLang = "";

  const ensureStrings = (code, onReady) => {
    const c = code || "en";
    if (loadedStrings.has(c)) {
      activeLang = c;
      activeStrings = loadedStrings.get(c);
      return;
    }
    if (pendingLang === c) return;
    pendingLang = c;
    loadUiPack(c).then((pack) => {
      if (pendingLang === c) pendingLang = "";
      const s = pack?.wordmark;
      if (!s) return;
      loadedStrings.set(c, s);
      if (resolveLangCode(root) === c) {
        activeLang = c;
        activeStrings = s;
        onReady?.();
      }
    }).catch(() => {
      if (pendingLang === c) pendingLang = "";
    });
  };

  const isFadedSidebar = (side) => {
    const title = side?.querySelector(".MillenniumDesktopSidebar_Title")?.textContent.trim();
    return title === "Faded";
  };

  const updateFieldLocale = (field) => {
    const code = resolveLangCode(root);
    if (code !== activeLang || !loadedStrings.has(code)) {
      ensureStrings(code, () => {
        const cur = document.getElementById(FIELD_ID);
        if (cur) updateFieldLocale(cur);
      });
    }
    const s = loadedStrings.get(code) || activeStrings || EN_STRINGS;
    const label = field.querySelector(".FieldLabel");
    const desc = field.querySelector(".FieldDescription");
    const input = field.querySelector(".faded-wordmark-input");
    const reset = field.querySelector(".faded-wordmark-reset");
    if (label && label.textContent !== s.label) label.textContent = s.label;
    if (desc && desc.textContent !== s.desc) desc.textContent = s.desc;
    if (input && input.placeholder !== s.placeholder) input.placeholder = s.placeholder;
    if (reset && reset.textContent !== s.reset) reset.textContent = s.reset;
  };

  const syncFieldValue = (field, val) => {
    const input = field.querySelector(".faded-wordmark-input");
    const count = field.querySelector(".faded-wordmark-count");
    const reset = field.querySelector(".faded-wordmark-reset");
    if (input && document.activeElement !== input && input.value !== val) input.value = val;
    if (count) count.textContent = `${val.length}/${MAX_LEN}`;
    if (reset) reset.hidden = val.length === 0;
  };

  const mountInSidebar = (side) => {
    if (!isFadedSidebar(side)) return;
    const anchor = side.querySelector('[data-condition="Header wordmark"]');
    const existing = side.querySelector("#" + FIELD_ID);
    if (!anchor) {
      if (existing) existing.remove();
      return;
    }

    if (existing) {
      updateFieldLocale(existing);
      syncFieldValue(existing, readStored());
      if (anchor.nextElementSibling !== existing) anchor.insertAdjacentElement("afterend", existing);
      return;
    }

    const field = document.createElement("div");
    field.id = FIELD_ID;
    field.className = anchor.className + " faded-wordmark-field";

    const row = document.createElement("div");
    row.className = "faded-wordmark-row";

    const label = document.createElement("label");
    label.className = "FieldLabel";

    const controls = document.createElement("div");
    controls.className = "faded-wordmark-controls";

    const input = document.createElement("input");
    input.type = "text";
    input.id = "faded-wordmark-input";
    input.className = "DialogInput faded-wordmark-input";
    input.maxLength = MAX_LEN;
    input.autocomplete = "off";
    input.spellcheck = false;
    label.htmlFor = input.id;

    const count = document.createElement("span");
    count.className = "faded-wordmark-count";
    count.setAttribute("aria-live", "polite");

    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "DialogButton faded-wordmark-reset";

    const desc = document.createElement("div");
    desc.className = "FieldDescription";

    const current = readStored();
    input.value = current;

    input.addEventListener("input", () => {
      const clean = saveWordmark(input.value);
      if (input.value !== clean) input.value = clean;
      count.textContent = `${clean.length}/${MAX_LEN}`;
      reset.hidden = clean.length === 0;
    });

    reset.addEventListener("click", () => {
      saveWordmark("");
      input.value = "";
      count.textContent = `0/${MAX_LEN}`;
      reset.hidden = true;
      input.focus();
    });

    controls.append(input, count, reset);
    row.append(label, controls);
    field.append(row, desc);

    updateFieldLocale(field);
    syncFieldValue(field, current);
    anchor.insertAdjacentElement("afterend", field);
  };

  // Apply saved wordmark immediately on load
  applyWordmark(readStored());

  if (channel) {
    channel.onmessage = (e) => {
      const val = sanitize(e.data?.value || "");
      applyWordmark(val);
      const existing = document.getElementById(FIELD_ID);
      if (existing) syncFieldValue(existing, val);
    };
  }
  const onStorage = (e) => {
    if (e.key === STORAGE_KEY) {
      const val = readStored();
      applyWordmark(val);
      const existing = document.getElementById(FIELD_ID);
      if (existing) syncFieldValue(existing, val);
    }
  };
  window.addEventListener("storage", onStorage);

  // Watch for Millennium settings sidebar mount & tab switches (event-driven, zero permanent polling)
  let hooked = null, mo = null, raf = 0, clickTimer = 0;
  const bootTimers = [];
  const clearBootTimers = () => {
    while (bootTimers.length) clearTimeout(bootTimers.pop());
  };
  const scheduleMount = (side) => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (side.isConnected) mountInSidebar(side);
    });
  };
  const hook = (side) => {
    hooked = side;
    clearBootTimers();
    if (mo) mo.disconnect();
    mo = new MutationObserver(() => {
      if (!side.isConnected) {
        mo.disconnect(); mo = null; hooked = null;
        return;
      }
      scheduleMount(side);
    });
    mo.observe(side, { childList: true, subtree: true });
    scheduleMount(side);
  };
  const find = () => {
    const side = document.querySelector(".MillenniumDesktopSidebar");
    if (side && side !== hooked) { hook(side); return true; }
    return Boolean(side);
  };
  const onClick = () => {
    if (hooked?.isConnected || clickTimer) return;
    clickTimer = setTimeout(() => { clickTimer = 0; if (!document.hidden) find(); }, 200);
  };
  const onFocusIn = () => { if (!hooked?.isConnected && !document.hidden) find(); };
  const onVis = () => { if (!document.hidden && !hooked?.isConnected) find(); };
  const onVisualSetting = (e) => {
    if (e?.detail?.key === "Language") {
      const existing = document.getElementById(FIELD_ID);
      if (existing) updateFieldLocale(existing);
    }
    if (!document.hidden && !hooked?.isConnected) find();
  };
  document.addEventListener("click", onClick, { capture: true, passive: true });
  document.addEventListener("focusin", onFocusIn, true);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("faded-visual-setting", onVisualSetting);
  if (!find()) {
    for (const ms of [300, 1200, 3000]) {
      bootTimers.push(setTimeout(() => { if (!hooked?.isConnected && !document.hidden) find(); }, ms));
    }
  }
  window.addEventListener("pagehide", () => {
    clearBootTimers();
    if (clickTimer) { clearTimeout(clickTimer); clickTimer = 0; }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    mo?.disconnect(); mo = null;
    channel?.close();
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("focusin", onFocusIn, true);
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("faded-visual-setting", onVisualSetting);
  }, { once: true });
})();
