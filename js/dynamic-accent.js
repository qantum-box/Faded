// Mirrors the colour sampled from the visible Steam content into Faded's
// unified 3-color palette. In Flat (Minimalist) mode, live sampling stops so
// the entire UI stays strictly locked to the user's 3 chosen colors.
(() => {
  "use strict";
  if (window.__fadedDynamicAccent) return;
  if (/^notificationtoasts_/i.test(document.title || "") || document.body?.classList.contains("DesktopToastContainer")) return;
  window.__fadedDynamicAccent = true;

  const root = document.documentElement;
  const isPopupWin = root.classList.contains("ContextMenuPopup")
    || root.classList.contains("MillenniumWindow_ContextMenu")
    || Boolean(root.matches?.(".ContextMenuPopup, .HoverPopup"))
    || root.classList.contains("HoverPopup");
  const hex = value => /^#[0-9a-f]{6}$/i.test((value || "").trim()) ? value.trim() : "";
  const hex3to6 = value => {
    const v = (value || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) return v;
    const m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
    return m ? "#" + m[1] + m[1] + m[2] + m[2] + m[3] + m[3] : "";
  };
  const rgb = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const byte = value => Math.round(clamp(value, 0, 255)).toString(16).padStart(2, "0");
  const rgbHex = value => "#" + value.map(byte).join("");

  const rgbToHsl = value => {
    let [r, g, b] = value.map(v => v / 255);
    const high = Math.max(r, g, b), low = Math.min(r, g, b), delta = high - low;
    let hue = 0;
    if (delta) {
      hue = high === r ? ((g - b) / delta + (g < b ? 6 : 0))
        : high === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
      hue /= 6;
    }
    const light = (high + low) / 2;
    const saturation = delta ? delta / (1 - Math.abs(2 * light - 1)) : 0;
    return [hue, saturation, light];
  };
  const hslToRgb = (hue, saturation, light) => {
    const chroma = (1 - Math.abs(2 * light - 1)) * saturation;
    const sector = (hue * 6) % 6, x = chroma * (1 - Math.abs(sector % 2 - 1));
    let value = sector < 1 ? [chroma, x, 0] : sector < 2 ? [x, chroma, 0]
      : sector < 3 ? [0, chroma, x] : sector < 4 ? [0, x, chroma]
        : sector < 5 ? [x, 0, chroma] : [chroma, 0, x];
    const match = light - chroma / 2;
    return value.map(v => (v + match) * 255);
  };
  const shift = (colour, hueOffset, lightOffset, saturationOffset = 0) => {
    const [hue, saturation, light] = rgbToHsl(rgb(colour));
    const achromatic = saturation < 0.08;
    const minSat = Math.min(saturation, 0.36);
    const minLight = Math.max(0.18, Math.min(light, 0.34));
    const nextSat = achromatic
      ? clamp(saturation + saturationOffset, 0, 0.08)
      : clamp(saturation + saturationOffset, minSat, 0.90);
    const nextLight = achromatic
      ? clamp(light + lightOffset, 0.14, 0.94)
      : clamp(light + lightOffset, minLight, 0.78);
    return rgbHex(hslToRgb((hue + hueOffset + 1) % 1, nextSat, nextLight));
  };
  const luma = value => {
    const linear = rgb(value).map(component => {
      const channel = component / 255;
      return channel <= .04045 ? channel / 12.92 : Math.pow((channel + .055) / 1.055, 2.4);
    });
    return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
  };

  let last = "", cssFlat = false, lastUserAccent = "", observer = null, headObserver = null, headTimer = 0;
  const setLiveProp = (name, val) => {
    if (root.style.getPropertyValue(name) !== val) root.style.setProperty(name, val);
  };
  const syncUserContrast = () => {
    try {
      const cs = getComputedStyle(root);
      const userAccent = hex3to6(cs.getPropertyValue("--faded-user-accent"));
      if (userAccent && userAccent !== lastUserAccent) {
        lastUserAccent = userAccent;
        const onAcc = luma(userAccent) > 0.38 ? "#0B0B0C" : "#FFFAF5";
        setLiveProp("--faded-user-on-accent", onAcc);
      }
    } catch {}
  };
  const refreshMode = () => {
    try {
      const cs = getComputedStyle(root);
      const inlineCm = root.style.getPropertyValue("--faded-color-mode").trim().replace(/["']/g, "").toLowerCase();
      const cm = inlineCm || cs.getPropertyValue("--faded-color-mode").trim().replace(/["']/g, "").toLowerCase();
      const fs = cs.getPropertyValue("--gd-fade-static").trim() === "1";
      cssFlat = cm === "flat" || fs;
      if (cm === "flat" && !root.classList.contains("faded-color-gradient")) {
        if (!root.classList.contains("faded-color-flat")) root.classList.add("faded-color-flat");
        if (!root.classList.contains("faded-fade-static")) root.classList.add("faded-fade-static");
      } else if (cm !== "flat" && !root.classList.contains("faded-color-flat")) {
        cssFlat = false;
      }
      const ca = cs.getPropertyValue("--faded-custom-accent").trim();
      if (ca === "0" && !root.classList.contains("faded-accent-on")) {
        if (!root.classList.contains("faded-accent-off")) root.classList.add("faded-accent-off");
      } else if (ca === "1" && !root.classList.contains("faded-accent-off")) {
        root.classList.remove("faded-accent-off");
      }
    } catch { cssFlat = false; }
    syncUserContrast();
  };
  const clear = () => {
    if (!last && !root.hasAttribute("data-faded-live-accent")) return;
    last = "";
    try {
      root.removeAttribute("data-faded-live-accent");
      for (const name of [
        "--faded-live-accent", "--faded-live-accent-bright", "--faded-live-light-1",
        "--faded-live-light-2", "--faded-live-light-3", "--faded-live-tint-hue",
        "--faded-live-accent-fill", "--faded-live-accent-fill-hover",
        "--faded-live-play-fill-to", "--faded-live-on-accent",
      ]) root.style.removeProperty(name);
    } finally {
      observer?.takeRecords();
    }
  };
  const apply = (accent, second, suppliedInk, mid) => {
    accent = hex(accent);
    if (!accent) { clear(); return; }
    second = hex(second) || shift(accent, 1 / 12, 0);
    mid = hex(mid);
    const key = `${accent}|${second}|${mid}|${suppliedInk || ""}`;
    if (key === last && root.hasAttribute("data-faded-live-accent") && root.style.getPropertyValue("--faded-live-accent").trim() === accent) return;
    last = key;
    const inkHex = hex(suppliedInk);
    const darkInk = inkHex ? inkHex === "#10131a" : luma(accent) > .36;
    const [hue, sat, lit] = rgbToHsl(rgb(accent));
    const bright = sat < 0.08
      ? rgbHex(hslToRgb(hue, sat, clamp(Math.max(lit + .12, .68), .68, .96)))
      : shift(accent, 0, .12);
    const fill = darkInk ? shift(accent, 0, -.02) : shift(accent, 0, -.16);
    const fillHover = darkInk ? shift(accent, 0, .06) : shift(accent, 0, -.09);
    const light2 = mid || second;
    const light3 = mid ? second : shift(second, 1 / 12, -.03);
    try {
      if (!root.hasAttribute("data-faded-live-accent")) root.setAttribute("data-faded-live-accent", "");
      setLiveProp("--faded-live-accent", accent);
      setLiveProp("--faded-live-accent-bright", bright);
      setLiveProp("--faded-live-light-1", accent);
      setLiveProp("--faded-live-light-2", light2);
      setLiveProp("--faded-live-light-3", light3);
      setLiveProp("--faded-live-tint-hue", `${Math.round(hue * 360 - 40)}deg`);
      setLiveProp("--faded-live-accent-fill", fill);
      setLiveProp("--faded-live-accent-fill-hover", fillHover);
      setLiveProp("--faded-live-play-fill-to", second);
      setLiveProp("--faded-live-on-accent", darkInk ? "#10131a" : "#fffaf5");
    } finally {
      observer?.takeRecords();
    }
  };

  const inlinePick = () => {
    const accent = hex(root.style.getPropertyValue("--gd-accent"));
    return accent ? [accent, root.style.getPropertyValue("--gd-accent-2"), root.style.getPropertyValue("--gd-accent-ink"), root.style.getPropertyValue("--gd-accent-mid")] : null;
  };
  const storedPick = () => {
    try {
      const accent = hex(localStorage.getItem("gd-accent"));
      return accent ? [accent, localStorage.getItem("gd-accent-2"), localStorage.getItem("gd-accent-ink"), localStorage.getItem("gd-accent-mid")] : null;
    } catch { return null; }
  };
  const isFlat = () =>
    root.classList.contains("faded-color-flat") ||
    root.classList.contains("faded-fade-static") ||
    root.style.getPropertyValue("--gd-fade-static").trim() === "1" ||
    root.style.getPropertyValue("--faded-color-mode").trim() === "flat" ||
    cssFlat;

  const sync = () => {
    syncUserContrast();
    if (isFlat() || root.hasAttribute("data-faded-listing-pending")) { clear(); return; }
    const pick = inlinePick() || storedPick();
    if (pick) apply(...pick); else clear();
  };

  let syncRaf = 0;
  window.__fadedSyncDynamicAccent = () => {
    if (syncRaf) { cancelAnimationFrame(syncRaf); syncRaf = 0; }
    sync();
    observer?.takeRecords();
  };
  const scheduleSync = () => {
    if (syncRaf) return;
    syncRaf = requestAnimationFrame(() => {
      syncRaf = 0;
      sync();
    });
  };
  observer = new MutationObserver(records => {
    if (records.some(record => record.attributeName === "style")) scheduleSync();
  });
  observer.observe(root, { attributes: true, attributeFilter: ["style"] });

  if (!isPopupWin && document.head) {
    const isStyleMutation = (r) => {
      if (r.type === "characterData") return r.target?.parentNode?.nodeName === "STYLE";
      if (r.target?.nodeName === "STYLE") return true;
      for (let i = 0; i < r.addedNodes.length; i++) {
        const n = r.addedNodes[i].nodeName;
        if (n === "STYLE" || n === "LINK") return true;
      }
      for (let i = 0; i < r.removedNodes.length; i++) {
        const n = r.removedNodes[i].nodeName;
        if (n === "STYLE" || n === "LINK") return true;
      }
      return false;
    };
    headObserver = new MutationObserver(records => {
      if (!records.some(isStyleMutation)) return;
      if (headTimer) return;
      headTimer = setTimeout(() => {
        headTimer = 0;
        refreshMode();
        scheduleSync();
      }, 60);
    });
    headObserver.observe(document.head, { childList: true, subtree: true, characterData: true });
  }

  const onStorage = event => {
    if (!event.key || event.key.startsWith("gd-accent")) scheduleSync();
  };
  const onVisualSetting = () => { refreshMode(); scheduleSync(); };
  const onVisibility = () => { if (!document.hidden) { refreshMode(); scheduleSync(); } };
  addEventListener("storage", onStorage);
  addEventListener("faded-visual-setting", onVisualSetting);
  document.addEventListener("visibilitychange", onVisibility, { passive: true });

  const isSsrDoc = () => Boolean(
    document.getElementById("CommunityTemplate") ||
    document.getElementById("StoreTemplate") ||
    document.getElementById("valve-ssr-data") ||
    document.querySelector("script#_R_")
  );
  const isReactDocHydrated = () => {
    if (!isSsrDoc()) return true;
    return Object.keys(root).some(k => k.startsWith("__reactFiber$") || k.startsWith("__reactProps$"))
      || Object.keys(document).some(k => k.startsWith("__reactContainer$"));
  };
  const startDynamicAccent = () => {
    refreshMode();
    sync();
  };
  let hydrateTimer = 0;
  if (isReactDocHydrated()) {
    startDynamicAccent();
  } else {
    const deadline = Date.now() + 1800;
    const waitHydrate = () => {
      hydrateTimer = 0;
      if (isReactDocHydrated() || Date.now() >= deadline) hydrateTimer = setTimeout(() => { hydrateTimer = 0; startDynamicAccent(); }, 16);
      else hydrateTimer = setTimeout(waitHydrate, 40);
    };
    hydrateTimer = setTimeout(waitHydrate, 40);
  }
  const onFocus = () => { if (!document.hidden) { refreshMode(); scheduleSync(); } };
  if (!isPopupWin) addEventListener("focus", onFocus, { passive: true });
  addEventListener("pagehide", () => {
    removeEventListener("storage", onStorage);
    removeEventListener("faded-visual-setting", onVisualSetting);
    document.removeEventListener("visibilitychange", onVisibility);
    if (!isPopupWin) removeEventListener("focus", onFocus);
    if (hydrateTimer) { clearTimeout(hydrateTimer); hydrateTimer = 0; }
    if (syncRaf) { cancelAnimationFrame(syncRaf); syncRaf = 0; }
    if (headTimer) { clearTimeout(headTimer); headTimer = 0; }
    observer?.disconnect();
    headObserver?.disconnect();
  }, { once: true });
})();
