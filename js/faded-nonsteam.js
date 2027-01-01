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
    notFound: "No automatic results — pick your own file on the right.",
    enterNameExe: "Please enter both game name and .exe path.",
    adding: "Adding game to Steam library…",
    addApiErr: "Steam AddShortcut API unavailable — use 'Pick in Steam'.",
    addIdErr: "Game added, but its ID could not be read.",
    selectExisting: "Select a non-Steam game from the list.",
    applying: "Downloading and saving artwork…",
    doneSaved: "Done! {n} artwork file(s) saved.",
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

  async function urlToPngBase64(url, maxW, maxH, square = false) {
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
      if (square) {
        const side = Math.min(iw, ih);
        sx = Math.round((iw - side) / 2);
        sy = Math.round((ih - side) / 2);
        sw = sh = side;
        cw = ch = Math.min(maxW, side);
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

  // Zero-API-key parallel web search: Steam Store + iTunes 512px Icons + Wikipedia Key Art
  async function searchWebArt(query) {
    const q = String(query || "").trim();
    if (!q) return { covers: [], heroes: [], icons: [] };
    const covers = [], heroes = [], icons = [];
    const seen = new Set();
    const pushUniq = (arr, item) => {
      if (!item.url || seen.has(arr === icons ? "i:" + item.url : item.url)) return;
      seen.add(arr === icons ? "i:" + item.url : item.url);
      arr.push(item);
    };

    const jobs = [
      // 1) Steam Store Search
      fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=english&cc=US`, { credentials: "omit" })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          for (const it of (data?.items || []).slice(0, 4)) {
            const id = it.id;
            const cdn = `https://shared.steamstatic.com/store_item_assets/steam/apps/${id}`;
            pushUniq(covers, { url: `${cdn}/library_600x900.jpg`, label: it.name + " (Steam Kapak)" });
            pushUniq(heroes, { url: `${cdn}/library_hero.jpg`, label: it.name + " (Steam Hero)" });
            if (it.tiny_image) {
              const bigHdr = String(it.tiny_image).replace(/capsule_231x87/i, "header");
              pushUniq(heroes, { url: bigHdr, label: it.name + " (Header)" });
              pushUniq(icons, { url: it.tiny_image, label: it.name + " (Steam)" });
            }
          }
        }).catch(() => {}),

      // 2) Apple iTunes Software Search
      fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=software&limit=6`, { credentials: "omit" })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          for (const it of (data?.results || []).slice(0, 6)) {
            const icon512 = it.artworkUrl512 || (it.artworkUrl100 ? it.artworkUrl100.replace(/100x100bb/i, "512x512bb") : "");
            if (icon512) {
              pushUniq(icons, { url: icon512, label: it.trackName + " (512px İkon)" });
              pushUniq(covers, { url: icon512, label: it.trackName + " (Kare Kapak)" });
            }
            for (const sc of (it.screenshotUrls || []).slice(0, 2)) {
              const hi = String(sc).replace(/\d+x\d+bb/i, "1280x720bb");
              pushUniq(heroes, { url: hi, label: it.trackName + " (Ekran Görüntüsü)" });
            }
          }
        }).catch(() => {}),

      // 3) Wikipedia REST / MediaWiki API
      fetch(`https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q + " video game")}&gsrlimit=6&prop=pageimages&piprop=original|thumbnail&pithumbsize=1000&format=json&origin=*`, { credentials: "omit" })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          const pages = Object.values(data?.query?.pages || {});
          for (const p of pages) {
            const src = p.original?.source || p.thumbnail?.source;
            if (!src || /\.svg(?:$|\?)/i.test(src)) continue;
            pushUniq(covers, { url: src, label: p.title + " (Wiki)" });
            pushUniq(heroes, { url: src, label: p.title + " (Wiki)" });
            pushUniq(icons, { url: p.thumbnail?.source || src, label: p.title + " (Wiki)" });
          }
        }).catch(() => {}),
    ];

    await Promise.allSettled(jobs);
    return { covers: covers.slice(0, 10), heroes: heroes.slice(0, 10), icons: icons.slice(0, 10) };
  }

  async function applySteamArtwork(appid, { cover, hero, icon }) {
    const o = shared();
    const apps = o?.SteamClient?.Apps;
    if (!apps || typeof apps.SetCustomArtworkForApp !== "function") {
      throw new Error(T.artApiErr);
    }
    const id = Number(appid);
    const setOne = async (source, assetType, maxW, maxH, square) => {
      if (!source) return false;
      const b64 = source instanceof File
        ? await fileToPngBase64(source, maxW, maxH, square)
        : await urlToPngBase64(source, maxW, maxH, square);
      try { if (typeof apps.ClearCustomArtworkForApp === "function") await apps.ClearCustomArtworkForApp(id, assetType); } catch {}
      await apps.SetCustomArtworkForApp(id, b64, "png", assetType);
      return true;
    };
    let applied = 0;
    if (cover) {
      if (await setOne(cover, 0, 600, 900, false)) applied++;
      try { await setOne(cover, 3, 920, 430, false); } catch {}
    }
    if (hero) {
      if (await setOne(hero, 1, 1920, 1080, false)) applied++;
    }
    if (icon) {
      if (await setOne(icon, 4, 256, 256, true)) applied++;
    }
    try {
      const ov = o.appStore.GetAppOverviewByAppID(id);
      if (ov) ov.rt_custom_image_mtime = Math.floor(Date.now() / 1000);
    } catch {}
    try { window.dispatchEvent(new CustomEvent("faded-hero-gif-change")); } catch {}
    return applied;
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

    const renderList = (kind, items) => {
      const host = q(`[data-ns-list="${kind}"]`);
      host.replaceChildren();
      if (!(state[kind] instanceof File)) {
        clearSlot(kind, false);
      }
      if (!items.length) {
        host.innerHTML = `<div class="faded-ns-empty">${esc(T.emptyNoRes)}</div>`;
        updateResCount(kind);
        return;
      }
      items.forEach((it, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "faded-ns-thumb";
        btn.title = it.label || "";
        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.src = it.url;
        img.onerror = () => {
          btn.remove();
          updateResCount(kind);
          if (state[kind] === it.url) {
            const first = host.querySelector(".faded-ns-thumb");
            if (first) {
              first.click();
            } else {
              clearSlot(kind, false);
              if (!host.children.length) {
                host.innerHTML = `<div class="faded-ns-empty">${esc(T.emptyLoadErr)}</div>`;
              }
            }
          }
        };
        btn.append(img);
        btn.addEventListener("click", () => {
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
        if (idx === 0 && !(state[kind] instanceof File)) {
          btn.classList.add("is-selected");
          selectUrl(kind, it.url);
        }
      });
      updateResCount(kind);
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
      setStatus(formatTpl(T.searching, { term }));
      const res = await searchWebArt(term);
      resultsEl.hidden = false;
      renderList("hero", res.heroes);
      renderList("cover", res.covers);
      renderList("icon", res.icons);
      const preferred = res.heroes.length ? "hero" : (res.covers.length ? "cover" : "icon");
      switchResTab(preferred);
      const total = res.icons.length + res.covers.length + res.heroes.length;
      setStatus(total
        ? formatTpl(T.foundCount, { n: total })
        : T.notFound, total ? "ok" : "warn");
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
          const n = await applySteamArtwork(appid, { cover: state.cover, hero: state.hero, icon: state.icon });
          setStatus(formatTpl(T.doneSaved, { n }), "ok");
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
