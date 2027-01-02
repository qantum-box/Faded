// content-shelves.js — "Content" → "Screenshots" grouped by game (the author's idea, 2026-10-05).
// Attached by a Patch to steamcommunity.com/(id|profiles)/<who>/screenshots
// (skin.json). Look — sections/content.css ("Per-game shelves").
//
// Steam shows all screenshots as one mixed "wall". Instead we build
// a shelf per game: icon + title (a link to the per-game filter),
// with a horizontal screenshot carousel below.
//
// Where the data comes from:
// - the game list — from the "Filter by game" filter (#sharedfiles_filterselect_app_…,
//   onclick SelectSharedFilesContentFilter({ 'appid': '…' }));
// - shelf order — first the games of the latest screenshots on the page
//   (every .profile_media_item has data-appid), then the rest of the list;
// - a game's screenshots — the same page with ?appid=<id>&view=grid (50 of them,
//   same site and same session). A shelf loads only when it approaches
//   the viewport (IntersectionObserver) — Steam serves screenshots slowly;
// - images — downscaled copies from the Steam CDN (imw/imh parameters, like
//   Steam), <img loading="lazy">;
// - game icon — common.icon from appinfo at api.steamcmd.net (as in
//   store-logo.js), cached in localStorage for 7 days; no icon — a tile
//   with the first letter of the title.
//
// We group only "All games" of one's own screenshots (browsefilter=myfiles, no
// appid). Filtered by game, "Favorites", or "Manage screenshots" turned on
// (selecting with checkboxes happens on Steam's wall) — Steam's wall stays.

