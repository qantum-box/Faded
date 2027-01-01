// friends.js — the friends list window (Patch ".friendsui-container" in
// skin.json; the chat windows share the class — the script works only where
// the friends list is). Concept B (author 2026-10-21): friends in game are
// cards with the game's art; sections/friends-list.css draws them from
// --faded-fl-art.
//
// Steam gives a friend in game only a small game icon
// (.FriendInGameIcon img.gameIcon, …/apps/<appid>/<hash>.jpg) and a game
// group only its icon in the header. The appid in that address gives the
// game's library background (library_hero.jpg, 3840×1240 — wide, crops well
// into a strip; author 2026-10-21) with the store header (header.jpg) under it
// for games without one — set as --faded-fl-art on the friend row / the
// group. A non-Steam game has no appid: no art, the card keeps its plain
// background.
import "./live-settings.js";
import { resolveLangCode, loadUiPack } from "./l10n/resolve.js";

(() => {
  "use strict";
  if (window.__fadedFriends) return;
  window.__fadedFriends = true;

  const CDN = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/";
  const ART = (appid) => `url("${CDN}${appid}/library_hero.jpg"), url("${CDN}${appid}/header.jpg")`;
  const appidOf = (img) => img?.getAttribute("src")?.match(/\/apps\/(\d+)\//)?.[1];

  // Newer games keep their images under a hashed folder (…/apps/<id>/<hash>/
  // header.jpg) — both plain addresses fail (WARDOGS, 2026-10-26). Then the
  // store's appdetails gives the real header address; one request per game,
  // remembered for the window's life.
  const fixed = new Map();   // appid → a css url(), or "" while it is checked
  const capFixed = () => {
    while (fixed.size > 200) {
      const k = fixed.keys().next().value;
      if (k === undefined) break;
      fixed.delete(k);
    }
  };
  const loads = (url) => new Promise((ok) => {
    const img = new Image();
    const clean = () => { img.onload = img.onerror = null; };
    img.onload = () => { clean(); ok(true); };
    img.onerror = () => { clean(); ok(false); };
    img.src = url;
  });
  const checkArt = async (appid) => {
    if (fixed.has(appid)) return;
    fixed.set(appid, "");
    capFixed();
    if (await loads(`${CDN}${appid}/library_hero.jpg`) || await loads(`${CDN}${appid}/header.jpg`)) return;
    try {
      const r = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appid}&filters=basic`);
      const url = (await r.json())?.[appid]?.data?.header_image;
      if (!url) return;
      fixed.set(appid, `url("${url}")`);
      capFixed();
      queue();
    } catch { /* offline or the API changed — the card keeps the preset's light */ }
  };
  const artOf = (appid) => { checkArt(appid); return fixed.get(appid) || ART(appid); };

  // Party size: Steam shows a party ("+1 With 1 more player") only in a game's
  // own group, not in the mixed "In game" one. The friends store lives in the
  // opener (SharedJSContext); a row has no steamid, so the persona is found by
  // its avatar hash in the row's avatar address.
  // Build an O(N) avatar-hash -> party-size lookup once per paint() instead of
  // scanning m_mapPlayerCache linearly for every friend row.
  const buildPartyMap = () => {
    const map = new Map();
    try {
      const cache = window.opener?.g_FriendsUIApp?.FriendStore?.m_mapPlayerCache;
      if (!cache) return map;
      for (const player of cache.values()) {
        const p = player.m_persona;
        const hash = p?.m_strAvatarHash;
        if (!hash) continue;
        const sz = parseInt(p.m_mapRichPresence?.get("steam_player_group_size"), 10) || 0;
        if (sz > 1) map.set(hash, sz);
      }
    } catch { /* the store's shape changed — no party mark */ }
    return map;
  };
  const partyFromMap = (row, partyMap) => {
    if (!partyMap.size) return 0;
    const src = row.querySelector("img.avatar")?.getAttribute("src") || "";
    if (!src) return 0;
    for (const [hash, sz] of partyMap) {
      if (src.includes(hash)) return sz;
    }
    return 0;
  };

  let cachedFlFlags = null;
  const readFlFlags = (force = false) => {
    if (force || !cachedFlFlags) {
      const css = getComputedStyle(document.documentElement);
      cachedFlFlags = {
        banners: css.getPropertyValue("--faded-fl-game-banners").trim() !== "0",
        ingameOff: css.getPropertyValue("--faded-fl-ingame-card").trim() === "0",
      };
    }
    return cachedFlFlags;
  };

  let unreadSeen = 0;
  const paint = (root) => {
    const { banners, ingameOff } = readFlFlags();
    document.documentElement.classList.toggle("faded-fl-banners-off", !banners);
    document.documentElement.classList.toggle("faded-fl-ingame-off", ingameOff);
    const partyMap = root.querySelector(".OtherGamesGroup .friend.ingame") ? buildPartyMap() : new Map();
    // a friend in game: the icon sits in the row
    for (const row of root.querySelectorAll(".friend.ingame")) {
      const id = banners && appidOf(row.querySelector(".FriendInGameIcon img.gameIcon"));
      if (id) {
        const art = artOf(id);
        if (row.dataset.fadedArt !== id || row.style.getPropertyValue("--faded-fl-art") !== art) {
          row.dataset.fadedArt = id;
          row.style.setProperty("--faded-fl-art", art);
        }
      }
      // the game's name for the title on the art (and deduplicating repeated richPresenceLabel lines)
      const group = row.closest(".friendGroup.gameGroup:not(.OtherGamesGroup)");
      let game = row.querySelector(".richPresenceLabel.gameName")?.textContent.trim() || "";
      if (!game && group) {
        const gh = group.querySelector(":scope > .groupName");
        if (gh) game = [...gh.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
      }
      if (row.dataset.fadedGame !== game) row.dataset.fadedGame = game;
      for (const rp of row.querySelectorAll(".richPresenceLabel")) {
        const dup = rp.classList.contains("gameName")
          || (game && rp.textContent.trim().toLowerCase() === game.toLowerCase());
        if (dup) rp.dataset.fadedDupGame = "1";
        else delete rp.dataset.fadedDupGame;
      }
      // "+N" — the others in their party, as Steam counts it; on the label
      // block, drawn to the right of the name and the status
      const status = row.querySelector(".labelHolder");
      if (status && row.closest(".OtherGamesGroup")) {
        const size = partyFromMap(row, partyMap);
        const mark = size > 1 ? "+" + (size - 1) : "";
        if ((status.dataset.fadedParty || "") !== mark) {
          if (mark) status.dataset.fadedParty = mark;
          else delete status.dataset.fadedParty;
        }
      }
    }
    // Lobbies as squad capsules (concept D, author 2026-10-27). Steam marks the
    // friends of one party .firstInGroup / .inGroup / .lastInGroup; when the
    // party has members who aren't friends, a footer (.SteamPlayerGroupFooter
    // .lastInGroup, "+N with N more players") closes it instead of the last
    // friend. Every lobby of a game group — one friend with strangers too —
    // gets: on each face data-faded-lobby-tile and its row (--faded-lobby-row,
    // one row per lobby); on the first face the activity (the first status
    // line that isn't the game's name, data-faded-lobby-mode and the quoted
    // --faded-lobby-mode for the CSS's content) and the capsule's
    // size (--faded-lobby-n, the faces plus "+N"); on the last face
    // data-faded-lobby-end — "+N", or "0" for no strangers (no link out of
    // it). Friends outside a lobby stay rows under the capsules. Attributes
    // and custom properties only: Steam's rows stay as they are.
    const mark = (el, key, value) => {
      if ((el.dataset[key] ?? null) === (value || null)) return;
      if (value) el.dataset[key] = value;
      else delete el.dataset[key];
    };
    const prop = (el, key, value) => {
      if (el.style.getPropertyValue(key) === value) return;
      if (value) el.style.setProperty(key, value);
      else el.style.removeProperty(key);
    };
    for (const box of root.querySelectorAll(".friendGroup.gameGroup:not(.OtherGamesGroup) > .friendsContainer")) {
      const lobbies = [];
      let cur = null;
      for (const el of box.children) {
        if (el.matches(".friend.firstInGroup")) {
          cur = { faces: [el], extra: 0 };
          lobbies.push(cur);
          if (el.classList.contains("lastInGroup")) cur = null;
        } else if (cur && el.matches(".friend:is(.inGroup, .lastInGroup)")) {
          cur.faces.push(el);
          if (el.classList.contains("lastInGroup")) cur = null;
        } else if (cur && el.matches(".SteamPlayerGroupFooter")) {
          cur.extra = parseInt(el.querySelector(".count")?.textContent.replace(/\D/g, ""), 10) || 0;
          cur = null;
        } else cur = null;
      }
      // one friend alone (no strangers) is no lobby — a plain row
      const real = banners ? lobbies.filter((l) => l.faces.length > 1 || l.extra) : [];
      const want = new Map();   // face → [row, mode, n, end]
      real.forEach((l, i) => {
        const first = l.faces[0];
        const label = [...first.querySelectorAll(".richPresenceLabel")].find((x) => !x.classList.contains("gameName"));
        const mode = (label || first.querySelector(".richPresenceLabel"))?.textContent.trim() || " ";
        const n = String(l.faces.length + (l.extra ? 1 : 0));
        l.faces.forEach((f, k) => want.set(f, [String(i + 1), k ? "" : mode, k ? "" : n, k === l.faces.length - 1 ? (l.extra ? "+" + l.extra : "0") : ""]));
      });
      mark(box, "fadedLobbies", real.length ? String(real.length) : "");
      for (const f of box.querySelectorAll(":scope > .friend")) {
        const [row = "", mode = "", n = "", end = ""] = want.get(f) || [];
        mark(f, "fadedLobbyTile", row ? "1" : "");
        mark(f, "fadedLobbyMode", mode);
        mark(f, "fadedLobbyEnd", end);
        prop(f, "--faded-lobby-row", row);
        prop(f, "--faded-lobby-n", n);
        // the CSS draws it with content: var() — a quoted string
        prop(f, "--faded-lobby-mode", mode ? JSON.stringify(mode) : "");
      }
    }

    // "Unread messages" as one notice (concept B, author 2026-10-27): Steam's
    // header of the group gets the senders' faces, their names and the total
    // count; a click on it is Steam's own collapse. Collapsed, Steam drops the
    // rows, so the senders come from the chat store in the opener.
    const unread = root.querySelector(".unreadChatsGroup > .friendGroup");
    const head = unread?.querySelector(":scope > .groupName");
    if (head) {
      let chats = [];
      try { chats = window.opener.g_FriendsUIApp.ChatStore.FriendChatStore.GetFriendsWithUnreadMessages() || []; } catch { /* the store's shape changed — Steam's plain header */ }
      const total = chats.reduce((n, c) => n + (c.unread_message_count || 0), 0);
      if (total > unreadSeen) document.querySelector(".rcp-refresh")?.click();
      unreadSeen = total;
      // Keep the native section header clean so it matches all other headers
      // and showcases the full-width featured unread card below.
      head.querySelectorAll(":scope > [class^='faded-unread-']").forEach((el) => el.remove());
      mark(unread, "fadedUnread", "");
    } else unreadSeen = 0;   // all read: the next message refreshes again

    // Compact list (Steam's .friendlist.compactView, author 2026-10-28): one
    // game being played → the cards as thin strips; two or more → tiles, two
    // a row (html.faded-fl-games-many). A game group's tile shows its friends
    // as a stack of faces (.faded-tile-faces in its header, "+N" past three);
    // a click opens it full width (data-faded-open, see the click handler).
    const list = root.querySelector(".friendlistListContainer:not(.rcp-list) > .listContentContainer");
    if (list) {
      const groups = [...list.querySelectorAll(":scope > .friendGroup.gameGroup:not(.OtherGamesGroup)")];
      const games = groups.length + list.querySelectorAll(":scope > .friendGroup.OtherGamesGroup .friend.ingame").length;
      document.documentElement.classList.toggle("faded-fl-games-many", banners && games > 1);
      for (const g of groups) {
        if (!banners) {
          g.querySelectorAll(".faded-tile-faces").forEach(el => el.remove());
          delete g.dataset.fadedOpen;
          continue;
        }
        const head = g.querySelector(":scope > .groupName");
        if (!head) continue;
        const srcs = [...g.querySelectorAll(".friend img.avatar")].map((i) => i.getAttribute("src") || "");
        const more = srcs.length > 3 ? "+" + (srcs.length - 3) : "";
        const sign = srcs.slice(0, 3).join("|") + more;
        let stack = head.querySelector(":scope > .faded-tile-faces");
        if (stack && stack.dataset.sign === sign) continue;
        stack?.remove();
        stack = document.createElement("span");
        stack.className = "faded-tile-faces";
        stack.dataset.sign = sign;
        for (const src of srcs.slice(0, 3)) {
          const img = document.createElement("img");
          img.src = src;
          img.alt = "";
          stack.append(img);
        }
        if (more) {
          const n = document.createElement("span");
          n.textContent = more;
          stack.append(n);
        }
        head.append(stack);
      }
    }

    // a game group (two friends or more in one game): the icon in its header
    for (const group of banners ? root.querySelectorAll(".friendGroup.gameGroup:not(.OtherGamesGroup)") : []) {
      const id = appidOf(group.querySelector(".groupName img"));
      if (id) {
        const art = artOf(id);
        if (group.dataset.fadedArt !== id || group.style.getPropertyValue("--faded-fl-art") !== art) {
          group.dataset.fadedArt = id;
          group.style.setProperty("--faded-fl-art", art);
        }
      }
    }

    // Strip parentheses from Steam's section counts: "(15)" -> "15"
    for (const gc of root.querySelectorAll(".friendlistListContainer .friendGroup .groupCount")) {
      const trimmed = (gc.textContent || "").trim();
      if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
        gc.textContent = trimmed.slice(1, -1).trim();
      }
    }
  };

  // Mini-profile background for the Friends List window:
  // Reads the signed-in user's equipped Steam Mini-Profile background directly
  // from Steam's FriendStore (0 ms, no extra request) with a fallback to the
  // Steam Community miniprofile JSON endpoint if equipped items haven't loaded
  // yet. Renders animated WebM/MP4 video over a crisp poster image (respecting
  // --faded-motion: 0 and reduced-motion, and pausing when hidden).
  const miniProfileBg = (() => {
    const MP_CDN = "https://shared.akamai.steamstatic.com/community_assets/images/";
    const resolveUrl = (p) => {
      if (!p || typeof p !== "string") return "";
      const s = p.trim();
      if (!s) return "";
      if (/^https?:\/\//i.test(s)) return s;
      return MP_CDN + s.replace(/^\/+/, "");
    };
    const isWallpaperAllowed = () => {
      const h = document.documentElement;
      if (h.classList.contains("faded-color-flat") || h.classList.contains("faded-fl-wallpaper-off")) return false;
      const css = getComputedStyle(h);
      if (css.getPropertyValue("--faded-fl-wallpaper").trim() === "0") return false;
      if (css.getPropertyValue("--faded-color-mode").trim().replace(/["']/g, "").toLowerCase() === "flat") return false;
      return true;
    };

    const readStorageCache = () => {
      const stores = [];
      try { if (window.localStorage) stores.push(window.localStorage); } catch {}
      try { if (window.opener?.localStorage && window.opener.localStorage !== window.localStorage) stores.push(window.opener.localStorage); } catch {}
      for (const st of stores) {
        try {
          const raw = st.getItem("faded_miniprofile_bg");
          if (!raw) continue;
          const p = JSON.parse(raw);
          const webm = resolveUrl(p?.webm);
          const mp4 = resolveUrl(p?.mp4);
          const image = resolveUrl(p?.image);
          if (webm || mp4 || image) return { webm, mp4, image };
        } catch {}
      }
      return null;
    };

    const isStill = () => {
      const css = getComputedStyle(document.documentElement);
      return css.getPropertyValue("--faded-motion").trim() === "0"
        || matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
    };

    let host = null;
    let video = null;
    let mpSleepTimer = 0;
    let mpStashed = false;
    let lastKey = "";
    let lastMedia = null;
    let fetchedAccount = "";
    let fetchedMedia = null;
    let fetching = false;

    const readStore = () => {
      try {
        const self = window.opener?.g_FriendsUIApp?.FriendStore?.self;
        if (!self) return { accountId: "", media: null };
        const accountId = String(self.accountid || self.m_ulSteamID?.GetAccountID?.() || "");
        const items = self.m_equippedProfileItems;
        const item = items?.mini_profile_background?.movie_webm
          || items?.mini_profile_background?.movie_mp4
          || items?.mini_profile_background?.image_large
          || items?.mini_profile_background?.image_small
          ? items.mini_profile_background
          : items?.profile_background;
        if (item) {
          const webm = resolveUrl(item.movie_webm);
          const mp4 = resolveUrl(item.movie_mp4);
          const image = resolveUrl(item.image_large || item.image_small);
          if (webm || mp4 || image) return { accountId, media: { webm, mp4, image } };
        }
        return { accountId, media: null };
      } catch {
        return { accountId: "", media: null };
      }
    };

    const fetchFallback = async (accountId) => {
      if (!accountId || fetching || fetchedAccount === accountId) return;
      fetching = true;
      fetchedAccount = accountId;
      try {
        const res = await fetch(`https://steamcommunity.com/miniprofile/${encodeURIComponent(accountId)}/json`, {
          credentials: "omit",
        });
        if (!res.ok) return;
        const data = await res.json();
        const pb = data?.profile_background;
        if (pb) {
          const webm = resolveUrl(pb["video/webm"] || pb.movie_webm);
          const mp4 = resolveUrl(pb["video/mp4"] || pb.movie_mp4);
          const image = resolveUrl(pb.image || pb.image_large);
          if (webm || mp4 || image) {
            fetchedMedia = { webm, mp4, image };
            sync();
          }
        }
      } catch { /* offline or blocked — keep Faded glass fallback */ } finally {
        fetching = false;
      }
    };

    const sleepVideo = () => {
      mpSleepTimer = 0;
      if (!document.hidden || !video || mpStashed) return;
      const srcs = video.querySelectorAll("source[src]");
      if (!srcs.length) return;
      for (const s of srcs) {
        s.dataset.fadedSrc = s.getAttribute("src") || "";
        s.removeAttribute("src");
      }
      mpStashed = true;
      try { video.pause(); video.load(); } catch {}
    };

    const wakeVideo = () => {
      if (mpSleepTimer) { clearTimeout(mpSleepTimer); mpSleepTimer = 0; }
      if (!video || !mpStashed) return;
      for (const s of video.querySelectorAll("source[data-faded-src]")) {
        s.setAttribute("src", s.dataset.fadedSrc);
        delete s.dataset.fadedSrc;
      }
      mpStashed = false;
      try { video.load(); } catch {}
    };

    const updatePlayback = () => {
      if (!video) return;
      const still = isStill();
      if (still || document.hidden) {
        if (!video.paused) video.pause();
        video.classList.toggle("is-paused", still);
        if (document.hidden && !still && !mpStashed && !mpSleepTimer) {
          mpSleepTimer = setTimeout(sleepVideo, 35000);
        }
      } else {
        wakeVideo();
        video.classList.remove("is-paused");
        const p = video.play();
        if (p?.catch) p.catch(() => {});
      }
    };

    const mount = (media) => {
      const still = isStill();
      const key = media ? [media.webm, media.mp4, media.image, still ? "still" : "live"].join("|") : "";
      if (key === lastKey) {
        updatePlayback();
        return;
      }
      lastKey = key;
      lastMedia = media;
      if (mpSleepTimer) { clearTimeout(mpSleepTimer); mpSleepTimer = 0; }
      mpStashed = false;
      try {
        const sharedSet = window.opener?.__fadedSetMiniProfileMedia || window.__fadedSetMiniProfileMedia;
        if (media && (media.webm || media.mp4 || media.image) && typeof sharedSet === "function") {
          sharedSet(media);
        } else {
          if (window.opener) window.opener.__fadedMiniProfile = media || null;
          if (media && (media.webm || media.mp4 || media.image)) {
            const payload = JSON.stringify({
              webm: media.webm || "",
              mp4: media.mp4 || "",
              image: media.image || "",
              ts: Date.now()
            });
            for (const st of [window.opener?.localStorage, window.localStorage]) {
              try { if (st) st.setItem("faded_miniprofile_bg", payload); } catch {}
            }
          }
        }
      } catch { /* ignore storage restrictions */ }

      if (!media) {
        document.documentElement.classList.remove("faded-fl-has-miniprofile");
        host?.remove();
        host = null;
        video = null;
        return;
      }

      document.documentElement.classList.add("faded-fl-has-miniprofile");
      if (!host || !host.isConnected) {
        host = document.createElement("div");
        host.className = "faded-fl-miniprofile-bg";
        host.setAttribute("aria-hidden", "true");
        document.body.prepend(host);
      }

      host.replaceChildren();
      video = null;

      if (media.image) {
        const img = document.createElement("img");
        img.className = "faded-fl-mp-poster";
        img.alt = "";
        img.decoding = "async";
        img.src = media.image;
        host.append(img);
      }

      if (!still && (media.webm || media.mp4)) {
        const v = document.createElement("video");
        v.className = "faded-fl-mp-video";
        v.autoplay = !document.hidden;
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.preload = "auto";
        if (media.image) v.poster = media.image;
        if (media.webm) {
          const s = document.createElement("source");
          s.src = media.webm;
          s.type = "video/webm";
          v.append(s);
        }
        if (media.mp4) {
          const s = document.createElement("source");
          s.src = media.mp4;
          s.type = "video/mp4";
          v.append(s);
        }
        const reveal = () => v.classList.add("is-ready");
        v.addEventListener("loadeddata", reveal, { once: true });
        v.addEventListener("canplay", reveal, { once: true });
        v.addEventListener("playing", reveal, { once: true });
        setTimeout(() => { if (v.isConnected && v.readyState >= 2) reveal(); }, 600);
        host.append(v);
        video = v;
        updatePlayback();
      }
    };

    const sync = () => {
      if (!isWallpaperAllowed()) {
        mount(null);
        return;
      }
      const { accountId, media } = readStore();
      let sharedCached = null;
      if (!media) {
        try {
          const sharedGet = window.opener?.__fadedGetMiniProfileMedia || window.__fadedGetMiniProfileMedia;
          if (typeof sharedGet === "function") sharedCached = sharedGet();
        } catch {}
      }
      const cached = media ? null : (sharedCached || readStorageCache());
      const resolved = media || cached || fetchedMedia;
      mount(resolved);
      if (!resolved && accountId) fetchFallback(accountId);
    };

    return () => {
      let lastMpSync = Date.now();
      sync();
      const t1 = setTimeout(() => { if (!document.hidden) sync(); }, 1200);
      const t2 = setTimeout(() => { if (!document.hidden) sync(); }, 3500);
      const onVis = () => {
        if (document.hidden) updatePlayback();
        else { lastMpSync = Date.now(); sync(); }
      };
      const onFocus = () => {
        if (!document.hidden && Date.now() - lastMpSync >= 10000) {
          lastMpSync = Date.now();
          sync();
        }
      };
      const onVisual = (ev) => {
        const k = ev?.detail?.key;
        if (k === "Friends list wallpaper" || k === "Color mode") { sync(); return; }
        if (!isWallpaperAllowed()) { mount(null); return; }
        if (lastMedia) mount(lastMedia);
        else sync();
      };
      document.addEventListener("visibilitychange", onVis);
      addEventListener("focus", onFocus);
      addEventListener("faded-visual-setting", onVisual);
      addEventListener("pagehide", () => {
        clearTimeout(t1);
        clearTimeout(t2);
        if (mpSleepTimer) { clearTimeout(mpSleepTimer); mpSleepTimer = 0; }
        document.removeEventListener("visibilitychange", onVis);
        removeEventListener("focus", onFocus);
        removeEventListener("faded-visual-setting", onVisual);
        if (video) {
          try {
            video.pause();
            video.querySelectorAll("source").forEach((s) => s.remove());
            video.removeAttribute("src");
            video.load();
          } catch {}
          video.remove();
          video = null;
        }
      }, { once: true });
    };
  })();

  // The window's background pattern (author 2026-10-27
  // "Halftone Wave" / "Blinking Squares"): fallback when no Mini-Profile
  // background is active. Drawn on a canvas at a fraction of the window's
  // size and stretched by CSS; paused while hidden or when Mini-Profile art is shown.
  const bg = (() => {
    const FPS = 12;
    let canvas = null, ctx = null, kind = "", timer = 0, colors = ["#f5f3f0", "#948f88"], still = false;
    const cell = { halftone: 16, squares: 22 };   // the grid step, CSS px
    const scale = { halftone: 0.4, squares: 0.25 };
    const seed = [];
    const read = (css) => {
      colors = [css.getPropertyValue("--faded-accent").trim() || colors[0], css.getPropertyValue("--faded-light-2").trim() || colors[1]];
      still = css.getPropertyValue("--faded-motion").trim() === "0";
      return css.getPropertyValue("--faded-fl-bg").trim();
    };
    const size = () => {
      const s = scale[kind];
      canvas.width = Math.ceil(innerWidth * s);
      canvas.height = Math.ceil(innerHeight * s);
    };
    const draw = (t) => {
      const { width: w, height: h } = canvas;
      const s = scale[kind], step = cell[kind] * s;
      ctx.clearRect(0, 0, w, h);
      const cols = Math.ceil(w / step) + 1, rows = Math.ceil(h / step) + 1;
      if (kind === "halftone") {
        // dots grow and shrink in a wave running from the bottom left (single batched path)
        ctx.fillStyle = colors[0];
        ctx.beginPath();
        for (let y = 0; y < rows; y++) {
          const cy = y * step;
          for (let x = 0; x < cols; x++) {
            const wave = Math.sin(x * 0.35 - y * 0.22 - t * 1.3) * 0.5 + 0.5;
            const r = step * 0.34 * wave * wave;
            if (r < 0.3) continue;
            const cx = x * step;
            ctx.moveTo(cx + r, cy);
            ctx.arc(cx, cy, r, 0, 6.2832);
          }
        }
        ctx.fill();
      } else {
        // a few squares light up and fade, each on its own beat
        while (seed.length < cols * rows) seed.push([Math.random() * 40, 4 + Math.random() * 6, Math.random() < 0.5 ? 0 : 1]);
        const side = step - Math.max(1, step * 0.18);
        for (let i = 0; i < cols * rows; i++) {
          const [phase, period, tone] = seed[i];
          const p = ((t + phase) % period) / period;            // 0..1 within its beat
          const a = p < 0.12 ? Math.sin(p / 0.12 * Math.PI) : 0;   // a short blink
          if (a < 0.02) continue;
          ctx.globalAlpha = a;
          ctx.fillStyle = colors[tone];
          ctx.fillRect((i % cols) * step, Math.floor(i / cols) * step, side, side);
        }
        ctx.globalAlpha = 1;
      }
    };
    const tick = () => {
      timer = 0;
      if (!canvas || document.hidden) return;   // visibilitychange starts it again
      draw(performance.now() / 1000);
      if (!still) timer = setTimeout(tick, 1000 / FPS);
    };
    // "Friends list layout": Steam's own compact list setting, set from the
    // theme's settings (--faded-fl-density: compact | normal); "As in Steam"
    // leaves it alone, so Steam's own switch keeps working
    const density = (css) => {
      const want = css.getPropertyValue("--faded-fl-density").trim();
      if (want !== "compact" && want !== "normal") return;
      try {
        const store = window.opener.g_FriendsUIApp.SettingsStore;
        const s = store.FriendsSettings;
        if (s && s.bCompactFriendsList !== (want === "compact")) store.BUpdateFriendsSettings({ ...s, bCompactFriendsList: want === "compact" });
      } catch { /* the store's shape changed — Steam's setting stays as it is */ }
    };
    // "Friend search: Command line" — a class for the CSS, and the found count
    // next to the field (the rows Steam shows in the search results)
    let foundWord = "found";
    const search = (css) => {
      const cmd = (css || getComputedStyle(document.documentElement)).getPropertyValue("--faded-fl-search").trim() === "cmd";
      document.documentElement.classList.toggle("faded-fl-search-cmd", cmd);
      const box = document.querySelector(".TabSearchButton .inputContainer");
      const input = box?.querySelector("input.friendSearchInput");
      const text = cmd && input?.value.trim() ? `${document.querySelectorAll(".friendlistListContainer:not(.rcp-list) .friend").length} ${foundWord}` : "";
      if (box && (box.dataset.fadedFound || "") !== text) {
        if (text) box.dataset.fadedFound = text;
        else delete box.dataset.fadedFound;
      }
    };
    window.__fadedSetFriendsFoundWord = (w) => { if (w && w !== foundWord) { foundWord = w; search(); } };
    const onSearchInput = (e) => { if (e.target.matches?.("input.friendSearchInput")) requestAnimationFrame(() => search()); };
    let state = "";
    const syncProfileTransparency = (raw) => {
      const n = parseFloat(raw);
      const t = Number.isNaN(n) ? 35 : Math.min(100, Math.max(0, n));
      const blurPx = t >= 98 ? 0 : Math.round((1 - t / 100) * 18);
      document.documentElement.style.setProperty("--faded-fl-profile-blur", `${blurPx}px`);
      document.documentElement.classList.toggle("faded-fl-profile-clear", t >= 98);
    };
    const sync = () => {
      const css = getComputedStyle(document.documentElement);
      const bannersOff = css.getPropertyValue("--faded-fl-game-banners").trim() === "0";
      const ingameOff = css.getPropertyValue("--faded-fl-ingame-card").trim() === "0";
      if (document.documentElement.classList.contains("faded-fl-banners-off") !== bannersOff) queue();
      document.documentElement.classList.toggle("faded-fl-ingame-off", ingameOff);
      syncProfileTransparency(css.getPropertyValue("--faded-setting-fl-profile-opacity"));
      density(css);
      search(css);
      const hasMp = document.documentElement.classList.contains("faded-fl-has-miniprofile");
      const want = read(css);
      const next = !hasMp && cell[want] ? want : "";
      const key = [next, still, hasMp, ...colors].join("|");
      if (key === state) return;
      state = key;
      clearTimeout(timer);
      timer = 0;
      kind = next;
      document.documentElement.classList.toggle("faded-fl-pattern", !!kind);
      if (!kind) { canvas?.remove(); canvas = ctx = null; return; }
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.className = "faded-fl-bg";
        canvas.setAttribute("aria-hidden", "true");
        document.body.prepend(canvas);
        ctx = canvas.getContext("2d");
      }
      size();
      tick();
    };
    // only the friends list window calls this (the chat windows load the script too)
    return () => {
      sync();
      let resizeTimer = 0, resizeRaf = 0;
      const onResize = () => {
        if (!canvas || resizeTimer) return;
        resizeTimer = setTimeout(() => {
          resizeTimer = 0;
          if (!canvas || resizeRaf) return;
          resizeRaf = requestAnimationFrame(() => {
            resizeRaf = 0;
            if (canvas) { size(); draw(performance.now() / 1000); }
          });
        }, 100);
      };
      const onStorage = (e) => { if (!e.key || e.key.startsWith("gd-accent")) sync(); };
      const onFocus = () => { if (!document.hidden) sync(); };
      document.addEventListener("input", onSearchInput, true);
      addEventListener("resize", onResize, { passive: true });
      addEventListener("faded-visual-setting", sync);
      addEventListener("storage", onStorage);
      addEventListener("focus", onFocus);
      let canvasSleepTimer = 0;
      const onBgVis = () => {
        if (document.hidden) {
          clearTimeout(timer); timer = 0;
          if (canvas && !canvasSleepTimer) {
            canvasSleepTimer = setTimeout(() => {
              canvasSleepTimer = 0;
              if (document.hidden && canvas) { canvas.width = 0; canvas.height = 0; }
            }, 35000);
          }
        } else {
          if (canvasSleepTimer) { clearTimeout(canvasSleepTimer); canvasSleepTimer = 0; }
          sync();
          if (canvas) {
            if (!canvas.width || !canvas.height) size();
            if (!timer && !still) tick();
            else draw(performance.now() / 1000);
          }
        }
      };
      document.addEventListener("visibilitychange", onBgVis);
      addEventListener("pagehide", () => {
        clearTimeout(timer);
        if (resizeTimer) { clearTimeout(resizeTimer); resizeTimer = 0; }
        if (resizeRaf) { cancelAnimationFrame(resizeRaf); resizeRaf = 0; }
        if (canvasSleepTimer) clearTimeout(canvasSleepTimer);
        document.removeEventListener("input", onSearchInput, true);
        removeEventListener("resize", onResize);
        removeEventListener("faded-visual-setting", sync);
        removeEventListener("storage", onStorage);
        removeEventListener("focus", onFocus);
        document.removeEventListener("visibilitychange", onBgVis);
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      }, { once: true });
    };
  })();

  // Localized 4-tab filter bar (All / In-Game / Online / Offline) placed right
  // below the search bar without modifying React's .listContentContainer.
  const filterTabs = (() => {
    const MODES = ["all", "ingame", "online", "offline"];
    let lastCountSig = "";
    let currentFilter = "all";

    const EN_LABELS = { all: "All", ingame: "In-Game", online: "Online", offline: "Offline" };
    let labels = EN_LABELS;
    let labelsLang = "en";
    let pendingLabelsLang = "";

    const applyBarLabels = (bar) => {
      if (!bar) return;
      for (const btn of bar.querySelectorAll(".faded-fl-filter-btn[data-filter]")) {
        const lbl = btn.querySelector(".faded-fl-filter-label");
        const want = labels[btn.dataset.filter] || EN_LABELS[btn.dataset.filter];
        if (lbl && lbl.textContent !== want) lbl.textContent = want;
      }
    };

    const ensureLabels = () => {
      const code = resolveLangCode(document.documentElement);
      if (code === labelsLang) return;
      if (code === "en") {
        labelsLang = "en";
        labels = EN_LABELS;
        window.__fadedSetFriendsFoundWord?.("found");
        applyBarLabels(document.querySelector(".faded-fl-filter-bar"));
        return;
      }
      if (pendingLabelsLang === code) return;
      pendingLabelsLang = code;
      loadUiPack(code).then((pack) => {
        if (pendingLabelsLang === code) pendingLabelsLang = "";
        if (!pack?.friends) return;
        if (resolveLangCode(document.documentElement) !== code) return;
        labelsLang = code;
        labels = pack.friends;
        if (pack.friends.found) window.__fadedSetFriendsFoundWord?.(pack.friends.found);
        applyBarLabels(document.querySelector(".faded-fl-filter-bar"));
      }).catch(() => {
        if (pendingLabelsLang === code) pendingLabelsLang = "";
      });
    };

    const detectFilterLabels = () => {
      ensureLabels();
      return labels;
    };

    const parseCount = (groupEl) => {
      if (!groupEl) return 0;
      const badge = groupEl.querySelector(".groupCount");
      if (badge) {
        const n = parseInt((badge.textContent || "").replace(/\D/g, ""), 10);
        if (!Number.isNaN(n)) return n;
      }
      return groupEl.querySelectorAll(".friend").length;
    };

    const ensureBar = () => {
      const anchor = document.querySelector(".socialTabContainer");
      if (!anchor) return null;
      const existing = anchor.parentElement?.querySelectorAll(".faded-fl-filter-bar") || document.querySelectorAll(".faded-fl-filter-bar");
      let bar = existing[0] || null;
      for (let i = 1; i < existing.length; i++) existing[i].remove();
      if (!bar) {
        const L = detectFilterLabels();
        bar = document.createElement("div");
        bar.className = "faded-fl-filter-bar";
        bar.setAttribute("role", "tablist");
        bar.dataset.fadedFlFilterBar = "1";
        for (const mode of MODES) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "faded-fl-filter-btn" + (mode === currentFilter ? " is-active" : "");
          btn.setAttribute("role", "tab");
          btn.setAttribute("aria-selected", mode === currentFilter ? "true" : "false");
          btn.dataset.filter = mode;
          const lbl = document.createElement("span");
          lbl.className = "faded-fl-filter-label";
          lbl.textContent = L[mode];
          btn.append(lbl);
          if (mode !== "all") {
            const cnt = document.createElement("span");
            cnt.className = "faded-fl-filter-count";
            cnt.dataset.count = mode;
            cnt.textContent = "0";
            btn.append(cnt);
          }
          bar.append(btn);
        }
        anchor.after(bar);
      } else if (bar.previousElementSibling !== anchor) {
        anchor.after(bar);
      }
      if (!bar.dataset.fadedBound) {
        bar.dataset.fadedBound = "1";
        bar.addEventListener("click", (e) => {
          const btn = e.target.closest?.(".faded-fl-filter-btn[data-filter]");
          if (!btn) return;
          e.preventDefault();
          setFilter(btn.dataset.filter);
        });
      }
      return bar;
    };

    const setFilter = (mode) => {
      const valid = MODES.includes(mode) ? mode : "all";
      currentFilter = valid;
      document.documentElement.dataset.fadedFlFilter = valid;
      const bar = ensureBar();
      if (bar) {
        for (const btn of bar.querySelectorAll(".faded-fl-filter-btn[data-filter]")) {
          const active = btn.dataset.filter === valid;
          btn.classList.toggle("is-active", active);
          btn.setAttribute("aria-selected", active ? "true" : "false");
        }
      }
      if (valid === "offline") {
        const collapsed = document.querySelector(".friendGroup.offlineFriends .groupName.Collapsed");
        if (collapsed) collapsed.click();
      }
      const scroller = document.querySelector(".friendlistListContainer");
      if (scroller) scroller.scrollTop = 0;
    };

    const updateCounts = (root, bar) => {
      let ingame = 0;
      for (const g of root.querySelectorAll(".friendlistListContainer:not(.rcp-list) .friendGroup.gameGroup")) {
        ingame += parseCount(g);
      }
      const online = parseCount(root.querySelector(".friendlistListContainer:not(.rcp-list) .friendGroup.onlineFriends"));
      const offline = parseCount(root.querySelector(".friendlistListContainer:not(.rcp-list) .friendGroup.offlineFriends"));
      const sig = `${ingame}|${online}|${offline}`;
      if (sig === lastCountSig) return;
      lastCountSig = sig;
      const vals = { ingame, online, offline };
      for (const [k, v] of Object.entries(vals)) {
        const el = bar.querySelector(`.faded-fl-filter-count[data-count="${k}"]`);
        if (el) el.textContent = String(v);
      }
    };

    const syncSearchState = (bar) => {
      const inp = document.querySelector(".TabSearchButton input.friendSearchInput");
      const searching = !!(inp && inp.value.trim().length > 0);
      document.documentElement.classList.toggle("faded-fl-searching", searching);
      const rcpActive = !!document.querySelector("#recent-chats-tab-host.rcp-tab-button.activeTab");
      if (bar) bar.hidden = rcpActive;
    };

    const sync = (root = document) => {
      const bar = ensureBar();
      if (!bar) return;
      if (!document.documentElement.dataset.fadedFlFilter) {
        document.documentElement.dataset.fadedFlFilter = currentFilter;
      }
      updateCounts(root, bar);
      syncSearchState(bar);
    };

    return {
      sync,
      syncSearch: () => syncSearchState(document.querySelector(".faded-fl-filter-bar")),
      setFilter,
    };
  })();

  window.__fadedEnsureFilterTabs = () => filterTabs.sync(document);

  let frame = 0;
  let debounceTimer = 0;
  const queue = () => {
    if (debounceTimer) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = 0;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(document); filterTabs.sync(document); });
    }, 80);
  };
  const onVisualSetting = event => {
    const k = event.detail?.key;
    if (k === "Friends game banners" || k === "In-game friends card" || k === "Language") {
      readFlFlags(true);
      queue();
    }
    if (k === "--faded-setting-fl-profile-opacity") {
      const n = parseFloat(event.detail?.value);
      const t = Number.isNaN(n) ? 35 : Math.min(100, Math.max(0, n));
      const blurPx = t >= 98 ? 0 : Math.round((1 - t / 100) * 18);
      document.documentElement.style.setProperty("--faded-fl-profile-blur", `${blurPx}px`);
      document.documentElement.classList.toggle("faded-fl-profile-clear", t >= 98);
    }
  };

  // Compact list, tiles: a click on a game group's header opens the tile full
  // width (and closes it) instead of Steam's collapse — Steam drops the rows
  // of a collapsed group, and the tile needs them for its faces
  const onTileToggle = (e) => {
    const head = e.target.closest?.(".friendlist.compactView .friendGroup.gameGroup:not(.OtherGamesGroup) > .groupName");
    if (!head || !document.documentElement.classList.contains("faded-fl-games-many")) return;
    e.stopPropagation();
    const g = head.parentElement;
    if (g.dataset.fadedOpen) delete g.dataset.fadedOpen;
    else g.dataset.fadedOpen = "1";
  };

  // Full-width search bar: clicking anywhere inside .TabSearchButton activates
  // Steam's native .searchIconButton / input.friendSearchInput.
  const onSearchBarClick = (e) => {
    const bar = e.target.closest?.(".TabSearchButton");
    if (!bar) return;
    if (e.target.closest?.(".searchIconButton, input.friendSearchInput, .friendSearchClear")) return;
    if (!bar.querySelector("input.friendSearchInput")) {
      bar.querySelector(".searchIconButton")?.click();
    }
  };

  // "Group chats": Steam toggles the section only by its 17 px double arrow;
  // the caption is the drag bar that resizes the section. A click on the
  // caption that didn't drag (moved under 4 px) toggles it too.
  let down = null;
  const onGroupMouseDown = (e) => {
    down = e.target.closest?.(".FriendsListChatSection .voiceRoomDragBar") ? [e.clientX, e.clientY] : null;
  };
  const onGroupClick = (e) => {
    if (!down || !e.target.closest?.(".FriendsListChatSection .voiceRoomDragBar")) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
    down = null;
    if (moved < 4) document.querySelector(".FriendsListChatSection .ToggleGroupChatList")?.click();
  };

  const start = () => {
    if (!document.querySelector(".FriendsListContent")) return false;
    // Millennium marks only the desktop window (MillenniumWindow_FriendsList);
    // the in-game overlay's friends list has the same content without it —
    // sections/friends-list.css takes either class
    document.documentElement.classList.add("faded-friends-list");
    readFlFlags(true);
    paint(document);
    filterTabs.sync(document);
    miniProfileBg();
    bg();
    // rows come and go as friends start and stop playing; a search or a
    // change of the own status rebuilds whole parts of the list — the whole
    // window is watched. Only structure (childList): the attributes and the
    // inline style set here don't retrigger; a game's name changing is a
    // text node swap, so it is caught too.
    const listMo = new MutationObserver(queue);
    const listRoot = document.querySelector(".FriendsListContent") || document.body;
    listMo.observe(listRoot, { childList: true, subtree: true });
    let lastListSync = Date.now();
    const onListVis = () => { if (!document.hidden) { lastListSync = Date.now(); readFlFlags(true); queue(); } };
    const onListFocus = () => {
      if (!document.hidden && Date.now() - lastListSync >= 5000) {
        lastListSync = Date.now();
        readFlFlags(true);
        queue();
      }
    };
    const onListStorage = (e) => { if (!e.key || e.key.startsWith("faded")) readFlFlags(true); };
    const onFilterSearchInput = (e) => { if (e.target.matches?.("input.friendSearchInput")) filterTabs.syncSearch(); };
    const onFilterSearchClear = (e) => { if (e.target.closest?.(".friendSearchClear")) setTimeout(() => filterTabs.syncSearch(), 0); };
    addEventListener("faded-visual-setting", onVisualSetting);
    addEventListener("storage", onListStorage);
    document.addEventListener("click", onTileToggle, true);
    document.addEventListener("click", onSearchBarClick, true);
    document.addEventListener("mousedown", onGroupMouseDown, true);
    document.addEventListener("click", onGroupClick, true);
    document.addEventListener("input", onFilterSearchInput, true);
    document.addEventListener("click", onFilterSearchClear, true);
    document.addEventListener("visibilitychange", onListVis);
    addEventListener("focus", onListFocus);
    addEventListener("pagehide", () => {
      listMo.disconnect();
      if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = 0; }
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      removeEventListener("faded-visual-setting", onVisualSetting);
      removeEventListener("storage", onListStorage);
      document.removeEventListener("click", onTileToggle, true);
      document.removeEventListener("click", onSearchBarClick, true);
      document.removeEventListener("mousedown", onGroupMouseDown, true);
      document.removeEventListener("click", onGroupClick, true);
      document.removeEventListener("input", onFilterSearchInput, true);
      document.removeEventListener("click", onFilterSearchClear, true);
      document.removeEventListener("visibilitychange", onListVis);
      removeEventListener("focus", onListFocus);
    }, { once: true });
    return true;
  };

  // the list mounts after the window; give it a few seconds, then give up
  // (a chat window has none)
  if (!start()) {
    let tries = 0;
    const t = setInterval(() => { if (start() || ++tries > 20) clearInterval(t); }, 500);
    addEventListener("pagehide", () => clearInterval(t), { once: true });
  }
})();
