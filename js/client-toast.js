import "./live-settings.js";
// client-toast.js — Renders the user's cached Steam Mini-Profile background
// (WebM/MP4 video or static/GIF image) behind Faded desktop notifications
// (.DesktopToastContainer) at 0ms with zero RAM/video-decoder leaks.

(() => {
  "use strict";
  if (window.__fadedClientToastInit) return;
  window.__fadedClientToastInit = true;

  const LS_KEY = "faded_miniprofile_bg";
  const CDN_BASE = "https://shared.fastly.steamstatic.com/community_assets/images/";
  const VIDEO_START_DELAY_MS = 320;

  const root = document.documentElement;
  const reducedQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  const resolveUrl = (raw) => {
    if (!raw || typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return CDN_BASE + trimmed.replace(/^\/+/, "");
  };

  const hasMedia = (m) => !!(m && (m.webm || m.mp4 || m.image));

  const syncAccent = () => {
    let accent = "";
    try {
      const opRoot = window.opener?.document?.documentElement;
      if (opRoot) {
        const cs = window.opener.getComputedStyle(opRoot);
        accent = cs.getPropertyValue("--gd-accent").trim() || cs.getPropertyValue("--faded-accent").trim();
      }
    } catch {}
    if (!accent) {
      try { accent = localStorage.getItem("gd-accent") || window.opener?.localStorage?.getItem("gd-accent") || ""; } catch {}
    }
    if (accent && root.style.getPropertyValue("--gd-accent") !== accent) root.style.setProperty("--gd-accent", accent);
  };

  const readInitialNotifState = () => {
    let styleCode = (root.dataset.fadedNotifStyle || "").trim().toLowerCase();
    let bgState = (root.dataset.fadedNotifBg || "").trim().toLowerCase();
    try {
      const opRoot = window.opener?.document?.documentElement;
      if (opRoot) {
        if (!styleCode) {
          styleCode = (opRoot.dataset.fadedNotifStyle || window.opener.getComputedStyle(opRoot).getPropertyValue("--faded-notif-style") || "").trim().toLowerCase();
        }
        if (!bgState) {
          const opBg = (opRoot.dataset.fadedNotifBg || "").trim().toLowerCase();
          if (opBg === "on" || opBg === "off") bgState = opBg;
          else if (window.opener.getComputedStyle(opRoot).getPropertyValue("--faded-notif-bg").trim() === "1") bgState = "on";
        }
        for (const v of ["--faded-setting-notif-bg-x", "--faded-setting-notif-bg-y", "--faded-setting-notif-bg-opacity"]) {
          if (!root.style.getPropertyValue(v)) {
            const opVal = opRoot.style.getPropertyValue(v).trim() || window.opener.getComputedStyle(opRoot).getPropertyValue(v).trim();
            if (opVal) root.style.setProperty(v, opVal);
          }
        }
      }
    } catch {}
    if (!["glass", "minimal", "accent", "compact"].includes(styleCode)) {
      try {
        const selfVar = getComputedStyle(root).getPropertyValue("--faded-notif-style").trim().toLowerCase();
        styleCode = ["glass", "minimal", "accent", "compact"].includes(selfVar) ? selfVar : "glass";
      } catch { styleCode = "glass"; }
    }
    if (bgState !== "on" && bgState !== "off") {
      try {
        bgState = getComputedStyle(root).getPropertyValue("--faded-notif-bg").trim() === "1" ? "on" : "off";
      } catch { bgState = "off"; }
    }
    if (root.dataset.fadedNotifStyle !== styleCode) root.dataset.fadedNotifStyle = styleCode;
    for (const c of ["glass", "minimal", "accent", "compact"]) root.classList.toggle(`faded-notif-style-${c}`, styleCode === c);
    if (root.dataset.fadedNotifBg !== bgState) root.dataset.fadedNotifBg = bgState;
    root.classList.toggle("faded-notif-bg-on", bgState === "on");
    root.classList.toggle("faded-notif-bg-off", bgState !== "on");
  };

  const isBgEnabled = () => {
    if (root.dataset.fadedNotifBg === "on" || root.classList.contains("faded-notif-bg-on")) return true;
    if (root.dataset.fadedNotifBg === "off" || root.classList.contains("faded-notif-bg-off")) return false;
    try { return getComputedStyle(root).getPropertyValue("--faded-notif-bg").trim() === "1"; } catch { return false; }
  };

  const isStillMode = () => {
    if (reducedQuery && reducedQuery.matches) return true;
    try {
      const motion = getComputedStyle(root).getPropertyValue("--faded-motion").trim();
      if (motion === "0") return true;
      const opRoot = window.opener?.document?.documentElement;
      if (opRoot) {
        const opMotion = window.opener.getComputedStyle(opRoot).getPropertyValue("--faded-motion").trim();
        if (opMotion === "0") return true;
      }
    } catch {}
    return false;
  };

  const readMediaSync = () => {
    // 0. Unified mini-profile cache helper (0ms, shared across client windows)
    try {
      const sharedGet = window.opener?.__fadedGetMiniProfileMedia || window.__fadedGetMiniProfileMedia;
      if (typeof sharedGet === "function") {
        const m = sharedGet();
        if (hasMedia(m)) return m;
      }
    } catch {}

    // 1. SharedJSContext / opener in-memory cache (0ms)
    try {
      const mem = window.opener?.__fadedMiniProfile || window.__fadedMiniProfile;
      if (hasMedia(mem)) {
        return { webm: resolveUrl(mem.webm), mp4: resolveUrl(mem.mp4), image: resolveUrl(mem.image) };
      }
    } catch {}

    // 2. localStorage cache (0ms)
    for (const st of [window.opener?.localStorage, window.localStorage]) {
      try {
        const raw = st?.getItem(LS_KEY);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (hasMedia(parsed)) {
          const entry = { webm: resolveUrl(parsed.webm), mp4: resolveUrl(parsed.mp4), image: resolveUrl(parsed.image) };
          try { window.__fadedMiniProfile = entry; } catch {}
          return entry;
        }
      } catch {}
    }

    // 3. Direct synchronous read from Steam FriendStore (0ms fallback)
    try {
      const eq = window.opener?.g_FriendsUIApp?.FriendStore?.self?.m_equippedProfileItems;
      const mp = eq?.mini_profile_background;
      const mpHas = mp && (mp.movie_webm || mp.movie_webm_small || mp.movie_mp4 || mp.movie_mp4_small || mp.image_large || mp.image_small);
      const bg = mpHas ? mp : eq?.profile_background;
      if (bg) {
        const entry = {
          webm: resolveUrl(bg.movie_webm || bg.movie_webm_small),
          mp4: resolveUrl(bg.movie_mp4 || bg.movie_mp4_small),
          image: resolveUrl(bg.image_large || bg.image_small)
        };
        if (hasMedia(entry)) return entry;
      }
    } catch {}

    return null;
  };

  let hostEl = null;
  let bgEl = null;
  let scrimEl = null;
  let imgEl = null;
  let videoEl = null;
  let playTimer = 0;
  let observer = null;
  let tornDown = false;

  const markWatermarks = (host) => {
    try {
      const wmWrappers = host.querySelectorAll(".DesktopToastBackground");
      for (const el of wmWrappers) el.setAttribute("data-faded-toast-watermark", "1");
      const svgs = host.querySelectorAll("svg");
      for (const svg of svgs) {
        if (svg.hasAttribute("data-faded-toast-watermark")) continue;
        if (svg.closest(".DesktopToastBackground")) {
          svg.setAttribute("data-faded-toast-watermark", "1");
          continue;
        }
        const w = parseFloat(svg.getAttribute("width")) || 0;
        const h = parseFloat(svg.getAttribute("height")) || 0;
        if (w >= 60 && h >= 60) svg.setAttribute("data-faded-toast-watermark", "1");
      }
    } catch {}
  };

  const releaseMedia = () => {
    if (playTimer) {
      clearTimeout(playTimer);
      playTimer = 0;
    }
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.querySelectorAll("source").forEach((s) => s.remove());
        videoEl.removeAttribute("src");
        videoEl.load();
      } catch {}
      videoEl.remove();
      videoEl = null;
    }
    if (imgEl) {
      try { imgEl.src = ""; } catch {}
      imgEl.remove();
      imgEl = null;
    }
    if (bgEl) { bgEl.remove(); bgEl = null; }
    if (scrimEl) { scrimEl.remove(); scrimEl = null; }
    hostEl = null;
  };

  const onVisibility = () => {
    if (!videoEl) return;
    if (document.hidden || isStillMode()) {
      if (playTimer) { clearTimeout(playTimer); playTimer = 0; }
      try { videoEl.pause(); } catch {}
      videoEl.classList.add("is-paused");
    } else {
      videoEl.classList.remove("is-paused");
      const p = videoEl.play();
      if (p?.catch) p.catch(() => {});
    }
  };

  const findHost = () => {
    const popup = document.querySelector(".DesktopToastPopup");
    if (popup) return popup;
    const direct = document.querySelector("#popup_target > div");
    if (
      direct &&
      !direct.classList.contains("faded-toast-mp-bg") &&
      !direct.classList.contains("faded-toast-mp-scrim") &&
      !direct.classList.contains("DesktopToastBackground")
    ) {
      return direct;
    }
    return null;
  };

  const mount = () => {
    if (tornDown) return;
    syncAccent();
    readInitialNotifState();
    const still = isStillMode();
    root.classList.toggle("faded-toast-still", still);

    if (!isBgEnabled()) {
      releaseMedia();
      root.classList.remove("faded-toast-has-mp");
      return;
    }

    const host = findHost();
    if (!host) return;
    if (host === hostEl && bgEl && bgEl.isConnected) return;

    releaseMedia();
    hostEl = host;

    const media = readMediaSync();
    if (!media) {
      root.classList.remove("faded-toast-has-mp");
      return;
    }

    root.classList.add("faded-toast-has-mp");
    markWatermarks(host);

    bgEl = document.createElement("div");
    bgEl.className = "faded-toast-mp-bg";
    bgEl.setAttribute("aria-hidden", "true");

    if (media.image) {
      imgEl = document.createElement("img");
      imgEl.className = "faded-toast-mp-img";
      imgEl.alt = "";
      imgEl.decoding = "async";
      imgEl.src = media.image;
      bgEl.appendChild(imgEl);
    }

    if (!still && (media.webm || media.mp4)) {
      videoEl = document.createElement("video");
      videoEl.className = "faded-toast-mp-video";
      videoEl.muted = true;
      videoEl.loop = true;
      videoEl.autoplay = false;
      videoEl.preload = "metadata";
      videoEl.playsInline = true;
      videoEl.disablePictureInPicture = true;
      if (media.webm) {
        const s = document.createElement("source");
        s.src = media.webm;
        s.type = "video/webm";
        videoEl.appendChild(s);
      }
      if (media.mp4) {
        const s = document.createElement("source");
        s.src = media.mp4;
        s.type = "video/mp4";
        videoEl.appendChild(s);
      }
      const markReady = () => videoEl && videoEl.classList.add("is-ready");
      videoEl.addEventListener("loadeddata", markReady, { once: true });
      videoEl.addEventListener("playing", markReady, { once: true });
      videoEl.addEventListener("error", () => {
        if (!videoEl) return;
        try {
          videoEl.pause();
          videoEl.querySelectorAll("source").forEach((s) => s.remove());
          videoEl.removeAttribute("src");
          videoEl.load();
        } catch {}
        videoEl.remove();
        videoEl = null;
      }, { once: true });
      bgEl.appendChild(videoEl);
      if (!document.hidden) {
        playTimer = setTimeout(() => {
          playTimer = 0;
          if (!tornDown && !document.hidden && videoEl && !isStillMode()) {
            const p = videoEl.play();
            if (p?.catch) p.catch(() => {});
          }
        }, VIDEO_START_DELAY_MS);
      }
    }

    scrimEl = document.createElement("div");
    scrimEl.className = "faded-toast-mp-scrim";
    scrimEl.setAttribute("aria-hidden", "true");

    host.prepend(scrimEl);
    host.prepend(bgEl);
  };

  const watchPopupTarget = () => {
    const target = document.getElementById("popup_target") || document.body;
    if (!target || observer) return;
    observer = new MutationObserver(() => {
      if (hostEl && hostEl.isConnected && bgEl && bgEl.isConnected) return;
      if (hostEl && !hostEl.isConnected) releaseMedia();
      mount();
    });
    observer.observe(target, { childList: true });
  };

  const onSetting = (ev) => {
    const key = ev?.detail?.key;
    if (key === "Notification background" || key === "Notification style") {
      hostEl = null;
      mount();
    }
  };

  const teardown = () => {
    if (tornDown) return;
    tornDown = true;
    if (observer) { observer.disconnect(); observer = null; }
    window.removeEventListener("faded-visual-setting", onSetting);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", teardown);
    window.removeEventListener("beforeunload", teardown);
    releaseMedia();
  };

  window.addEventListener("faded-visual-setting", onSetting);
  document.addEventListener("visibilitychange", onVisibility, { passive: true });
  window.addEventListener("pagehide", teardown, { once: true });
  window.addEventListener("beforeunload", teardown, { once: true });

  if (document.body) {
    mount();
    watchPopupTarget();
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      mount();
      watchPopupTarget();
    }, { once: true });
  }
})();
