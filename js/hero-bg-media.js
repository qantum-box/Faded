export const DB_NAME = "faded-theme-media";
export const DB_VERSION = 1;
export const STORE_NAME = "media";
export const KEY_PREFIX = "library-hero-gif:";
export const MAX_BYTES = 50 * 1024 * 1024;
export const ACCEPT_TYPES = "image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp,.png,.jpg,.jpeg,.webp,.gif,.avif,.bmp";
export const MIN_CROP_FRAC = 0.08;
export const CHANNEL_NAME = "faded-hero-gif-sync";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const EN_HERO = Object.freeze({
  errUnavailable: "Persistent background storage is unavailable in this Steam view.",
  errOpenDb: "Could not open background storage.",
  errBlockedDb: "Background storage is open in another Steam view.",
  errSaveDb: "Could not save background.",
  errAbortDb: "Background operation was cancelled.",
  errReadDims: "Could not read image dimensions.",
  errTooLarge: "Image is too large (max 12000 × 12000 pixels).",
  errInvalidImg: "Selected file is not a valid image.",
  errCanvas: "Could not create canvas.",
  errCrop: "Could not create cropped image.",
  errOpenImg: "Could not open image.",
  title: "Edit Custom Background",
  close: "Close",
  modeCrop: "Crop & Resize",
  modeFull: "Add Full Photo",
  aspectBanner: "Banner aspect",
  aspectFree: "Free aspect",
  selectAll: "Select all",
  actionCenter: "Center",
  layoutLabel: "Layout:",
  fullNatural: "Full size (extend page)",
  fullCover: "Normal (Cover)",
  fullBlur: "Blurred edge",
  fullDark: "Dark edge",
  fullStretch: "Stretch to fill",
  sizeLabel: "Selection size",
  previewLabel: "Library Preview",
  repick: "Choose another image",
  cancel: "Cancel",
  apply: "Apply Background",
  saving: "Saving…",
  savedFull: "Full photo applied as background.",
  savedCrop: "Custom background saved.",
  saveFailed: "Could not save background.",
});

let HT = { ...EN_HERO };
let heroL10nPromise = null;
function loadHeroL10n(doc = document) {
  if (heroL10nPromise) return heroL10nPromise;
  heroL10nPromise = import("./l10n/resolve.js").then((mod) => {
    if (!mod) return HT;
    const code = mod.resolveLangCode(doc?.documentElement || document.documentElement) || "en";
    if (code === "en") return HT;
    return mod.loadUiPack(code).then((pack) => {
      if (pack && pack.heroBg) {
        HT = { ...EN_HERO, ...pack.heroBg };
        const ov = (doc || document).getElementById("faded-bg-editor-overlay");
        if (ov) {
          ov.setAttribute("aria-label", HT.title);
          const setT = (s, v) => { const e = ov.querySelector(s); if (e) e.textContent = v; };
          setT(".faded-bg-editor-title", HT.title);
          const cls = ov.querySelector(".faded-bg-editor-close");
          if (cls) cls.setAttribute("aria-label", HT.close);
          setT('[data-mode="crop"]', HT.modeCrop);
          setT('[data-mode="full"]', HT.modeFull);
          setT('[data-aspect="banner"]', HT.aspectBanner);
          setT('[data-aspect="free"]', HT.aspectFree);
          setT('[data-action="select-all"]', HT.selectAll);
          setT('[data-action="center"]', HT.actionCenter);
          setT(".faded-bg-sublabel", HT.layoutLabel);
          setT('[data-fullstyle="natural"]', HT.fullNatural);
          setT('[data-fullstyle="cover"]', HT.fullCover);
          setT('[data-fullstyle="blur"]', HT.fullBlur);
          setT('[data-fullstyle="dark"]', HT.fullDark);
          setT('[data-fullstyle="stretch"]', HT.fullStretch);
          setT(".faded-bg-slider-label", HT.sizeLabel);
          setT(".faded-bg-preview-label", HT.previewLabel);
          setT('[data-action="repick"]', HT.repick);
          setT('[data-action="cancel"]', HT.cancel);
          const ap = ov.querySelector('[data-action="apply"]');
          if (ap && !ap.disabled) ap.textContent = HT.apply;
        }
      }
      return HT;
    });
  }).catch(() => HT);
  return heroL10nPromise;
}
loadHeroL10n();

