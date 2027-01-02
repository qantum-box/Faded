// faded-nonsteam.js — Faded Non-Steam Game Adder + 1-click permanent Web Cover / Hero / Icon
// downloader, opened from the top "+" Add Game menu via BroadcastChannel("faded-fab").
import { resolveLangCode, loadUiPack, formatTpl } from "./l10n/resolve.js";
(() => {
  "use strict";
  if (window.__fadedNonSteam) return;
  window.__fadedNonSteam = true;

  const EN_T = {
    title: "Add Non-Steam Game",
    subtitle: "Enter game details and customize library artwork",
    tabAdd: "Add New Game",
    tabExisting: "Existing Games",
    close: "Close",
    nameLabel: "Game Name",
    namePlaceholder: "e.g. Hollow Knight, Valorant…",
    exeLabel: ".exe File Path",
    exeHint: "Right-click → Copy as path",
    steamNative: "Pick in Steam",
    steamNativeTitle: "Open Steam's standard dialog",
    existingLabel: "Select Non-Steam Game",
    existingEmpty: "No non-Steam games found",
    existingNote: "Search background, cover and icon online or pick a local file.",
    existingNoteEmpty: "Add a non-Steam game first on the 'Add New Game' tab.",
    searchLabel: "Search Web Artwork",
    searchPlaceholder: "Game name to search…",
    searchBtn: "Search Web",
    statusDefault: "Selected artwork is downloaded once and saved locally.",
    resHero: "Background",
    resCover: "Cover",
    resIcon: "Icon",
    trayTitle: "Library Artwork",
    selectedCount: "{n} / 3 selected",
    heroName: "Background (Hero)",
    heroDim: "1920 × 620 recommended",
    fileShort: "File",
    clearTitle: "Clear image",
    coverName: "Cover (Library)",
    coverDim: "600 × 900 vertical",
    filePick: "Choose File",
    iconName: "Icon (Sidebar)",
    iconDim: "256 × 256 square",
    footNote: "Changes are saved locally to your Steam shortcuts.",
    cancel: "Cancel",
    saveAdd: "Add & Save Game",
    saveArt: "Save Artwork",
    emptyNoRes: "No results — choose a file on the right.",
    emptyLoadErr: "Failed to load — choose a file.",
    localSelected: "Local file selected: {name}",
    enterName: "Enter a game name first.",
    searching: "Searching web artwork for “{term}”…",
    foundCount: "{n} images found. Pick yours, then press Save.",
    noExactMatch: "{n} related results found, but no exact match — choose manually.",
    notFound: "No automatic results — pick your own file on the right.",
    enterNameExe: "Please enter both game name and .exe path.",
    adding: "Adding game to Steam library…",
    addApiErr: "Steam AddShortcut API unavailable — use 'Pick in Steam'.",
    addIdErr: "Game added, but its ID could not be read.",
    selectExisting: "Select a non-Steam game from the list.",
    applying: "Downloading and saving artwork…",
    doneSaved: "Done! {n} artwork file(s) saved.",
    savePartial: "{ok}/{total} saved. Failed: {failed}",
    iconNeedsPath: "Icon (requires local file path)",
    errDownload: "download failed",
    errSave: "save failed",
    doneAdded: "Game added to library!",
    failed: "Operation failed.",
    imgErr: "Failed to download image",
    artApiErr: "SteamClient.Apps.SetCustomArtworkForApp unavailable.",
  };
  let T = EN_T;

  async function loadModalStrings() {
    try {
      const code = resolveLangCode(document.documentElement);
      if (code === "en") return EN_T;
      const pack = await loadUiPack(code);
      return pack?.nonsteam ? { ...EN_T, ...pack.nonsteam } : EN_T;
    } catch {
      return EN_T;
    }
  }

  const SHORTCUT_TYPE = 1073741824;
  let activeModal = null;

  const SVG_CLOSE = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>`;
  const SVG_SEARCH = `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="M13.2 13.2L17 17"/></svg>`;
  const SVG_IMAGE = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15.5l-4.5-4.5-6.5 6.5L7 14.5 3 18.5"/></svg>`;
  const SVG_CLEAR = `<svg viewBox="0 0 14 14" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg>`;

  const shared = () => {
    try { return window.opener && window.opener.appStore ? window.opener : null; } catch { return null; }
  };
  const esc = s => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  const getNonSteamApps = () => {
    const o = shared();
    if (!o?.appStore?.allApps) return [];
    return o.appStore.allApps
      .filter(a => a && a.app_type === SHORTCUT_TYPE)
      .sort((a, b) => String(a.display_name || "").localeCompare(String(b.display_name || "")));
  };

  const cleanPath = raw => String(raw || "").trim().replace(/^["']+|["']+$/g, "").trim();
  const dirOfPath = p => {
    const idx = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));
    return idx > 0 ? p.slice(0, idx) : "";
  };
  const baseNameOfPath = p => {
    const idx = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));
    return (idx >= 0 ? p.slice(idx + 1) : p).replace(/\.exe$/i, "").replace(/[_-]+/g, " ").trim();
  };

  async function urlToPngBase64(url, maxW, maxH, fit = false) {
    let bmp = null;
    try {
      const res = await fetch(url, { credentials: "omit" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const blob = await res.blob();
      bmp = await createImageBitmap(blob);
    } catch {
      bmp = await new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(T.imgErr));
        img.src = url;
      });
    }
    try {
      const iw = bmp.naturalWidth || bmp.width || 1;
      const ih = bmp.naturalHeight || bmp.height || 1;
      let cw, ch, sx = 0, sy = 0, sw = iw, sh = ih;
      if (fit === true || fit === "square") {
        const side = Math.min(iw, ih);
        sx = Math.round((iw - side) / 2);
        sy = Math.round((ih - side) / 2);
        sw = sh = side;
        cw = ch = Math.min(maxW, side);
      } else if (fit === "cover") {
        const srcRatio = iw / ih;
        const dstRatio = maxW / maxH;
        if (srcRatio > dstRatio) {
          sw = Math.round(ih * dstRatio);
          sx = Math.round((iw - sw) / 2);
        } else if (srcRatio < dstRatio) {
          sh = Math.round(iw / dstRatio);
          sy = Math.round((ih - sh) / 2);
        }
        const scale = Math.min(1, maxW / sw, maxH / sh);
        cw = Math.max(1, Math.round(sw * scale));
        ch = Math.max(1, Math.round(sh * scale));
      } else {
        const scale = Math.min(1, maxW / iw, maxH / ih);
        cw = Math.max(1, Math.round(iw * scale));
        ch = Math.max(1, Math.round(ih * scale));
      }
      const cv = document.createElement("canvas");
      cv.width = cw; cv.height = ch;
      const ctx = cv.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, cw, ch);
      const dataUrl = cv.toDataURL("image/png");
      cv.width = 0; cv.height = 0;
      return dataUrl.replace(/^data:image\/png;base64,/, "");
    } finally {
      if (bmp && typeof bmp.close === "function") try { bmp.close(); } catch {}
    }
  }

  async function fileToPngBase64(file, maxW, maxH, square = false) {
    const u = URL.createObjectURL(file);
    try { return await urlToPngBase64(u, maxW, maxH, square); }
    finally { URL.revokeObjectURL(u); }
  }

  // ── Title normalization & strict relevance scoring ──────────────────────────
  const ROMAN_MAP = Object.freeze({ ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10" });
  const STOPWORDS = new Set(["the", "of", "a", "an", "and", "for", "to", "in", "on", "game", "edition", "pc", "windows"]);
  const NOISE_RE = /\b(soundtrack|ost|artbook|art\s+book|asmr|guide|wiki|companion|wallpaper|demo|trailer|music\s+of|pre-release|list\s+of|franchise|series|season\s+pass|dlc|expansion|content\s+pack|upgrade\s+pack)\b/i;
  const HARD_NOISE_RE = /\b(guide|wiki|companion|wallpaper|music\s+of|pre-release|list\s+of|franchise|series|asmr)\b/i;

  function parseTitle(raw) {
    const clean = String(raw || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[™®©]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    const rawTokens = clean ? clean.split(/\s+/).map((t, idx) => {
      if (t in ROMAN_MAP && (t !== "v" || idx > 0) && (t !== "x" || idx > 0)) return ROMAN_MAP[t];
      return t;
    }) : [];
    const norm = rawTokens.join(" ");
    const tokens = rawTokens.filter(t => t && !STOPWORDS.has(t));
    const numbers = tokens.filter(t => /^\d+$/.test(t));
    return { norm, tokens, numbers };
  }

  function scoreCandidate(query, title, meta = {}) {
    const q = parseTitle(query);
    const c = parseTitle(title);
    if (!q.norm || !c.norm) return { score: 0, tier: "reject" };

    const qSet = new Set(q.tokens);
    const cSet = new Set(c.tokens);
    const noiseInQuery = NOISE_RE.test(query);
    const hasNoise = !noiseInQuery && NOISE_RE.test(title);
    const hasHardNoise = !noiseInQuery && (HARD_NOISE_RE.test(title) || HARD_NOISE_RE.test(meta.desc || ""));

    if (hasHardNoise) return { score: 0, tier: "reject" };
    if (meta.source === "App Store" && meta.genre && meta.genre !== "Games") {
      return { score: 0, tier: "reject" };
    }

    // Sequel/number check: every explicit number in query must exist in candidate.
    for (const num of q.numbers) {
      if (!cSet.has(num)) return { score: 0, tier: "reject" };
    }
    const extraNumber = c.numbers.some(num => !qSet.has(num));

    let hits = 0;
    for (const t of qSet) {
      if (cSet.has(t)) hits++;
    }
    const qCount = Math.max(1, qSet.size);
    const cCount = Math.max(1, cSet.size);
    const coverage = hits / qCount;
    const precision = hits / cCount;

    // Multi-word queries must match at least 2 significant tokens (eliminates single-word accidents).
    if (qSet.size >= 2 && hits < 2) return { score: 0, tier: "reject" };
    if (coverage < 0.75) return { score: 0, tier: "reject" };

    // Wikipedia fallback requires full query match and high precision.
    if (meta.source === "Wikipedia" && (coverage < 1 || precision < 0.6)) {
      return { score: 0, tier: "reject" };
    }

    const rawScore = coverage * 0.68 + precision * 0.32;
    const score = hasNoise ? Math.min(rawScore * 0.5, 0.44) : rawScore;

    if (!hasNoise && !extraNumber && (q.norm === c.norm || (coverage === 1 && precision === 1))) {
      return { score: 1, tier: "exact" };
    }
    if (!hasNoise && !extraNumber && coverage === 1 && precision >= 0.65) {
      return { score, tier: "high" };
    }
    // Non-Steam extra/soundtrack or mismatched sequel numbers never auto-select.
    return { score, tier: "partial" };
  }

  const TIER_RANK = Object.freeze({ exact: 3, high: 2, partial: 1 });
  const SOURCE_RANK = Object.freeze({ Steam: 3, "App Store": 2, Wikipedia: 1 });

  function sortCandidates(arr) {
    arr.sort((a, b) =>
      (TIER_RANK[b.tier] || 0) - (TIER_RANK[a.tier] || 0)
      || (SOURCE_RANK[b.source] || 0) - (SOURCE_RANK[a.source] || 0)
      || (b.score || 0) - (a.score || 0)
      || (b.assetRank || 0) - (a.assetRank || 0)
    );
    return arr;
  }

  // Zero-API-key, CORS-safe PC-first web search (credentials: "omit" on every request):
  //   1) Steam App ID via Wikidata (P1733) + CheapShark -> official shared.steamstatic.com CDN
  //   2) Apple iTunes (Games only, strictly filtered) -> secondary icon/cover/screenshot fallback
  //   3) Wikipedia (strict exact/high match only) -> last-resort fallback
  // Note: store.steampowered.com/api/storesearch/ is CORS-blocked from steamloopback.host in CEF.
  async function searchWebArt(query) {
    const q = String(query || "").trim();
    if (!q) return { covers: [], heroes: [], icons: [] };
    const covers = [], heroes = [], icons = [];
    const seen = new Set();
    const seenSteamIds = new Set();

    const pushUniq = (arr, bucketKey, item) => {
      const key = bucketKey + ":" + item.url;
      if (!item.url || seen.has(key)) return;
      seen.add(key);
      arr.push(item);
    };

    const pushSteamApp = (rawId, rawTitle, matchInfo) => {
      const id = String(rawId || "").trim();
      if (!/^\d+$/.test(id) || seenSteamIds.has(id)) return;
      seenSteamIds.add(id);
      const title = String(rawTitle || q).trim();
      const cdn = `https://shared.steamstatic.com/store_item_assets/steam/apps/${id}`;
      const base = { title, source: "Steam", score: matchInfo.score, tier: matchInfo.tier, label: `${title} · Steam` };
      pushUniq(heroes, "h", { ...base, url: `${cdn}/library_hero.jpg`, assetRank: 3 });
      pushUniq(heroes, "h", { ...base, url: `${cdn}/header.jpg`, assetRank: 2 });
      pushUniq(covers, "c", { ...base, url: `${cdn}/library_600x900.jpg`, assetRank: 3 });
      pushUniq(covers, "c", { ...base, url: `${cdn}/header.jpg`, assetRank: 2 });
      pushUniq(icons, "i", { ...base, url: `${cdn}/header.jpg`, assetRank: 3 });
      pushUniq(icons, "i", { ...base, url: `${cdn}/capsule_231x87.jpg`, assetRank: 1 });
    };

    const jobs = [
      // 1a) Wikidata P1733 (Steam App ID) — CORS origin=*, reliable for PC / indie / F2P games
      (async () => {
        const sr = await fetch(
          `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(q)}&language=en&format=json&origin=*&limit=6`,
          { credentials: "omit" }
        );
        if (!sr.ok) return;
        const sData = await sr.json();
        const searchItems = Array.isArray(sData?.search) ? sData.search : [];
        if (!searchItems.length) return;
        const fallbackMeta = new Map();
        const ids = [];
        for (const it of searchItems) {
          if (!it?.id) continue;
          ids.push(it.id);
          fallbackMeta.set(it.id, {
            label: it.display?.label?.value || it.label || "",
            desc: it.display?.description?.value || it.description || "",
          });
        }
        if (!ids.length) return;
        const er = await fetch(
          `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(ids.join("|"))}&props=labels|descriptions|claims&languages=en&format=json&origin=*`,
          { credentials: "omit" }
        );
        if (!er.ok) return;
        const eData = await er.json();
        const entities = eData?.entities || {};
        for (const id of ids) {
          const ent = entities[id];
          const steamId = ent?.claims?.P1733?.[0]?.mainsnak?.datavalue?.value;
          if (!steamId) continue;
          const fb = fallbackMeta.get(id) || {};
          const title = ent?.labels?.en?.value || fb.label || "";
          const desc = ent?.descriptions?.en?.value || fb.desc || "";
          const match = scoreCandidate(q, title, { source: "Steam", desc });
          if (match.tier === "reject") continue;
          pushSteamApp(steamId, title, match);
        }
      })().catch(() => {}),

      // 1b) CheapShark — CORS-open PC catalog supplement for paid Steam App IDs
      fetch(
        `https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(q)}&limit=6`,
        { credentials: "omit" }
      )
        .then(r => r.ok ? r.json() : null)
        .then(list => {
          if (!Array.isArray(list)) return;
          for (const it of list) {
            if (!it?.steamAppID || !it?.external) continue;
            const match = scoreCandidate(q, it.external, { source: "Steam" });
            if (match.tier === "reject") continue;
            pushSteamApp(it.steamAppID, it.external, match);
          }
        }).catch(() => {}),

      // 2) Apple iTunes Software Search (Games only, strictly title-matched)
      fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=software&limit=6`,
        { credentials: "omit" }
      )
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          for (const it of (data?.results || []).slice(0, 6)) {
            const title = String(it?.trackName || "").trim();
            const match = scoreCandidate(q, title, { source: "App Store", genre: it?.primaryGenreName || "" });
            if (match.tier === "reject") continue;
            const base = { title, source: "App Store", score: match.score, tier: match.tier, label: `${title} · App Store` };
            const icon512 = it.artworkUrl512 || (it.artworkUrl100 ? String(it.artworkUrl100).replace(/100x100bb/i, "512x512bb") : "");
            if (icon512) {
              pushUniq(icons, "i", { ...base, url: icon512, assetRank: 2 });
              pushUniq(covers, "c", { ...base, url: icon512, assetRank: 1 });
            }
            for (const sc of (it.screenshotUrls || []).slice(0, 2)) {
              const hi = String(sc).replace(/\d+x\d+bb/i, "1280x720bb");
              pushUniq(heroes, "h", { ...base, url: hi, assetRank: 1 });
            }
          }
        }).catch(() => {}),

      // 3) Wikipedia MediaWiki API (strict match fallback only)
      fetch(
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q + " video game")}&gsrlimit=6&prop=pageimages&piprop=original|thumbnail&pithumbsize=1000&format=json&origin=*`,
        { credentials: "omit" }
      )
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          const pages = Object.values(data?.query?.pages || {});
          for (const p of pages) {
            const src = p.original?.source || p.thumbnail?.source;
            if (!src || /\.svg(?:$|\?)/i.test(src)) continue;
            const title = String(p?.title || "").trim();
            const match = scoreCandidate(q, title, { source: "Wikipedia" });
            if (match.tier === "reject") continue;
            const base = { title, source: "Wikipedia", score: match.score, tier: match.tier, label: `${title} · Wikipedia` };
            pushUniq(covers, "c", { ...base, url: src, assetRank: 0 });
            pushUniq(heroes, "h", { ...base, url: src, assetRank: 0 });
            pushUniq(icons, "i", { ...base, url: p.thumbnail?.source || src, assetRank: 0 });
          }
        }).catch(() => {}),
    ];

    await Promise.allSettled(jobs);
    return {
      covers: sortCandidates(covers).slice(0, 10),
      heroes: sortCandidates(heroes).slice(0, 10),
      icons: sortCandidates(icons).slice(0, 10),
    };
  }

  async function applySteamArtwork(appid, { cover, hero, icon }) {
    const o = shared();
    const apps = o?.SteamClient?.Apps;
    if (!apps || typeof apps.SetCustomArtworkForApp !== "function") {
      throw new Error(T.artApiErr);
    }
    const id = Number(appid);
    const setOne = async (source, assetType, maxW, maxH, square, slotLabel) => {
      let b64;
      try {
        b64 = source instanceof File
          ? await fileToPngBase64(source, maxW, maxH, square)
          : await urlToPngBase64(source, maxW, maxH, square);
      } catch {
        throw new Error(`${slotLabel} (${T.errDownload})`);
      }
      try {
        try { if (typeof apps.ClearCustomArtworkForApp === "function") await apps.ClearCustomArtworkForApp(id, assetType); } catch {}
        await apps.SetCustomArtworkForApp(id, b64, "png", assetType);
      } catch {
        throw new Error(`${slotLabel} (${T.errSave})`);
      }
      return true;
    };
    let ok = 0;
    let total = 0;
    const failed = [];
    if (cover) {
      total++;
      try {
        await setOne(cover, 0, 600, 900, false, T.resCover);
        ok++;
      } catch (err) {
        failed.push(err?.message || `${T.resCover} (${T.errSave})`);
      }
      try { await setOne(cover, 3, 920, 430, false, T.resCover); } catch {}
    }
    if (hero) {
      total++;
      try {
        await setOne(hero, 1, 1920, 620, "cover", T.resHero);
        ok++;
      } catch (err) {
        failed.push(err?.message || `${T.resHero} (${T.errSave})`);
      }
    }
    if (icon) {
      total++;
      // Steam's SetCustomArtworkForApp does not support eAssetType 4 (icons);
      // Steam expects SteamClient.Apps.SetShortcutIcon(appid, absoluteFilePath).
      failed.push(T.iconNeedsPath);
    }
    if (ok > 0) {
      try {
        const ov = o.appStore.GetAppOverviewByAppID(id);
        if (ov) ov.rt_custom_image_mtime = Math.floor(Date.now() / 1000);
      } catch {}
      try { window.dispatchEvent(new CustomEvent("faded-hero-gif-change")); } catch {}
    }
    return { ok, total, failed };
  }

  function resetRootScroll() {
    try {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch {}
  }

  function closeModal() {
    if (!activeModal) return;
    const m = activeModal; activeModal = null;
    try { m.cleanup(); } catch {}
    resetRootScroll();
  }

  async function openNonSteamModal() {
    closeModal();
    T = await loadModalStrings();
    const shortcuts = getNonSteamApps();

    const overlay = document.createElement("div");
    overlay.id = "faded-nonsteam-overlay";
    overlay.className = "faded-ns-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "faded-ns-title");
    overlay.innerHTML = `
      <div class="faded-ns-modal">
        <div class="faded-ns-head">
          <div class="faded-ns-head-left">
            <h2 id="faded-ns-title" class="faded-ns-title">${esc(T.title)}</h2>
            <p class="faded-ns-subtitle">${esc(T.subtitle)}</p>
          </div>
          <div class="faded-ns-head-right">
            <div class="faded-ns-seg" role="tablist">
              <button type="button" class="faded-ns-seg-btn is-active" role="tab" aria-selected="true" data-ns-tab="add">${esc(T.tabAdd)}</button>
              <button type="button" class="faded-ns-seg-btn" role="tab" aria-selected="false" data-ns-tab="existing">${esc(T.tabExisting)} (<span class="faded-ns-num">${shortcuts.length}</span>)</button>
            </div>
            <button type="button" class="faded-ns-close" aria-label="${esc(T.close)}">${SVG_CLOSE}</button>
          </div>
        </div>

        <div class="faded-ns-body">
          <div class="faded-ns-left">
            <div class="faded-ns-pane" data-ns-pane="add">
              <label class="faded-ns-field">
                <span class="faded-ns-label">${esc(T.nameLabel)}</span>
                <input type="text" class="faded-ns-input" data-ns="name" placeholder="${esc(T.namePlaceholder)}" autocomplete="off" />
              </label>
              <label class="faded-ns-field">
                <span class="faded-ns-label-row">
                  <span class="faded-ns-label">${esc(T.exeLabel)}</span>
                  <span class="faded-ns-hint">${esc(T.exeHint)}</span>
                </span>
                <div class="faded-ns-row">
                  <input type="text" class="faded-ns-input" data-ns="exe" placeholder='C:\\Games\\MyGame\\Game.exe' autocomplete="off" />
                  <button type="button" class="faded-ns-btn-secondary" data-ns="steam-native" title="${esc(T.steamNativeTitle)}">${esc(T.steamNative)}</button>
                </div>
              </label>
            </div>

            <div class="faded-ns-pane" data-ns-pane="existing" hidden>
              <label class="faded-ns-field">
                <span class="faded-ns-label">${esc(T.existingLabel)}</span>
                <select class="faded-ns-input faded-ns-select" data-ns="existing-app">
                  ${shortcuts.length
                    ? shortcuts.map(a => `<option value="${a.appid}">${esc(a.display_name)}</option>`).join("")
                    : `<option value="">${esc(T.existingEmpty)}</option>`}
                </select>
              </label>
              <p class="faded-ns-existing-note">${esc(shortcuts.length ? T.existingNote : T.existingNoteEmpty)}</p>
            </div>

            <hr class="faded-ns-divider" />

            <div class="faded-ns-search-block">
              <label class="faded-ns-field">
                <span class="faded-ns-label">${esc(T.searchLabel)}</span>
                <div class="faded-ns-row">
                  <div class="faded-ns-search-wrap">
                    <span class="faded-ns-search-icon">${SVG_SEARCH}</span>
                    <input type="text" class="faded-ns-input faded-ns-search-input" data-ns="query" placeholder="${esc(T.searchPlaceholder)}" autocomplete="off" />
                  </div>
                  <button type="button" class="faded-ns-btn-find" data-ns="search">${esc(T.searchBtn)}</button>
                </div>
              </label>
              <div class="faded-ns-status" data-ns="status">${esc(T.statusDefault)}</div>

              <div class="faded-ns-results" data-ns="results" hidden>
                <div class="faded-ns-res-tabs" role="tablist">
                  <button type="button" class="faded-ns-res-tab is-active" data-ns-res-tab="hero">${esc(T.resHero)} (<span class="faded-ns-num" data-ns-res-count="hero">0</span>)</button>
                  <button type="button" class="faded-ns-res-tab" data-ns-res-tab="cover">${esc(T.resCover)} (<span class="faded-ns-num" data-ns-res-count="cover">0</span>)</button>
                  <button type="button" class="faded-ns-res-tab" data-ns-res-tab="icon">${esc(T.resIcon)} (<span class="faded-ns-num" data-ns-res-count="icon">0</span>)</button>
                </div>
                <div class="faded-ns-res-grid faded-ns-res-grid--hero" data-ns-list="hero"></div>
                <div class="faded-ns-res-grid faded-ns-res-grid--cover" data-ns-list="cover" hidden></div>
                <div class="faded-ns-res-grid faded-ns-res-grid--icon" data-ns-list="icon" hidden></div>
              </div>
            </div>
          </div>

          <div class="faded-ns-right">
            <div class="faded-ns-tray">
              <div class="faded-ns-tray-head">
                <span class="faded-ns-tray-title">${esc(T.trayTitle)}</span>
                <span class="faded-ns-tray-count" data-ns="count">${esc(formatTpl(T.selectedCount, { n: 0 }))}</span>
              </div>

              <div class="faded-ns-slot faded-ns-slot--hero" data-ns-slot="hero">
                <img class="faded-ns-slot-img" data-ns-preview="hero" alt="" hidden />
                <div class="faded-ns-slot-placeholder">
                  <span class="faded-ns-slot-icon">${SVG_IMAGE}</span>
                  <span class="faded-ns-slot-name">${esc(T.heroName)}</span>
                  <span class="faded-ns-slot-dim">${esc(T.heroDim)}</span>
                </div>
                <div class="faded-ns-slot-top-actions">
                  <label class="faded-ns-slot-file">${esc(T.fileShort)}<input type="file" accept="image/*" data-ns-file="hero" hidden /></label>
                  <button type="button" class="faded-ns-slot-clear" data-ns-clear="hero" title="${esc(T.clearTitle)}" aria-label="${esc(T.clearTitle)}" hidden>${SVG_CLEAR}</button>
                </div>
              </div>

              <div class="faded-ns-slots-row">
                <div class="faded-ns-slot faded-ns-slot--cover" data-ns-slot="cover">
                  <div class="faded-ns-slot-media">
                    <img class="faded-ns-slot-img" data-ns-preview="cover" alt="" hidden />
                    <div class="faded-ns-slot-placeholder">
                      <span class="faded-ns-slot-icon">${SVG_IMAGE}</span>
                      <span class="faded-ns-slot-name">${esc(T.coverName)}</span>
                      <span class="faded-ns-slot-dim">${esc(T.coverDim)}</span>
                    </div>
                    <button type="button" class="faded-ns-slot-clear" data-ns-clear="cover" title="${esc(T.clearTitle)}" aria-label="${esc(T.clearTitle)}" hidden>${SVG_CLEAR}</button>
                  </div>
                  <label class="faded-ns-slot-btn">${esc(T.filePick)}<input type="file" accept="image/*" data-ns-file="cover" hidden /></label>
                </div>

                <div class="faded-ns-slot faded-ns-slot--icon" data-ns-slot="icon">
                  <div class="faded-ns-slot-media">
                    <div class="faded-ns-icon-frame">
                      <img class="faded-ns-slot-img" data-ns-preview="icon" alt="" hidden />
                      <span class="faded-ns-slot-icon faded-ns-slot-icon--inner">${SVG_IMAGE}</span>
                    </div>
                    <div class="faded-ns-slot-placeholder faded-ns-slot-placeholder--icon">
                      <span class="faded-ns-slot-name">${esc(T.iconName)}</span>
                      <span class="faded-ns-slot-dim">${esc(T.iconDim)}</span>
                    </div>
                    <button type="button" class="faded-ns-slot-clear" data-ns-clear="icon" title="${esc(T.clearTitle)}" aria-label="${esc(T.clearTitle)}" hidden>${SVG_CLEAR}</button>
                  </div>
                  <label class="faded-ns-slot-btn">${esc(T.filePick)}<input type="file" accept="image/*" data-ns-file="icon" hidden /></label>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="faded-ns-foot">
          <span class="faded-ns-foot-note">${esc(T.footNote)}</span>
          <div class="faded-ns-foot-actions">
            <button type="button" class="faded-ns-btn-cancel" data-ns="cancel">${esc(T.cancel)}</button>
            <button type="button" class="faded-ns-btn-primary" data-ns="save">${esc(T.saveAdd)}</button>
          </div>
        </div>
      </div>
    `;

    const KINDS = ["hero", "cover", "icon"];
    const state = { tab: "add", resTab: "hero", icon: null, cover: null, hero: null };
    const localFileUrls = { icon: null, cover: null, hero: null };
    const q = sel => overlay.querySelector(sel);
    const nameIn = q('[data-ns="name"]');
    const exeIn = q('[data-ns="exe"]');
    const existSel = q('[data-ns="existing-app"]');
    const queryIn = q('[data-ns="query"]');
    const statusEl = q('[data-ns="status"]');
    const resultsEl = q('[data-ns="results"]');
    const countEl = q('[data-ns="count"]');
    const saveBtn = q('[data-ns="save"]');

    const setStatus = (msg, tone = "") => {
      statusEl.textContent = msg;
      statusEl.dataset.tone = tone;
    };

    const revokeKindUrl = (kind) => {
      const u = localFileUrls[kind];
      if (!u) return;
      try { URL.revokeObjectURL(u); } catch {}
      localFileUrls[kind] = null;
    };

    const revokeAllUrls = () => {
      for (const k of KINDS) revokeKindUrl(k);
    };

    const updateSlotUI = (kind, previewSrc = null) => {
      const slot = q(`[data-ns-slot="${kind}"]`);
      const img = q(`[data-ns-preview="${kind}"]`);
      const clearBtn = q(`[data-ns-clear="${kind}"]`);
      const filled = Boolean(state[kind] && previewSrc);
      slot.classList.toggle("is-filled", filled);
      clearBtn.hidden = !filled;
      if (filled) {
        img.src = previewSrc;
        img.hidden = false;
      } else {
        img.removeAttribute("src");
        img.hidden = true;
      }
      const selectedCount = KINDS.reduce((n, k) => n + (state[k] ? 1 : 0), 0);
      countEl.textContent = formatTpl(T.selectedCount, { n: selectedCount });
    };

    const clearSlot = (kind, resetInput = true) => {
      revokeKindUrl(kind);
      state[kind] = null;
      const list = q(`[data-ns-list="${kind}"]`);
      list.querySelectorAll(".faded-ns-thumb.is-selected").forEach(b => b.classList.remove("is-selected"));
      if (resetInput) {
        const inp = q(`[data-ns-file="${kind}"]`);
        if (inp) inp.value = "";
      }
      updateSlotUI(kind, null);
    };

    const selectUrl = (kind, url) => {
      revokeKindUrl(kind);
      state[kind] = url;
      const inp = q(`[data-ns-file="${kind}"]`);
      if (inp) inp.value = "";
      updateSlotUI(kind, url);
    };

    const switchResTab = (kind) => {
      state.resTab = kind;
      overlay.querySelectorAll("[data-ns-res-tab]").forEach(btn => {
        btn.classList.toggle("is-active", btn.dataset.nsResTab === kind);
      });
      for (const k of KINDS) {
        q(`[data-ns-list="${k}"]`).hidden = k !== kind;
      }
    };

    const syncQueryFromName = () => {
      if (state.tab === "add") {
        if (!queryIn.dataset.touched) queryIn.value = nameIn.value.trim();
      } else {
        const opt = existSel.options[existSel.selectedIndex];
        if (opt && opt.value) queryIn.value = opt.textContent.trim();
      }
    };

    nameIn.addEventListener("input", syncQueryFromName);
    exeIn.addEventListener("input", () => {
      const cleaned = cleanPath(exeIn.value);
      if (cleaned !== exeIn.value) exeIn.value = cleaned;
      if (!nameIn.value.trim() && cleaned) {
        nameIn.value = baseNameOfPath(cleaned);
        syncQueryFromName();
      }
    });
    queryIn.addEventListener("input", () => { queryIn.dataset.touched = "1"; });
    existSel.addEventListener("change", () => { delete queryIn.dataset.touched; syncQueryFromName(); });

    overlay.querySelectorAll("[data-ns-tab]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.tab = btn.dataset.nsTab;
        overlay.querySelectorAll("[data-ns-tab]").forEach(b => {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        overlay.querySelectorAll("[data-ns-pane]").forEach(p => { p.hidden = p.dataset.nsPane !== state.tab; });
        saveBtn.textContent = state.tab === "add" ? T.saveAdd : T.saveArt;
        delete queryIn.dataset.touched;
        syncQueryFromName();
      });
    });

    overlay.querySelectorAll("[data-ns-res-tab]").forEach(btn => {
      btn.addEventListener("click", () => switchResTab(btn.dataset.nsResTab));
    });

    for (const k of KINDS) {
      q(`[data-ns-clear="${k}"]`).addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearSlot(k, true);
      });
    }

    const updateResCount = (kind) => {
      const host = q(`[data-ns-list="${kind}"]`);
      const badge = q(`[data-ns-res-count="${kind}"]`);
      if (badge) badge.textContent = String(host.querySelectorAll(".faded-ns-thumb").length);
    };

    let searchSeq = 0;

    const renderList = (kind, items, mySeq) => {
      const host = q(`[data-ns-list="${kind}"]`);
      host.replaceChildren();
      const autoCandidates = items.filter(it => it.tier === "exact" || it.tier === "high");
      const hasTrusted = autoCandidates.length > 0;
      const lockedByFile = state[kind] instanceof File;
      let userInteracted = false;
      let autoApplied = false;
      let autoIdx = 0;
      const loadedBtns = new Set();
      const autoBtns = [];

      const applyAutoCandidate = () => {
        if (mySeq !== searchSeq || lockedByFile || state[kind] instanceof File || userInteracted || autoApplied) return;
        while (autoIdx < autoBtns.length) {
          const entry = autoBtns[autoIdx];
          if (!entry.alive) { autoIdx++; continue; }
          if (!loadedBtns.has(entry.btn)) return; // Wait for higher-priority candidate to finish loading or error
          autoApplied = true;
          host.querySelectorAll(".faded-ns-thumb.is-selected").forEach(b => b.classList.remove("is-selected"));
          entry.btn.classList.add("is-selected");
          selectUrl(kind, entry.item.url);
          return;
        }
      };

      if (!items.length) {
        host.innerHTML = `<div class="faded-ns-empty">${esc(T.emptyNoRes)}</div>`;
        updateResCount(kind);
        return false;
      }

      items.forEach((it) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "faded-ns-thumb";
        btn.title = it.label || it.title || "";
        btn.dataset.source = it.source || "";
        btn.dataset.tier = it.tier || "";

        const media = document.createElement("span");
        media.className = "faded-ns-thumb-media";
        const isTrusted = it.tier === "exact" || it.tier === "high";
        const img = document.createElement("img");
        img.alt = it.title || "";
        img.loading = isTrusted ? "eager" : "lazy";
        media.append(img);

        const cap = document.createElement("span");
        cap.className = "faded-ns-thumb-cap";
        cap.textContent = it.label || it.title || "";

        const entry = isTrusted ? { btn, item: it, alive: true } : null;
        if (entry) autoBtns.push(entry);

        img.onload = () => {
          if (mySeq !== searchSeq || !btn.isConnected) return;
          if (img.naturalWidth > 0) {
            loadedBtns.add(btn);
            if (entry) applyAutoCandidate();
          } else {
            img.onerror?.();
          }
        };
        img.onerror = () => {
          if (entry) entry.alive = false;
          const wasSelected = btn.classList.contains("is-selected");
          btn.remove();
          updateResCount(kind);
          if (!host.children.length) {
            host.innerHTML = `<div class="faded-ns-empty">${esc(T.emptyLoadErr)}</div>`;
          }
          if (entry && !autoApplied) {
            applyAutoCandidate();
          } else if (wasSelected && state[kind] === it.url && !(state[kind] instanceof File)) {
            autoApplied = false;
            applyAutoCandidate();
          }
        };

        btn.append(media, cap);
        btn.addEventListener("click", () => {
          userInteracted = true;
          const already = btn.classList.contains("is-selected");
          host.querySelectorAll(".faded-ns-thumb").forEach(b => b.classList.remove("is-selected"));
          if (already) {
            clearSlot(kind, false);
            return;
          }
          btn.classList.add("is-selected");
          selectUrl(kind, it.url);
        });
        host.append(btn);
        img.src = it.url;
      });
      updateResCount(kind);
      return hasTrusted;
    };

    overlay.querySelectorAll("[data-ns-file]").forEach(inp => {
      inp.addEventListener("change", () => {
        const file = inp.files?.[0];
        if (!file) return;
        const kind = inp.dataset.nsFile;
        const prevUrl = localFileUrls[kind];
        const url = URL.createObjectURL(file);
        localFileUrls[kind] = url;
        if (prevUrl) { try { URL.revokeObjectURL(prevUrl); } catch {} }
        q(`[data-ns-list="${kind}"]`).querySelectorAll(".faded-ns-thumb.is-selected").forEach(b => b.classList.remove("is-selected"));
        state[kind] = file;
        updateSlotUI(kind, url);
        setStatus(formatTpl(T.localSelected, { name: file.name }), "ok");
      });
    });

    const doSearch = async () => {
      const term = (queryIn.value || nameIn.value || "").trim();
      if (!term) { setStatus(T.enterName, "warn"); return; }
      const mySeq = ++searchSeq;
      setStatus(formatTpl(T.searching, { term }));
      const res = await searchWebArt(term);
      if (mySeq !== searchSeq || !overlay.isConnected) return;
      resultsEl.hidden = false;
      const heroTrusted = renderList("hero", res.heroes, mySeq);
      const coverTrusted = renderList("cover", res.covers, mySeq);
      const iconTrusted = renderList("icon", res.icons, mySeq);
      const preferred = res.heroes.length ? "hero" : (res.covers.length ? "cover" : "icon");
      switchResTab(preferred);
      const total = res.icons.length + res.covers.length + res.heroes.length;
      const anyTrusted = heroTrusted || coverTrusted || iconTrusted;
      if (!total) {
        setStatus(T.notFound, "warn");
      } else if (!anyTrusted) {
        setStatus(formatTpl(T.noExactMatch, { n: total }), "warn");
      } else {
        setStatus(formatTpl(T.foundCount, { n: total }), "ok");
      }
    };
    q('[data-ns="search"]').addEventListener("click", doSearch);
    queryIn.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); doSearch(); } });

    q('[data-ns="steam-native"]').addEventListener("click", () => {
      closeModal();
      try { (shared() || window).SteamClient.URL.ExecuteSteamURL("steam://open/addnonsteamgame"); } catch {}
    });

    saveBtn.addEventListener("click", async () => {
      const o = shared();
      saveBtn.disabled = true;
      try {
        let appid = 0;
        if (state.tab === "add") {
          const name = nameIn.value.trim();
          const exe = cleanPath(exeIn.value);
          if (!name || !exe) {
            setStatus(T.enterNameExe, "warn");
            saveBtn.disabled = false;
            return;
          }
          const dir = dirOfPath(exe);
          setStatus(T.adding);
          const appsApi = o?.SteamClient?.Apps;
          if (!appsApi || typeof appsApi.AddShortcut !== "function") {
            throw new Error(T.addApiErr);
          }
          appid = Number(await appsApi.AddShortcut(name, exe, dir, "")) || 0;
          if (!appid) {
            await new Promise(r => setTimeout(r, 350));
            const found = getNonSteamApps().find(a => a.display_name === name);
            if (found) appid = found.appid;
          }
          if (!appid) throw new Error(T.addIdErr);
        } else {
          appid = Number(existSel.value) || 0;
          if (!appid) {
            setStatus(T.selectExisting, "warn");
            saveBtn.disabled = false;
            return;
          }
        }

        if (state.icon || state.cover || state.hero) {
          setStatus(T.applying);
          const result = await applySteamArtwork(appid, { cover: state.cover, hero: state.hero, icon: state.icon });
          if (result.failed.length > 0) {
            setStatus(formatTpl(T.savePartial, { ok: result.ok, total: result.total, failed: result.failed.join(", ") }), "warn");
            saveBtn.disabled = false;
            return;
          }
          setStatus(formatTpl(T.doneSaved, { n: result.ok }), "ok");
        } else {
          setStatus(T.doneAdded, "ok");
        }
        setTimeout(() => {
          closeModal();
          try { o?.SteamClient?.URL?.ExecuteSteamURL?.("steam://nav/games/details/" + appid); } catch {}
        }, 550);
      } catch (err) {
        setStatus(err?.message || T.failed, "warn");
        saveBtn.disabled = false;
      }
    });

    const onKey = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeModal(); } };
    overlay.addEventListener("pointerdown", e => e.stopPropagation());
    overlay.addEventListener("click", e => { e.stopPropagation(); if (e.target === overlay) closeModal(); });
    q(".faded-ns-close").addEventListener("click", closeModal);
    q('[data-ns="cancel"]').addEventListener("click", closeModal);
    window.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlay);
    try { nameIn.focus({ preventScroll: true }); } catch { try { nameIn.focus(); } catch {} }
    resetRootScroll();

    activeModal = {
      cleanup() {
        window.removeEventListener("keydown", onKey, true);
        overlay.querySelectorAll("img").forEach(img => {
          img.onload = img.onerror = null;
          img.removeAttribute("src");
        });
        revokeAllUrls();
        overlay.remove();
        resetRootScroll();
      },
    };
  }

  window.__fadedOpenNonSteamModal = openNonSteamModal;

  // Listen for "Add a Non-Steam Game" selections bridged from js/menu-motion.js.
  // Never intercept .CollectionsButton so Steam opens native Collections directly.
  const fabChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("faded-fab") : null;
  if (fabChannel) {
    fabChannel.onmessage = (e) => {
      if (e?.data?.type === "open-nonsteam-modal") openNonSteamModal();
    };
  }

  // Restore native Collections label if previously overridden
  const cleanLegacyLabel = () => {
    const b = document.querySelector(".GameListHomeAndSearch .CollectionsButton .Bar.CollectionButton[data-faded-ns-btn]");
    if (!b) return;
    delete b.dataset.fadedNsBtn;
    if (b.title === "Steam Dışı Oyun Ekle") b.removeAttribute("title");
    if (b.getAttribute("aria-label") === "Steam Dışı Oyun Ekle") b.removeAttribute("aria-label");
  };
  cleanLegacyLabel();
  const bootTimers = [setTimeout(() => { if (!document.hidden) cleanLegacyLabel(); }, 1200)];
  window.addEventListener("pagehide", () => {
    while (bootTimers.length) clearTimeout(bootTimers.pop());
    activeModal?.cleanup();
    activeModal = null;
    fabChannel?.close();
    if (window.__fadedOpenNonSteamModal === openNonSteamModal) delete window.__fadedOpenNonSteamModal;
  }, { once: true });
})();
