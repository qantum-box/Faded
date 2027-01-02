// topbar-miniprofile.js — Lightweight, zero-network Faded Mini-Profile preview
// when hovering the signed-in user's TopBar Account/Avatar button.
// Reads exclusively from cached window.__fadedMiniProfile / localStorage /
// FriendStore.self, uses zero live backdrop-filter, and tears down video/image
// sources immediately on hide to guarantee 0 RAM / decoder leaks.

(() => {
  "use strict";
  if (window.__fadedTopbarMiniProfileInit) return;
  window.__fadedTopbarMiniProfileInit = true;

  const LS_KEY = "faded_miniprofile_bg";
  const CDN_BASE = "https://shared.fastly.steamstatic.com/community_assets/images/";
  const SHOW_DELAY_MS = 350;
  const CARD_WIDTH = 296;
  const VIEWPORT_PAD = 10;

  const root = document.documentElement;
  const reducedQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  const EN_MP = { fallbackName: "Profile", inGame: "In-Game", online: "Online", offline: "Offline" };
  let MP_T = { ...EN_MP };
  import("./l10n/resolve.js").then((mod) => {
    if (!mod) return;
    const code = mod.resolveLangCode(root) || "en";
    if (code === "en") return;
    return mod.loadUiPack(code).then((pack) => {
      if (pack && pack.topbarProfile) MP_T = { ...EN_MP, ...pack.topbarProfile };
    });
  }).catch(() => {});

  const resolveUrl = (raw) => {
    if (!raw || typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return CDN_BASE + trimmed.replace(/^\/+/, "");
  };

  const hasMedia = (m) => !!(m && (m.webm || m.mp4 || m.image));

  let cachedStill = null;
  const refreshStill = () => {
    if (reducedQuery && reducedQuery.matches) { cachedStill = true; return; }
    try {
      cachedStill = getComputedStyle(root).getPropertyValue("--faded-motion").trim() === "0";
    } catch {
      cachedStill = false;
    }
  };
  const isStillMode = () => {
    if (cachedStill === null) refreshStill();
    return cachedStill;
  };
  const onReducedChange = () => refreshStill();
  window.addEventListener("faded-visual-setting", onReducedChange);
  try { reducedQuery?.addEventListener?.("change", onReducedChange); } catch {}

  const getSelf = () => {
    try {
      return window.opener?.g_FriendsUIApp?.FriendStore?.self || window.g_FriendsUIApp?.FriendStore?.self || null;
    } catch {
      return null;
    }
  };

  const readMediaSync = (self) => {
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
      const eq = self?.m_equippedProfileItems;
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

  let showTimer = 0;
  let activeTrigger = null;
  let cardEl = null;
  let bgEl = null;
  let imgEl = null;
  let videoEl = null;

  const releaseMedia = () => {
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
    if (bgEl) {
      bgEl.remove();
      bgEl = null;
    }
  };

  const hide = () => {
    if (showTimer) {
      clearTimeout(showTimer);
      showTimer = 0;
    }
    activeTrigger = null;
    if (cardEl) {
      cardEl.classList.remove("is-visible");
      cardEl.hidden = true;
    }
    releaseMedia();
  };

  const readProfileSnapshot = (trigger) => {
    const self = getSelf();
    const persona = self?.persona || null;
    const isInGame = !!persona?.is_ingame;
    const isOnline = !!persona?.is_online || persona?.m_ePersonaState > 0;
    const statusKey = isInGame ? "in-game" : (isOnline ? "online" : "offline");

    let name = persona?.display_name || persona?.m_strPlayerName || "";
    if (!name) {
      const nameNode = trigger.querySelector("div:not(.avatarHolder):not(.WalletBalance)");
      name = nameNode?.textContent?.trim() || MP_T.fallbackName;
    }

    let gameName = "";
    try {
      if (isInGame) gameName = persona?.GetCurrentGameName?.() || persona?.m_strGameName || "";
    } catch {}

    let statusText = isInGame ? (gameName || MP_T.inGame) : (isOnline ? MP_T.online : MP_T.offline);
    const triggerImg = trigger.querySelector("img.avatar, img");
    const avatarSrc = resolveUrl(persona?.avatar_url_medium || "") || triggerImg?.currentSrc || triggerImg?.src || "";

    let level = null;
    try {
      const mpd = self?.miniProfileData;
      mpd?.EnsureCommunityDataLoaded?.();
      const rawLevel = mpd?.player_level ?? mpd?.community_data?.level;
      if (typeof rawLevel === "number" && rawLevel >= 0) level = rawLevel;
    } catch {}

    const media = readMediaSync(self);
    return { name, statusKey, statusText, avatarSrc, level, media };
  };

  const show = (trigger) => {
    if (document.hidden || !trigger?.isConnected) return;
    if (trigger.getAttribute("aria-expanded") === "true") return;

    const snap = readProfileSnapshot(trigger);
    const still = isStillMode();

    if (!cardEl) {
      cardEl = document.createElement("div");
      cardEl.className = "faded-topbar-mp";
      cardEl.setAttribute("role", "tooltip");
      cardEl.setAttribute("aria-hidden", "true");
      cardEl.hidden = true;
      document.body.appendChild(cardEl);
    }

    releaseMedia();
    cardEl.replaceChildren();
    cardEl.dataset.status = snap.statusKey;

    if (snap.media) {
      bgEl = document.createElement("div");
      bgEl.className = "faded-topbar-mp-bg";
      bgEl.setAttribute("aria-hidden", "true");

      if (snap.media.image) {
        imgEl = document.createElement("img");
        imgEl.className = "faded-topbar-mp-img";
        imgEl.alt = "";
        imgEl.decoding = "async";
        imgEl.src = snap.media.image;
        bgEl.appendChild(imgEl);
      }

      if (!still && (snap.media.webm || snap.media.mp4)) {
        videoEl = document.createElement("video");
        videoEl.className = "faded-topbar-mp-video";
        videoEl.muted = true;
        videoEl.loop = true;
        videoEl.autoplay = !document.hidden;
        videoEl.playsInline = true;
        videoEl.disablePictureInPicture = true;
        if (snap.media.webm) {
          const s = document.createElement("source");
          s.src = snap.media.webm;
          s.type = "video/webm";
          videoEl.appendChild(s);
        }
        if (snap.media.mp4) {
          const s = document.createElement("source");
          s.src = snap.media.mp4;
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
        const p = videoEl.play();
        if (p?.catch) p.catch(() => {});
      }

      cardEl.appendChild(bgEl);
    }

    const scrim = document.createElement("div");
    scrim.className = "faded-topbar-mp-scrim";
    scrim.setAttribute("aria-hidden", "true");
    cardEl.appendChild(scrim);

    const content = document.createElement("div");
    content.className = "faded-topbar-mp-content";

    if (snap.avatarSrc) {
      const avWrap = document.createElement("div");
      avWrap.className = `faded-topbar-mp-avatar is-${snap.statusKey}`;
      const av = document.createElement("img");
      av.alt = "";
      av.decoding = "async";
      av.src = snap.avatarSrc;
      avWrap.appendChild(av);
      content.appendChild(avWrap);
    }

    const meta = document.createElement("div");
    meta.className = "faded-topbar-mp-meta";

    const nameEl = document.createElement("div");
    nameEl.className = "faded-topbar-mp-name";
    nameEl.textContent = snap.name;
    meta.appendChild(nameEl);

    const statusEl = document.createElement("div");
    statusEl.className = "faded-topbar-mp-status";
    statusEl.textContent = snap.statusText;
    meta.appendChild(statusEl);

    content.appendChild(meta);

    if (snap.level !== null) {
      const lvlEl = document.createElement("div");
      lvlEl.className = "faded-topbar-mp-level";
      lvlEl.textContent = String(snap.level);
      content.appendChild(lvlEl);
    }

    cardEl.appendChild(content);

    // Single layout read strictly when the delayed hover popup opens
    const rect = trigger.getBoundingClientRect();
    const maxLeft = Math.max(VIEWPORT_PAD, window.innerWidth - CARD_WIDTH - VIEWPORT_PAD);
    const left = Math.min(Math.max(VIEWPORT_PAD, Math.round(rect.right - CARD_WIDTH)), maxLeft);
    const top = Math.max(VIEWPORT_PAD, Math.round(rect.bottom + 8));

    cardEl.style.left = `${left}px`;
    cardEl.style.top = `${top}px`;
    cardEl.hidden = false;
    cardEl.classList.add("is-visible");
  };

  const matchTrigger = (target) => {
    if (!target || typeof target.closest !== "function") return null;
    const acc = target.closest(".AccountMenu");
    if (!acc) return null;
    if (!acc.closest(".TitleBarControls") && !acc.closest(".TitleBar")) return null;
    return acc;
  };

  const onPointerOver = (e) => {
    const trigger = matchTrigger(e.target);
    if (!trigger) return;
    if (trigger === activeTrigger) return;
    if (showTimer) {
      clearTimeout(showTimer);
      showTimer = 0;
    }
    activeTrigger = trigger;
    showTimer = setTimeout(() => {
      showTimer = 0;
      if (activeTrigger === trigger) show(trigger);
    }, SHOW_DELAY_MS);
  };

  const onPointerOut = (e) => {
    if (!activeTrigger) return;
    if (e.relatedTarget && activeTrigger.contains(e.relatedTarget)) return;
    hide();
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") hide();
  };

  const onVisibility = () => {
    if (document.hidden) hide();
  };

  const teardown = () => {
    hide();
    document.removeEventListener("pointerover", onPointerOver, true);
    document.removeEventListener("pointerout", onPointerOut, true);
    document.removeEventListener("pointerdown", hide, true);
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("blur", hide);
    window.removeEventListener("faded-visual-setting", onReducedChange);
    try { reducedQuery?.removeEventListener?.("change", onReducedChange); } catch {}
    if (cardEl) {
      cardEl.remove();
      cardEl = null;
    }
  };

  document.addEventListener("pointerover", onPointerOver, true);
  document.addEventListener("pointerout", onPointerOut, true);
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("visibilitychange", onVisibility, { passive: true });
  window.addEventListener("blur", hide, { passive: true });
  window.addEventListener("pagehide", teardown, { once: true });
})();