export const dbKeyFor = (appKey) => KEY_PREFIX + appKey;

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error(HT.errUnavailable));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    request.onerror = () => { dbPromise = null; reject(request.error || new Error(HT.errOpenDb)); };
    request.onblocked = () => { dbPromise = null; reject(new Error(HT.errBlockedDb)); };
  });
  return dbPromise;
}

export async function dbRequest(mode, method, key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let result;
    const transaction = db.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    const request = method === "getAllKeys"
      ? store.getAllKeys()
      : (value === undefined ? store[method](key) : store[method](value, key));
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => reject(request.error || new Error(HT.errSaveDb));
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error || new Error(HT.errSaveDb));
    transaction.onabort = () => reject(transaction.error || new Error(HT.errAbortDb));
  });
}

export function broadcastHeroChange(appKey, action) {
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ type: "hero-gif-sync", appKey, action, ts: Date.now() });
    ch.close();
  } catch (e) {}
}

export function loadImageMeta(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const cleanup = () => { image.onload = image.onerror = null; };
    image.onload = () => {
      const w = image.naturalWidth || 0;
      const h = image.naturalHeight || 0;
      cleanup();
      if (!w || !h) {
        reject(new Error(HT.errReadDims));
        return;
      }
      if (w > 12000 || h > 12000) {
        reject(new Error(HT.errTooLarge));
        return;
      }
      resolve({ image, width: w, height: h });
    };
    image.onerror = () => {
      cleanup();
      reject(new Error(HT.errInvalidImg));
    };
    image.src = url;
  });
}

export async function isGifBlob(blob) {
  if (!blob) return false;
  if (/gif/i.test(blob.type || "") || /\.gif$/i.test(blob.name || "")) {
    try {
      const sig = String.fromCharCode(...new Uint8Array(await blob.slice(0, 6).arrayBuffer()));
      if (sig === "GIF87a" || sig === "GIF89a") return true;
    } catch (e) {}
  }
  try {
    const sig = String.fromCharCode(...new Uint8Array(await blob.slice(0, 6).arrayBuffer()));
    return sig === "GIF87a" || sig === "GIF89a";
  } catch (e) {
    return false;
  }
}

export function normalizeRecord(saved) {
  if (!saved) return null;
  if (saved instanceof Blob) {
    if (!saved.size) return null;
    return {
      version: 1,
      sourceBlob: saved,
      renderedBlob: null,
      isGif: true,
      mode: "crop",
      aspectMode: "banner",
      fullStyle: "blur",
      crop: { x: 0, y: 0, w: 1, h: 1 },
      natWidth: 0,
      natHeight: 0,
    };
  }
  if (typeof saved === "object" && saved.sourceBlob instanceof Blob && saved.sourceBlob.size > 0) {
    const c = saved.crop || {};
    const w = clamp(Number(c.w) || 1, MIN_CROP_FRAC, 1);
    const h = clamp(Number(c.h) || 1, MIN_CROP_FRAC, 1);
    const x = clamp(Number(c.x) || 0, 0, 1 - w);
    const y = clamp(Number(c.y) || 0, 0, 1 - h);
    return {
      version: 2,
      sourceBlob: saved.sourceBlob,
      renderedBlob: saved.renderedBlob instanceof Blob && saved.renderedBlob.size > 0 ? saved.renderedBlob : null,
      isGif: !!saved.isGif,
      mode: saved.mode === "full" ? "full" : "crop",
      aspectMode: saved.aspectMode === "free" ? "free" : "banner",
      fullStyle: saved.fullStyle === "natural" || saved.fullStyle === "blur" || saved.fullStyle === "dark" || saved.fullStyle === "stretch" || saved.fullStyle === "cover" ? saved.fullStyle : "natural",
      crop: { x, y, w, h },
      natWidth: Number(saved.natWidth) || 0,
      natHeight: Number(saved.natHeight) || 0,
    };
  }
  return null;
}

