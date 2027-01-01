// notif-preview.js — Lightweight, idempotent live preview notification card
// inside the Millennium Desktop Sidebar "Notifications" tab.
// Zero document.body MutationObserver, zero extra network requests (reuses
// the Friends List Mini-Profile cache), and clean teardown on tab leave/close.
import { resolveLangCode, loadUiPack } from "./l10n/resolve.js";

(() => {
  "use strict";
  if (window.__fadedNotifPreviewInit) return;
  window.__fadedNotifPreviewInit = true;

  const LS_KEY = "faded_miniprofile_bg";
  const CDN_BASE = "https://shared.fastly.steamstatic.com/community_assets/images/";
  const WRAP_ID = "faded-notif-preview-wrap";
  const STYLE_CODES = {
    "Glass": "glass",
    "Minimal": "minimal",
    "Accent Bar": "accent",
    "Compact": "compact",
  };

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

  const readMediaSync = () => {
    try {
      const sharedGet = window.opener?.__fadedGetMiniProfileMedia || window.__fadedGetMiniProfileMedia;
      if (typeof sharedGet === "function") {
        const m = sharedGet();
        if (hasMedia(m)) return m;
      }
    } catch {}
    try {
      const mem = window.__fadedMiniProfile || window.opener?.__fadedMiniProfile;
      if (hasMedia(mem)) {
        return { webm: resolveUrl(mem.webm), mp4: resolveUrl(mem.mp4), image: resolveUrl(mem.image) };
      }
    } catch {}
    for (const st of [window.localStorage, window.opener?.localStorage]) {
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
    try {
      const eq = (window.g_FriendsUIApp || window.opener?.g_FriendsUIApp)?.FriendStore?.self?.m_equippedProfileItems;
      const mp = eq?.mini_profile_background;
      const mpHas = mp && (mp.movie_webm || mp.movie_webm_small || mp.movie_mp4 || mp.movie_mp4_small || mp.image_large || mp.image_small);
      const bg = mpHas ? mp : eq?.profile_background;
      if (bg) {
        const entry = {
          webm: resolveUrl(bg.movie_webm || bg.movie_webm_small),
          mp4: resolveUrl(bg.movie_mp4 || bg.movie_mp4_small),
          image: resolveUrl(bg.image_large || bg.image_small),
        };
        if (hasMedia(entry)) return entry;
      }
    } catch {}
    return null;
  };

  const readAvatarInfo = () => {
    try {
      const self = (window.g_FriendsUIApp || window.opener?.g_FriendsUIApp)?.FriendStore?.self;
      const persona = self?.persona;
      const url = persona?.avatar_url_medium || persona?.avatar_url_full || persona?.avatar_url || "";
      const name = persona?.m_strPlayerName || self?.display_name || "Steam";
      return { url: typeof url === "string" ? url : "", initial: (String(name).trim()[0] || "F").toUpperCase() };
    } catch {
      return { url: "", initial: "F" };
    }
  };

  const EN_COPY = {
    label: "Live Preview",
    title: "New message",
    sub: "Friend is now in-game · 12 min",
  };
  const loadedCopies = new Map([["en", EN_COPY]]);
  let pendingCopyLang = "";

  const getCopy = () => {
    const code = resolveLangCode(root);
    if (loadedCopies.has(code)) return loadedCopies.get(code);
    if (pendingCopyLang !== code) {
      pendingCopyLang = code;
      loadUiPack(code).then((pack) => {
        if (pendingCopyLang === code) pendingCopyLang = "";
        if (!pack?.notifPreview) return;
        loadedCopies.set(code, pack.notifPreview);
        if (resolveLangCode(root) === code && hookedEditor?.isConnected) {
          syncPreview(hookedEditor);
        }
      }).catch(() => {
        if (pendingCopyLang === code) pendingCopyLang = "";
      });
    }
    return EN_COPY;
  };

  let cachedStill = null;
  const refreshStill = () => {
    if (reducedQuery && reducedQuery.matches) { cachedStill = true; return; }
    try {
      const m = root.style.getPropertyValue("--faded-motion").trim() || getComputedStyle(root).getPropertyValue("--faded-motion").trim();
      cachedStill = m === "0";
    } catch {
      cachedStill = false;
    }
  };
  const isStillMode = () => {
    if (cachedStill === null) refreshStill();
    return cachedStill;
  };
  try { reducedQuery?.addEventListener?.("change", refreshStill); } catch {}

  const readNotifStyle = () => {
    const ds = (root.dataset.fadedNotifStyle || "").trim().toLowerCase();
    if (ds === "glass" || ds === "minimal" || ds === "accent" || ds === "compact") return ds;
    for (const c of ["minimal", "accent", "compact", "glass"]) {
      if (root.classList.contains(`faded-notif-style-${c}`)) return c;
    }
    try {
      const cssVar = getComputedStyle(root).getPropertyValue("--faded-notif-style").trim().toLowerCase();
      if (cssVar === "minimal" || cssVar === "accent" || cssVar === "compact" || cssVar === "glass") return cssVar;
    } catch {}
    return "glass";
  };

  const readNotifBg = () => {
    const ds = (root.dataset.fadedNotifBg || "").trim().toLowerCase();
    if (ds === "on" || ds === "off") return ds;
    if (root.classList.contains("faded-notif-bg-on")) return "on";
    if (root.classList.contains("faded-notif-bg-off")) return "off";
    try {
      return getComputedStyle(root).getPropertyValue("--faded-notif-bg").trim() === "1" ? "on" : "off";
    } catch {
      return "off";
    }
  };

  let activeWrap = null;
  let activeCard = null;
  let activeVideo = null;
  let activeMediaKey = "";
  let hookedSide = null;
  let hookedEditor = null;
  let editorObserver = null;
  let clickTimer = 0;

  const releaseVideo = () => {
    if (!activeVideo) return;
    try {
      activeVideo.pause();
      activeVideo.querySelectorAll("source").forEach((s) => s.remove());
      activeVideo.removeAttribute("src");
      activeVideo.load();
    } catch {}
    activeVideo.remove();
    activeVideo = null;
  };

  const teardownPreview = () => {
    releaseVideo();
    if (activeWrap) {
      activeWrap.remove();
      activeWrap = null;
    }
    activeCard = null;
    activeMediaKey = "";
  };

  const syncPreview = (editor) => {
    const anchor = editor.querySelector('[data-condition="Notification style"]');
    if (!anchor) {
      teardownPreview();
      return;
    }

    let wrap = editor.querySelector(`#${WRAP_ID}`);
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = WRAP_ID;
      wrap.className = "faded-notif-preview-wrap";

      const label = document.createElement("div");
      label.className = "faded-notif-preview-label";

      const card = document.createElement("div");
      card.className = "faded-notif-preview-card";

      const bg = document.createElement("div");
      bg.className = "faded-notif-preview-bg";
      bg.setAttribute("aria-hidden", "true");

      const scrim = document.createElement("div");
      scrim.className = "faded-notif-preview-scrim";
      scrim.setAttribute("aria-hidden", "true");

      const content = document.createElement("div");
      content.className = "faded-notif-preview-content";

      const avatar = document.createElement("div");
      avatar.className = "faded-notif-preview-avatar";
      const av = readAvatarInfo();
      if (av.url) {
        const avImg = document.createElement("img");
        avImg.src = av.url;
        avImg.alt = "";
        avImg.decoding = "async";
        avImg.addEventListener("error", () => {
          avImg.remove();
          avatar.textContent = av.initial;
        }, { once: true });
        avatar.appendChild(avImg);
      } else {
        avatar.textContent = av.initial;
      }

      const textWrap = document.createElement("div");
      textWrap.className = "faded-notif-preview-text";

      const title = document.createElement("div");
      title.className = "faded-notif-preview-title";

      const sub = document.createElement("div");
      sub.className = "faded-notif-preview-sub";

      textWrap.appendChild(title);
      textWrap.appendChild(sub);
      content.appendChild(avatar);
      content.appendChild(textWrap);
      card.appendChild(bg);
      card.appendChild(scrim);
      card.appendChild(content);
      wrap.appendChild(label);
      wrap.appendChild(card);

      activeWrap = wrap;
      activeCard = card;
      activeMediaKey = "";
    }

    if (wrap.nextElementSibling !== anchor) {
      anchor.parentNode?.insertBefore(wrap, anchor);
    }

    const copy = getCopy();
    const labelEl = wrap.querySelector(".faded-notif-preview-label");
    const titleEl = wrap.querySelector(".faded-notif-preview-title");
    const subEl = wrap.querySelector(".faded-notif-preview-sub");
    if (labelEl && labelEl.textContent !== copy.label) labelEl.textContent = copy.label;
    if (titleEl && titleEl.textContent !== copy.title) titleEl.textContent = copy.title;
    if (subEl && subEl.textContent !== copy.sub) subEl.textContent = copy.sub;

    const card = wrap.querySelector(".faded-notif-preview-card");
    activeWrap = wrap;
    activeCard = card;
    const styleCode = readNotifStyle();
    const bgState = readNotifBg();
    if (card.dataset.style !== styleCode) card.dataset.style = styleCode;
    if (card.dataset.bg !== bgState) card.dataset.bg = bgState;

    const bgEl = card.querySelector(".faded-notif-preview-bg");
    if (bgState === "off") {
      releaseVideo();
      bgEl.querySelectorAll(".faded-notif-preview-media").forEach((n) => n.remove());
      if (bgEl.style.backgroundImage) bgEl.style.backgroundImage = "";
      activeMediaKey = "";
      return;
    }

    const media = readMediaSync();
    const still = isStillMode();
    const key = media ? `${media.image}|${media.webm}|${media.mp4}|${still ? "still" : "live"}` : "none";
    if (key === activeMediaKey) {
      if (activeVideo) {
        if (still || document.hidden) { try { activeVideo.pause(); } catch {} }
        else { const p = activeVideo.play(); if (p?.catch) p.catch(() => {}); }
      }
      return;
    }

    releaseVideo();
    bgEl.querySelectorAll(".faded-notif-preview-media").forEach((n) => n.remove());
    activeMediaKey = key;

    if (!media) {
      bgEl.style.backgroundImage = "linear-gradient(125deg, color-mix(in oklab, var(--faded-accent) 42%, var(--faded-bg-raised)) 0%, var(--faded-bg-base) 100%)";
      return;
    }

    bgEl.style.backgroundImage = "";
    if (media.image) {
      const img = document.createElement("img");
      img.className = "faded-notif-preview-media";
      img.alt = "";
      img.decoding = "async";
      img.src = media.image;
      bgEl.appendChild(img);
    }

    if (!still && (media.webm || media.mp4)) {
      const v = document.createElement("video");
      v.className = "faded-notif-preview-media";
      v.muted = true;
      v.loop = true;
      v.autoplay = !document.hidden;
      v.preload = "metadata";
      v.playsInline = true;
      v.disablePictureInPicture = true;
      if (media.webm) {
        const s = document.createElement("source");
        s.src = media.webm;
        s.type = "video/webm";
        v.appendChild(s);
      }
      if (media.mp4) {
        const s = document.createElement("source");
        s.src = media.mp4;
        s.type = "video/mp4";
        v.appendChild(s);
      }
      v.addEventListener("error", () => {
        if (activeVideo === v) releaseVideo();
      }, { once: true });
      bgEl.appendChild(v);
      activeVideo = v;
      if (!document.hidden) {
        const p = v.play();
        if (p?.catch) p.catch(() => {});
      }
    }
  };

  const disconnectEditor = () => {
    if (editorObserver) {
      editorObserver.disconnect();
      editorObserver = null;
    }
    teardownPreview();
    hookedEditor = null;
    hookedSide = null;
  };

  const bindSidebar = () => {
    const side = document.querySelector(".MillenniumDesktopSidebar");
    if (!side) {
      if (hookedSide || activeWrap) disconnectEditor();
      return;
    }
    const editor = side.querySelector(".MillenniumDesktopSidebar_EditorContent");
    if (!editor) {
      teardownPreview();
      return;
    }
    if (editor !== hookedEditor) {
      if (editorObserver) editorObserver.disconnect();
      hookedSide = side;
      hookedEditor = editor;
      editorObserver = new MutationObserver(() => {
        if (!editor.isConnected) {
          disconnectEditor();
          return;
        }
        syncPreview(editor);
      });
      editorObserver.observe(editor, { childList: true });
    }
    syncPreview(editor);
  };

  const onVisualSetting = (ev) => {
    refreshStill();
    const key = ev?.detail?.key;
    if (key === "Notification style" && activeCard) {
      const next = STYLE_CODES[ev.detail.value] || readNotifStyle();
      if (activeCard.dataset.style !== next) activeCard.dataset.style = next;
      return;
    }
    if (key === "Notification background" && hookedEditor?.isConnected) {
      syncPreview(hookedEditor);
      return;
    }
    if (key === "Language" && hookedEditor?.isConnected) {
      syncPreview(hookedEditor);
      return;
    }
    if (typeof key === "string" && key.startsWith("--faded-setting-notif-")) {
      return;
    }
    if (!hookedEditor?.isConnected) bindSidebar();
  };

  const onClick = () => {
    if (clickTimer) return;
    clickTimer = setTimeout(() => {
      clickTimer = 0;
      if (!document.hidden) bindSidebar();
    }, 150);
  };

  const onVisibility = () => {
    if (document.hidden) {
      if (activeVideo) { try { activeVideo.pause(); } catch {} }
    } else {
      bindSidebar();
      if (activeVideo && !isStillMode()) {
        const p = activeVideo.play();
        if (p?.catch) p.catch(() => {});
      }
    }
  };

  window.addEventListener("faded-visual-setting", onVisualSetting);
  document.addEventListener("click", onClick, { capture: true, passive: true });
  document.addEventListener("visibilitychange", onVisibility, { passive: true });

  const bootTimers = [300, 1200, 3000].map((ms) =>
    setTimeout(() => {
      if (!document.hidden) bindSidebar();
    }, ms)
  );
  bindSidebar();

  window.addEventListener("pagehide", () => {
    for (const id of bootTimers) clearTimeout(id);
    if (clickTimer) { clearTimeout(clickTimer); clickTimer = 0; }
    disconnectEditor();
    window.removeEventListener("faded-visual-setting", onVisualSetting);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("visibilitychange", onVisibility);
    try { reducedQuery?.removeEventListener?.("change", refreshStill); } catch {}
  }, { once: true });
})();
