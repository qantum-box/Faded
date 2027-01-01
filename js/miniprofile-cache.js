// miniprofile-cache.js — Lightweight, event-driven Steam Mini-Profile background
// cache for Desktop Toast notifications (.DesktopToastContainer).
// Runs 4s after boot (when visible) so startup cost is 0ms, never polls with
// setInterval, and sleeps cleanly while document.hidden is true.

(() => {
  "use strict";
  if (window.__fadedMiniProfileCacheInit) return;
  window.__fadedMiniProfileCacheInit = true;

  const LS_KEY = "faded_miniprofile_bg";
  const TTL_MS = 30 * 60 * 1000;
  const CDN_BASE = "https://shared.fastly.steamstatic.com/community_assets/images/";

  const getShared = () => window.opener || window;

  const resolveUrl = (raw) => {
    if (!raw || typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return CDN_BASE + trimmed.replace(/^\/+/, "");
  };

  const hasMedia = (m) => !!(m && (m.webm || m.mp4 || m.image));

  const readStorage = (allowStale = false) => {
    const stores = [];
    try { if (window.localStorage) stores.push(window.localStorage); } catch {}
    try { if (window.opener?.localStorage && window.opener.localStorage !== window.localStorage) stores.push(window.opener.localStorage); } catch {}
    for (const st of stores) {
      try {
        const raw = st.getItem(LS_KEY);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (!hasMedia(parsed)) continue;
        if (!allowStale && (!parsed.ts || Date.now() - parsed.ts >= TTL_MS)) continue;
        return parsed;
      } catch {}
    }
    return null;
  };

  const writeCache = (media) => {
    if (!hasMedia(media)) return null;
    const entry = {
      webm: resolveUrl(media.webm),
      mp4: resolveUrl(media.mp4),
      image: resolveUrl(media.image),
      ts: Date.now()
    };
    if (!hasMedia(entry)) return null;
    try { window.__fadedMiniProfile = entry; } catch {}
    try { if (window.opener) window.opener.__fadedMiniProfile = entry; } catch {}
    const serialized = JSON.stringify(entry);
    try { window.localStorage?.setItem(LS_KEY, serialized); } catch {}
    try {
      if (window.opener?.localStorage && window.opener.localStorage !== window.localStorage) {
        window.opener.localStorage.setItem(LS_KEY, serialized);
      }
    } catch {}
    return entry;
  };

  const fromEquipped = () => {
    try {
      const g = getShared();
      const eq = g.g_FriendsUIApp?.FriendStore?.self?.m_equippedProfileItems;
      const mp = eq?.mini_profile_background;
      const mpHas = mp && (mp.movie_webm || mp.movie_webm_small || mp.movie_mp4 || mp.movie_mp4_small || mp.image_large || mp.image_small);
      const bg = mpHas ? mp : eq?.profile_background;
      if (!bg) return null;
      const entry = {
        webm: resolveUrl(bg.movie_webm || bg.movie_webm_small),
        mp4: resolveUrl(bg.movie_mp4 || bg.movie_mp4_small),
        image: resolveUrl(bg.image_large || bg.image_small)
      };
      return hasMedia(entry) ? entry : null;
    } catch {
      return null;
    }
  };

  const fromMiniprofileJson = async () => {
    const g = getShared();
    const accountid =
      g.g_FriendsUIApp?.FriendStore?.self?.accountid ||
      g.g_FriendsUIApp?.FriendStore?.self?.m_unAccountID ||
      g.App?.m_CurrentUser?.accountid ||
      null;
    if (!accountid) return null;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 4000);
    try {
      const res = await fetch(`https://steamcommunity.com/miniprofile/${accountid}/json`, {
        signal: ac.signal,
        credentials: "omit"
      });
      if (!res.ok) return null;
      const data = await res.json();
      const pb = data?.profile_background;
      if (!pb) return null;
      const entry = {
        webm: resolveUrl(pb["video/webm"]),
        mp4: resolveUrl(pb["video/mp4"]),
        image: resolveUrl(pb.image)
      };
      return hasMedia(entry) ? entry : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  let inflight = false;
  let sawProfileEdit = false;

  const scheduleIdle = (fn) => {
    if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 3000 });
    else fn();
  };

  const getMediaSync = () => {
    try {
      const mem = window.__fadedMiniProfile || window.opener?.__fadedMiniProfile;
      if (hasMedia(mem)) {
        return { webm: resolveUrl(mem.webm), mp4: resolveUrl(mem.mp4), image: resolveUrl(mem.image) };
      }
    } catch {}
    const stored = readStorage(true);
    if (stored) {
      const entry = {
        webm: resolveUrl(stored.webm),
        mp4: resolveUrl(stored.mp4),
        image: resolveUrl(stored.image),
        ts: stored.ts || Date.now()
      };
      if (hasMedia(entry)) {
        try { window.__fadedMiniProfile = entry; } catch {}
        try { if (window.opener) window.opener.__fadedMiniProfile = entry; } catch {}
        return entry;
      }
    }
    const eq = fromEquipped();
    if (eq) return writeCache(eq);
    return null;
  };

  const refresh = async (force = false) => {
    if (document.hidden || inflight) return;
    if (!force) {
      try {
        const mem = window.__fadedMiniProfile || window.opener?.__fadedMiniProfile;
        if (hasMedia(mem) && mem.ts && Date.now() - mem.ts < TTL_MS) return;
      } catch {}
      const cached = readStorage(false);
      if (cached) {
        try { window.__fadedMiniProfile = cached; } catch {}
        try { if (window.opener) window.opener.__fadedMiniProfile = cached; } catch {}
        return;
      }
    }
    inflight = true;
    try {
      const eq = fromEquipped();
      if (eq) {
        writeCache(eq);
        return;
      }
      const remote = await fromMiniprofileJson();
      if (remote) writeCache(remote);
    } finally {
      inflight = false;
    }
  };

  const checkProfileEditRoute = () => {
    try {
      const g = getShared();
      const url = String(
        g.MainWindowBrowserManager?.m_lastLocation?.pathname ||
        g.SteamUIStore?.WindowStore?.MainWindowInstance?.m_history?.location?.pathname ||
        window.location?.href ||
        ""
      );
      if (/\/edit\/(?:miniprofile|background)/i.test(url)) {
        sawProfileEdit = true;
      } else if (sawProfileEdit) {
        sawProfileEdit = false;
        scheduleIdle(() => refresh(true));
      }
    } catch {}
  };

  try { window.__fadedRefreshMiniProfile = () => refresh(true); } catch {}
  try { if (window.opener) window.opener.__fadedRefreshMiniProfile = () => refresh(true); } catch {}
  try { window.__fadedGetMiniProfileMedia = getMediaSync; } catch {}
  try { if (window.opener) window.opener.__fadedGetMiniProfileMedia = getMediaSync; } catch {}
  try { window.__fadedSetMiniProfileMedia = writeCache; } catch {}
  try { if (window.opener) window.opener.__fadedSetMiniProfileMedia = writeCache; } catch {}

  let startupTimer = 0;
  let waitingVisible = false;

  const onVisibleForStartup = () => {
    if (document.hidden) return;
    waitingVisible = false;
    document.removeEventListener("visibilitychange", onVisibleForStartup);
    scheduleIdle(() => refresh(false));
  };

  const onVisibilityOrFocus = () => {
    if (document.hidden) return;
    checkProfileEditRoute();
    if (!readStorage(false)) scheduleIdle(() => refresh(false));
  };

  startupTimer = setTimeout(() => {
    startupTimer = 0;
    if (document.hidden) {
      waitingVisible = true;
      document.addEventListener("visibilitychange", onVisibleForStartup, { passive: true });
    } else {
      scheduleIdle(() => refresh(false));
    }
  }, 4000);

  document.addEventListener("visibilitychange", onVisibilityOrFocus, { passive: true });
  window.addEventListener("focus", onVisibilityOrFocus, { passive: true });

  window.addEventListener("pagehide", () => {
    if (startupTimer) { clearTimeout(startupTimer); startupTimer = 0; }
    if (waitingVisible) {
      waitingVisible = false;
      document.removeEventListener("visibilitychange", onVisibleForStartup);
    }
    document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    window.removeEventListener("focus", onVisibilityOrFocus);
  }, { once: true });
})();