export function defaultBannerCrop(natW, natH, bannerAspect) {
  const imgAspect = natW / Math.max(1, natH);
  let w = 1, h = 1;
  if (imgAspect > bannerAspect) {
    w = clamp(bannerAspect / imgAspect, MIN_CROP_FRAC, 1);
    h = 1;
  } else {
    w = 1;
    h = clamp(imgAspect / bannerAspect, MIN_CROP_FRAC, 1);
  }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

export function bakeCroppedImage(image, natW, natH, crop, doc = document) {
  return new Promise((resolve, reject) => {
    try {
      const sx = Math.round(crop.x * natW);
      const sy = Math.round(crop.y * natH);
      const sw = Math.max(1, Math.round(crop.w * natW));
      const sh = Math.max(1, Math.round(crop.h * natH));
      const maxEdge = 2560;
      const scale = Math.min(1, maxEdge / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * scale));
      const outH = Math.max(1, Math.round(sh * scale));

      const canvas = doc.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) { reject(new Error(HT.errCanvas)); return; }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, sx, sy, sw, sh, 0, 0, outW, outH);

      const done = blob => {
        canvas.width = 0;
        canvas.height = 0;
        if (blob && blob.size > 0) resolve(blob);
        else reject(new Error(HT.errCrop));
      };
      canvas.toBlob(blob => {
        if (blob && blob.size > 0) done(blob);
        else canvas.toBlob(done, "image/png");
      }, "image/webp", 0.94);
    } catch (err) {
      reject(err);
    }
  });
}

