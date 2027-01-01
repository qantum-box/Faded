import { CONDITION_TO_CODE } from "./l10n/resolve.js";

// Apply visual conditions immediately while Millennium saves preferences.
// Native condition styles remain the startup source; this session-only bridge
// handles the editor not attaching/removing option CSS in already-open windows.
(() => {
  if (window.__fadedLiveSettingsBridge) return;
  const root = document.documentElement;
  let host = window;
  try {
    for (let i = 0; i < 5 && host.opener && host.opener !== host; i++) {
      if (new URL(host.opener.document.baseURI).origin !== "https://steamloopback.host") break;
      host = host.opener;
    }
  } catch { /* Cross-origin pages do not participate in client conditions. */ }
  const SS_KEY = "faded-live-settings-v1";
  const values = host.__fadedLiveSettingValues ||= Object.create(null);
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("faded-visual-settings") : null;
  const keys = ["Friends game banners", "In-game friends card", "Friends on startup", "Friends list wallpaper", "Offline friends", "Friends list layout", "Friends button", "Downloads button", "Add Game button", "Steam News visibility", "Window controls", "Color mode", "Custom accent", "Top menu reveal", "Classic Steam menu", "Language", "Game list text scroll", "Play bar alignment", "Menu animation", "Game banner badges", "Scrollbars", "Game list side", "Notification style", "Notification background"];
  const notifStyleCode = {
    "Glass": "glass",
    "Minimal": "minimal",
    "Accent Bar": "accent",
    "Compact": "compact",
  };
  const propagateToPopups = (fn) => {
    try {
      const list = host.g_PopupManager?.GetPopups?.() || window.g_PopupManager?.GetPopups?.();
      if (!list) return;
      for (const p of list) {
        const doc = p?.m_popup?.document || p?.window?.document;
        const r = doc?.documentElement;
        if (r && r !== root) {
          try { fn(r); } catch {}
        }
      }
    } catch {}
  };
  const btnPlaceProps = {
    "Top and bottom": ["inline-flex", "flex"],
    "Top bar": ["inline-flex", "none"],
    "Bottom bar": ["none", "flex"],
    Off: ["none", "none"],
  };
  const btnVarPrefix = {
    "Friends button": "friends",
    "Downloads button": "downloads",
    "Add Game button": "addgame",
  };
  const valid = (key, value) => key === "Friends game banners" || key === "In-game friends card" || key === "Custom accent" || key === "Friends list wallpaper" || key === "Notification background"
    ? ["On", "Off"].includes(value)
    : key === "Notification style"
      ? ["Glass", "Minimal", "Accent Bar", "Compact"].includes(value)
      : key === "Color mode" ? ["Gradient", "Flat (Minimalist)"].includes(value)
        : key === "Top menu reveal"
          ? ["VHS hover", "Always visible", "Steam classic"].includes(value)
          : key === "Classic Steam menu"
            ? ["Hover on Steam", "Always open"].includes(value)
            : key === "Friends on startup"
              ? ["Hide on startup", "Show (Steam default)"].includes(value)
              : key === "Language"
                ? Object.hasOwn(CONDITION_TO_CODE, value)
                : key === "Game list text scroll"
                  ? ["Off", "On hover"].includes(value)
                  : key === "Play bar alignment"
                    ? ["Left", "Center", "Right"].includes(value)
                    : key === "Menu animation"
                      ? ["Cascade", "Fade", "Morph", "Off"].includes(value)
                      : key === "Game banner badges"
                        ? ["Always visible", "On hover"].includes(value)
                        : key === "Scrollbars"
                          ? ["Show", "Hide"].includes(value)
                  : key === "Game list side"
                    ? ["Left", "Right"].includes(value)
                    : key === "Offline friends"
                      ? ["Faces", "List"].includes(value)
                      : key === "Friends list layout"
                        ? ["As in Steam", "Regular", "Dense"].includes(value)
                        : key === "Window controls"
                        ? ["Show", "Hover only", "Hide"].includes(value)
                        : key === "Steam News visibility"
                          ? ["yes", "no"].includes(value)
                          : Object.hasOwn(btnVarPrefix, key) && Object.hasOwn(btnPlaceProps, value);
  const setProp = (el, name, val) => {
    if (el.style.getPropertyValue(name) !== val) el.style.setProperty(name, val);
  };
  const removeProp = (el, name) => {
    if (el.style.getPropertyValue(name) !== "") el.style.removeProperty(name);
  };
  const canHostEditor = !root.classList.contains("ContextMenuPopup")
    && !root.classList.contains("MillenniumWindow_ContextMenu")
    && !root.matches?.(".ContextMenuPopup, .HoverPopup")
    && !root.classList.contains("HoverPopup")
    && !root.classList.contains("DesktopToastContainer")
    && !document.body?.classList.contains("DesktopToastContainer")
    && !root.classList.contains("friendsui-container")
    && !root.classList.contains("MillenniumWindow_FriendsList")
    && !root.classList.contains("MillenniumWindow_FriendChatWindow")
    && !root.classList.contains("faded-friends-list")
    && !/^notificationtoasts_/i.test(document.title || "");
  const apply = (key, value) => {
    if (!valid(key, value)) return;
    if (key === "Friends game banners") {
      setProp(root, "--faded-fl-game-banners", value === "Off" ? "0" : "1");
      root.classList.toggle("faded-fl-banners-off", value === "Off");
    } else if (key === "In-game friends card") {
      setProp(root, "--faded-fl-ingame-card", value === "Off" ? "0" : "1");
      root.classList.toggle("faded-fl-ingame-off", value === "Off");
    } else if (key === "Color mode") {
      const isFlat = value === "Flat (Minimalist)";
      const nextMode = isFlat ? "flat" : "gradient";
      if (root.dataset.fadedColorMode !== nextMode) root.dataset.fadedColorMode = nextMode;
      root.classList.toggle("faded-color-flat", isFlat);
      root.classList.toggle("faded-color-gradient", !isFlat);
      root.classList.toggle("faded-fade-static", isFlat);
      if (isFlat) {
        setProp(root, "--faded-color-mode", "flat");
        setProp(root, "--gd-fade-static", "1");
        setProp(root, "--gd-accent-lock", "1");
        setProp(root, "--gd-blur", "0px");
        setProp(root, "--faded-community-profile-theme", "0");
      } else {
        removeProp(root, "--faded-color-mode");
        removeProp(root, "--gd-fade-static");
        removeProp(root, "--gd-accent-lock");
        removeProp(root, "--gd-blur");
        removeProp(root, "--faded-community-profile-theme");
      }
    } else if (key === "Custom accent") {
      const isOff = value === "Off";
      const nextCa = isOff ? "off" : "on";
      if (root.dataset.fadedCustomAccent !== nextCa) root.dataset.fadedCustomAccent = nextCa;
      root.classList.toggle("faded-accent-off", isOff);
      root.classList.toggle("faded-accent-on", !isOff);
      setProp(root, "--faded-custom-accent", isOff ? "0" : "1");
    } else if (key === "Top menu reveal") {
      root.classList.toggle("faded-menu-vhs", value === "VHS hover");
      root.classList.toggle("faded-menu-always", value === "Always visible");
      root.classList.toggle("faded-menu-classic", value === "Steam classic");
    } else if (key === "Classic Steam menu") {
      root.classList.toggle("faded-classic-menu-open", value === "Always open");
      root.classList.toggle("faded-classic-menu-hover", value === "Hover on Steam");
    } else if (key === "Friends on startup") {
      setProp(root, "--faded-friends-startup-hide", value === "Hide on startup" ? "1" : "0");
    } else if (key === "Friends list wallpaper") {
      const off = value === "Off";
      const nextWp = off ? "off" : "on";
      if (root.dataset.fadedFlWallpaper !== nextWp) root.dataset.fadedFlWallpaper = nextWp;
      setProp(root, "--faded-fl-wallpaper", off ? "0" : "1");
      root.classList.toggle("faded-fl-wallpaper-off", off);
      root.classList.toggle("faded-fl-wallpaper-on", !off);
    } else if (key === "Language") {
      const code = CONDITION_TO_CODE[value] ?? "";
      if (code) {
        if (root.dataset.fadedLang !== code) root.dataset.fadedLang = code;
        setProp(root, "--faded-lang", code);
        setProp(root, "--gd-lang", code);
      } else {
        delete root.dataset.fadedLang;
        removeProp(root, "--faded-lang");
        removeProp(root, "--gd-lang");
      }
    } else if (key === "Game list text scroll") {
      if (value === "On hover") setProp(root, "--faded-sidebar-marquee", "1");
      else removeProp(root, "--faded-sidebar-marquee");
    } else if (key === "Play bar alignment") {
      root.classList.toggle("faded-playbar-left", value === "Left");
      root.classList.toggle("faded-playbar-center", value === "Center");
      root.classList.toggle("faded-playbar-right", value === "Right");
    } else if (key === "Menu animation") {
      const mode = value.toLowerCase();
      if (root.dataset.fadedMenuAnim !== mode) root.dataset.fadedMenuAnim = mode;
      setProp(root, "--faded-menu-anim", mode);
      root.classList.toggle("faded-menu-anim-cascade", mode === "cascade");
      root.classList.toggle("faded-menu-anim-fade", mode === "fade");
      root.classList.toggle("faded-menu-anim-morph", mode === "morph");
      root.classList.toggle("faded-menu-anim-off", mode === "off");
    } else if (key === "Game banner badges") {
      const hover = value === "On hover";
      const nextBb = hover ? "hover" : "always";
      if (root.dataset.fadedBannerBadges !== nextBb) root.dataset.fadedBannerBadges = nextBb;
      root.classList.toggle("faded-banner-badges-hover", hover);
      root.classList.toggle("faded-banner-badges-always", !hover);
    } else if (key === "Scrollbars") {
      const hide = value === "Hide";
      const nextSb = hide ? "hide" : "show";
      if (root.dataset.fadedScrollbars !== nextSb) root.dataset.fadedScrollbars = nextSb;
      root.classList.toggle("faded-scrollbars-hide", hide);
      root.classList.toggle("faded-scrollbars-show", !hide);
    } else if (key === "Game list side") {
      const left = value === "Left";
      const nextLs = left ? "left" : "right";
      if (root.dataset.fadedListSide !== nextLs) root.dataset.fadedListSide = nextLs;
      root.classList.toggle("faded-list-left", left);
      root.classList.toggle("faded-list-right", !left);
    } else if (key === "Notification style") {
      const code = notifStyleCode[value] || "glass";
      const applyStyle = (r) => {
        if (r.dataset.fadedNotifStyle !== code) r.dataset.fadedNotifStyle = code;
        setProp(r, "--faded-notif-style", code);
        for (const c of ["glass", "minimal", "accent", "compact"]) {
          r.classList.toggle(`faded-notif-style-${c}`, code === c);
        }
      };
      applyStyle(root);
      propagateToPopups(applyStyle);
    } else if (key === "Notification background") {
      const on = value === "On";
      const nextBg = on ? "on" : "off";
      const applyBg = (r) => {
        if (r.dataset.fadedNotifBg !== nextBg) r.dataset.fadedNotifBg = nextBg;
        setProp(r, "--faded-notif-bg", on ? "1" : "0");
        r.classList.toggle("faded-notif-bg-on", on);
        r.classList.toggle("faded-notif-bg-off", !on);
      };
      applyBg(root);
      propagateToPopups(applyBg);
    } else if (key === "Offline friends") {
      const isFaces = value === "Faces";
      const applyOffline = (r) => {
        r.classList.toggle("faded-fl-offline-faces", isFaces);
        r.classList.toggle("faded-fl-offline-list", !isFaces);
        setProp(r, "--faded-fl-offline-mode", isFaces ? "faces" : "list");
      };
      applyOffline(root);
      propagateToPopups(applyOffline);
    } else if (key === "Friends list layout") {
      const applyDensity = (r) => {
        if (value === "Regular") setProp(r, "--faded-fl-density", "normal");
        else if (value === "Dense") setProp(r, "--faded-fl-density", "compact");
        else removeProp(r, "--faded-fl-density");
      };
      applyDensity(root);
      propagateToPopups(applyDensity);
    } else if (key === "Window controls") {
      const code = value === "Hide" ? "hide" : (value === "Hover only" ? "hover" : "show");
      const applyWc = (r) => {
        r.classList.toggle("faded-win-controls-show", code === "show");
        r.classList.toggle("faded-win-controls-hover", code === "hover");
        r.classList.toggle("faded-win-controls-hide", code === "hide");
        setProp(r, "--faded-win-controls", code);
      };
      applyWc(root);
      propagateToPopups(applyWc);
    } else if (key === "Steam News visibility") {
      const show = value === "yes";
      root.classList.toggle("faded-news-show", show);
      root.classList.toggle("faded-news-hide", !show);
      setProp(root, "--faded-news-visible", show ? "1" : "0");
    } else if (Object.hasOwn(btnVarPrefix, key)) {
      const slot = btnVarPrefix[key];
      const [topDisp, bottomDisp] = btnPlaceProps[value];
      setProp(root, `--faded-top-${slot}-display`, topDisp);
      setProp(root, `--faded-bottom-${slot}-display`, bottomDisp);
    }
    window.dispatchEvent(new CustomEvent("faded-visual-setting", {detail: {key, value}}));
  };
  const normalizeTopbarScale = (raw) => {
    const s = String(raw ?? "").trim();
    const n = parseFloat(s);
    if (!Number.isFinite(n)) return "";
    const ratio = (s.endsWith("%") || n > 5) ? (n / 100) : n;
    const clamped = Math.min(1.2, Math.max(0.75, ratio));
    return String(Math.round(clamped * 10000) / 10000);
  };
  const normalizeTopbarGap = (raw) => {
    const n = parseFloat(String(raw ?? "").trim());
    if (!Number.isFinite(n)) return "";
    return Math.round(Math.min(10, Math.max(2, n))) + "px";
  };
  const applyCssVar = (name, val) => {
    if (typeof name !== "string" || !name.startsWith("--faded-setting-")) return;
    const strVal = String(val);
    if (name === "--faded-setting-topbar-btn-size") {
      setProp(root, name, strVal);
      const scaleStr = normalizeTopbarScale(val);
      if (scaleStr) setProp(root, "--faded-setting-topbar-btn-scale", scaleStr);
    } else if (name === "--faded-setting-topbar-btn-scale") {
      const scaleStr = normalizeTopbarScale(val);
      if (scaleStr) setProp(root, name, scaleStr);
    } else if (name === "--faded-setting-topbar-btn-gap") {
      const gapStr = normalizeTopbarGap(val);
      if (gapStr) setProp(root, name, gapStr);
    } else {
      setProp(root, name, strVal);
      if (name.startsWith("--faded-setting-notif-")) {
        propagateToPopups((r) => setProp(r, name, strVal));
      }
    }
    window.dispatchEvent(new CustomEvent("faded-visual-setting", { detail: { key: name, value: val } }));
  };
  const sliders = (host.__fadedLiveSliders ||= Object.create(null));
  const persist = () => {
    try {
      const payload = JSON.stringify({ values, sliders });
      window.sessionStorage?.setItem(SS_KEY, payload);
      if (host !== window) host.sessionStorage?.setItem(SS_KEY, payload);
    } catch {}
  };
  try {
    const raw = window.sessionStorage?.getItem(SS_KEY) || (host !== window ? host.sessionStorage?.getItem(SS_KEY) : null);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved?.values) for (const [k, v] of Object.entries(saved.values)) if (!Object.hasOwn(values, k) && valid(k, v)) values[k] = v;
      if (saved?.sliders) for (const [k, v] of Object.entries(saved.sliders)) if (!Object.hasOwn(sliders, k)) sliders[k] = v;
    }
  } catch {}
  for (const [name, val] of Object.entries(sliders)) applyCssVar(name, val);

  const publish = (key, value) => {
    if (!valid(key, value) || values[key] === value) return;
    values[key] = value; apply(key, value); persist(); channel?.postMessage({key, value});
  };
  const publishSlider = (name, val) => {
    if (!name || sliders[name] === val) return;
    sliders[name] = val; applyCssVar(name, val); persist(); channel?.postMessage({ slider: name, value: val });
  };
  if (channel) channel.onmessage = ({data}) => {
    if (!data) return;
    if (data.slider) { sliders[data.slider] = data.value; applyCssVar(data.slider, data.value); return; }
    if (!valid(data.key, data.value)) return;
    values[data.key] = data.value; apply(data.key, data.value);
  };
  for (const key of keys) if (valid(key, values[key])) apply(key, values[key]);
  if (!valid("Menu animation", values["Menu animation"])) {
    const rawMode = getComputedStyle(root).getPropertyValue("--faded-menu-anim").trim().toLowerCase();
    const initMode = ["cascade", "fade", "morph", "off"].includes(rawMode) ? rawMode : "cascade";
    root.dataset.fadedMenuAnim = initMode;
  }
  if (!valid("Notification style", values["Notification style"])) {
    const rawStyle = getComputedStyle(root).getPropertyValue("--faded-notif-style").trim().toLowerCase()
      || (host !== window ? getComputedStyle(host.document.documentElement).getPropertyValue("--faded-notif-style").trim().toLowerCase() : "");
    const initStyle = ["glass", "minimal", "accent", "compact"].includes(rawStyle) ? rawStyle : "glass";
    const applyStyle = (r) => {
      r.dataset.fadedNotifStyle = initStyle;
      for (const c of ["glass", "minimal", "accent", "compact"]) r.classList.toggle(`faded-notif-style-${c}`, initStyle === c);
    };
    if (rawStyle || window === host) applyStyle(root);
    if (window === host && rawStyle) propagateToPopups(applyStyle);
  }
  if (!valid("Notification background", values["Notification background"])) {
    const rawBg = getComputedStyle(root).getPropertyValue("--faded-notif-bg").trim()
      || (host !== window ? getComputedStyle(host.document.documentElement).getPropertyValue("--faded-notif-bg").trim() : "");
    const hostHasOn = host !== window && host.document.documentElement.classList.contains("faded-notif-bg-on");
    const initBgOn = rawBg ? rawBg === "1" : hostHasOn;
    const applyBg = (r) => {
      r.dataset.fadedNotifBg = initBgOn ? "on" : "off";
      r.classList.toggle("faded-notif-bg-on", initBgOn);
      r.classList.toggle("faded-notif-bg-off", !initBgOn);
    };
    if (rawBg || hostHasOn || window === host) applyBg(root);
    if (window === host && rawBg) propagateToPopups(applyBg);
  }
  if (!valid("Top menu reveal", values["Top menu reveal"])) {
    const cs = getComputedStyle(root);
    const isClassic = cs.getPropertyValue("--faded-menu-classic").trim() === "1";
    const isVhs = cs.getPropertyValue("--faded-menu-vhs").trim() === "1";
    root.classList.toggle("faded-menu-classic", isClassic);
    root.classList.toggle("faded-menu-vhs", !isClassic && isVhs);
    root.classList.toggle("faded-menu-always", !isClassic && !isVhs);
  }
  if (!valid("Classic Steam menu", values["Classic Steam menu"])) {
    const isOpen = getComputedStyle(root).getPropertyValue("--faded-classic-menu-open").trim() === "1";
    root.classList.toggle("faded-classic-menu-open", isOpen);
    root.classList.toggle("faded-classic-menu-hover", !isOpen);
  }
  if (!valid("Offline friends", values["Offline friends"])) {
    const isFaces = getComputedStyle(root).getPropertyValue("--faded-fl-offline-mode").trim() === "faces";
    root.classList.toggle("faded-fl-offline-faces", isFaces);
    root.classList.toggle("faded-fl-offline-list", !isFaces);
  }
  if (!valid("Window controls", values["Window controls"])) {
    const wc = getComputedStyle(root).getPropertyValue("--faded-win-controls").trim().toLowerCase();
    const code = (wc === "hide" || wc === "hover") ? wc : "show";
    root.classList.toggle("faded-win-controls-show", code === "show");
    root.classList.toggle("faded-win-controls-hover", code === "hover");
    root.classList.toggle("faded-win-controls-hide", code === "hide");
  }
  if (!valid("Steam News visibility", values["Steam News visibility"])) {
    const nv = getComputedStyle(root).getPropertyValue("--faded-news-visible").trim();
    const show = nv !== "0";
    root.classList.toggle("faded-news-show", show);
    root.classList.toggle("faded-news-hide", !show);
  }

  const aliases = {"Вкл.": "On", "Выкл.": "Off", "При наведении": "On hover", "Всегда": "Always visible", "Показывать": "Show", "Скрывать": "Hide", "Вверху и внизу": "Top and bottom", "Только вверху": "Top bar", "Только внизу": "Bottom bar", "Градиент (живой)": "Gradient", "Плоский (минимализм)": "Flat (Minimalist)", "По наведению (VHS)": "VHS hover", "Всегда видно": "Always visible", "Классический Steam": "Steam classic", "Только при наведении на Steam": "Hover on Steam", "Всегда открыто": "Always open", "Скрывать при запуске": "Hide on startup", "Показывать (как в Steam)": "Show (Steam default)", "Слева": "Left", "По центру": "Center", "Справа": "Right", "Каскад": "Cascade", "Плавное появление": "Fade", "Морфинг": "Morph", "Açık": "On", "Kapalı": "Off", "Üzerine gelince": "On hover", "Göster": "Show", "Gizle": "Hide", "Üst ve alt": "Top and bottom", "Yalnızca üst çubuk": "Top bar", "Yalnızca alt kısım": "Bottom bar", "Gradient (Canlı)": "Gradient", "Düz renk (Minimalist)": "Flat (Minimalist)", "Üzerine gelince (VHS)": "VHS hover", "Her zaman görünür": "Always visible", "Klasik Steam": "Steam classic", "Yalnızca Steam üzerine gelince": "Hover on Steam", "Her zaman açık": "Always open", "Açılışta gizle": "Hide on startup", "Göster (Steam varsayılanı)": "Show (Steam default)", "Solda": "Left", "Ortada": "Center", "Sağda": "Right", "Kademeli": "Cascade", "Solma": "Fade", "Akışkan": "Morph", "Türkçe": "Türkçe", "English": "English", "Cam (Varsayılan)": "Glass", "Cam": "Glass", "Minimal (Düz)": "Minimal", "Vurgu Şeridi": "Accent Bar", "Kompakt": "Compact", "Стекло": "Glass", "Минимализм": "Minimal", "Акцентная полоса": "Accent Bar", "Компактный": "Compact", "Yüz ızgarası": "Faces", "Liste": "List", "Сетка лиц": "Faces", "Список": "List", "Yalnızca üzerine gelince": "Hover only", "Только при наведении": "Hover only", "Evet": "yes", "Hayır": "no", "Да": "yes", "Нет": "no", "Steam’deki gibi": "As in Steam", "Steam'deki gibi": "As in Steam", "Как в Steam": "As in Steam", "Normal aralık": "Regular", "Обычный": "Regular", "Sıkışık": "Dense"};
  let field = null, observer = null;
  const read = () => {
    if (!field?.isConnected) {observer?.disconnect(); field = null; return;}
    const label = field.querySelector(".DialogDropDown_CurrentDisplay")?.textContent.trim();
    const cond = field.dataset.condition;
    const rev = typeof window.__fadedL10nToEn === "function" ? window.__fadedL10nToEn(label, cond) : label;
    const mapped = rev !== label ? rev : ((cond === "Friends list layout" && label === "Компактный") ? "Dense" : (aliases[label] || label));
    publish(cond, mapped);
  };
  const watch = next => {
    if (!next || !keys.includes(next.dataset.condition)) return;
    const side = next.closest(".MillenniumDesktopSidebar");
    if (side?.querySelector(".MillenniumDesktopSidebar_Title")?.textContent.trim() !== "Faded") return;
    if (next !== field) {
      observer?.disconnect(); field = next;
      observer = new MutationObserver(read);
      observer.observe(field, {subtree: true, childList: true, characterData: true});
    }
    read();
  };
  const onEditor = event => watch(event.target.closest?.("[data-condition]"));
  if (canHostEditor) {
    document.addEventListener("click", onEditor, true);
    document.addEventListener("focusin", onEditor, true);
    for (const node of document.querySelectorAll(".MillenniumDesktopSidebar [data-condition]")) watch(node);
  }
  // Watch Millennium's live slider <style id="millennium-slider-..."> updates so
  // open popup windows (Friends List, Chats) react smoothly in real time too.
  let sliderObserver = null;
  if (canHostEditor && document.head) {
    const syncSliders = () => {
      const present = new Set();
      for (const s of document.head.querySelectorAll('style[id^="millennium-slider-"]')) {
        const m = s.textContent.match(/(--faded-setting-[a-z0-9-]+)\s*:\s*([^;}\s]+)/i);
        if (m) {
          present.add(m[1]);
          publishSlider(m[1], m[2]);
        }
      }
      let removed = false;
      for (const name of ["--faded-setting-topbar-btn-size", "--faded-setting-topbar-btn-gap"]) {
        if (!present.has(name) && Object.hasOwn(sliders, name)) {
          delete sliders[name];
          removeProp(root, name);
          if (name === "--faded-setting-topbar-btn-size") removeProp(root, "--faded-setting-topbar-btn-scale");
          removed = true;
          window.dispatchEvent(new CustomEvent("faded-visual-setting", { detail: { key: name, value: null } }));
        }
      }
      if (removed) persist();
    };
    const isSliderNode = (n) => n && n.nodeName === "STYLE" && typeof n.id === "string" && n.id.startsWith("millennium-slider-");
    const hasSliderMutation = (records) => {
      for (let i = 0; i < records.length; i++) {
        const r = records[i];
        if (r.type === "characterData" && isSliderNode(r.target?.parentNode)) return true;
        if (isSliderNode(r.target)) return true;
        for (let j = 0; j < r.addedNodes.length; j++) if (isSliderNode(r.addedNodes[j])) return true;
        for (let j = 0; j < r.removedNodes.length; j++) if (isSliderNode(r.removedNodes[j])) return true;
      }
      return false;
    };
    sliderObserver = new MutationObserver((records) => {
      if (!hasSliderMutation(records)) return;
      syncSliders();
    });
    sliderObserver.observe(document.head, { childList: true, subtree: true, characterData: true });
    syncSliders();
  }
  const destroy = () => {
    observer?.disconnect(); sliderObserver?.disconnect(); channel?.close();
    if (canHostEditor) {
      document.removeEventListener("click", onEditor, true);
      document.removeEventListener("focusin", onEditor, true);
    }
    window.removeEventListener("pagehide", destroy);
    delete window.__fadedLiveSettingsBridge;
  };
  window.addEventListener("pagehide", destroy);
  window.__fadedLiveSettingsBridge = {destroy};
})();