(() => {
  "use strict";

  if (window.__fadedShelves) return;
  window.__fadedShelves = true;

  // sections/content.css keeps Steam's wall hidden until the script decides
  // (shelves or not) — it comes only at full load, and the wall used to flash
  // before the shelves replaced it. Every "no shelves" path shows it at once.
  const ROOT = document.documentElement;
  const keepWall = () => ROOT.classList.add("faded-shelves-off");

  const params = new URLSearchParams(location.search);
  if (!/^\/(id|profiles)\/[^/]+\/screenshots\/?$/.test(location.pathname)) return keepWall();
  if ((params.get("appid") || "0") !== "0") return keepWall();
  if ((params.get("browsefilter") || "myfiles") !== "myfiles") return keepWall();

  const CLASS_ON = "faded-shelves";
  const ICON_CDN = "https://shared.fastly.steamstatic.com/community_assets/images/apps/";
  const CACHE_DAYS = 7;
  // Downscaled copy: Steam itself crops UGC images this way (imw/imh, no padding)
  const THUMB = "?imw=640&imh=360&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false";
  const EN_SHELVES = { prev: "Previous", next: "Next", more: "All screenshots for this game" };
  let L = { ...EN_SHELVES };
  const applyShelvesL10n = () => {
    document.querySelectorAll(".faded-shelf-prev").forEach((b) => { b.setAttribute("aria-label", L.prev); b.title = L.prev; });
    document.querySelectorAll(".faded-shelf-next").forEach((b) => { b.setAttribute("aria-label", L.next); b.title = L.next; });
    document.querySelectorAll(".faded-shelf-more").forEach((a) => { a.textContent = L.more; });
  };
  import("./l10n/resolve.js").then((mod) => {
    if (!mod) return;
    const code = mod.resolveLangCode(ROOT) || "en";
    if (code === "en") return;
    return mod.loadUiPack(code).then((pack) => {
      if (pack && pack.contentShelves) {
        L = { ...EN_SHELVES, ...pack.contentShelves };
        applyShelvesL10n();
      }
    });
  }).catch(() => {});

  const el = (tag, cls, attrs) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };

  // The screenshots page address filtered by game (as Steam does: the current
  // sort and visibility)
  const gameUrl = (appid, extra) => {
    const p = new URLSearchParams(location.search);
    p.set("appid", appid);
    p.set("browsefilter", "myfiles");
    if (!p.get("sort")) p.set("sort", "newestfirst");
    for (const [k, v] of Object.entries(extra || {})) p.set(k, v);
    return location.pathname + "?" + p;
  };

  // ---------- game icons ----------
  const cacheGet = (key) => {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      if (v && Date.now() - v.t < CACHE_DAYS * 864e5) return v;
    } catch (e) { /* storage unavailable — no cache */ }
    return null;
  };
  const cacheSet = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), value })); } catch (e) { /* no cache */ }
  };

  // Icon address or null (no icon); undefined — the service is unavailable
  const iconUrl = async (appid) => {
    const key = "faded-icon-v1-" + appid;
    const cached = cacheGet(key);
    if (cached) return cached.value;
    try {
      const r = await fetch("https://api.steamcmd.net/v1/info/" + appid);
      if (!r.ok) return undefined;
      const j = await r.json();
      const hash = j?.data?.[appid]?.common?.icon;
      const url = hash ? ICON_CDN + appid + "/" + hash + ".jpg" : null;
      cacheSet(key, url);
      return url;
    } catch (e) {
      return undefined;
    }
  };

  const fillIcon = async (box, appid, name) => {
    const url = await iconUrl(appid);
    if (url) {
      const img = el("img", "faded-shelf-icon-img", { alt: "", decoding: "async" });
      img.onload = () => box.classList.add("is-ready");
      img.onerror = () => img.remove();
      img.src = url;
      box.append(img);
    }
    // the letter sits under the image: visible while the image loads or if there is none
    box.dataset.letter = (name.trim()[0] || "?").toUpperCase();
  };

  // ---------- game screenshots ----------
  const parseShots = (html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const shots = [...doc.querySelectorAll(".profile_media_item[data-publishedfileid]")].map((a) => {
      const bg = a.querySelector(".imgWallItem")?.getAttribute("style") || "";
      const src = (bg.match(/url\(['"]?([^'")]+)['"]?\)/) || [])[1];
      return {
        id: a.dataset.publishedfileid,
        href: a.getAttribute("href"),
        aspect: Math.min(Math.max(parseFloat(a.dataset.desiredAspect) || 16 / 9, 1), 2.4),
        src: src ? src.split("?")[0] + THUMB : null,
      };
    }).filter((s) => s.src);
    const hasMore = !!doc.querySelector(".pagingPageLinks a.pagingPageLink");
    return { shots, hasMore };
  };

  // Steam answers a burst of simultaneous requests with empty pages —
  // load at most two shelves at once, re-request an empty response
  const MAX_PARALLEL = 2;
  const RETRIES = 2;
  const queue = [];
  let active = 0;
  const enqueue = (shelf) => { queue.push(shelf); pump(); };
  const pump = () => {
    while (active < MAX_PARALLEL && queue.length) {
      active++;
      loadShelf(queue.shift()).finally(() => { active--; pump(); });
    }
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const fetchShots = async (appid) => {
    for (let i = 0; ; i++) {
      const r = await fetch(gameUrl(appid, { view: "grid", p: "1" }), { credentials: "include" });
      const res = r.ok ? parseShots(await r.text()) : null;
      if (res && res.shots.length) return res;
      if (i >= RETRIES) { if (res) return res; throw new Error(r.status); }
      await wait(800 * (i + 1));
    }
  };

  const loadShelf = async (shelf) => {
    const { appid } = shelf.dataset;
    const track = shelf.querySelector(".faded-shelf-track");
    try {
      const { shots, hasMore } = await fetchShots(appid);
      track.textContent = "";
      for (const s of shots) {
        const a = el("a", "faded-shot", { href: s.href, "data-publishedfileid": s.id });
        a.style.setProperty("--faded-shot-aspect", s.aspect);
        const img = el("img", "faded-shot-img", { alt: "", loading: "lazy", decoding: "async" });
        img.onload = () => a.classList.add("is-ready");
        img.src = s.src;
        a.append(img);
        track.append(a);
      }
      if (hasMore) {
        const more = el("a", "faded-shot faded-shot-more", { href: gameUrl(appid), "aria-label": L.more, title: L.more });
        more.append(el("span", "faded-shot-more-icon"));
        track.append(more);
      }
      shelf.classList.toggle("is-empty", !shots.length);
    } catch (e) {
      shelf.classList.add("is-error");
    }
    shelf.classList.remove("is-loading");
    updateNav(shelf);
  };

  // ---------- carousel ----------
  const updateNav = (shelf) => {
    const t = shelf.querySelector(".faded-shelf-track");
    const max = t.scrollWidth - t.clientWidth;
    shelf.classList.toggle("can-prev", t.scrollLeft > 2);
    shelf.classList.toggle("can-next", t.scrollLeft < max - 2);
  };

  const scrollShelf = (shelf, dir) => {
    const t = shelf.querySelector(".faded-shelf-track");
    // "Performance: Low" (--faded-motion: 0) — a plain jump
    const still = getComputedStyle(document.documentElement).getPropertyValue("--faded-motion").trim() === "0";
    t.scrollBy({ left: dir * t.clientWidth * 0.85, behavior: still ? "auto" : "smooth" });
  };

  const buildShelf = (game) => {
    const shelf = el("section", "faded-shelf is-loading", { "data-appid": game.appid });

    const head = el("header", "faded-shelf-head");
    const title = el("a", "faded-shelf-title", { href: gameUrl(game.appid) });
    const icon = el("span", "faded-shelf-icon");
    const name = el("span", "faded-shelf-name");
    name.textContent = game.name;
    title.append(icon, name);

    const nav = el("div", "faded-shelf-nav");
    const prev = el("button", "faded-shelf-arrow faded-shelf-prev", { type: "button", "aria-label": L.prev, title: L.prev });
    const next = el("button", "faded-shelf-arrow faded-shelf-next", { type: "button", "aria-label": L.next, title: L.next });
    prev.addEventListener("click", () => scrollShelf(shelf, -1));
    next.addEventListener("click", () => scrollShelf(shelf, 1));
    nav.append(prev, next);
    head.append(title, nav);

    const track = el("div", "faded-shelf-track");
    // placeholders while Steam serves the game page
    for (let i = 0; i < 4; i++) track.append(el("span", "faded-shot faded-shot-skeleton"));
    let raf = 0;
    track.addEventListener("scroll", () => {
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; updateNav(shelf); });
    }, { passive: true });

    shelf.append(head, track);
    fillIcon(icon, game.appid, game.name);
    return shelf;
  };

  // ---------- assembly ----------
  const ready = (fn) =>
    document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn();

  ready(() => {
    const wall = document.querySelector("#image_wall");
    const controls = document.querySelector("#ScreenshotManagementControlsTop");
    if (!wall || !controls) return keepWall();

    const games = [...document.querySelectorAll("#sharedfiles_filterselect_app_filterable .option")]
      .map((o) => ({
        appid: ((o.getAttribute("onclick") || "").match(/'appid'\s*:\s*'(\d+)'/) || [])[1],
        name: o.textContent.trim(),
      }))
      .filter((g) => g.appid && g.appid !== "0");
    if (!games.length) return keepWall();

    // Order: games of the latest screenshots (the wall goes newest to oldest) come first
    const recent = [...new Set([...wall.querySelectorAll(".profile_media_item[data-appid]")].map((a) => a.dataset.appid))];
    const rank = (g) => { const i = recent.indexOf(g.appid); return i < 0 ? recent.length : i; };
    games.sort((a, b) => rank(a) - rank(b));

    const list = el("div", "faded-shelves-list");
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        enqueue(e.target);
      }
    }, { rootMargin: "600px 0px" });

    for (const g of games) {
      const shelf = buildShelf(g);
      list.append(shelf);
      io.observe(shelf);
    }
    controls.after(list);

    // Steam's wall is hidden — its scroll-loading isn't needed
    const infinite = window.InfiniteScrollingCheckForMoreContent;
    const setOn = (on) => {
      ROOT.classList.toggle(CLASS_ON, on);
      ROOT.classList.toggle("faded-shelves-off", !on);
      if (typeof infinite !== "function") return;
      if (on) window.removeEventListener("scroll", infinite, false);
      else window.addEventListener("scroll", infinite, { passive: true });
    };
    setOn(true);

    // "Manage screenshots" — selecting with checkboxes on Steam's wall: show it
    document.querySelector("#ScreenshotManagementToggle")?.addEventListener("click", () => setOn(false));

    let resizeRaf = 0;
    const onResize = () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        const shelves = [...list.querySelectorAll(".faded-shelf")];
        const reads = shelves.map((shelf) => {
          const t = shelf.querySelector(".faded-shelf-track");
          return { shelf, prev: t.scrollLeft > 2, next: t.scrollLeft < (t.scrollWidth - t.clientWidth) - 2 };
        });
        for (const r of reads) {
          r.shelf.classList.toggle("can-prev", r.prev);
          r.shelf.classList.toggle("can-next", r.next);
        }
      });
    };
    addEventListener("resize", onResize, { passive: true });
    addEventListener("pagehide", () => {
      io.disconnect();
      if (resizeRaf) { cancelAnimationFrame(resizeRaf); resizeRaf = 0; }
      removeEventListener("resize", onResize);
      if (typeof infinite === "function") window.removeEventListener("scroll", infinite, false);
      queue.length = 0;
    }, { once: true });
  });
})();