export async function openBackgroundEditor({
  doc = document,
  win = window,
  sourceBlob,
  targetKey,
  existingRecord = null,
  bannerAspect = 1920 / 620,
  onSaved,
  onStatus,
  onRepick,
}) {
  const tempUrl = URL.createObjectURL(sourceBlob);
  let meta;
  try {
    meta = await loadImageMeta(tempUrl);
  } catch (error) {
    URL.revokeObjectURL(tempUrl);
    onStatus?.(error.message || HT.errOpenImg);
    return () => {};
  }

  const gif = existingRecord ? existingRecord.isGif : await isGifBlob(sourceBlob);
  const natW = meta.width;
  const natH = meta.height;

  const state = {
    mode: existingRecord ? existingRecord.mode : "crop",
    aspectMode: existingRecord ? existingRecord.aspectMode : "banner",
    fullStyle: existingRecord ? existingRecord.fullStyle : "natural",
    crop: existingRecord && existingRecord.version >= 2
      ? { ...existingRecord.crop }
      : defaultBannerCrop(natW, natH, bannerAspect),
  };

  doc.getElementById("faded-bg-editor-overlay")?.remove();

  const overlay = doc.createElement("div");
  overlay.id = "faded-bg-editor-overlay";
  overlay.className = "faded-bg-editor-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", HT.title);

  overlay.innerHTML = `
    <div class="faded-bg-editor-modal">
      <div class="faded-bg-editor-head">
        <div class="faded-bg-editor-title-wrap">
          <h2 class="faded-bg-editor-title">${HT.title}</h2>
          <span class="faded-bg-editor-meta">${natW} × ${natH} px${gif ? " · GIF" : ""}</span>
        </div>
        <button type="button" class="faded-bg-editor-close" aria-label="${HT.close}">×</button>
      </div>

      <div class="faded-bg-editor-toolbar">
        <div class="faded-bg-seg" role="tablist">
          <button type="button" class="faded-bg-seg-btn" role="tab" aria-selected="false" data-mode="crop">${HT.modeCrop}</button>
          <button type="button" class="faded-bg-seg-btn" role="tab" aria-selected="false" data-mode="full">${HT.modeFull}</button>
        </div>

        <div class="faded-bg-subbar" data-sub="crop">
          <div class="faded-bg-pill-group">
            <button type="button" class="faded-bg-chip" data-aspect="banner">${HT.aspectBanner}</button>
            <button type="button" class="faded-bg-chip" data-aspect="free">${HT.aspectFree}</button>
          </div>
          <div class="faded-bg-pill-group">
            <button type="button" class="faded-bg-chip" data-action="select-all">${HT.selectAll}</button>
            <button type="button" class="faded-bg-chip" data-action="center">${HT.actionCenter}</button>
            <span class="faded-bg-readout"></span>
          </div>
        </div>

        <div class="faded-bg-subbar" data-sub="fit">
          <span class="faded-bg-sublabel">${HT.layoutLabel}</span>
          <div class="faded-bg-pill-group">
            <button type="button" class="faded-bg-chip" data-fullstyle="natural">${HT.fullNatural}</button>
            <button type="button" class="faded-bg-chip" data-fullstyle="cover">${HT.fullCover}</button>
            <button type="button" class="faded-bg-chip" data-fullstyle="blur">${HT.fullBlur}</button>
            <button type="button" class="faded-bg-chip" data-fullstyle="dark">${HT.fullDark}</button>
            <button type="button" class="faded-bg-chip" data-fullstyle="stretch">${HT.fullStretch}</button>
          </div>
        </div>
      </div>

      <div class="faded-bg-stage-wrap">
        <div class="faded-bg-stage">
          <img class="faded-bg-stage-img" alt="" draggable="false" />
          <div class="faded-crop-box">
            <div class="faded-crop-grid"></div>
            <span class="faded-crop-handle" data-handle="nw"></span>
            <span class="faded-crop-handle" data-handle="n"></span>
            <span class="faded-crop-handle" data-handle="ne"></span>
            <span class="faded-crop-handle" data-handle="e"></span>
            <span class="faded-crop-handle" data-handle="se"></span>
            <span class="faded-crop-handle" data-handle="s"></span>
            <span class="faded-crop-handle" data-handle="sw"></span>
            <span class="faded-crop-handle" data-handle="w"></span>
          </div>
        </div>
      </div>

      <div class="faded-bg-slider-row">
        <label class="faded-bg-slider-label" for="faded-bg-size-slider">${HT.sizeLabel}</label>
        <input type="range" id="faded-bg-size-slider" class="faded-bg-size-slider" min="15" max="100" step="1" value="100" />
        <span class="faded-bg-size-val">100%</span>
      </div>

      <div class="faded-bg-preview-section">
        <span class="faded-bg-preview-label">${HT.previewLabel}</span>
        <div class="faded-bg-preview-banner">
          <img class="faded-bg-preview-backdrop" alt="" draggable="false" />
          <div class="faded-bg-preview-frame">
            <img class="faded-bg-preview-img" alt="" draggable="false" />
          </div>
        </div>
      </div>

      <div class="faded-bg-editor-foot">
        <button type="button" class="faded-bg-btn faded-bg-btn-ghost" data-action="repick">${HT.repick}</button>
        <div class="faded-bg-foot-right">
          <button type="button" class="faded-bg-btn faded-bg-btn-ghost" data-action="cancel">${HT.cancel}</button>
          <button type="button" class="faded-bg-btn faded-bg-btn-primary" data-action="apply">${HT.apply}</button>
        </div>
      </div>
    </div>
  `;

  const stageWrap = overlay.querySelector(".faded-bg-stage-wrap");
  const stage = overlay.querySelector(".faded-bg-stage");
  const stageImg = overlay.querySelector(".faded-bg-stage-img");
  const cropBox = overlay.querySelector(".faded-crop-box");
  const readout = overlay.querySelector(".faded-bg-readout");
  const sliderRow = overlay.querySelector(".faded-bg-slider-row");
  const sizeSlider = overlay.querySelector(".faded-bg-size-slider");
  const sizeVal = overlay.querySelector(".faded-bg-size-val");
  const subCrop = overlay.querySelector("[data-sub='crop']");
  const subFit = overlay.querySelector("[data-sub='fit']");
  const previewBanner = overlay.querySelector(".faded-bg-preview-banner");
  const previewBackdrop = overlay.querySelector(".faded-bg-preview-backdrop");
  const previewFrame = overlay.querySelector(".faded-bg-preview-frame");
  const previewImg = overlay.querySelector(".faded-bg-preview-img");
  const applyBtn = overlay.querySelector("[data-action='apply']");

  stageImg.src = tempUrl;
  previewImg.src = tempUrl;
  previewBackdrop.src = tempUrl;
  previewBanner.style.aspectRatio = String(bannerAspect.toFixed(3));

  let closed = false;
  const previousFocus = doc.activeElement;

  const close = () => {
    if (closed) return;
    closed = true;
    win.removeEventListener("keydown", onKeyDown, true);
    win.removeEventListener("pagehide", close);
    overlay.remove();
    URL.revokeObjectURL(tempUrl);
    if (previousFocus && previousFocus.isConnected) previousFocus.focus?.();
  };

  const stopEvt = e => e.stopPropagation();
  overlay.addEventListener("pointerdown", stopEvt);
  overlay.addEventListener("click", e => {
    e.stopPropagation();
    if (e.target === overlay) close();
  });

  const lockCropToBanner = (cx, cy, targetW) => {
    const imgAspect = natW / Math.max(1, natH);
    const maxW = Math.min(1, bannerAspect / imgAspect);
    const minW = Math.min(maxW, Math.max(MIN_CROP_FRAC, MIN_CROP_FRAC * bannerAspect / imgAspect));
    const w = clamp(targetW, minW, maxW);
    const h = clamp(w * imgAspect / bannerAspect, MIN_CROP_FRAC, 1);
    const finalW = h >= 1 ? clamp(bannerAspect / imgAspect, MIN_CROP_FRAC, 1) : w;
    const x = clamp(cx - finalW / 2, 0, 1 - finalW);
    const y = clamp(cy - h / 2, 0, 1 - h);
    return { x, y, w: finalW, h };
  };

  const getMaxBannerScaleW = () => {
    const imgAspect = natW / Math.max(1, natH);
    return Math.min(1, bannerAspect / imgAspect);
  };

  function updateUI() {
    const isCrop = state.mode === "crop";
    const isFree = state.aspectMode === "free";
    const showFitOpts = !isCrop || isFree;

    overlay.querySelectorAll("[data-mode]").forEach(b => {
      const active = b.dataset.mode === state.mode;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    });
    overlay.querySelectorAll("[data-aspect]").forEach(b => {
      const active = b.dataset.aspect === state.aspectMode;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    overlay.querySelectorAll("[data-fullstyle]").forEach(b => {
      const active = b.dataset.fullstyle === state.fullStyle;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", String(active));
    });

    subCrop.hidden = !isCrop;
    subFit.hidden = !showFitOpts;
    stageWrap.hidden = !isCrop;
    sliderRow.hidden = !isCrop;

    if (isCrop) {
      const c = state.crop;
      cropBox.style.left = (c.x * 100).toFixed(3) + "%";
      cropBox.style.top = (c.y * 100).toFixed(3) + "%";
      cropBox.style.width = (c.w * 100).toFixed(3) + "%";
      cropBox.style.height = (c.h * 100).toFixed(3) + "%";

      const pxW = Math.max(1, Math.round(c.w * natW));
      const pxH = Math.max(1, Math.round(c.h * natH));
      readout.textContent = `${pxW} × ${pxH} px`;

      const pctVal = isFree
        ? Math.round(Math.max(c.w, c.h) * 100)
        : Math.round((c.w / getMaxBannerScaleW()) * 100);
      sizeSlider.value = String(clamp(pctVal, 15, 100));
      sizeVal.textContent = `${clamp(pctVal, 15, 100)}%`;
    }

    const activeCrop = isCrop ? state.crop : { x: 0, y: 0, w: 1, h: 1 };
    const useFullFit = !isCrop || isFree;
    const showBlurBg = useFullFit && state.fullStyle === "blur";
    previewBackdrop.hidden = !showBlurBg;
    previewBanner.dataset.fitStyle = !isCrop && (state.fullStyle === "cover" || state.fullStyle === "natural") ? state.fullStyle : useFullFit ? state.fullStyle : "crop";

    if (!isCrop && state.fullStyle === "natural") {
      previewBanner.style.aspectRatio = "";
      previewFrame.style.aspectRatio = "";
      previewFrame.style.width = "100%";
      previewFrame.style.height = "auto";
    } else if (useFullFit && (state.fullStyle === "stretch" || state.fullStyle === "cover")) {
      previewBanner.style.aspectRatio = String(bannerAspect.toFixed(3));
      previewFrame.style.aspectRatio = "";
      previewFrame.style.width = "100%";
      previewFrame.style.height = "100%";
    } else if (useFullFit) {
      const selAspect = (activeCrop.w * natW) / Math.max(1, activeCrop.h * natH);
      previewFrame.style.aspectRatio = String(selAspect.toFixed(4));
      if (selAspect >= bannerAspect) {
        previewFrame.style.width = "100%";
        previewFrame.style.height = "auto";
      } else {
        previewFrame.style.width = "auto";
        previewFrame.style.height = "100%";
      }
    } else {
      previewFrame.style.aspectRatio = "";
      previewFrame.style.width = "100%";
      previewFrame.style.height = "100%";
    }

    if (!isCrop && state.fullStyle === "natural") {
      previewImg.style.width = "100%";
      previewImg.style.height = "auto";
      previewImg.style.left = "0";
      previewImg.style.top = "0";
    } else if (!isCrop && state.fullStyle === "cover") {
      previewImg.style.width = "100%";
      previewImg.style.height = "100%";
      previewImg.style.left = "0";
      previewImg.style.top = "0";
    } else {
      previewImg.style.width = (100 / activeCrop.w).toFixed(3) + "%";
      previewImg.style.height = (100 / activeCrop.h).toFixed(3) + "%";
      previewImg.style.left = (-(activeCrop.x / activeCrop.w) * 100).toFixed(3) + "%";
      previewImg.style.top = (-(activeCrop.y / activeCrop.h) * 100).toFixed(3) + "%";
    }
  }

  overlay.querySelectorAll("[data-mode]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode;
      if (state.mode === "crop" && state.aspectMode === "banner") {
        const cx = state.crop.x + state.crop.w / 2;
        const cy = state.crop.y + state.crop.h / 2;
        state.crop = lockCropToBanner(cx, cy, state.crop.w);
      }
      updateUI();
    });
  });

  overlay.querySelectorAll("[data-aspect]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.aspectMode = btn.dataset.aspect;
      if (state.aspectMode === "banner") {
        const cx = state.crop.x + state.crop.w / 2;
        const cy = state.crop.y + state.crop.h / 2;
        state.crop = lockCropToBanner(cx, cy, state.crop.w);
      }
      updateUI();
    });
  });

  overlay.querySelectorAll("[data-fullstyle]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.fullStyle = btn.dataset.fullstyle;
      updateUI();
    });
  });

  overlay.querySelector("[data-action='select-all']").addEventListener("click", () => {
    if (state.aspectMode === "banner") {
      state.crop = defaultBannerCrop(natW, natH, bannerAspect);
    } else {
      state.crop = { x: 0, y: 0, w: 1, h: 1 };
    }
    updateUI();
  });

  overlay.querySelector("[data-action='center']").addEventListener("click", () => {
    state.crop.x = (1 - state.crop.w) / 2;
    state.crop.y = (1 - state.crop.h) / 2;
    updateUI();
  });

  sizeSlider.addEventListener("input", () => {
    const frac = clamp(Number(sizeSlider.value) / 100, 0.15, 1);
    const cx = state.crop.x + state.crop.w / 2;
    const cy = state.crop.y + state.crop.h / 2;
    if (state.aspectMode === "banner") {
      state.crop = lockCropToBanner(cx, cy, getMaxBannerScaleW() * frac);
    } else {
      const curMax = Math.max(state.crop.w, state.crop.h) || 1;
      const ratio = frac / curMax;
      const nw = clamp(state.crop.w * ratio, MIN_CROP_FRAC, 1);
      const nh = clamp(state.crop.h * ratio, MIN_CROP_FRAC, 1);
      state.crop = {
        x: clamp(cx - nw / 2, 0, 1 - nw),
        y: clamp(cy - nh / 2, 0, 1 - nh),
        w: nw,
        h: nh,
      };
    }
    updateUI();
  });

  stage.addEventListener("wheel", e => {
    if (state.mode !== "crop") return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.deltaY < 0 ? -5 : 5;
    sizeSlider.value = String(clamp(Number(sizeSlider.value) + step, 15, 100));
    sizeSlider.dispatchEvent(new Event("input"));
  }, { passive: false });

  let drag = null;
  cropBox.addEventListener("pointerdown", e => {
    if (state.mode !== "crop") return;
    e.preventDefault();
    e.stopPropagation();
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const handle = e.target.closest?.(".faded-crop-handle")?.dataset.handle || "move";
    drag = {
      pointerId: e.pointerId,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      rect,
      orig: { ...state.crop },
    };
    try { cropBox.setPointerCapture(e.pointerId); } catch (err) {}
  });

  cropBox.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    const dx = (e.clientX - drag.startX) / drag.rect.width;
    const dy = (e.clientY - drag.startY) / drag.rect.height;
    const o = drag.orig;
    const hdl = drag.handle;

    if (hdl === "move") {
      state.crop.x = clamp(o.x + dx, 0, 1 - o.w);
      state.crop.y = clamp(o.y + dy, 0, 1 - o.h);
      updateUI();
      return;
    }

    if (state.aspectMode === "free") {
      let left = o.x, top = o.y, right = o.x + o.w, bottom = o.y + o.h;
      if (hdl.includes("w")) left = clamp(o.x + dx, 0, right - MIN_CROP_FRAC);
      if (hdl.includes("e")) right = clamp(o.x + o.w + dx, left + MIN_CROP_FRAC, 1);
      if (hdl.includes("n")) top = clamp(o.y + dy, 0, bottom - MIN_CROP_FRAC);
      if (hdl.includes("s")) bottom = clamp(o.y + o.h + dy, top + MIN_CROP_FRAC, 1);
      state.crop = { x: left, y: top, w: right - left, h: bottom - top };
      updateUI();
      return;
    }

    const imgAspect = natW / Math.max(1, natH);
    const k = imgAspect / bannerAspect;
    const maxW = Math.min(1, 1 / k);
    const minW = Math.min(maxW, Math.max(MIN_CROP_FRAC, MIN_CROP_FRAC / k));
    let nw = o.w;
    if (hdl === "e" || hdl === "ne" || hdl === "se") nw = o.w + dx;
    else if (hdl === "w" || hdl === "nw" || hdl === "sw") nw = o.w - dx;
    else if (hdl === "s") nw = (o.h + dy) / k;
    else if (hdl === "n") nw = (o.h - dy) / k;

    const anchorRight = hdl.includes("w");
    const anchorBottom = hdl.includes("n");
    const ax = anchorRight ? o.x + o.w : o.x;
    const ay = anchorBottom ? o.y + o.h : o.y;
    let maxAvailW = anchorRight ? ax : (1 - ax);
    let maxAvailH = anchorBottom ? ay : (1 - ay);
    if (hdl === "n" || hdl === "s") {
      const cx = o.x + o.w / 2;
      maxAvailW = Math.min(cx, 1 - cx) * 2;
    }
    if (hdl === "e" || hdl === "w") {
      const cy = o.y + o.h / 2;
      maxAvailH = Math.min(cy, 1 - cy) * 2;
    }
    const boundW = Math.min(maxW, maxAvailW, maxAvailH / k);
    nw = clamp(nw, minW, Math.max(minW, boundW));
    const nh = nw * k;

    let nx = anchorRight ? ax - nw : ax;
    let ny = anchorBottom ? ay - nh : ay;
    if (hdl === "n" || hdl === "s") nx = o.x + (o.w - nw) / 2;
    if (hdl === "e" || hdl === "w") ny = o.y + (o.h - nh) / 2;
    state.crop = {
      x: clamp(nx, 0, 1 - nw),
      y: clamp(ny, 0, 1 - nh),
      w: nw,
      h: nh,
    };
    updateUI();
  });

  const endDrag = e => {
    if (drag && e.pointerId === drag.pointerId) {
      try { cropBox.releasePointerCapture(e.pointerId); } catch (err) {}
      drag = null;
    }
  };
  cropBox.addEventListener("pointerup", endDrag);
  cropBox.addEventListener("pointercancel", endDrag);
  cropBox.addEventListener("lostpointercapture", endDrag);

  overlay.querySelector(".faded-bg-editor-close").addEventListener("click", close);
  overlay.querySelector("[data-action='cancel']").addEventListener("click", close);
  overlay.querySelector("[data-action='repick']").addEventListener("click", () => {
    close();
    onRepick?.();
  });

  const doApply = async () => {
    applyBtn.disabled = true;
    applyBtn.textContent = HT.saving;
    try {
      let renderedBlob = null;
      if (!gif && state.mode === "crop") {
        renderedBlob = await bakeCroppedImage(meta.image, natW, natH, state.crop, doc);
      }
      const record = {
        version: 2,
        sourceBlob,
        renderedBlob,
        isGif: gif,
        mode: state.mode,
        aspectMode: state.aspectMode,
        fullStyle: state.fullStyle,
        crop: { ...state.crop },
        natWidth: natW,
        natHeight: natH,
      };
      await dbRequest("readwrite", "put", dbKeyFor(targetKey), record);
      broadcastHeroChange(targetKey, "saved");
      await onSaved?.(record);
      close();
      onStatus?.(state.mode === "full" ? HT.savedFull : HT.savedCrop);
    } catch (err) {
      applyBtn.disabled = false;
      applyBtn.textContent = HT.apply;
      onStatus?.(err?.message || HT.saveFailed);
    }
  };
  applyBtn.addEventListener("click", doApply);

  const onKeyDown = e => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Enter" && doc.activeElement?.tagName !== "BUTTON") {
      e.preventDefault();
      e.stopPropagation();
      doApply();
    }
  };
  win.addEventListener("keydown", onKeyDown, true);
  win.addEventListener("pagehide", close, { once: true });

  doc.body.appendChild(overlay);
  updateUI();
  (overlay.querySelector(".faded-bg-seg-btn.is-active") || overlay.querySelector(".faded-bg-editor-close"))?.focus?.();

  return close;
}
