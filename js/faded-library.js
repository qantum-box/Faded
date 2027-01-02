import {
  DEFAULT_TOPBAR_SCRIM_STOPS,
  computeCoverTopStripRect,
  decideTitlebarContrast,
} from './titlebar-contrast-core.js';

/* ╔══════════════════════════════════════════════════════════════════════════╗
   ║  Faded — runtime                                                    ║
   ║                                                                          ║
   ║  The open game's art is the client's background and the source of its     ║
   ║  accent; on the library home that is the game you played last. The main   ║
   ║  window publishes both to localStorage, so every other window Steam opens ║
   ║  (menus, notifications, friends, settings) wears the same colour.         ║
   ║                                                                          ║
   ║  Library data comes from the client's own store (window.opener.appStore). ║
   ╚══════════════════════════════════════════════════════════════════════════╝ */
(() => {
  if (window.__faded) return;
  const HOUSE = '#5e90e4';
  const root = document.documentElement;
  // The in-game overlay's desktop window is titled "SP Overlay: <pid>/…" and carries the
  // same body class as the main window, so it has to be told apart by title.
  const isOverlay = /^(SP|Steam) Overlay/i.test(document.title || '');
  // Big Picture (and the other gamepad windows — on-screen keyboard, controller layout)
  // carry SteamUIPopupWindowBody as well. Taken for the main window, they cleared the
  // accent every other window follows, so they get their own branch.
  const bodyClass = document.body ? document.body.className : '';
  const isGamepad = !isOverlay && (/GamepadUIPopupWindowBody/.test(bodyClass) || /Big Picture/.test(document.title || ''));
  const isMain = !isOverlay && !isGamepad && (/SteamUIPopupWindowBody/.test(bodyClass) ||
    /^Steam$/.test(document.title));
  const state = window.__faded = { art: null, accent: HOUSE, basePick: null, home: 0, main: isMain };

  const shared = () => {
    try { return window.opener && window.opener.appStore ? window.opener : null; } catch (e) { return null; }
  };

  /* ═════════════ picking a colour out of the art ═════════════ */

  const rgb2hsv = (r, g, b) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, mx ? d / mx : 0, mx];
  };
  const hsl2rgb = (h, s, l) => {
    const k = n => (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0) * 255, f(8) * 255, f(4) * 255];
  };
  const hex = v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');

  const capMap = (map, max) => {
    while (map.size > max) {
      const first = map.keys().next().value;
      if (first === undefined) break;
      map.delete(first);
    }
  };

  let sharedCanvas = null, sharedCtx = null;
  let tbSampleCanvas = null, tbSampleCtx = null;
  const TB_SAMPLE_W = 64, TB_SAMPLE_H = 12;
  const releaseSamplingCanvas = () => {
    if (sharedCanvas) {
      sharedCanvas.width = 0;
      sharedCanvas.height = 0;
      sharedCanvas = null;
      sharedCtx = null;
    }
    if (tbSampleCanvas) {
      tbSampleCanvas.width = 0;
      tbSampleCanvas.height = 0;
      tbSampleCanvas = null;
      tbSampleCtx = null;
    }
  };
  const accentFrom = img => {
    if (!sharedCanvas) {
      sharedCanvas = document.createElement('canvas');
      sharedCanvas.width = 32; sharedCanvas.height = 18;
      sharedCtx = sharedCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!sharedCtx) return null;
    sharedCtx.clearRect(0, 0, sharedCanvas.width, sharedCanvas.height);
    try { sharedCtx.drawImage(img, 0, 0, sharedCanvas.width, sharedCanvas.height); } catch (e) { return null; }
    let data;
    try { data = sharedCtx.getImageData(0, 0, sharedCanvas.width, sharedCanvas.height).data; }
    catch (e) { sharedCanvas = null; sharedCtx = null; return null; }

    const N = 18;
    const bins = Array.from({ length: N }, () => [0, 0, 0, 0]);
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 60) continue;
      const [h, s, v] = rgb2hsv(data[i], data[i + 1], data[i + 2]);
      if (s < 0.24 || v < 0.20) continue;
      const w = s * s * v, k = Math.floor(h * N) % N;
      const acc = bins[k];
      acc[0] += data[i] * w; acc[1] += data[i + 1] * w; acc[2] += data[i + 2] * w; acc[3] += w;
    }

    // Merge adjacent hue buckets (+-20 deg) into cohesive colour peaks so a single colour
    // family doesn't split and block the true second colour of the wallpaper (e.g. Yellow + Blue).
    const used = new Uint8Array(N);
    const peaks = [];
    for (;;) {
      let bestK = -1, bestW = 0;
      for (let k = 0; k < N; k++) {
        if (!used[k] && bins[k][3] > bestW) { bestW = bins[k][3]; bestK = k; }
      }
      if (bestK < 0) break;
      let sr = 0, sg = 0, sb = 0, sw = 0;
      for (const off of [-1, 0, 1]) {
        const idx = (bestK + off + N) % N;
        if (!used[idx] && bins[idx][3] > 0) {
          used[idx] = 1;
          sr += bins[idx][0]; sg += bins[idx][1]; sb += bins[idx][2]; sw += bins[idx][3];
        }
      }
      if (sw <= 0) continue;
      const [h, s] = rgb2hsv(sr / sw, sg / sw, sb / sw);
      peaks.push({ h, s, w: sw });
    }
    peaks.sort((a, b) => b.w - a.w);
    if (!peaks.length) return { accent: '#8e97a8', second: '#383e4a', ink: '#ffffff' };

    const hueDist = (a, b) => {
      const d = Math.abs(a - b) % 1;
      return d > 0.5 ? 1 - d : d;
    };
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const toTone = (h, s) => {
      const sat = clamp(s * 0.92, 0.44, 0.78);
      const blueBoost = Math.max(0, 1 - hueDist(h, 240 / 360) / (60 / 360)) * 0.04;
      const yellowDip = Math.max(0, 1 - hueDist(h, 52 / 360) / (28 / 360)) * 0.04;
      const lit = clamp(0.50 + blueBoost - yellowDip, 0.45, 0.54);
      return hsl2rgb(((h % 1) + 1) % 1, sat, lit);
    };
    const wcagLum = rgb => {
      const lin = c => { c = clamp(c, 0, 255) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
      return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    };

    const p0 = peaks[0];
    const rgb1 = toTone(p0.h, p0.s);
    const other = peaks.slice(1).find(p => p.w >= p0.w * 0.06 && hueDist(p.h, p0.h) >= 36 / 360);
    const rgb2 = other ? toTone(other.h, other.s) : toTone(p0.h + 1 / 20, p0.s);
    const lum = 0.5 * wcagLum(rgb1) + 0.5 * wcagLum(rgb2);
    return {
      accent: '#' + rgb1.map(hex).join(''),
      second: '#' + rgb2.map(hex).join(''),
      ink: lum > 0.40 ? '#10131a' : '#ffffff',
    };
  };

  /* ═════════════ the art layer, in every window ═════════════ */

  const ART_W = 320, ART_H = 180;
  const makeArtPlane = id => {
    const el = document.createElement('div');
    el.id = id;
    const cv = document.createElement('canvas');
    cv.width = ART_W;
    cv.height = ART_H;
    cv.className = 'gd-art-canvas';
    el.appendChild(cv);
    return { el, cv, ctx: cv.getContext('2d', { alpha: false }) };
  };
  const prevPlane = makeArtPlane('gd-art-prev');
  const mainPlane = makeArtPlane('gd-art');
  const prevLayer = prevPlane.el;
  const layer = mainPlane.el;
  const topbarMediaEl = document.createElement('div');
  topbarMediaEl.id = 'faded-topbar-media';
  let topbarMediaKey = '';
  let tbContrastSeq = 0;
  let tbStripCache = null;
  const routeMediaCache = new Map();
  const isFlatColorModeNow = () => (
    root.classList.contains('faded-color-flat')
    || (typeof cachedCssOpts === 'object' && cachedCssOpts !== null
      ? cachedCssOpts.colorMode === 'flat'
      : getComputedStyle(root).getPropertyValue('--faded-color-mode').trim().replace(/["']/g, '').toLowerCase() === 'flat')
  );
  const readTopbarExtraDimAlpha = () => {
    const raw = (typeof cachedCssOpts === 'object' && cachedCssOpts !== null && cachedCssOpts.topbarScrimOpacity !== undefined
      ? cachedCssOpts.topbarScrimOpacity
      : getComputedStyle(root).getPropertyValue('--faded-topbar-scrim-opacity').trim()) || '';
    if (!raw) return 0;
    const n = parseFloat(raw);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return (raw.endsWith('%') || n > 1) ? Math.min(1, n / 100) : Math.min(1, n);
  };
  const applyTitlebarContrastMode = mode => {
    root.classList.toggle('faded-titlebar-light', mode === 'light');
    root.classList.toggle('faded-titlebar-scrim', mode === 'scrim');
  };
  const activeProfileAccentHex = () => {
    if (typeof webScreenPick === 'object' && webScreenPick && webScreenPick.pair && webScreenPick.pair[0]) {
      return webScreenPick.pair[0];
    }
    if (typeof profilePick === 'object' && profilePick && profilePick[0]) return profilePick[0];
    return state.accent || '';
  };
  const recomputeTitlebarContrast = () => {
    if (!isMain || !onWebPage() || !root.classList.contains('faded-topbar-has-media') || isFlatColorModeNow()) {
      applyTitlebarContrastMode('dark');
      return 'dark';
    }
    if (!tbStripCache) return 'dark';
    const res = decideTitlebarContrast({
      hasProfileMedia: true,
      isFlatMode: false,
      pixels: tbStripCache.pixels,
      width: tbStripCache.width,
      height: tbStripCache.height,
      tainted: tbStripCache.tainted,
      fallbackAccent: tbStripCache.fallbackAccent || activeProfileAccentHex(),
      scrimStops: DEFAULT_TOPBAR_SCRIM_STOPS,
      extraDimAlpha: readTopbarExtraDimAlpha(),
      overlayRgb: [16, 17, 21],
    });
    applyTitlebarContrastMode(res.mode);
    return res.mode;
  };
  const applyTaintedTopbarFallback = (key, accentHex) => {
    if (!isMain || key !== topbarMediaKey || isFlatColorModeNow() || !onWebPage()) return;
    tbStripCache = {
      key,
      pixels: null,
      width: 0,
      height: 0,
      tainted: true,
      fallbackAccent: accentHex || activeProfileAccentHex(),
    };
    recomputeTitlebarContrast();
  };
  const sampleTopbarSource = (el, key, media) => {
    if (!isMain || !el || key !== topbarMediaKey || isFlatColorModeNow() || !onWebPage()) return false;
    const isVid = el.tagName === 'VIDEO';
    const srcW = isVid ? (el.videoWidth || 0) : (el.naturalWidth || 0);
    const srcH = isVid ? (el.videoHeight || 0) : (el.naturalHeight || 0);
    if (!(srcW > 0 && srcH > 0)) return false;
    const viewW = (media && media.clientW) || window.innerWidth || 1920;
    const viewH = (media && media.clientH) || window.innerHeight || 1032;
    const topbarH = (typeof knownTopBarH === 'number' && knownTopBarH > 20)
      ? knownTopBarH
      : (parseFloat(getComputedStyle(root).getPropertyValue('--faded-topbar-h')) || 82);
    const rect = computeCoverTopStripRect(srcW, srcH, viewW, viewH, topbarH);
    if (!tbSampleCanvas) {
      tbSampleCanvas = document.createElement('canvas');
      tbSampleCanvas.width = TB_SAMPLE_W;
      tbSampleCanvas.height = TB_SAMPLE_H;
      tbSampleCtx = tbSampleCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!tbSampleCtx) return false;
    tbSampleCtx.clearRect(0, 0, TB_SAMPLE_W, TB_SAMPLE_H);
    try {
      tbSampleCtx.drawImage(el, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, TB_SAMPLE_W, TB_SAMPLE_H);
      const data = tbSampleCtx.getImageData(0, 0, TB_SAMPLE_W, TB_SAMPLE_H).data;
      let hasOpaque = false;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 8) { hasOpaque = true; break; }
      }
      if (!hasOpaque) return false;
      tbStripCache = {
        key,
        pixels: new Uint8ClampedArray(data),
        width: TB_SAMPLE_W,
        height: TB_SAMPLE_H,
        tainted: false,
        fallbackAccent: activeProfileAccentHex(),
      };
      recomputeTitlebarContrast();
      return true;
    } catch (e) {
      tbSampleCanvas = null;
      tbSampleCtx = null;
      applyTaintedTopbarFallback(key);
      return false;
    }
  };
  const sampleTopbarPosterUrl = (url, key, media) => {
    if (!isMain || !url || key !== topbarMediaKey || isFlatColorModeNow() || !onWebPage()) return;
    const seq = ++tbContrastSeq;
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => {
      probe.onload = probe.onerror = null;
      if (seq !== tbContrastSeq || key !== topbarMediaKey) return;
      sampleTopbarSource(probe, key, media);
    };
    probe.onerror = () => {
      probe.onload = probe.onerror = null;
      if (seq !== tbContrastSeq || key !== topbarMediaKey || tbStripCache) return;
      applyTaintedTopbarFallback(key);
    };
    probe.src = url;
  };
  const isSafeMediaUrl = u => typeof u === 'string' && /^https:\/\//i.test(u) && u.length < 2048;
  const parseMediaPayload = data => {
    if (!data || data.bgMode !== 'profile-media') return null;
    const webm = isSafeMediaUrl(data.bgVideoWebm) ? data.bgVideoWebm : '';
    const mp4 = isSafeMediaUrl(data.bgVideoMp4) ? data.bgVideoMp4 : '';
    const img = isSafeMediaUrl(data.bgImg) ? data.bgImg : '';
    const poster = isSafeMediaUrl(data.bgPoster) ? data.bgPoster : img;
    const cutout = Boolean(data.cutout);
    const fullWidth = Boolean(data.fullWidth);
    const clientW = typeof data.clientW === 'number' && data.clientW >= 320 && data.clientW <= 7680 ? Math.round(data.clientW) : 0;
    const clientH = typeof data.clientH === 'number' && data.clientH >= 240 && data.clientH <= 4320 ? Math.round(data.clientH) : 0;
    const cutIn = typeof data.cutIn === 'number' && data.cutIn >= 100 && data.cutIn <= 2400 ? Math.round(data.cutIn) : 0;
    const cutOut = typeof data.cutOut === 'number' && data.cutOut >= 100 && data.cutOut <= 2400 ? Math.round(data.cutOut) : 0;
    if (webm || mp4) {
      return {
        kind: 'animated',
        webm,
        mp4,
        poster,
        cutout,
        fullWidth,
        clientW,
        clientH,
        cutIn,
        cutOut,
        key: 'v:' + (webm || mp4),
        currentTime: typeof data.currentTime === 'number' && Number.isFinite(data.currentTime) ? data.currentTime : null,
        sentAt: typeof data.sentAt === 'number' && Number.isFinite(data.sentAt) ? data.sentAt : 0,
      };
    }
    if (img) return { kind: 'static', img, cutout, fullWidth, clientW, clientH, cutIn, cutOut, key: 'i:' + img };
    return null;
  };
  let cachedBw = null, pendingTopbarMedia = null;
  const applyTopbarMediaGeometry = (cw, ch) => {
    const winW = Math.round(window.innerWidth || 0);
    if (!cachedBw || !cachedBw.isConnected) cachedBw = document.querySelector('.BrowserWrapper');
    const bwLeft = cachedBw ? Math.round(cachedBw.getBoundingClientRect().left) : 0;
    if (cw > 0) {
      if (winW > 0 && Math.abs(winW - cw) <= 8 && bwLeft <= 4) {
        topbarMediaEl.style.setProperty('--faded-web-x', '0px');
        topbarMediaEl.style.setProperty('--faded-web-cw', winW + 'px');
      } else {
        topbarMediaEl.style.setProperty('--faded-web-x', Math.max(0, bwLeft) + 'px');
        topbarMediaEl.style.setProperty('--faded-web-cw', cw + 'px');
      }
    } else {
      topbarMediaEl.style.removeProperty('--faded-web-x');
      topbarMediaEl.style.removeProperty('--faded-web-cw');
    }
    if (ch > 0) topbarMediaEl.style.setProperty('--faded-web-ch', ch + 'px');
    else topbarMediaEl.style.removeProperty('--faded-web-ch');
  };
  const applyTopbarMediaFlags = media => {
    topbarMediaEl.classList.toggle('is-cutout', Boolean(media && media.cutout));
    topbarMediaEl.classList.toggle('is-fullwidth', Boolean(media && media.fullWidth));
    applyTopbarMediaGeometry(media ? media.clientW : 0, media ? media.clientH : 0);
    if (media && media.cutIn > 0 && media.cutOut > media.cutIn) {
      topbarMediaEl.style.setProperty('--faded-cut-in', media.cutIn + 'px');
      topbarMediaEl.style.setProperty('--faded-cut-out', media.cutOut + 'px');
    } else {
      topbarMediaEl.style.removeProperty('--faded-cut-in');
      topbarMediaEl.style.removeProperty('--faded-cut-out');
    }
  };
  const clearTopbarMedia = () => {
    tbContrastSeq++;
    tbStripCache = null;
    applyTitlebarContrastMode('dark');
    if (!topbarMediaKey && !topbarMediaEl.childElementCount && !root.classList.contains('faded-topbar-has-media')) return;
    topbarMediaKey = '';
    root.classList.remove('faded-topbar-has-media');
    topbarMediaEl.classList.remove('on', 'is-cutout', 'is-fullwidth');
    topbarMediaEl.style.removeProperty('--faded-web-x');
    topbarMediaEl.style.removeProperty('--faded-web-cw');
    topbarMediaEl.style.removeProperty('--faded-web-ch');
    topbarMediaEl.style.removeProperty('--faded-cut-in');
    topbarMediaEl.style.removeProperty('--faded-cut-out');
    while (topbarMediaEl.firstChild) {
      const ch = topbarMediaEl.firstChild;
      if (ch.tagName === 'VIDEO') {
        try { ch.pause(); } catch (e) {}
        while (ch.firstChild) ch.removeChild(ch.firstChild);
        ch.removeAttribute('src');
        ch.removeAttribute('poster');
        try { ch.load(); } catch (e) {}
      } else if (ch.tagName === 'IMG') {
        ch.removeAttribute('src');
        ch.src = '';
      }
      topbarMediaEl.removeChild(ch);
    }
  };
  const syncTopbarVideoTime = (currentTime, sentAt, paused) => {
    const v = topbarMediaEl.querySelector('video');
    if (!v || !root.classList.contains('faded-topbar-has-media')) return;
    if (paused || document.hidden) {
      try { v.pause(); } catch (e) {}
      return;
    }
    if (typeof currentTime === 'number' && Number.isFinite(currentTime) && currentTime >= 0) {
      const elapsed = sentAt ? Math.max(0, Math.min(2.0, (Date.now() - sentAt) / 1000)) : 0;
      let expected = currentTime + elapsed;
      if (v.duration && Number.isFinite(v.duration) && v.duration > 0.2) {
        expected = expected % v.duration;
      }
      if (v.readyState >= 1 && Math.abs(v.currentTime - expected) > 0.12) {
        try { v.currentTime = expected; } catch (e) {}
      }
    }
    if (v.paused && !document.hidden) {
      try { const p = v.play(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) {}
    }
  };
  const pauseTopbarMedia = paused => {
    const v = topbarMediaEl.querySelector('video');
    if (!v) return;
    if (paused) {
      try { v.pause(); } catch (e) {}
    } else if (!document.hidden && root.classList.contains('faded-topbar-has-media')) {
      try { const p = v.play(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) {}
    }
  };
  const syncTopbarMedia = media => {
    if (!isMain || !media || !onWebPage() || isFlatColorModeNow()) {
      clearTopbarMedia();
      return;
    }
    if (media.key && media.key === topbarMediaKey && topbarMediaEl.childElementCount) {
      root.classList.add('faded-topbar-has-media');
      topbarMediaEl.classList.add('on');
      applyTopbarMediaFlags(media);
      if (media.kind === 'animated') syncTopbarVideoTime(media.currentTime, media.sentAt, false);
      if (tbStripCache && tbStripCache.key === topbarMediaKey) recomputeTitlebarContrast();
      else {
        const ch = topbarMediaEl.firstElementChild;
        if (ch && !sampleTopbarSource(ch, topbarMediaKey, media) && media.poster) {
          sampleTopbarPosterUrl(media.poster, topbarMediaKey, media);
        }
      }
      return;
    }
    clearTopbarMedia();
    topbarMediaKey = media.key || '';
    const activeKey = topbarMediaKey;
    root.classList.add('faded-topbar-has-media');
    applyTopbarMediaFlags(media);
    if (media.kind === 'animated') {
      const v = document.createElement('video');
      v.crossOrigin = 'anonymous';
      v.muted = true;
      v.defaultMuted = true;
      v.loop = true;
      v.playsInline = true;
      v.autoplay = !document.hidden;
      v.preload = 'auto';
      v.setAttribute('crossorigin', 'anonymous');
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.setAttribute('loop', '');
      if (media.poster) v.poster = media.poster;
      let lastSource = null;
      if (media.webm) {
        const s = document.createElement('source');
        s.src = media.webm;
        s.type = 'video/webm';
        v.appendChild(s);
        lastSource = s;
      }
      if (media.mp4) {
        const s = document.createElement('source');
        s.src = media.mp4;
        s.type = 'video/mp4';
        v.appendChild(s);
        lastSource = s;
      }
      const onCorsVideoFail = () => {
        if (!v.isConnected || !v.hasAttribute('crossorigin')) return;
        v.removeAttribute('crossorigin');
        v.crossOrigin = null;
        try { v.load(); } catch (e) {}
        if (!document.hidden) {
          try { const p = v.play(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) {}
        }
        if (!tbStripCache) applyTaintedTopbarFallback(activeKey);
      };
      if (lastSource) lastSource.addEventListener('error', onCorsVideoFail, { once: true });
      const sampleVideoFrame = () => {
        if (activeKey !== topbarMediaKey) return;
        if (!sampleTopbarSource(v, activeKey, media) && !tbStripCache && !media.poster) {
          applyTaintedTopbarFallback(activeKey);
        }
      };
      v.addEventListener('loadeddata', sampleVideoFrame, { once: true });
      v.addEventListener('playing', sampleVideoFrame, { once: true });
      const initT = media.currentTime;
      const initAt = media.sentAt;
      if (typeof initT === 'number' && Number.isFinite(initT)) {
        v.addEventListener('loadedmetadata', () => syncTopbarVideoTime(initT, initAt, false), { once: true });
      }
      topbarMediaEl.appendChild(v);
      topbarMediaEl.classList.add('on');
      if (media.poster) sampleTopbarPosterUrl(media.poster, activeKey, media);
      if (!document.hidden) {
        try { const p = v.play(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) {}
      }
    } else if (media.kind === 'static' && media.img) {
      const im = document.createElement('img');
      im.crossOrigin = 'anonymous';
      im.decoding = 'async';
      im.referrerPolicy = 'no-referrer';
      im.alt = '';
      im.addEventListener('load', () => {
        if (activeKey !== topbarMediaKey) return;
        if (!im.hasAttribute('crossorigin')) {
          applyTaintedTopbarFallback(activeKey);
          return;
        }
        sampleTopbarSource(im, activeKey, media);
      });
      im.addEventListener('error', () => {
        if (activeKey !== topbarMediaKey) return;
        if (im.hasAttribute('crossorigin')) {
          im.removeAttribute('crossorigin');
          im.crossOrigin = null;
          im.src = media.img;
          return;
        }
        applyTaintedTopbarFallback(activeKey);
      });
      im.src = media.img;
      topbarMediaEl.appendChild(im);
      topbarMediaEl.classList.add('on');
      if (im.complete && im.naturalWidth > 0) sampleTopbarSource(im, activeKey, media);
    } else {
      clearTopbarMedia();
    }
  };
  const mountLayer = () => {
    if (document.body && document.body.classList.contains('DesktopUI') && !isOverlay && !document.body.classList.contains('OverlayPopupBody')) {
      root.classList.add('gd-desktop');
    }
    if (document.body) {
      if (!prevLayer.isConnected) document.body.insertBefore(prevLayer, document.body.firstChild);
      if (!layer.isConnected) document.body.insertBefore(layer, prevLayer.nextSibling);
      if (isMain && !topbarMediaEl.isConnected) document.body.insertBefore(topbarMediaEl, layer.nextSibling);
    }
  };

  // Off-main-thread downscaled bitmap & pre-blurred 320x180 backdrop cache.
  // Eliminates both synchronous 1920x620 GPU-to-CPU getImageData() stalls and
  // live per-frame CSS filter:blur() shader passes during crossfades.
  const fadedCache = window.__fadedCache || null;   // js/faded-cache.js: shared 200 MB LRU budget
  const blurredArt = fadedCache ? fadedCache.store('blur') : new Map();   // src -> pre-blurred 320x180 ImageBitmap | canvas
  const BLUR_PERSIST_PREFIX = 'v2:';              // versioned key for baked #gd-art blur cache only (never touches custom hero DB)
  const artJobs = new Map();      // src -> { ctrl, promise }
  const isGifUrl = src => /\.gif(?:$|[?#])/i.test(src || '');

  const rememberBlurred = (src, bmp) => {
    if (fadedCache) { blurredArt.set(src, bmp); return bmp; }   // byte-budgeted eviction lives in the cache
    const old = blurredArt.get(src);
    if (old && old !== bmp && typeof old.close === 'function') old.close();
    blurredArt.delete(src);
    blurredArt.set(src, bmp);
    while (blurredArt.size > 24) {
      const [k, v] = blurredArt.entries().next().value;
      blurredArt.delete(k);
      if (v && typeof v.close === 'function') v.close();
    }
    return bmp;
  };

  const bakeBlurredArt = async (bmp, onBlob) => {
    const off = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(ART_W, ART_H)
      : Object.assign(document.createElement('canvas'), { width: ART_W, height: ART_H });
    const ctx = off.getContext('2d', { alpha: false });
    if (!ctx) return null;
    ctx.fillStyle = '#080a11';
    ctx.fillRect(0, 0, ART_W, ART_H);
    ctx.filter = 'blur(8px) saturate(1.16) brightness(0.56)';
    const pad = 18;
    const iw = bmp.naturalWidth || bmp.width || ART_W;
    const ih = bmp.naturalHeight || bmp.height || ART_H;
    const r = Math.max((ART_W + pad * 2) / Math.max(1, iw), (ART_H + pad * 2) / Math.max(1, ih));
    const w = iw * r, h = ih * r;
    ctx.drawImage(bmp, (ART_W - w) / 2, (ART_H - h) / 2, w, h);
    ctx.filter = 'none';
    let image = off;
    let createdBitmap = false;
    if (typeof createImageBitmap === 'function') {
      try { image = await createImageBitmap(off); createdBitmap = true; } catch (e) {}
    }
    if (onBlob) {
      setTimeout(() => {
        const run = async () => {
          try {
            const blob = typeof off.convertToBlob === 'function'
              ? await off.convertToBlob({ type: 'image/webp', quality: 0.72 })
              : await new Promise(res => off.toBlob(res, 'image/webp', 0.72));
            if (blob) onBlob(blob);
          } catch (e) {}
          if (createdBitmap) { try { off.width = 0; off.height = 0; } catch (e) {} }
        };
        if (window.requestIdleCallback) requestIdleCallback(() => run());
        else setTimeout(run, 1500);
      }, 1200);
    }
    return { image, blob: null };
  };

  const decodeSmallBitmap = async (src, signal) => {
    if (typeof createImageBitmap === 'function') {
      try {
        const domHero = document.querySelector('.HeaderBackgroundImage img.ImgSrc, .HeaderBackgroundImage img.faded-user-hero-gif');
        if (domHero && domHero.complete && domHero.naturalWidth > 0) {
          const domSrc = new URL(domHero.currentSrc || domHero.src || '', location.href).href;
          if (domSrc === src) {
            return await createImageBitmap(domHero, { resizeWidth: ART_W, resizeQuality: 'medium' });
          }
        }
      } catch (e) {}
      try {
        const res = await fetch(src, { signal });
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
        return await createImageBitmap(blob, { resizeWidth: ART_W, resizeQuality: 'medium' });
      } catch (e) {
        if (e && e.name === 'AbortError') throw e;
      }
    }
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const onAbort = () => { img.onload = img.onerror = null; img.src = ''; reject(new DOMException('Aborted', 'AbortError')); };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      img.onload = async () => {
        if (signal) signal.removeEventListener('abort', onAbort);
        img.onload = img.onerror = null;
        if (typeof createImageBitmap === 'function') {
          try {
            const bmp = await createImageBitmap(img, { resizeWidth: ART_W, resizeQuality: 'medium' });
            resolve(bmp);
            return;
          } catch (e) {}
        }
        resolve(img);
      };
      img.onerror = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
        img.onload = img.onerror = null;
        reject(new Error('Image load failed'));
      };
      img.src = src;
    });
  };

  const loadArtBundle = (src, needBlur = true) => {
    if (picks.has(src) && (!needBlur || blurredArt.has(src))) {
      const b = blurredArt.get(src);
      if (b) { blurredArt.delete(src); blurredArt.set(src, b); }
      return { promise: Promise.resolve({ picked: picks.get(src), blurred: b || null }), job: null };
    }
    let job = artJobs.get(src);
    if (!job) {
      const ctrl = new AbortController();
      job = { ctrl, needBlur };
      const fresh = () => decodeSmallBitmap(src, ctrl.signal).then(async bmp => {
        try {
          let picked = picks.get(src);
          if (picked === undefined) {
            picked = accentFrom(bmp);
            picks.set(src, picked);
            capMap(picks, 120);
          }
          let blurred = blurredArt.get(src) || null;
          if (!blurred && job.needBlur) {
            const baked = await bakeBlurredArt(bmp, blob => {
              if (fadedCache && fadedCache.persist) fadedCache.persist.put(BLUR_PERSIST_PREFIX + src, { blob, picked: picked || null });
            });
            if (baked) blurred = rememberBlurred(src, baked.image);
          }
          return { picked, blurred };
        } finally {
          if (bmp && typeof bmp.close === 'function') bmp.close();
        }
      });
      job.promise = (async () => {
        // Persistent compressed copy first: tiny decode, no network, no blur pass
        if (job.needBlur && fadedCache && fadedCache.persist && typeof createImageBitmap === 'function') {
          const hit = await fadedCache.persist.get(BLUR_PERSIST_PREFIX + src);
          if (hit && hit.blob && !ctrl.signal.aborted) {
            try {
              const bmp = await createImageBitmap(hit.blob);
              if (!picks.has(src)) { picks.set(src, hit.picked === undefined ? null : hit.picked); capMap(picks, 120); }
              return { picked: picks.get(src), blurred: rememberBlurred(src, bmp) };
            } catch (e) { /* corrupt record: rebuild below */ }
          }
        }
        return fresh();
      })().finally(() => {
        if (artJobs.get(src) === job) artJobs.delete(src);
      });
      artJobs.set(src, job);
    } else if (needBlur && !job.needBlur) {
      job.needBlur = true;
    }
    return { promise: job.promise, job };
  };

  const drawPlane = (plane, src, gifMode) => {
    if (gifMode) {
      plane.el.dataset.gif = '1';
      plane.el.style.backgroundImage = `url("${src}")`;
      plane.el.dataset.src = src;
      return true;
    }
    const blurred = blurredArt.get(src);
    if (!blurred || !plane.ctx) return false;
    delete plane.el.dataset.gif;
    if (plane.el.style.backgroundImage) plane.el.style.backgroundImage = '';
    if (plane.cv.width !== ART_W || plane.cv.height !== ART_H) {
      plane.cv.width = ART_W;
      plane.cv.height = ART_H;
      plane.el.dataset.src = '';
    }
    if (plane.el.dataset.src !== src) {
      plane.ctx.drawImage(blurred, 0, 0, ART_W, ART_H);
      plane.el.dataset.src = src;
    }
    return true;
  };

  // Cached CSS option flags — single getComputedStyle(root) per 3s for ALL options
  let cachedCssOpts = null, cachedCssAt = 0;
  const readCssOpts = (force = false) => {
    const now = performance.now();
    if (!force && cachedCssOpts && now - cachedCssAt < 3000) return cachedCssOpts;
    cachedCssAt = now;
    const css = getComputedStyle(root);
    const g = n => css.getPropertyValue(n).trim();
    cachedCssOpts = {
      accentLock: g('--gd-accent-lock') === '1',
      fadeStatic: g('--gd-fade-static') === '1',
      colorMode: g('--faded-color-mode').replace(/["']/g, '').toLowerCase(),
      topbarScrimOpacity: g('--faded-topbar-scrim-opacity'),
      accentStyle: g('--gd-accent-style'),
      fadedMotion: g('--faded-motion'),
      gdMotion: g('--gd-motion'),
      bgMode: g('--gd-bg-mode'),
      lang: g('--gd-lang') || g('--faded-lang'),
      storeList: g('--gd-store-list'),
      still: g('--gd-still'),
      home: g('--gd-home'),
      homeGames: g('--gd-home-games'),
      recent: g('--gd-recent'),
      recentPreview: g('--gd-recent-preview'),
      contAch: g('--gd-cont-ach'),
      fortnight: g('--gd-fortnight'),
      login: g('--gd-login'),
      stats: {
        games: g('--gd-stat-games'),
        hours: g('--gd-stat-hours'),
        'two-weeks': g('--gd-stat-two-weeks'),
        unplayed: g('--gd-stat-unplayed'),
        perfect: g('--gd-stat-perfect'),
        disk: g('--gd-stat-disk'),
        sub: g('--gd-stat-sub'),
      },
    };
    return cachedCssOpts;
  };
  addEventListener('faded-visual-setting', e => {
    readCssOpts(true);
    if (e?.detail?.key === 'Language') syncHomeGreeting(false);
    if (isMain) {
      if (isFlatColorModeNow() || !onWebPage()) {
        clearTopbarMedia();
      } else if (tbStripCache) {
        recomputeTitlebarContrast();
      } else if (!topbarMediaEl.childElementCount) {
        const activeKey = activeBrowserHost() + webRoute();
        const m = (webScreenPick && webScreenPick.media) || routeMediaCache.get(activeKey);
        if (m) syncTopbarMedia(m);
      }
    }
    soon();
  });
  const bootTime = performance.now();

  // switch «Accent colour → Fixed» (css/options/accent-fixed.css): the art stops
  // recolouring anything and --gd-accent stays whatever the Colors tab says
  const accentLocked = () => root.classList.contains('faded-fade-static') || readCssOpts().accentLock;
  const fadeStatic = () => root.classList.contains('faded-fade-static') || readCssOpts().fadeStatic;

  // «Accent style → Solid» (css/options/accent-solid.css): the art gives one colour, as it did
  // before the two-tone accent
  const twoTone = () => readCssOpts().accentStyle !== 'solid';
  // «Transitions → Instant» (css/options/motion-off.css), or the system asked to reduce motion:
  // the colour and the picture change at once
  const calm = () => {
    const o = readCssOpts();
    return o.fadedMotion === '0' || o.gdMotion === 'off' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches;
  };

  const toRgb = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : null);
  const toLinear = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const fromLinear = c => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055);
  const rgbToOklab = ([r, g, b]) => {
    const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    ];
  };
  const oklabToRgb = ([L, a, b]) => {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return [
      fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
    ];
  };
  const mixOklab = (fromRgb, toRgbVal, t) => {
    const [L1, a1, b1] = rgbToOklab(fromRgb);
    const [L2, a2, b2] = rgbToOklab(toRgbVal);
    const L = L1 + (L2 - L1) * t;
    let a = a1 + (a2 - a1) * t;
    let b = b1 + (b2 - b1) * t;
    // Preserve 55% of perceptual chroma across complementary hue transitions so
    // blue <-> gold glides through a soft twilight tone instead of muddy sRGB grey.
    const c1 = Math.hypot(a1, b1), c2 = Math.hypot(a2, b2), cCur = Math.hypot(a, b);
    if (cCur > 0.004) {
      const cTarget = c1 + (c2 - c1) * t;
      const scale = (cCur + (cTarget - cCur) * 0.55) / cCur;
      a *= scale;
      b *= scale;
    }
    return oklabToRgb([L, a, b]);
  };
  const setPropIfChanged = (name, val) => {
    if (val) {
      if (root.style.getPropertyValue(name) !== val) root.style.setProperty(name, val);
    } else if (root.style.getPropertyValue(name)) {
      root.style.removeProperty(name);
    }
  };
  const setAccent = (first, second, ink, mid) => {
    setPropIfChanged('--gd-accent', first);
    setPropIfChanged('--gd-accent-ink', first ? (ink || '#ffffff') : '');
    setPropIfChanged('--gd-accent-2', first && second ? second : '');
    setPropIfChanged('--gd-accent-mid', first && mid ? mid : '');
    if (typeof window.__fadedSyncDynamicAccent === 'function') {
      window.__fadedSyncDynamicAccent();
    }
  };
  // Single atomic :root colour commit synced synchronously with dynamic-accent.js.
  // Eliminates staggered multi-timeout :root mutations so the entire 3,000-node DOM
  // recalculates style at most once per game switch while #gd-art crossfades on GPU.
  let flowTo = '';
  const tint = (accent, ink, second, _immediate = false, midStop = '') => {
    if (!accent || accentLocked()) {
      if (flowTo === null) return;
      flowTo = null;
      setAccent('', '', '', '');
      return;
    }
    const two = twoTone() && second ? second : '';
    const to0 = toRgb(accent), to1 = toRgb(two || accent);
    let midHex = twoTone() && midStop ? midStop : '';
    if (!midHex && two && to0 && to1) {
      const m = mixOklab(to0, to1, 0.5);
      midHex = '#' + m.map(hex).join('');
    }
    const key = accent + '|' + two + '|' + midHex + '|' + (ink || '');
    if (key === flowTo) return;
    flowTo = key;
    setAccent(accent, two, ink, midHex);
  };

  let artShown = '', artShownGif = false, clearArtTimer = 0, clearPrevTimer = 0, crossfadeRaf = 0, paintToken = 0;
  const stopCrossfade = () => {
    if (crossfadeRaf) { cancelAnimationFrame(crossfadeRaf); crossfadeRaf = 0; }
    if (clearPrevTimer) { clearTimeout(clearPrevTimer); clearPrevTimer = 0; }
  };
  const paint = (src, accent, ink, second, midStop = '', gifHint = false) => {
    const myToken = ++paintToken;
    root.classList.toggle('gd-has-art', Boolean(src) && !fadeStatic());
    if (!src || fadeStatic()) {
      stopCrossfade();
      prevLayer.classList.remove('on');
      layer.style.transition = '';
      layer.classList.remove('on');
      artShown = '';
      artShownGif = false;
      if (!clearArtTimer && (layer.dataset.src || layer.style.backgroundImage)) {
        if (calm() || document.hidden || fadeStatic()) {
          layer.style.backgroundImage = '';
          prevLayer.style.backgroundImage = '';
          delete layer.dataset.src;
          delete prevLayer.dataset.src;
          delete layer.dataset.gif;
          delete prevLayer.dataset.gif;
        } else {
          clearArtTimer = setTimeout(() => {
            clearArtTimer = 0;
            if (!artShown) {
              layer.style.backgroundImage = '';
              prevLayer.style.backgroundImage = '';
              delete layer.dataset.src;
              delete prevLayer.dataset.src;
              delete layer.dataset.gif;
              delete prevLayer.dataset.gif;
            }
          }, 400);
        }
      }
      tint(accent, ink, second, true, midStop);
      return;
    }

    clearTimeout(clearArtTimer); clearArtTimer = 0;
    const isGif = Boolean(gifHint || isGifUrl(src));

    const commitPaint = () => {
      if (myToken !== paintToken) return;
      if (artShown === src && artShownGif === isGif) {
        if (!crossfadeRaf) {
          prevLayer.classList.remove('on');
          layer.style.transition = '';
        }
        layer.classList.add('on');
        tint(accent, ink, second, true, midStop);
        return;
      }
      stopCrossfade();
      const prevSrc = artShown;
      const prevGif = artShownGif;
      const canCrossfade = Boolean(prevSrc && !calm() && !document.hidden && (prevGif || blurredArt.has(prevSrc)));
      if (canCrossfade && drawPlane(prevPlane, prevSrc, prevGif) && drawPlane(mainPlane, src, isGif)) {
        tint(accent, ink, second, true, midStop);
        // Hold prevLayer solid (opacity: 1, z-index: 0) while mainPlane glides 0 -> 1 on GPU above it
        // (eliminates the mid-fade dark dip and halves GPU compositor overdraw).
        prevLayer.style.transition = 'none';
        prevLayer.classList.add('on');
        layer.style.transition = 'none';
        layer.classList.remove('on');
        artShown = src;
        artShownGif = isGif;
        crossfadeRaf = requestAnimationFrame(() => {
          crossfadeRaf = requestAnimationFrame(() => {
            crossfadeRaf = 0;
            if (myToken !== paintToken) return;
            layer.style.transition = '';
            layer.classList.add('on');
            clearPrevTimer = setTimeout(() => {
              clearPrevTimer = 0;
              if (myToken !== paintToken) return;
              prevLayer.style.transition = 'none';
              prevLayer.classList.remove('on');
              if (artShown && !artShownGif && blurredArt.has(artShown)) {
                drawPlane(prevPlane, artShown, false);
              }
            }, 420);
          });
        });
      } else {
        drawPlane(mainPlane, src, isGif);
        prevLayer.classList.remove('on');
        layer.style.transition = '';
        layer.classList.add('on');
        if (!isGif && blurredArt.has(src)) drawPlane(prevPlane, src, false);
        artShown = src;
        artShownGif = isGif;
        tint(accent, ink, second, true, midStop);
      }
    };

    if (isGif || blurredArt.has(src)) {
      commitPaint();
    } else {
      tint(accent, ink, second, true, midStop);   // colours do not wait for the art to decode
      loadArtBundle(src, true).promise.then(() => {
        if (myToken === paintToken) commitPaint();
      }).catch(() => {});
    }
  };

  /* ── where a game's art lives ── */

  // Newer games keep their library files in hashed folders — /assets/<id>/<hash>/library_hero.jpg —
  // and have nothing at the plain address, neither in Steam's cache nor on the CDN. The
  // hash is in the app's details, and with those loaded Steam can list the candidates itself.
  const steamArt = (o, fn, key, app) => {
    try {
      const list = o.appDetailsStore[fn](app)[key];
      return Array.isArray(list) ? list.filter(Boolean) : [];
    } catch (e) { return []; }
  };

  // Steam loads the details on demand, so a picture that depends on them waits for the
  // answer: asked once per game, and 1.5 s without one means the plain addresses are tried.
  const RESOLVED_TRUE = Promise.resolve();
  const detailsAsked = new Map();
  const detailsReady = (o, app) => {
    let entry = detailsAsked.get(app.appid);
    if (!entry) {
      let ask = null;
      try { if (!o.appDetailsStore.GetAppDetails(app.appid)) ask = o.appDetailsStore.RequestAppDetails(app.appid); }
      catch (e) { /* no such store in this client: the plain addresses are all there is */ }
      entry = { done: !ask };
      entry.promise = !ask ? RESOLVED_TRUE
        : Promise.race([ask, new Promise(r => setTimeout(r, 1500))]).catch(() => {}).then(() => {
            entry.done = true;
            entry.promise = RESOLVED_TRUE;
          });
      detailsAsked.set(app.appid, entry);
      capMap(detailsAsked, 200);
    }
    return entry;
  };

  /* ── the game being played: its colour for the overlay and its panels ── */

  // In the overlay the accent should belong to the game on screen, not to whatever page
  // the client window showed last. Its hero (custom art first) goes through accentFrom
  // once per game; `done` gets the pick, later calls get it from the cache.
  const runningAccent = done => {
    let o = null;
    try { o = window.opener; } catch (e) { return; }
    const id = o && o.SteamUIStore && o.SteamUIStore.MainRunningAppID;
    if (!id) return;
    if (runningAccent.id === id) { if (runningAccent.picked) done(runningAccent.picked); return; }
    runningAccent.id = id;
    runningAccent.picked = null;
    let urls = [`/assets/${id}/library_hero.jpg`];
    try {
      const app = o.appStore.GetAppOverviewByAppID(id);
      if (app) urls = [...steamArt(o, 'GetHeroImages', 'rgHeroImages', app), ...urls];
      if (app && app.rt_custom_image_mtime) {
        const custom = o.appStore.GetCustomHeroImageURLs(app);
        urls = [...new Set([...(Array.isArray(custom) ? custom : [custom]).filter(Boolean), ...urls])];
      }
    } catch (e) { /* no custom art, the cached hero will do */ }
    const attempt = i => {
      if (i >= urls.length) return;
      const img = new Image();
      img.onload = () => {
        img.onload = img.onerror = null;
        const picked = accentFrom(img);
        if (!picked) { attempt(i + 1); return; }
        runningAccent.picked = picked;
        done(picked);
      };
      img.onerror = () => { img.onload = img.onerror = null; attempt(i + 1); };
      img.src = new URL(urls[i], location.href).href;
    };
    attempt(0);
  };
  const storedAccent = () => {
    try { return [localStorage.getItem('gd-accent'), localStorage.getItem('gd-accent-ink'), localStorage.getItem('gd-accent-2'), localStorage.getItem('gd-accent-mid') || '']; }
    catch (e) { return [null, null, null, '']; }
  };

  /* ── in-game overlay: the game has to show through ── */

  // The art layer would lie between the game and the overlay as a grey sheet, on top of
  // Steam's own backdrop (black 67→93 % plus a 300 px inset shadow). So the overlay gets
  // no art layer, and css/overlay.css thins the backdrop. That file names the backdrop by
  // its current hash; after a client update the lookup below finds the new one in the
  // overlay's own CSS module.
  if (isOverlay) {
    root.classList.add('gd-overlay');
    const mapBackdrop = () => {
      if (document.getElementById('gd-overlay-map')) return true;
      if (!document.head) return false;
      let mod = null;
      for (const host of [window, window.opener]) {
        try {
          const api = host && host.MILLENNIUM_API;
          mod = api && api.findModule && api.findModule(m => m && m.Wrapper && m.PreviewPinnedView && m.ToolbarContainer);
        } catch (e) { /* no access from this window */ }
        if (mod) break;
      }
      // Without Millennium's helper, the same module straight out of Steam's bundle, known by the
      // names it exports. Every module's text is looked through, so this is tried on three of
      // the thirty passes only.
      if (!mod && (tries === 2 || tries === 10 || tries === 25)) {
        try {
          const W = window.opener && window.opener.webpackChunksteamui ? window.opener : window;
          let req = null;
          W.webpackChunksteamui.push([[Symbol('gd-overlay')], {}, r => { req = r; }]);
          const id = req && req.m && Object.keys(req.m).find(k => {
            const text = String(req.m[k]);
            return text.includes('PreviewPinnedView') && text.includes('ToolbarContainer') && text.includes('Wrapper:');
          });
          if (id) mod = req(id);
        } catch (e) { /* no bundle to look in: the hash in css/overlay.css is all there is */ }
      }
      if (!mod) return false;
      // Millennium's reclass turns an entry into "hash Readable": two names, and written out as one
      // selector that read as "a <Readable> element inside .hash", which matches nothing. The hash
      // alone is what the element is sure to carry.
      const name = String(mod.Wrapper || '').split(/\s+/).filter(Boolean)[0];
      if (!name) return false;
      const style = document.createElement('style');
      style.id = 'gd-overlay-map';
      style.textContent = `.${CSS.escape(name)}{background:var(--gd-overlay-backdrop)!important;box-shadow:var(--gd-overlay-shadow)!important}`;
      document.head.appendChild(style);
      return true;
    };
    const follow = () => {
      layer.remove();
      const picked = runningAccent.picked;
      const [accent, ink, second] = picked ? [picked.accent, picked.ink, picked.second] : storedAccent();
      paint(null, accent, ink, second);
    };
    let tries = 0;
    const timer = setInterval(() => { if (mapBackdrop() || ++tries > 30) clearInterval(timer); }, 1000);
    addEventListener('storage', follow);
    if (document.body) follow(); else addEventListener('DOMContentLoaded', follow);
    mapBackdrop();
    // the client store can still be filling in when the overlay starts, so ask again a few times
    let asks = 0;
    const ask = setInterval(() => { runningAccent(follow); if (runningAccent.picked || ++asks > 20) clearInterval(ask); }, 3000);
    runningAccent(follow);
    return;
  }

  /* ── when Steam's readable class names are not there ── */

  // The theme is written against the readable names Millennium gives Steam's classes: Steam
  // ships hashes only, and Millennium's web helper hook adds the names to Steam's own scripts
  // as the client loads them. Where that did not happen, the store, a web page with class names
  // of its own, looks right and the library is stock Steam, with nothing to say why (#24, #28).
  // Nothing in a theme can repair that; but the window can say what it is.
  // Told by Steam's own code: of the first CSS-module maps found in it, not one has a readable
  // name beside its hash. With the hook loaded every one has (24 of 24 when this was written);
  // Steam's files on disk, never rewritten, have none in 508.
  // This piece takes nothing else of the theme for granted, since what it reports is the rest
  // not working: it knows the main window by its title at the moment it looks (the body class
  // the script goes by is itself one of those names), looks on a timer of its own, and carries
  // its words and its look in itself (css/steam.css is the sheet with no effect there).
  const namesMissing = req => {
    let maps = 0, named = 0;
    for (const k of Object.keys(req.m)) {
      const src = String(req.m[k]);
      const at = src.indexOf('.exports={');
      if (at < 0) continue;
      const m = /^\.exports=\{"?[A-Za-z_][\w-]*"?:"([\w-]{18,30})( [\w -]+)?"/.exec(src.slice(at, at + 200));
      if (!m || !/\d|[A-Z]{2}/.test(m[1])) continue;   // not a map of class hashes
      maps++;
      if (m[2]) named++;
      if (maps >= 24) break;
    }
    return maps >= 8 && named === 0;
  };
  const NAMES_HELP = 'https://github.com/qantum_box/Faded';
  const NAMES_EN = ['Faded cannot reach this window.', 'Steam\'s readable class names did not load. That part is Millennium\'s: exit Steam fully and start it again.', 'What else to try', 'Dismiss'];
  const namesNote = () => {
    if (!document.body || document.getElementById('gd-names-note')) return;
    // said once a fortnight at most: someone who cannot fix it today should not be told every day
    try { if (Date.now() - Number(localStorage.getItem('gd-names-note') || 0) < 14 * 864e5) return; } catch (e) { /* said */ }
    const make = (tag, css, words) => {
      const e = document.createElement(tag);
      e.style.cssText = css;
      if (words) e.textContent = words;
      return e;
    };
    const [title, text, howText, shutText] = NAMES_EN;
    // One line in the window's foot bar, no taller than Steam's own: the store's page is drawn
    // over everything above that bar, whatever the z-index, and the store is what such a user
    // is looking at. Cut short in a narrow window, so the whole of it is the tooltip as well.
    const note = make('div', 'position:fixed;left:50%;bottom:3px;transform:translateX(-50%);z-index:100000;display:flex;align-items:center;gap:8px;'
      + 'box-sizing:border-box;height:34px;max-width:calc(100vw - 16px);padding:0 4px 0 14px;border:1px solid rgba(255,255,255,.16);border-radius:999px;'
      + 'background:#0c0d13;box-shadow:0 6px 22px -6px rgba(0,0,0,.8);color:#a7aec0;font:12.5px/1 "Motiva Sans",Arial,sans-serif;text-align:left');
    note.id = 'gd-names-note';
    note.setAttribute('role', 'status');
    const say = make('span', 'flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap');
    const strongEl = make('strong', 'color:#eef1f8;font-weight:700', title);
    const bodyText = document.createTextNode(' ' + text);
    say.append(strongEl, bodyText);
    say.title = `${title} ${text}`;
    const button = 'flex:none;height:26px;padding:0 12px;border:0;border-radius:999px;font:600 12px/1 "Motiva Sans",Arial,sans-serif;white-space:nowrap;cursor:pointer;';
    const how = make('button', button + 'background:var(--gd-accent,var(--faded-accent));color:var(--gd-accent-ink,var(--faded-on-accent,#10131a))', howText);
    const shut = make('button', button + 'background:rgba(255,255,255,.08);color:#eef1f8', shutText);
    how.type = shut.type = 'button';
    how.addEventListener('click', () => {
      try { (window.opener || window).SteamClient.System.OpenInSystemBrowser(NAMES_HELP); } catch (e) { window.open(NAMES_HELP); }
    });
    shut.addEventListener('click', () => {
      try { localStorage.setItem('gd-names-note', String(Date.now())); } catch (e) { /* asked again next time */ }
      note.remove();
    });
    note.append(say, how, shut);
    document.body.appendChild(note);
    // Dynamically load localized NAMES_WORDS (11 languages) without blocking startup
    import('./l10n/resolve.js').then(async ({ resolveLangCode, loadUiPack }) => {
      const code = resolveLangCode(root);
      if (code === 'en') return;
      const pack = await loadUiPack(code);
      const loc = pack?.libraryNames;
      if (!Array.isArray(loc) || loc.length < 4 || !note.isConnected) return;
      strongEl.textContent = loc[0];
      bodyText.nodeValue = ' ' + loc[1];
      say.title = `${loc[0]} ${loc[1]}`;
      how.textContent = loc[2];
      shut.textContent = loc[3];
    }).catch(() => {});
  };
  let namesLooked = false;
  const namesLook = () => {
    if (namesLooked || isGamepad || !/^Steam$/.test(document.title || '')) return;
    const W = window.opener && window.opener.webpackChunksteamui ? window.opener : window;
    if (!W.webpackChunksteamui) return;
    let req = null;
    W.webpackChunksteamui.push([[Symbol('gd-names')], {}, r => { req = r; }]);
    if (!req || !req.m) return;
    namesLooked = true;
    if (namesMissing(req)) namesNote();
  };
  setTimeout(() => {
    const run = () => { try { namesLook(); } catch (e) {} };
    if (window.requestIdleCallback) requestIdleCallback(run);
    else setTimeout(run, 1000);
  }, 18000);

  /* ── windows other than the main one just follow what it published ── */

  if (!isMain && !isGamepad) {
    const follow = () => {
      // overlay panels (OverlayPopupBody): the recording timeline is see-through and spans
      // the screen, so an art layer there would grey out the game — accent only
      const overlayPanel = document.body && document.body.classList.contains('OverlayPopupBody');
      if (overlayPanel) {
        // a panel over the game wears the game's colour, like the overlay itself
        prevLayer.remove();
        layer.remove();
        runningAccent(() => {});
        const picked = runningAccent.picked;
        const [accent, ink, second, mid] = picked ? [picked.accent, picked.ink, picked.second, picked.mid || ''] : storedAccent();
        paint(null, accent, ink, second, mid || '');
        return;
      }
      mountLayer();
      try {
        paint(localStorage.getItem('gd-art'), localStorage.getItem('gd-accent'), localStorage.getItem('gd-accent-ink'),
          localStorage.getItem('gd-accent-2'), localStorage.getItem('gd-accent-mid') || '');
      } catch (e) { /* storage can be unavailable in some popups */ }
    };
    const onFocus = () => { if (!document.hidden) follow(); };
    const onVis = () => { if (!document.hidden) follow(); };
    addEventListener('storage', follow);
    addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    addEventListener('pagehide', () => {
      removeEventListener('storage', follow);
      removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    }, { once: true });
    if (document.body) follow(); else addEventListener('DOMContentLoaded', follow);
    return;
  }

  // Debounced localStorage flusher: keeps RAM state instantaneous while ensuring
  // JSON.stringify(400 entries) and synchronous disk/IPC writes NEVER run mid-animation.
  let storageFlushTimer = 0, dirtyPublish = null, dirtySignIn = null, dirtyAppAccents = false, dirtyLastPick = false;
  const flushStorage = () => {
    if (storageFlushTimer) { clearTimeout(storageFlushTimer); storageFlushTimer = 0; }
    try {
      if (dirtyPublish) {
        const [src, accent, ink, second, mid] = dirtyPublish;
        dirtyPublish = null;
        if (src) localStorage.setItem('gd-art', src); else localStorage.removeItem('gd-art');
        if (accent) { localStorage.setItem('gd-accent', accent); localStorage.setItem('gd-accent-ink', ink || '#fff'); }
        else { localStorage.removeItem('gd-accent'); localStorage.removeItem('gd-accent-ink'); }
        if (accent && second) localStorage.setItem('gd-accent-2', second); else localStorage.removeItem('gd-accent-2');
        if (accent && mid) localStorage.setItem('gd-accent-mid', mid); else localStorage.removeItem('gd-accent-mid');
      }
      if (dirtySignIn) {
        localStorage.setItem('gd-signin', JSON.stringify(dirtySignIn));
        dirtySignIn = null;
      }
      if (dirtyAppAccents) {
        dirtyAppAccents = false;
        localStorage.setItem('gd-app-accents-v9', JSON.stringify([...appAccents]));
      }
      if (dirtyLastPick) {
        dirtyLastPick = false;
        if (lastPick) localStorage.setItem('gd-last-accent-v9', JSON.stringify(lastPick));
        else localStorage.removeItem('gd-last-accent-v9');
      }
    } catch (e) { /* storage unavailable */ }
  };
  const scheduleStorageFlush = () => {
    if (storageFlushTimer) clearTimeout(storageFlushTimer);
    storageFlushTimer = setTimeout(flushStorage, 750);
  };
  addEventListener('pagehide', flushStorage);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushStorage(); });

  const publish = (src, accent, ink, second, mid) => {
    dirtyPublish = [src, accent, ink, second, mid];
    scheduleStorageFlush();
  };

  let artFromHome = 0;
  const rememberForSignIn = (src, appid, picked) => {
    dirtySignIn = { src, appid, accent: picked.accent, ink: picked.ink };
    scheduleStorageFlush();
  };

  // every picture's colour once worked out, so a game seen before turns over at once
  const picks = new Map();
  let artForApp = '';
  const appAccents = (() => {
    try { return new Map(JSON.parse(localStorage.getItem('gd-app-accents-v9') || '[]')); } catch (e) { return new Map(); }
  })();
  const keepAppAccent = (id, picked) => {
    const v = picked ? [picked.accent, picked.ink, picked.second, picked.mid || ''] : null;
    const prev = appAccents.get(id);
    if (prev === v || (prev && v && prev[0] === v[0] && prev[1] === v[1] && prev[2] === v[2] && prev[3] === v[3])) return;
    appAccents.delete(id);
    appAccents.set(id, v);
    while (appAccents.size > 400) appAccents.delete(appAccents.keys().next().value);
    dirtyAppAccents = true;
    scheduleStorageFlush();
  };

  /* ── no game in view: the picture goes, the colour stays ── */

  // On the store, the community, a profile or the downloads there is no art to show, and the
  // accent used to go with it, back to the Colors tab's: the pill on STORE was one colour and
  // the pill on LIBRARY another, with «Accent colour → Game art» on. The accent now stays a
  // game's wherever the window is:
  //   · on a game's page in the store or its community hub, that game's own, worked out from the
  //     art the store page itself uses, so the window agrees with the page inside it;
  //   · anywhere else, the colours of the last game that was in view, kept between sessions.
  // The Colors tab's Accent is what shows before any game has been seen, for art with no colour
  // in it, and with «Accent colour → Fixed».
  let lastPick = (() => {
    try { const v = JSON.parse(localStorage.getItem('gd-last-accent-v9') || 'null'); return Array.isArray(v) && v[0] ? v : null; }
    catch (e) { return null; }
  })();
  const keepLast = picked => {
    const v = picked ? [picked.accent, picked.ink, picked.second, picked.mid || ''] : null;
    if (lastPick === v || (lastPick && v && lastPick[0] === v[0] && lastPick[1] === v[1] && lastPick[2] === v[2] && lastPick[3] === v[3])) return;
    lastPick = v;
    dirtyLastPick = true;
    scheduleStorageFlush();
  };
  // A web page can report only its colour sample. Its text and page data stay inside its own
  // WebView; the main window accepts a sample only for the Steam URL it is currently showing.
  let webScreenPick = null;
  let pendingScreenPick = null;
  let observedWebRoute = null;
  const webUrlObj = () => {
    try {
      const url = new URL(shared().MainWindowBrowserManager.m_URL || '');
      if (!/^https:$/.test(url.protocol) || !/^(store\.steampowered\.com|steamcommunity\.com)$/.test(url.hostname)) return null;
      return url;
    } catch (e) { return null; }
  };
  const activeBrowserHost = () => {
    const url = webUrlObj();
    return url ? url.hostname : '';
  };
  const normRoute = r => (typeof r === 'string' ? (r.replace(/\/+(?=\?|$)/, '') || '/') : '');
  const webRoute = () => {
    const url = webUrlObj();
    return url ? normRoute(url.pathname + url.search) : '';
  };
  const isCommunityWeb = () => activeBrowserHost() === 'steamcommunity.com';
  const currentWebPair = () => {
    const route = webRoute();
    const host = activeBrowserHost();
    if (!route) return null;
    if (webScreenPick && normRoute(webScreenPick.route) === route && (!webScreenPick.host || webScreenPick.host === host)) {
      return webScreenPick.pair;
    }
    if (pendingScreenPick && normRoute(pendingScreenPick.route) === route && (!pendingScreenPick.host || pendingScreenPick.host === host) && Date.now() - pendingScreenPick.at < 2500) {
      webScreenPick = { route, host: pendingScreenPick.host || host, pair: pendingScreenPick.pair, media: pendingScreenPick.media || null };
      pendingScreenPick = null;
      syncTopbarMedia(webScreenPick.media);
      return webScreenPick.pair;
    }
    return null;
  };
  // the game whose page the web view is on: store.steampowered.com/app/<id>, steamcommunity.com/app/<id>
  const webApp = () => {
    if (!onWebPage()) return '';
    try {
      const m = /^https?:\/\/(?:store\.steampowered\.com|steamcommunity\.com)\/app\/(\d+)/.exec(shared().MainWindowBrowserManager.m_URL || '');
      return m ? m[1] : '';
    } catch (e) { return ''; }
  };
  const webPicks = new Map();   // appid → its pair from the store's art (undefined while it loads, null for none)
  const learnWeb = id => {
    if (webPicks.has(id)) return;
    webPicks.set(id, undefined);
    capMap(webPicks, 120);
    const finish = picked => {
      webPicks.set(id, picked ? [picked.accent, picked.ink, picked.second, picked.mid || ''] : null);
      capMap(webPicks, 120);
      soon();
    };
    const load = (url, failed) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        img.onload = img.onerror = null;
        const picked = accentFrom(img);
        if (picked) finish(picked); else failed();
      };
      img.onerror = () => { img.onload = img.onerror = null; failed(); };
      img.src = url;
    };
    const plain = [`${CDN(id)}/library_hero.jpg`, `${CDN(id)}/header.jpg`];
    let next = 0;
    const tryPlain = () => {
      if (next < plain.length) { load(plain[next++], tryPlain); return; }
      // Recent Steam pages put header.jpg beneath a content hash, so neither plain URL
      // above exists. Ask Steam for that exact URL (the same endpoint Faded uses in friends.js).
      fetch(`https://store.steampowered.com/api/appdetails?appids=${id}&filters=basic`)
        .then(response => response.ok ? response.json() : null)
        .then(data => {
          const url = data && data[id] && data[id].data && data[id].data.header_image;
          if (url) load(url, () => finish(null)); else finish(null);
        })
        .catch(() => finish(null));
    };
    tryPlain();
  };
  // Persist the signed-in user's Steam profile wallpaper palette (delivered from
  // screen-accent-page.js) for all non-listing Community & Market pages, falling back
  // to the Steam profile avatar only until the first wallpaper sample arrives.
  const PROFILE_WALLPAPER_KEY = 'gd-profile-wallpaper-v2';
  const PROFILE_CDN_BASE = 'https://shared.fastly.steamstatic.com/community_assets/images/';
  const resolveProfileBg = raw => {
    if (!raw || typeof raw !== 'string') return '';
    const t = raw.trim();
    if (!t) return '';
    return /^https?:\/\//i.test(t) ? t : PROFILE_CDN_BASE + t.replace(/^\/+/, '');
  };
  const liveProfileBgUrl = () => {
    try {
      const eq = shared()?.g_FriendsUIApp?.FriendStore?.self?.m_equippedProfileItems;
      const pb = eq?.profile_background;
      const mp = eq?.mini_profile_background;
      return resolveProfileBg(pb?.image_large || pb?.image_small || mp?.image_large || mp?.image_small || '');
    } catch (e) { return ''; }
  };
  let profilePickIsWallpaper = false;
  let profileBgUrl = '';
  let profilePick = (() => {
    try {
      const wp = JSON.parse(localStorage.getItem(PROFILE_WALLPAPER_KEY) || 'null');
      if (wp && Array.isArray(wp.pair) && wp.pair[0]) {
        profilePickIsWallpaper = true;
        profileBgUrl = typeof wp.bgUrl === 'string' ? wp.bgUrl : '';
        return wp.pair;
      }
      if (Array.isArray(wp) && wp[0]) { profilePickIsWallpaper = true; return wp; }
    } catch (e) {}
    try {
      const v = JSON.parse(localStorage.getItem('gd-profile-accent-v5') || 'null');
      return Array.isArray(v) && v[0] ? v : null;
    } catch (e) { return null; }
  })();
  const syncMainProfileVars = pair => {
    if (!Array.isArray(pair) || !pair[0]) return;
    root.style.setProperty('--faded-profile-accent', pair[0]);
    if (pair[2]) root.style.setProperty('--faded-profile-accent-2', pair[2]);
    if (pair[3]) root.style.setProperty('--faded-profile-accent-mid', pair[3]);
  };
  const saveMainProfileCache = (pair, bgUrl) => {
    if (!Array.isArray(pair) || !pair[0]) return;
    const entry = { pair, bgUrl: bgUrl || '', ts: Date.now() };
    try { localStorage.setItem(PROFILE_WALLPAPER_KEY, JSON.stringify(entry)); } catch (e) {}
    try { const s = shared(); if (s) s.__fadedProfilePalette = entry; } catch (e) {}
  };
  if (profilePick) {
    syncMainProfileVars(profilePick);
    try { const s = shared(); if (s && profilePickIsWallpaper) s.__fadedProfilePalette = { pair: profilePick, bgUrl: profileBgUrl, ts: Date.now() }; } catch (e) {}
  }
  let profileSampledSrc = '', profileSampling = false;
  const ensureProfilePick = () => {
    const liveBg = liveProfileBgUrl();
    if (liveBg && liveBg !== profileBgUrl) {
      profilePickIsWallpaper = false;
    } else if (profilePick && profilePickIsWallpaper) {
      return profilePick;
    }
    if (profileSampling) return profilePick;
    let src = liveBg;
    let samplingWallpaper = Boolean(liveBg);
    if (!src) {
      try {
        const p = shared()?.friendStore?.self?.persona;
        src = (p && (p.avatar_url_full || p.avatar_url_medium)) || '';
      } catch (e) { /* fallback to DOM avatar */ }
      if (!src) {
        const av = document.querySelector('.TitleBarControls .AccountMenu img, .TitleBar img[src*="avatars."]');
        src = (av && (av.currentSrc || av.src)) || '';
      }
    }
    if (!src || src === profileSampledSrc) return profilePick;
    profileSampling = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      img.onload = img.onerror = null;
      profileSampling = false;
      profileSampledSrc = src;
      if (!samplingWallpaper && profilePickIsWallpaper) return;
      const picked = accentFrom(img);
      if (picked) {
        profilePick = [picked.accent, picked.ink, picked.second, picked.mid || ''];
        syncMainProfileVars(profilePick);
        if (samplingWallpaper) {
          profilePickIsWallpaper = true;
          profileBgUrl = liveBg;
          saveMainProfileCache(profilePick, liveBg);
          const curRoute = webRoute();
          if (onWebPage() && !webScreenPick && !/^\/market\/listings\//.test(curRoute) && !/^\/(?:id|profiles)\/[^/]+/i.test(curRoute)) {
            webScreenPick = null;
            tint(profilePick[0], profilePick[1], profilePick[2], true, profilePick[3]);
            state.accent = profilePick[0];
            state.basePick = profilePick;
            publish(state.src, profilePick[0], profilePick[1], profilePick[2], profilePick[3]);
          }
        } else {
          try { localStorage.setItem('gd-profile-accent-v5', JSON.stringify(profilePick)); } catch (e) {}
        }
        soon();
      }
    };
    img.onerror = () => { img.onload = img.onerror = null; profileSampling = false; };
    img.src = src + (src.includes('?') ? '&' : '?') + '_faded=1';
    return profilePick;
  };

  const restAccent = () => {
    if (accentLocked()) return null;
    const visiblePage = currentWebPair();
    if (visiblePage) return visiblePage;
    if (onWebPage()) {
      const route = webRoute();
      if (isCommunityWeb()) {
        if (/^\/market\/listings\//.test(route)) {
          // Hold steady until the listing item image decodes and paints on screen —
          // avoids flashing the default preset purple before the item palette arrives.
          return state.basePick || ensureProfilePick();
        }
        // All other Community pages (Market Home, Community Home, Discussions, Workshop,
        // Broadcasts, Profile, Activity, Groups) use the user's Steam profile wallpaper.
        return ensureProfilePick();
      }
      // General Steam News Hub (/news without /app/<id>) & Steam Points Shop (/points*)
      // hold the user's profile wallpaper color immediately so TopBar never flashes purple.
      if ((/^\/(?:news|newshub|events)(?:\/|$)/i.test(route) && !/^\/(?:news|newshub|events)\/app\/\d+/i.test(route))
          || /^\/points(?:\/|$)/i.test(route)) {
        return ensureProfilePick();
      }
    }
    const id = webApp();
    if (id) {
      // The page takes its colour from the store's art, so the window does too: the library's
      // pair can be another colour altogether (custom art). That pair stands in while the
      // store's art loads, and for a game the store has no such art for.
      learnWeb(id);
      if (webPicks.get(id)) return webPicks.get(id);
      const known = appAccents.get(id);
      if (known && known.length > 2) return known;
    }
    // A non-game Store page has no honest game-art fallback. Let Faded's own preset show
    // until its currently visible page reports a colour, instead of carrying over the hue
    // of an unrelated library game.
    if (onWebPage()) return null;
    return lastPick;
  };

  const receiveScreenAccent = event => {
    if (!isMain) return;
    if (event.origin !== 'https://store.steampowered.com' && event.origin !== 'https://steamcommunity.com') return;
    if (event.data && event.data.type === 'faded-topbar-media-sync') {
      acceptTopbarMediaSync(event.data);
      return;
    }
    if (event.data && event.data.type === 'faded-topbar-video-sync') {
      acceptTopbarVideoSync(event.data);
      return;
    }
    acceptScreenAccent(event.data);
  };
  function acceptTopbarMediaSync(data) {
    if (!isMain || !data || data.type !== 'faded-topbar-media-sync' || typeof data.route !== 'string') return;
    const media = data.bgMode === 'profile-media' ? parseMediaPayload(data) : null;
    const msgRoute = normRoute(data.route);
    const msgHost = data.host || '';
    const mediaRouteKey = msgHost + msgRoute;
    if (media) {
      routeMediaCache.set(mediaRouteKey, media);
      capMap(routeMediaCache, 12);
    } else {
      routeMediaCache.delete(mediaRouteKey);
    }
    if (!onWebPage()) {
      pendingTopbarMedia = null;
      clearTopbarMedia();
      return;
    }
    const route = webRoute();
    const host = activeBrowserHost();
    if (!route || msgRoute !== route || (msgHost && host && msgHost !== host)) {
      if (msgRoute) {
        pendingTopbarMedia = { route: msgRoute, host: msgHost, media, at: Date.now() };
        setTimeout(() => soon(), 60);
      }
      return;
    }
    pendingTopbarMedia = null;
    if (webScreenPick && normRoute(webScreenPick.route) === route && (!webScreenPick.host || webScreenPick.host === host)) {
      webScreenPick.media = media;
    }
    if (media) {
      syncTopbarMedia(media);
      postTopbarMetricsToBrowser();
    } else {
      clearTopbarMedia();
    }
  }
  function acceptTopbarVideoSync(data) {
    if (!isMain || !data || !onWebPage()) return;
    const route = webRoute();
    const host = activeBrowserHost();
    if (data.route && route && normRoute(data.route) !== route) return;
    if (data.host && host && data.host !== host) return;
    syncTopbarVideoTime(data.currentTime, data.sentAt, Boolean(data.paused));
  }
  // Second channel: the web view's own SteamClient.BrowserView.PostMessageToParent, delivered
  // to the main window's BrowserView as .on('message', (type, json)).
  const onBrowserMessage = (type, json) => {
    if (!isMain) return;
    if (type === 'faded-request-topbar-metrics') {
      if (cachedTb && cachedTb.isConnected) {
        const h = Math.round(cachedTb.getBoundingClientRect().height || 0);
        if (h > 20 && h <= 180) {
          knownTopBarH = h;
          root.style.setProperty('--faded-topbar-h', h + 'px');
        }
      }
      postTopbarMetricsToBrowser();
      return;
    }
    if (type === 'faded-topbar-viewport-sync') {
      let d = null;
      try { d = JSON.parse(json); } catch (e) { return; }
      const cw = typeof d?.clientW === 'number' && d.clientW >= 320 && d.clientW <= 7680 ? Math.round(d.clientW) : 0;
      const ch = typeof d?.clientH === 'number' && d.clientH >= 240 && d.clientH <= 4320 ? Math.round(d.clientH) : 0;
      const cutIn = typeof d?.cutIn === 'number' && d.cutIn >= 100 && d.cutIn <= 2400 ? Math.round(d.cutIn) : 0;
      const cutOut = typeof d?.cutOut === 'number' && d.cutOut >= 100 && d.cutOut <= 2400 ? Math.round(d.cutOut) : 0;
      if (cw > 0 || ch > 0) applyTopbarMediaGeometry(cw, ch);
      if (cutIn > 0 && cutOut > cutIn) {
        topbarMediaEl.style.setProperty('--faded-cut-in', cutIn + 'px');
        topbarMediaEl.style.setProperty('--faded-cut-out', cutOut + 'px');
      }
      return;
    }
    if (type === 'faded-topbar-media-sync') {
      let d = null;
      try { d = JSON.parse(json); } catch (e) { return; }
      acceptTopbarMediaSync(d);
      return;
    }
    if (type === 'faded-url-capsule-metrics') {
      let d = null;
      try { d = JSON.parse(json); } catch (e) { return; }
      const left = Number(d && d.left);
      if (Number.isFinite(left) && left >= 8 && left <= 2400) {
        root.style.setProperty('--faded-url-capsule-left', Math.round(left) + 'px');
      }
      return;
    }
    if (type === 'faded-topbar-video-sync') {
      let d = null;
      try { d = JSON.parse(json); } catch (e) { return; }
      acceptTopbarVideoSync(d);
      return;
    }
    if (type !== 'faded-visible-screen-accent') return;
    let data = null;
    try { data = JSON.parse(json); } catch (e) { return; }
    acceptScreenAccent(data);
  };
  let hookedBrowser = null, hookTimer = 0, hookTries = 0, knownTopBarH = 0;
  const postTopbarMetricsToBrowser = h => {
    if (typeof h === 'number' && h > 20 && h <= 180) knownTopBarH = Math.round(h);
    if (!isMain || !(knownTopBarH > 20)) return;
    try {
      const b = hookedBrowser || shared()?.MainWindowBrowserManager?.m_browser;
      if (b && typeof b.PostMessage === 'function') {
        b.PostMessage('faded-topbar-metrics', JSON.stringify({ topbarH: knownTopBarH }));
      }
    } catch (e) {}
  };
  const stopHookTimer = () => { if (hookTimer) { clearInterval(hookTimer); hookTimer = 0; } };
  const hookBrowser = () => {
    try {
      const browser = shared().MainWindowBrowserManager.m_browser;
      if (!browser || typeof browser.on !== 'function') return false;
      if (browser !== hookedBrowser) {
        browser.on('message', onBrowserMessage);
        hookedBrowser = browser;
      }
      postTopbarMetricsToBrowser();
      stopHookTimer();
      return true;
    } catch (e) { return false; }
  };
  if (isMain) {
    if (!hookBrowser()) {
      hookTimer = setInterval(() => {
        if (document.hidden) return;
        if (hookBrowser() || ++hookTries >= 15) stopHookTimer();
      }, 1500);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) hookBrowser(); });
    addEventListener('pagehide', () => { stopHookTimer(); }, { once: true });
  }
  function acceptScreenAccent(data) {
    if (!data || data.type !== 'faded-visible-screen-accent' || typeof data.route !== 'string') return;
    if (!/^#[0-9a-f]{6}$/i.test(data.accent || '') || !/^#[0-9a-f]{6}$/i.test(data.ink || '') ||
        (data.second && !/^#[0-9a-f]{6}$/i.test(data.second)) ||
        (data.mid && !/^#[0-9a-f]{6}$/i.test(data.mid))) return;
    const pair = [data.accent, data.ink, data.second || '', data.mid || ''];
    const media = parseMediaPayload(data);
    const msgRoute = normRoute(data.route);
    const mediaRouteKey = (data.host || '') + msgRoute;
    if (media) {
      routeMediaCache.set(mediaRouteKey, media);
      capMap(routeMediaCache, 12);
    } else if (data.bgMode === 'gradient') {
      routeMediaCache.delete(mediaRouteKey);
    }
    if (data.isProfileWallpaper) {
      const nextBg = typeof data.bgUrl === 'string' && data.bgUrl ? data.bgUrl : (liveProfileBgUrl() || profileBgUrl);
      profilePick = pair;
      profilePickIsWallpaper = true;
      if (nextBg) profileBgUrl = nextBg;
      syncMainProfileVars(pair);
      saveMainProfileCache(pair, profileBgUrl);
    }
    if (!onWebPage()) {
      clearTopbarMedia();
      return;
    }
    const route = webRoute();
    const host = activeBrowserHost();
    if (!route || msgRoute !== route || (data.host && host && data.host !== host)) {
      if (msgRoute) {
        pendingScreenPick = { route: msgRoute, host: data.host || '', pair, media, at: Date.now() };
        setTimeout(() => soon(), 60);
      }
      return;
    }
    webScreenPick = { route, host: data.host || host, pair, media };
    pendingScreenPick = null;
    if (tbStripCache && tbStripCache.tainted) {
      tbStripCache.fallbackAccent = pair[0];
    }
    syncTopbarMedia(media);
    postTopbarMetricsToBrowser();
    if (accentLocked()) return;
    // Apply immediately (0-frame deferral): the web view already synced with the item's paint frame.
    tint(pair[0], pair[1], pair[2], true, pair[3]);
    state.accent = pair[0];
    state.basePick = pair;
    publish(state.src, pair[0], pair[1], pair[2], pair[3]);
  }
  addEventListener('message', receiveScreenAccent);

  const applyArt = list => {
    const urls = (Array.isArray(list) ? list : [list]).filter(Boolean);
    // with no picture, the colour is part of what is shown: it can change while the picture stays away
    const rest = urls.length ? null : restAccent();
    const key = urls.length ? urls.join('|') : 'rest:' + (rest ? rest.join(',') : '');
    if (key === state.art) return;
    const homeId = artFromHome;
    const appId = artForApp;
    const targetApp = String(appId || homeId || '');
    // Skip only when the exact active image is already shown, or when a multi-URL fallback
    // candidate list already contains the currently displayed image for this same game.
    // Never block a live single-URL hero update (e.g. removing or changing a custom background/GIF).
    const absUrl = u => { try { return new URL(u, location.href).href; } catch (e) { return u; } };
    if (urls.length && state.src && (
        (urls.length === 1 && absUrl(urls[0]) === state.src) ||
        (urls.length > 1 && targetApp && String(state.app) === targetApp && urls.some(u => absUrl(u) === state.src))
    )) {
      state.art = key;
      return;
    }
    state.art = key;

    const clear = () => {
      const pair = urls.length ? restAccent() : rest;   // a game whose art would not load rests the same way
      paint(null, pair && pair[0], pair && pair[1], pair && pair[2], (pair && pair[3]) || '');
      state.accent = pair ? pair[0] : HOUSE;
      state.basePick = pair || null;
      state.src = null;
      state.app = '';
      publish(null, pair && pair[0], pair && pair[1], pair && pair[2], (pair && pair[3]) || '');
    };
    if (!urls.length) { clear(); return; }

    let activeJob = null;
    const dropActiveSearch = () => {
      if (activeJob && activeJob.ctrl) {
        // Only abort if no other active caller still needs this URL
        try { activeJob.ctrl.abort(); } catch (e) {}
      }
      activeJob = null;
    };
    // art with no colour in it (black and white) leaves the Colors tab's Accent on, not Steam's blue
    const show = (src, picked) => {
      const gifMode = Boolean(state.isGifHero || isGifUrl(src));
      state.accent = picked ? picked.accent : HOUSE;
      state.basePick = picked ? [picked.accent, picked.ink, picked.second, picked.mid || ''] : null;
      state.src = src;
      state.app = appId || homeId || '';   // whose picture it is, for the still
      keepLast(picked);
      paint(src, picked && picked.accent, picked && picked.ink, picked && picked.second, (picked && picked.mid) || '', gifMode);
      publish(src, picked && picked.accent, picked && picked.ink, picked && picked.second, (picked && picked.mid) || '');
      if (homeId && !/^blob:/i.test(src)) rememberForSignIn(src, homeId, picked || {});
      if (appId) keepAppAccent(appId, picked);
    };
    const attempt = i => {
      if (state.art !== key) { dropActiveSearch(); return; }
      if (i >= urls.length) { clear(); return; }
      const src = new URL(urls[i], location.href).href;
      const gifMode = Boolean(state.isGifHero || isGifUrl(src));
      if (picks.has(src) && (gifMode || blurredArt.has(src))) {
        show(src, picks.get(src));
        return;
      }
      const { promise, job } = loadArtBundle(src, !gifMode);
      activeJob = job;
      promise.then(({ picked }) => {
        activeJob = null;
        if (state.art !== key) return;
        show(src, picked);
      }).catch(err => {
        activeJob = null;
        if (state.art !== key || (err && err.name === 'AbortError')) return;
        attempt(i + 1);
      });
    };
    attempt(0);
  };

  /* ═════════════ artwork, custom first ═════════════ */

  const CDN = id => `https://shared.steamstatic.com/store_item_assets/steam/apps/${id}`;

  const listFrom = (o, fn, app) => {
    try {
      const v = o.appStore[fn](app);
      return Array.isArray(v) ? v : v ? [v] : [];
    } catch (e) { return []; }
  };

  // Hero and logo take Steam's own candidates ahead of the plain addresses (see steamArt);
  // callers wait for detailsReady first, or a newer game ends up with no picture at all.
  const artFor = (o, app) => {
    const id = app.appid;
    const custom = fn => (app.rt_custom_image_mtime ? listFrom(o, fn, app) : []);
    const uniq = list => [...new Set(list)];
    return {
      portrait: [...custom('GetCustomVerticalCapsuleURLs'), ...listFrom(o, 'GetCachedVerticalCapsuleURL', app),
        ...listFrom(o, 'GetVerticalCapsuleURLForApp', app), `${CDN(id)}/library_600x900.jpg`],
      hero: uniq([...custom('GetCustomHeroImageURLs'), ...steamArt(o, 'GetHeroImages', 'rgHeroImages', app),
        `/assets/${id}/library_hero.jpg`, `${CDN(id)}/library_hero.jpg`]),
      logo: uniq([...custom('GetCustomLogoImageURLs'), ...steamArt(o, 'GetLogoImages', 'rgLogoImages', app),
        `/assets/${id}/logo.png`, `${CDN(id)}/logo.png`]),
    };
  };

  // point an <img> at the first candidate that decodes; `none` runs when none does
  const chain = (img, urls, none) => {
    let i = 0;
    const next = () => {
      if (i >= urls.length) { img.onerror = null; if (none) none(); return; }
      img.src = urls[i++];
    };
    img.onerror = next;
    next();
  };

  // The id RunGame wants. Library entries have no m_gameid (undefined), so the Play
  // button passed an empty string and silently did nothing. For a Steam game it is
  // simply the appid.
  const gameIdOf = app => String(app.gameid || app.m_gameid || app.appid || '');

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* ═════════════ which art belongs on screen ═════════════ */

  const KEEP = {};   // "leave the ground as it is for now"

  // The game page's hero, whichever file Steam settled on — custom GIF, custom Steam background,
  // localized & 2x art included. Prefers the visible custom GIF or crisp main hero <img> matching
  // the open appId over blurred copies or outgoing DOM nodes.
  const HERO_PRIMARY = /library_hero[^/?#]*\.(?:jpg|jpeg|png|webp|gif|avif)|\/customimages\/\d+_hero\./i;
  const HERO_FALLBACK = /(?:^|\/)(?:header|library_600x900|capsule_616x353)[^/?#]*\.(?:jpg|jpeg|png|webp|gif|avif)/i;
  const isBlurHero = (img, src) => img.classList.contains('HeroBlurImage') || /library_hero_blur/i.test(src);
  const fiberAppId = el => {
    if (!el) return '';
    const fk = Object.keys(el).find(k => k.startsWith('__reactFiber') || k.startsWith('__reactInternalInstance'));
    if (!fk) return '';
    for (let f = el[fk], i = 0; f && i < 24; f = f.return, i++) {
      const p = f.memoizedProps;
      if (!p) continue;
      const cand = p.overview?.appid ?? p.app?.appid ?? p.appid ?? p.unAppID ?? p.nAppID;
      if (typeof cand === 'number' && cand > 0) return String(cand);
      if (typeof cand === 'string' && /^\d+$/.test(cand)) return cand;
    }
    return '';
  };
  const heroBelongsTo = (img, appId) => {
    if (!img) return false;
    if (img.classList.contains('faded-user-hero-gif')) return true;
    const s = img.currentSrc || img.src || '';
    if (!appId) return !!s;
    if (artOf(s, appId)) return true;
    const fid = fiberAppId(img.closest('.HeaderBackgroundImage') || img);
    return !!fid && fid === String(appId);
  };
  const heroElement = (appId = '') => {
    const activeGif = document.querySelector('.HeaderBackgroundImage[data-faded-user-gif="true"] img.faded-user-hero-gif');
    if (activeGif && (activeGif.currentSrc || activeGif.src)) return activeGif;
    const imgs = [...document.querySelectorAll('.HeaderBackgroundImage img:not(.faded-user-hero-gif), .Header img:not(.faded-user-hero-gif)')];
    const srcOf = i => i.currentSrc || i.src || '';
    const matchesId = i => !appId || heroBelongsTo(i, appId);
    return imgs.find(i => { const s = srcOf(i); return HERO_PRIMARY.test(s) && !isBlurHero(i, s) && matchesId(i); })
      || imgs.find(i => { const s = srcOf(i); return HERO_PRIMARY.test(s) && matchesId(i); })
      || imgs.find(i => { const s = srcOf(i); return !!s && !!i.closest('.HeaderBackgroundImage') && !isBlurHero(i, s) && matchesId(i); })
      || (!appId ? imgs.find(i => { const s = srcOf(i); return HERO_PRIMARY.test(s) && !isBlurHero(i, s); }) : null)
      || (!appId ? imgs.find(i => HERO_PRIMARY.test(srcOf(i))) : null)
      || imgs.find(i => i.closest('.HeaderBackgroundImage') && HERO_FALLBACK.test(srcOf(i)) && matchesId(i))
      || null;
  };

  // Installed on this machine: what can be launched right now.
  const isInstalled = a => {
    try { return !!a.per_client_data && [...a.per_client_data].some(c => c.installed); } catch (e) { return false; }
  };
  const installedApps = o => o.appStore.allApps.filter(isInstalled);
  // A game added to the library from outside Steam (a shortcut) has a type of its own. It
  // belongs on the home like any game: «Continue» and the recent row take it too. Steam counts
  // no playtime for it, so no "0 min" either.
  const SHORTCUT = 1073741824;
  const playable = a => a.app_type === 1 || a.app_type === SHORTCUT;
  const playedOf = app => (app.app_type === SHORTCUT && !(app.minutes_playtime_forever > 0) ? ''
    : `${hoursOf(app.minutes_playtime_forever || 0)} ${W().inGame}${twoWeeksOf(app)}`);
  // Steam's own list of hidden games: nothing on the home shows them (#13)
  const hiddenIn = o => id => { try { return o.collectionStore.BIsHidden(id); } catch (e) { return false; } };

  // The header's numbers are about the whole library, installed or not: every
  // game Steam lists (family-shared ones too, and games added from outside Steam), minus the
  // ones the user has hidden. Steam keeps no hours for a game from outside it; a plugin such as
  // Non-Steam Playtimes writes them into the same fields, and the numbers take them from there.
  const libraryGames = o => {
    const hidden = hiddenIn(o);
    return o.appStore.allApps.filter(a => playable(a) && a.visible_in_game_list !== false && !hidden(a.appid));
  };
  // a game from outside Steam may have been run with no hours to show for it
  const wasPlayed = a => a.minutes_playtime_forever > 0 || (a.app_type === SHORTCUT && a.rt_last_time_played > 0);

  // «Continue» and the recent row take their games from what is installed here, or — switch
  // «Home games → Whole library» (css/options/home-all.css) — from everything in the library,
  // for those who uninstall a game the moment they are done with it (#14).
  const homeApps = o => {
    const hidden = hiddenIn(o);
    const whole = readCssOpts().homeGames === 'all';
    return (whole ? o.appStore.allApps.filter(a => a.visible_in_game_list !== false) : installedApps(o))
      .filter(a => !hidden(a.appid));
  };

  const lastPlayed = o => {
    const apps = homeApps(o);
    const games = apps.filter(playable);
    return (games.length ? games : apps)
      .filter(a => a.rt_last_time_played)
      .sort((a, b) => b.rt_last_time_played - a.rt_last_time_played)[0] || null;
  };

  // A web page in the main window (the store, the community): Steam hides the library and
  // shows the web view. Pages of the client's own with the library hidden, such as Millennium's
  // settings, hide the web view too.
  const onWebPage = () => {
    const lc = document.querySelector('.LocalContentContainer');
    const web = document.querySelector('.BrowserWrapper');
    if (lc && web) {
      if (lc.style.display === 'none' && web.style.display !== 'none') return true;
      if (lc.style.display !== 'none' && web.style.display === 'none') return false;
    }
    try {
      const p = shared()?.SteamUIStore?.WindowStore?.MainWindowInstance?.m_history?.location?.pathname || '';
      if (p && !p.startsWith('/library')) return Boolean(web && web.style.display !== 'none');
    } catch (e) {}
    return false;
  };
  // The game whose page the main window is on, from its route. Between two games the old page
  // is gone a moment before the new one's hero is in, and the home's art filled that gap: the
  // Play button went from the last game's colour through the home's to the new one's (#27).
  const gamePage = o => {
    let m = null;
    try { m = /^\/library\/app\/(\d+)/.exec(o.SteamUIStore.WindowStore.MainWindowInstance.m_history.location.pathname); } catch (e) { return null; }
    if (!m) return null;
    try { return { id: m[1], app: o.appStore.GetAppOverviewByAppID(Number(m[1])) }; } catch (e) { return { id: m[1], app: null }; }
  };
  const artOf = (src, id) => {
    if (!src || !id) return false;
    try { return new RegExp(`(^|[/_])${id}[/_]`).test(new URL(src, location.href).pathname); }
    catch (e) { return false; }
  };
  const isSameOriginUrl = src => {
    if (/^(?:blob|data):/i.test(src || '')) return true;
    try { return new URL(src, location.href).origin === location.origin; } catch (e) { return false; }
  };
  const prewarmHero = (urls, onDone) => {
    const list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
    const tryIdx = i => {
      if (i >= list.length) { if (onDone) onDone(); return; }
      let src = '';
      try { src = new URL(list[i], location.href).href; } catch (e) { tryIdx(i + 1); return; }
      const gifMode = isGifUrl(src);
      if (picks.has(src) && (gifMode || blurredArt.has(src))) { if (onDone) onDone(); return; }
      loadArtBundle(src, !gifMode).promise.then(() => {
        if (onDone) onDone();
      }).catch(err => {
        if (err && err.name === 'AbortError') return;
        if (i + 1 < list.length) tryIdx(i + 1);
        else if (onDone) onDone();
      });
    };
    tryIdx(0);
  };
  // Never run synchronous accentFrom(hero) on a full 1920x620 DOM <img> (which forced a
  // 50-240ms GPU-to-CPU getImageData readback stall right on the game switch frame).
  // Off-thread loadArtBundle() decodes, downscales to 320x180, samples, and pre-blurs once.
  const readHero = hero => {
    const rawSrc = hero.currentSrc || hero.src || '';
    if (!rawSrc) return KEEP;
    let src = rawSrc;
    try { src = new URL(rawSrc, location.href).href; } catch (e) {}
    state.isGifHero = Boolean(hero.dataset?.isGif === '1' || isGifUrl(src));
    return [src];
  };
  const readyHero = hero => {
    const rawSrc = hero.currentSrc || hero.src || '';
    if (!rawSrc) return KEEP;
    let src = rawSrc;
    try { src = new URL(rawSrc, location.href).href; } catch (e) {}
    state.isGifHero = Boolean(hero.dataset?.isGif === '1' || isGifUrl(src));
    if (!hero.complete || !hero.naturalWidth) {
      if (hero.gdCueSrc !== src) {
        hero.gdCueSrc = src;
        hero.addEventListener('load', () => soon(true, true), { once: true });
      }
      if (fadedCache && fadedCache.persist && !blurredArt.has(src)) {
        fadedCache.persist.get(BLUR_PERSIST_PREFIX + src).then(hit => {
          if (hit && hit.blob && typeof createImageBitmap === 'function') {
            createImageBitmap(hit.blob).then(bmp => {
              if (!picks.has(src)) { picks.set(src, hit.picked === undefined ? null : hit.picked); capMap(picks, 120); }
              rememberBlurred(src, bmp);
              soon(true, true);
            }).catch(() => {});
          }
        }).catch(() => {});
      }
      return KEEP;
    }
    return readHero(hero);
  };

  let pendingGameId = '', pendingGameSince = 0, pendingGameTimer = 0;
  const resetPendingGame = () => {
    pendingGameId = '';
    pendingGameSince = 0;
    if (pendingGameTimer) { clearTimeout(pendingGameTimer); pendingGameTimer = 0; }
  };

  let homeCustomHero = null;
  let homeCustomState = 'idle'; // 'idle' | 'loading' | 'none' | 'ready'
  let homeCustomAppId = '';
  let homeCustomGen = 0;
  const resetHomeCustomHero = (release = false) => {
    homeCustomGen++;
    homeCustomHero = null;
    homeCustomState = 'idle';
    homeCustomAppId = '';
    if (release && typeof window.__fadedReleaseHomeHero === 'function') {
      try { window.__fadedReleaseHomeHero(); } catch (e) {}
    }
  };
  const ensureHomeCustomHero = appId => {
    const id = appId ? String(appId) : '';
    if (!id) { resetHomeCustomHero(true); return null; }
    if (homeCustomAppId !== id) {
      resetHomeCustomHero(true);
      homeCustomAppId = id;
    }
    if (homeCustomState === 'ready' && homeCustomHero && homeCustomHero.appId === id) return homeCustomHero;
    if (homeCustomState === 'none') return null;
    if (typeof window.__fadedGetCustomHero !== 'function') {
      homeCustomState = 'none';
      return null;
    }
    // O(1) synchronous fast-path: skip IndexedDB completely when knownKeys is ready and has no entry
    if (typeof window.__fadedIsCustomHeroReady === 'function' && window.__fadedIsCustomHeroReady() &&
        typeof window.__fadedHasCustomHero === 'function' && !window.__fadedHasCustomHero(id)) {
      homeCustomState = 'none';
      return null;
    }
    if (homeCustomState === 'idle') {
      homeCustomState = 'loading';
      const gen = homeCustomGen;
      Promise.resolve(window.__fadedGetCustomHero(id)).then(res => {
        if (gen !== homeCustomGen || homeCustomAppId !== id) return;
        if (res && res.url) {
          homeCustomHero = res;
          homeCustomState = 'ready';
        } else {
          homeCustomHero = null;
          homeCustomState = 'none';
        }
        homeSig = '';
        homeChecked = 0;
        state.art = null;
        soon(true);
      }).catch(() => {
        if (gen !== homeCustomGen || homeCustomAppId !== id) return;
        homeCustomHero = null;
        homeCustomState = 'none';
        homeSig = '';
        homeChecked = 0;
        state.art = null;
        soon(true);
      });
    }
    return KEEP;
  };

  const wantedArt = () => {
    artFromHome = 0;
    artForApp = '';
    state.isGifHero = false;
    // On the store, community or downloads there is no game in view and no art to show (the
    // colour is another matter: see restAccent). Steam keeps the library in the page, hidden,
    // once it has been shown, so what the page holds says nothing here.
    if (onWebPage()) { resetPendingGame(); return null; }
    const o = shared();
    const page = o && gamePage(o);
    const hero = heroElement(page ? page.id : '');
    if (page) {
      artForApp = page.id;
      // Colours first: a game seen before already knows its accent, so the UI recolours on the
      // very first frame of the switch instead of waiting for the hero picture to arrive.
      const knownPair = appAccents.get(page.id);
      if (knownPair && knownPair.length > 2 && !accentLocked() && !fadeStatic()) {
        tint(knownPair[0], knownPair[1], knownPair[2], true, knownPair[3] || '');
        state.accent = knownPair[0];
      }
      if (pendingGameId !== page.id) {
        pendingGameId = page.id;
        pendingGameSince = Date.now();
        if (pendingGameTimer) { clearTimeout(pendingGameTimer); pendingGameTimer = 0; }
      }
      const hasCustom = (typeof window.__fadedHasCustomHero === 'function' && window.__fadedHasCustomHero(page.id))
        || Boolean(document.querySelector('.HeaderBackgroundImage[data-faded-custom-pending="1"]'));
      const isCustomEl = Boolean(hero && hero.classList.contains('faded-user-hero-gif'));
      const own = !!(hero && heroBelongsTo(hero, page.id));
      if (own && (!hasCustom || isCustomEl)) {
        if (pendingGameTimer) { clearTimeout(pendingGameTimer); pendingGameTimer = 0; }
        return readyHero(hero);
      }
      // Custom hero/GIF game (e.g. ETS 2): hold previous backdrop until library-hero-gif.js mounts
      // its custom media (0ms RAM cache / ~20ms IndexedDB) so stock library_hero.jpg NEVER flashes.
      if (hasCustom && !isCustomEl) {
        const waited = Date.now() - pendingGameSince;
        if (waited < 1200) {
          if (!pendingGameTimer) {
            pendingGameTimer = setTimeout(() => { pendingGameTimer = 0; soon(true, true); }, Math.min(250, 1200 - waited));
          }
          return KEEP;
        }
        if (own) return readyHero(hero);
      }
      // Hold the previous colour & backdrop steady while React mounts the new game's hero <img>
      // (no premature appAccents or candidate jump), pre-warming candidates silently in the background.
      if (page.app) {
        const ready = detailsReady(o, page.app);
        if (ready.done) {
          const candidates = artFor(o, page.app).hero;
          prewarmHero(candidates);
          const waited = Date.now() - pendingGameSince;
          // Fallback only if a game/tool genuinely has no hero <img> in the DOM after 220ms.
          if (waited >= 220) return candidates;
          if (!pendingGameTimer) {
            pendingGameTimer = setTimeout(() => { pendingGameTimer = 0; soon(); }, 230 - waited);
          }
        } else if (!ready.woken) {
          ready.woken = true;
          ready.promise.then(() => soon());
        }
      }
      return KEEP;
    }
    resetPendingGame();
    if (hero) return readyHero(hero);   // a game page is open

    const mode = readCssOpts().bgMode;
    if (mode === 'meadow' || mode === 'plain') return null;   // the options take over

    // Only the library home borrows the last game's art.
    if (!document.querySelector('.LeftListSizableContainer')) return null;

    const last = o ? lastPlayed(o) : null;
    if (!last) return null;
    const customHome = ensureHomeCustomHero(last.appid);
    if (customHome === KEEP) return KEEP;
    if (customHome && customHome.url) {
      artFromHome = last.appid;
      state.isGifHero = Boolean(customHome.isGif);
      return [customHome.url];
    }
    const ready = detailsReady(o, last);
    if (ready.done) { artFromHome = last.appid; return artFor(o, last).hero; }
    if (!ready.woken) { ready.woken = true; ready.promise.then(() => soon()); }
    return KEEP;
  };

  /* ── colour of the main window's visible content ── */

  // The library is in this document, so large images and videos currently visible in its
  // content panel can be sampled directly. Steam's Store is a separate WebView; that page has
  // its own small sampler and can report only a validated colour pair to this window.
  const screenImagePicks = new Map();
  let localScreenPick = null, localScreenKey = '', lastScreenScan = 0;
  const viewportRect = element => {
    const r = element.getBoundingClientRect();
    // Fast-path reject small/offscreen elements BEFORE walking ancestors (prevents 1000s of getComputedStyle calls)
    if (r.width < 160 || r.height < 120 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return null;
    let left = Math.max(0, r.left), top = Math.max(0, r.top);
    let right = Math.min(innerWidth, r.right), bottom = Math.min(innerHeight, r.bottom);
    const minArea = innerWidth * innerHeight * 0.075;
    if ((right - left) * (bottom - top) < minArea) return null;
    let opacity = 1;
    for (let p = element; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === 'none' || s.visibility === 'hidden') return null;
      opacity *= Number.parseFloat(s.opacity || '1');
      if (opacity < 0.05) return null;
      if (p !== element && /(hidden|clip|scroll|auto)/.test(`${s.overflow} ${s.overflowX} ${s.overflowY}`)) {
        const pr = p.getBoundingClientRect();
        left = Math.max(left, pr.left); top = Math.max(top, pr.top);
        right = Math.min(right, pr.right); bottom = Math.min(bottom, pr.bottom);
        if ((right - left) * (bottom - top) < minArea) return null;
      }
    }
    const area = Math.max(0, right - left) * Math.max(0, bottom - top);
    if (area < minArea) return null;
    const dx = ((left + right) / 2 - innerWidth / 2) / Math.max(1, innerWidth / 2);
    const dy = ((top + bottom) / 2 - innerHeight / 2) / Math.max(1, innerHeight / 2);
    const center = 1 - Math.min(1, Math.hypot(dx, dy) / Math.SQRT2);
    return { score: area * opacity * (0.55 + 0.45 * center) };
  };
  const screenVisuals = () => {
    const panel = document.querySelector('.MainPanel');
    if (!panel || onWebPage()) return [];
    const nodes = panel.querySelectorAll('img,video,canvas');
    const found = [];
    const limit = Math.min(nodes.length, 36);
    for (let i = 0; i < limit; i++) {
      const element = nodes[i];
      if (element.closest('.LeftListSizableContainer, #gd-art, #gd-art-prev, #faded-topbar-media, .DesktopToastContainer, .ModalDialogPopup')) continue;
      const tag = element.tagName;
      if (tag === 'IMG' && (!element.complete || !element.naturalWidth || element.naturalWidth < 160)) continue;
      if (tag === 'VIDEO' && element.readyState < 2) continue;
      if (tag === 'CANVAS' && (!element.width || !element.height)) continue;
      const visible = viewportRect(element);
      if (!visible) continue;
      const srcRaw = tag === 'IMG' ? (element.currentSrc || element.src) : (tag === 'VIDEO' ? (element.poster || '') : '');
      let src = '';
      if (srcRaw) {
        try { src = new URL(srcRaw, location.href).href; } catch (e) { continue; }
      }
      const key = `${src || tag}:${element.id || ''}:${String(element.className || '').slice(0, 80)}`;
      found.push({ direct: element, src, key, score: visible.score });
    }
    return found.sort((a, b) => b.score - a.score);
  };
  const loadScreenImage = (src, done) => {
    if (screenImagePicks.has(src)) { done(screenImagePicks.get(src)); return; }
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      image.onload = image.onerror = null;
      const pick = accentFrom(image);
      screenImagePicks.set(src, pick);
      capMap(screenImagePicks, 80);
      done(pick);
    };
    image.onerror = () => {
      image.onload = image.onerror = null;
      screenImagePicks.set(src, null);
      capMap(screenImagePicks, 80);
      done(null);
    };
    image.src = src;
  };
  const setLocalScreenPick = (key, picked) => {
    localScreenKey = key;
    localScreenPick = picked || null;
    if (accentLocked()) return;
    const pair = picked ? [picked.accent, picked.ink, picked.second, picked.mid || ''] : state.basePick;
    const accent = pair && pair[0] || '';
    const ink = pair && pair[1] || '';
    const second = pair && pair[2] || '';
    const mid = pair && pair[3] || '';
    const pairKey = `${accent}|${ink}|${twoTone() ? second : ''}|${twoTone() ? mid : ''}`;
    const currentKey = `${root.style.getPropertyValue('--gd-accent').trim()}|${root.style.getPropertyValue('--gd-accent-ink').trim()}|${twoTone() ? root.style.getPropertyValue('--gd-accent-2').trim() : ''}|${twoTone() ? root.style.getPropertyValue('--gd-accent-mid').trim() : ''}`;
    if (pairKey === currentKey) { state.accent = accent || HOUSE; return; }
    state.accent = accent || HOUSE;
    tint(accent || null, ink || null, second || null, false, mid || '');
    publish(state.src, accent || null, ink || null, second || null, mid || '');
  };
  const scanVisibleScreen = () => {
    const now = Date.now();
    if (!isMain || performance.now() - bootTime < 4000 || performance.now() - lastScrollAt < 600 || now - lastScreenScan < 5000) return;
    lastScreenScan = now;
    if (accentLocked() || onWebPage() || document.hidden || state.src || document.querySelector('.LibraryHome') || (shared() && gamePage(shared()))) return;
    const visuals = screenVisuals();
    if (!visuals.length) {
      if (localScreenPick) setLocalScreenPick('', null);
      return;
    }
    const routeKey = `local:${visuals[0].key}`;
    if (routeKey === localScreenKey && localScreenPick && state.accent === localScreenPick.accent) return;
    const tryVisual = i => {
      if (i >= visuals.length) { setLocalScreenPick(routeKey, null); return; }
      const item = visuals[i];
      const live = item.direct && (item.direct.tagName === 'VIDEO' || item.direct.tagName === 'CANVAS');
      if (!live && item.src && screenImagePicks.has(item.src)) {
        const cached = screenImagePicks.get(item.src);
        if (cached) { setLocalScreenPick(routeKey, cached); return; }
        tryVisual(i + 1);
        return;
      }
      let picked = null;
      if (item.direct) { try { picked = accentFrom(item.direct); } catch (e) { picked = null; } }
      if (picked) {
        if (!live && item.src && item.direct.tagName === 'IMG') {
          screenImagePicks.set(item.src, picked);
          capMap(screenImagePicks, 80);
        }
        setLocalScreenPick(routeKey, picked);
        return;
      }
      if (!item.src) { tryVisual(i + 1); return; }
      loadScreenImage(item.src, result => {
        if (routeKey !== `local:${(screenVisuals()[0] || {}).key || ''}`) return;
        if (result) setLocalScreenPick(routeKey, result); else tryVisual(i + 1);
      });
    };
    tryVisual(0);
  };

  /* ═════════════ the sign-in window ═════════════ */

  // It carries the main window's body class, so it runs this branch too. While its account
  // chooser ("Who's playing?") or the signing-in screen after it is up, the window is marked
  // for css/shared.css:
  // html[data-gd-login=art|games|slides|dusk|wall] (switch «Sign-in screen»,
  // css/options/login-*.css; Game art by default), and the block holding Steam's backdrop gets
  // [data-gd-login-frame]. Game art, Your games and Slideshow fall back to dusk while there is
  // nothing to show yet.
  let signInArt = null;   // null: not looked for yet; '': none; otherwise the picture shown
  const signInPicture = () => {
    signInArt = '';
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem('gd-signin') || 'null'); } catch (e) { /* none */ }
    if (!kept || !kept.appid) return;
    const urls = [kept.src, `${CDN(kept.appid)}/library_hero.jpg`].filter(Boolean);
    const attempt = i => {
      if (i >= urls.length) return;
      const img = new Image();
      img.onload = () => { img.onload = img.onerror = null; signInArt = urls[i]; paint(urls[i], kept.accent, kept.ink); soon(); };
      img.onerror = () => { img.onload = img.onerror = null; attempt(i + 1); };
      img.src = urls[i];
    };
    attempt(0);
  };
  // «Sign-in screen → Your games»: covers of the library's games drift past behind the chooser,
  // in rows on a tilted plane (Steam's own wall, made of yours). The sign-in window has no
  // library to ask, so the main window keeps a list for it: up to 120 games, the ones played
  // last first, each with its cover's address on Steam's servers, since nothing local is
  // served before sign-in. The colour stays the last game's, as with Game art.
  let gamesKept = '', gamesAt = 0;
  const rememberGamesForSignIn = () => {
    if (Date.now() - gamesAt < 60000) return;
    const o = shared();
    if (!o || !o.appStore.allApps.length) return;
    gamesAt = Date.now();
    const games = libraryGames(o).filter(a => a.app_type === 1)   // no covers online for games from outside Steam
      .sort((a, b) => (b.rt_last_time_played || 0) - (a.rt_last_time_played || 0)).slice(0, 120);
    const list = games.map(a => [a.appid, listFrom(o, 'GetVerticalCapsuleURLForApp', a).find(u => /^https:/.test(u)) || '']);
    const json = JSON.stringify(list);
    if (json === gamesKept) return;
    gamesKept = json;
    try { localStorage.setItem('gd-signin-games', json); } catch (e) { /* not kept: the screen stays dusk */ }
  };
  let wall = null, wallTint = null;   // null: not built yet; false: nothing to build it from
  const signInWall = () => {
    wall = false;
    let list = [];
    try { list = JSON.parse(localStorage.getItem('gd-signin-games') || '[]'); } catch (e) { /* none */ }
    if (!Array.isArray(list) || !list.length) return;
    try { wallTint = JSON.parse(localStorage.getItem('gd-signin') || 'null'); } catch (e) { /* no colour */ }
    const games = list.slice().sort(() => Math.random() - 0.5);
    // enough rows and covers to fill the window turned on the plane, with one set to spare per row
    const step = 104, rows = Math.ceil((innerHeight + innerWidth * 0.25) / 150) + 1;
    const per = Math.ceil(innerWidth * 1.45 / step) + 1;
    const box = document.createElement('div');
    box.id = 'gd-login-wall';
    const plane = document.createElement('div');
    plane.className = 'gd-lw-plane';
    let k = 0;
    for (let r = 0; r < rows; r++) {
      const row = document.createElement('div');
      row.className = 'gd-lw-row' + (r % 2 ? ' back' : '');
      const set = [];
      for (let i = 0; i < per; i++) set.push(games[k++ % games.length]);
      // the set twice over: the row slides by one set and starts again where it began
      for (const [id, url] of [...set, ...set]) {
        const img = document.createElement('img');
        img.alt = '';
        img.decoding = 'async';
        img.onload = () => img.classList.add('in');
        chain(img, [url, `${CDN(id)}/library_600x900.jpg`].filter(Boolean), () => { img.style.display = 'none'; });
        row.appendChild(img);
      }
      const time = (per * step) / (32 * (0.85 + Math.random() * 0.3));   // about 32 px a second
      row.style.animationDuration = `${time.toFixed(1)}s`;
      row.style.animationDelay = `-${(Math.random() * time).toFixed(1)}s`;
      plane.appendChild(row);
    }
    box.appendChild(plane);
    document.body.insertBefore(box, layer.nextSibling);
    wall = box;
  };
  // «Sign-in screen → Slideshow»: the art of one game after another fills the window, each
  // fading into the next every three seconds or so, and the colour follows the picture. A game's
  // art has its hash in the game's details, so the main window gathers them only while this
  // is chosen (the switch reaches every window): the 24 games played last, one at a time.
  const loginWanted = () => readCssOpts().login || 'art';
  let heroesKept = '', heroesAt = 0, heroesBusy = false;
  const rememberHeroesForSignIn = async () => {
    if (heroesBusy || Date.now() - heroesAt < 600000 || loginWanted() !== 'slides') return;
    const o = shared();
    if (!o || !o.appStore.allApps.length) return;
    heroesBusy = true;
    heroesAt = Date.now();
    try {
      const games = libraryGames(o).filter(a => a.app_type === 1 && a.rt_last_time_played)
        .sort((a, b) => b.rt_last_time_played - a.rt_last_time_played).slice(0, 24);
      const list = [];
      for (const a of games) {
        await detailsReady(o, a).promise;
        list.push([a.appid, steamArt(o, 'GetHeroImages', 'rgHeroImages', a).find(u => /^https:/.test(u)) || '']);
      }
      const json = JSON.stringify(list);
      if (json !== heroesKept) {
        heroesKept = json;
        try { localStorage.setItem('gd-signin-heroes', json); } catch (e) { /* not kept: the screen stays dusk */ }
      }
    } finally { heroesBusy = false; }
  };
  let slides = null, slideTint = null;   // null: not built yet; false: nothing to build them from
  const signInSlides = () => {
    slides = false;
    let list = [];
    try { list = JSON.parse(localStorage.getItem('gd-signin-heroes') || '[]'); } catch (e) { /* none */ }
    if (!Array.isArray(list) || !list.length) return;
    try { slideTint = JSON.parse(localStorage.getItem('gd-signin') || 'null'); } catch (e) { /* no colour yet */ }
    const box = document.createElement('div');
    box.id = 'gd-login-slides';
    const faces = [0, 1].map(() => box.appendChild(document.createElement('div')));
    document.body.insertBefore(box, layer.nextSibling);
    const order = list.slice().sort(() => Math.random() - 0.5);
    let i = 0, front = 0, misses = 0;
    const next = () => {
      if (!box.isConnected || misses > order.length) return;
      const [id, url] = order[i++ % order.length];
      const urls = [url, `${CDN(id)}/library_hero.jpg`].filter(Boolean);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let k = 0;
      img.onload = () => {
        img.onload = img.onerror = null;
        misses = 0;
        const face = faces[front = 1 - front];
        face.style.backgroundImage = `url("${img.src}")`;
        face.classList.remove('go');
        void face.offsetWidth;   // start its slow zoom over
        face.classList.add('on', 'go');
        faces[1 - front].classList.remove('on');
        slideTint = accentFrom(img) || slideTint;
        soon();
        setTimeout(next, 3200);
      };
      img.onerror = () => { if (++k < urls.length) img.src = urls[k]; else { img.onload = img.onerror = null; misses++; next(); } };
      img.src = urls[0];
    };
    next();
    slides = box;
  };
  const signIn = () => {
    const login = document.querySelector('.Login.DesktopUI');
    if (!login) return false;
    const want = getComputedStyle(root).getPropertyValue('--gd-login').trim() || 'art';
    const frame = login.parentElement;
    // the password form and Steam Guard stay Steam's own
    if (want === 'steam' || !login.querySelector('.UserChooser, .StatusThrobber')) {
      root.removeAttribute('data-gd-login');
      if (frame) frame.removeAttribute('data-gd-login-frame');
      paint(null, null);
      return true;
    }
    if (frame) frame.setAttribute('data-gd-login-frame', '');
    if (want === 'art' && signInArt === null) signInPicture();
    if (want === 'games' && wall === null) signInWall();
    if (want === 'slides' && slides === null) signInSlides();
    const mode = (want === 'art' && !signInArt) || (want === 'games' && !wall) || (want === 'slides' && !slides) ? 'dusk' : want;
    root.setAttribute('data-gd-login', mode);
    const tint = mode === 'games' ? wallTint : mode === 'slides' ? slideTint : null;
    if (tint) paint(null, tint.accent, tint.ink, tint.second || '', tint.mid || '');
    else if (mode !== 'art') paint(null, null);
    // the signing-in spinner is a picture in Steam's blue: turned round the colour wheel to the accent
    const m = /^#?([0-9a-f]{6})$/i.exec(getComputedStyle(root).getPropertyValue('--gd-accent').trim());
    if (m) {
      const [h] = rgb2hsv(...[0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)));
      root.style.setProperty('--gd-login-hue', `${Math.round(h * 360 - 205)}deg`);
    }
    return true;
  };

  /* ═════════════ the home header ═════════════ */

  // switch «Theme language» (resolved across all 11 languages via js/l10n/resolve.js; English fallback)
  const locale = () => {
    if (greetingCode && WORDS[greetingCode]) return greetingCode;
    const lang = readCssOpts().lang;
    return WORDS[lang] ? lang : 'en';
  };
  // `sub` is the small second line under each number (switch «Home numbers: second line»);
  // `ago` is how long since a game was played, after the hours on the Big Picture chip
  const WORDS = {
    tr: { cont: 'Devam Et', recent: 'Son Oynananlar', play: 'Oyna', stop: 'Durdur', cancel: 'İptal', install: 'Yükle', games: 'Oyunlar', hours: 'Oynanan Saat',
        disk: 'Disk Alanı (GB)', twoWeeks: 'Son 2 Hafta (Saat)', unplayed: 'Oynanmayan', perfect: 'Tam Başarım',
        today: 'Bugün', yday: 'Dün', inGame: 'oynandı', inTwoWeeks: 'son iki haftada', min: 'dk', h: 'saat',
        twoWeeksFmt: t => `son iki haftada ${t}`,
        slOpen: 'Oyun listesini göster', slClose: 'Oyun listesini gizle',
        bpm: { played: 'Oynama süresi', last: 'Son oynama', ach: 'Başarımlar' },
        ach: (n, of) => `${n} / ${of} başarım`,
        sub: {
          games: n => `${n} yüklü`,
          inGames: n => `${n} oyunda`,
          share: n => `kütüphanenin %${n} kadarı`,
          average: n => `ortalama %${n}`,
          drives: n => `${n} sürücüde`,
        },
        ago: { never: 'hiç oynanmadı', min: n => `${n} dk önce`, h: n => `${n} saat önce`, days: n => `${n} gün önce`,
          months: n => `${n} ay önce`, years: n => `${n} yıl önce` } },
    uk: { cont: 'Продовжити', recent: 'Нещодавні ігри', play: 'Грати', stop: 'Зупинити', cancel: 'Скасувати', install: 'Встановити', games: 'Ігор', hours: 'Награно, год',
        disk: 'На дисках, ГБ', twoWeeks: 'За 2 тижні, год', unplayed: 'Не запущено', perfect: 'Ідеальні ігри',
        today: 'Сьогодні', yday: 'Учора', inGame: 'у грі', inTwoWeeks: 'за два тижні', min: 'хв', h: 'год',
        slOpen: 'Показати список ігор', slClose: 'Сховати список ігор',
        bpm: { played: 'Час у грі', last: 'Востаннє', ach: 'Досягнення' },
        ach: (n, of) => `${n} з ${of} досягнень`,
        sub: {
          games: n => `${n} встановлено`,
          inGames: n => `у ${n} ${plural(n, { one: 'грі', other: 'іграх' })}`,
          share: n => `${n}% бібліотеки`,
          average: n => `${n}% у середньому`,
          drives: n => `на ${n} ${plural(n, { one: 'диску', other: 'дисках' })}`,
        },
        ago: { never: 'ще не запускав', min: n => `${n} хв тому`, h: n => `${n} год тому`, days: n => `${n} дн. тому`,
          months: n => `${n} міс. тому`, years: n => `${n} р. тому` } },
    en: { cont: 'Continue', recent: 'Recently played', play: 'Play', stop: 'Stop', cancel: 'Cancel', install: 'Install', games: 'Games', hours: 'Hours played',
        disk: 'On disk, GB', twoWeeks: 'Hours, 2 weeks', unplayed: 'Unplayed', perfect: 'Perfect games',
        today: 'Today', yday: 'Yesterday', inGame: 'played', inTwoWeeks: 'in two weeks', min: 'min', h: 'h',
        slOpen: 'Show the game list', slClose: 'Hide the game list',
        bpm: { played: 'Time played', last: 'Last played', ach: 'Achievements' },
        ach: (n, of) => `${n} of ${of} achievements`,
        sub: {
          games: n => `${n} installed`,
          inGames: n => `in ${n} ${plural(n, { one: 'game', other: 'games' })}`,
          share: n => `${n}% of the library`,
          average: n => `${n}% average`,
          drives: n => `on ${n} ${plural(n, { one: 'drive', other: 'drives' })}`,
        },
        ago: { never: 'never played', min: n => `${n} min ago`, h: n => `${n} h ago`, days: n => `${n} days ago`,
          months: n => `${n} ${n === 1 ? 'month' : 'months'} ago`, years: n => `${n} ${n === 1 ? 'year' : 'years'} ago` } },
    // French by Warzox. The chip's phrases follow "54 h ·" in mid-line, hence the small letters.
    fr: { cont: 'Continuer', recent: 'Récemment joués', play: 'Jouer', stop: 'Arrêter', cancel: 'Annuler', install: 'Installer', games: 'Jeux', hours: 'Heures jouées',
        disk: 'Espace disque (Go)', twoWeeks: 'Heures (14 jours)', unplayed: 'Non lancés', perfect: 'Jeux terminés à 100%',
        today: 'Aujourd’hui', yday: 'Hier', inGame: 'jouées', inTwoWeeks: 'ces deux dernières semaines', min: 'min', h: 'h',
        slOpen: 'Afficher la liste des jeux', slClose: 'Masquer la liste des jeux',
        bpm: { played: 'Temps de jeu', last: 'Dernière session', ach: 'Succès' },
        ach: (n, of) => `${n} sur ${of} succès`,
        sub: {
          games: n => `${n} ${plural(n, { one: 'installé', other: 'installés' })}`,
          inGames: n => `sur ${n} ${plural(n, { one: 'jeu', other: 'jeux' })}`,
          share: n => `${n} % de la bibliothèque`,
          average: n => `${n} % en moyenne`,
          drives: n => `sur ${n} ${plural(n, { one: 'disque', other: 'disques' })}`,
        },
        ago: { never: 'jamais joué', min: n => `il y a ${n} min`, h: n => `il y a ${n} h`, days: n => `il y a ${n} jours`,
          months: n => `il y a ${n} mois`, years: n => `il y a ${n} ${n === 1 ? 'an' : 'ans'}` } },
  };
  const W = () => WORDS[locale()];
  // Dynamic 11-language Library Home greeting (PC local hour: 05-11, 12-17, 18-21, 22-04).
  // English is kept inline (0 KB extra); all other 10 languages load lazily via js/l10n/ui/<code>.js.
  const EN_GREETING = Object.freeze(['Good morning,', 'Good afternoon,', 'Good evening,', 'Good night,']);
  const greetingSlot = h => (h >= 5 && h < 12 ? 0 : h >= 12 && h < 18 ? 1 : h >= 18 && h < 22 ? 2 : 3);
  const msUntilNextGreetingBoundary = (now = new Date()) => {
    const h = now.getHours();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    if (h < 5) next.setHours(5);
    else if (h < 12) next.setHours(12);
    else if (h < 18) next.setHours(18);
    else if (h < 22) next.setHours(22);
    else { next.setDate(next.getDate() + 1); next.setHours(5); }
    return Math.max(1000, next.getTime() - now.getTime() + 150);
  };
  const greetingPacks = new Map();
  let greetingCode = 'en';
  let greetingTimer = 0;
  let greetingL10nPromise = null;
  let greetingLoadingCode = '';
  const loadGreetingResolver = () => (greetingL10nPromise || (greetingL10nPromise = import('./l10n/resolve.js').catch(() => null)));
  const greetingText = (h = new Date().getHours()) => {
    const slot = greetingSlot(h);
    const pack = greetingCode !== 'en' ? greetingPacks.get(greetingCode) : null;
    return (pack && pack[slot]) || EN_GREETING[slot];
  };
  const updateGreetingDom = () => {
    const el = document.querySelector('.gd-home .gd-hello > small');
    if (!el) return;
    const next = greetingText(new Date().getHours());
    if (el.textContent !== next) el.textContent = next;
  };
  const scheduleGreetingTimer = () => {
    if (greetingTimer) { clearTimeout(greetingTimer); greetingTimer = 0; }
    if (isGamepad || isOverlay || document.hidden) return;
    greetingTimer = setTimeout(() => {
      greetingTimer = 0;
      updateGreetingDom();
      scheduleGreetingTimer();
    }, msUntilNextGreetingBoundary(new Date()));
  };
  const syncHomeGreeting = (reschedule = true) => {
    if (isGamepad || isOverlay) return;
    loadGreetingResolver().then(mod => {
      if (!mod) return;
      const code = mod.resolveLangCode(root) || 'en';
      greetingCode = code;
      if (code === 'en' || greetingPacks.has(code)) {
        updateGreetingDom();
        return;
      }
      if (greetingLoadingCode === code) return;
      greetingLoadingCode = code;
      mod.loadUiPack(code).then(pack => {
        if (greetingLoadingCode === code) greetingLoadingCode = '';
        const arr = pack && Array.isArray(pack.homeGreeting) && pack.homeGreeting.length === 4 ? pack.homeGreeting : null;
        if (arr) greetingPacks.set(code, arr);
        if (pack && pack.libraryWords) {
          const lw = pack.libraryWords;
          const tpl = (s, v) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? String(v[k]) : ''));
          WORDS[code] = {
            ...WORDS.en,
            cont: lw.cont, recent: lw.recent, play: lw.play, stop: lw.stop, cancel: lw.cancel, install: lw.install,
            games: lw.games, hours: lw.hours, disk: lw.disk, twoWeeks: lw.twoWeeks, unplayed: lw.unplayed, perfect: lw.perfect,
            today: lw.today, yday: lw.yday, inGame: lw.inGame, inTwoWeeks: lw.inTwoWeeks, min: lw.min, h: lw.h,
            twoWeeksFmt: t => tpl(lw.twoWeeksFmt, { t }),
            slOpen: lw.slOpen, slClose: lw.slClose,
            bpm: { played: lw.bpmPlayed, last: lw.bpmLast, ach: lw.bpmAch },
            ach: (n, of) => tpl(lw.achFmt, { n, of }),
            sub: {
              games: n => tpl(lw.subGames, { n }),
              inGames: n => tpl(lw.subInGames, { n }),
              share: n => tpl(lw.subShare, { n }),
              average: n => tpl(lw.subAverage, { n }),
              drives: n => tpl(lw.subDrives, { n }),
            },
            ago: {
              never: lw.agoNever,
              min: n => tpl(lw.agoMin, { n }),
              h: n => tpl(lw.agoH, { n }),
              days: n => tpl(lw.agoDays, { n }),
              months: n => tpl(lw.agoMonths, { n }),
              years: n => tpl(lw.agoYears, { n }),
            },
          };
        }
        if (pack && pack.libraryTopQuick && Array.isArray(TOP_QUICK_SPECS)) {
          const tq = pack.libraryTopQuick;
          if (TOP_QUICK_SPECS[0]?.labels && tq.addGame) TOP_QUICK_SPECS[0].labels[code] = tq.addGame;
          if (TOP_QUICK_SPECS[1]?.labels && tq.downloads) TOP_QUICK_SPECS[1].labels[code] = tq.downloads;
          if (TOP_QUICK_SPECS[2]?.labels && tq.friends) TOP_QUICK_SPECS[2].labels[code] = tq.friends;
          for (const spec of TOP_QUICK_SPECS) {
            const btn = document.querySelector(`.${spec.wrapCls} button, .${spec.cls}`);
            const lbl = spec.labels?.[code];
            if (btn && lbl) { btn.title = lbl; btn.setAttribute('aria-label', lbl); }
          }
        }
        if (greetingCode === code) {
          updateGreetingDom();
          const wNow = WORDS[code];
          if (wNow) {
            const contLbl = document.querySelector('.gd-home .gd-cont-kicker, .gd-home .gd-cont h2');
            if (contLbl) contLbl.textContent = wNow.cont;
            const recLbl = document.querySelector('.gd-home .gd-recent h2');
            if (recLbl) recLbl.textContent = wNow.recent;
            const slBtn = document.querySelector('.gd-sl-toggle');
            if (slBtn) {
              const closed = root.classList.contains('gd-sl-closed');
              slBtn.title = closed ? wNow.slOpen : wNow.slClose;
              slBtn.setAttribute('aria-label', slBtn.title);
            }
          }
        }
      }).catch(() => {
        if (greetingLoadingCode === code) greetingLoadingCode = '';
      });
    });
    updateGreetingDom();
    if (reschedule) scheduleGreetingTimer();
  };
  // "one" or everything else is all the header's phrases need, in any of the languages
  const plural = (n, forms) => (new Intl.PluralRules(locale()).select(n) === 'one' ? forms.one : forms.other);
  // A day of this year needs no year. An older one does, or "12 Oct" could be any October; with
  // «Home games → Whole library» the home shows games last played years ago.
  const dayShort = { format: d => new Intl.DateTimeFormat(locale(), d.getFullYear() === new Date().getFullYear()
    ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(d) };
  const clock = { format: d => new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(d) };

  const relDay = ts => {
    const d = new Date(ts * 1000), now = new Date();
    const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) -
      new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    if (days === 0) return W().today;
    if (days === 1) return W().yday;
    return dayShort.format(d);
  };
  const hoursOf = min => (min < 60
    ? `${min} ${W().min}`
    : `${(min / 60).toLocaleString(locale(), { maximumFractionDigits: 1 })} ${W().h}`);

  /* ═════════════ Big Picture: the focused game paints the screen ═════════════ */

  // Switch "Big Picture → Cover" (css/bigpicture.css). Steam keeps the focused game's
  // art behind its home screen; during a move there are two images — the incoming one
  // first, the outgoing one marked OffScreen. Reading the last one showed the game just
  // left, so the chip and the colour were always one step behind.
  //
  // That art is softened here ONCE per game into a small canvas and stretched over the
  // screen; two canvases cross-fade. A CSS blur on Steam's own images was redone on every
  // frame of its cross-fade: 19 frames over 50 ms per carousel run, 0 without it. The image
  // is fetched, decoded and scaled down off the main thread before it is touched (drawing
  // the full hero stalled frames too), and fast scrolling skips the games in between.
  // The layer lies under every screen of Big Picture, not the home alone: a game's page wears
  // its own art, and the library, the settings and the rest keep the last one, further back
  // (<html data-gd-bpm="home | game | far">, css/bigpicture.css).
  // The marquee, the focused game's numbers under the carousel, is plain DOM, so the gamepad
  // never lands on it: it only tells.
  if (isGamepad) {
    const enabled = () => getComputedStyle(root).getPropertyValue('--gd-bpm').trim() === 'cover';

    const bgImage = () => [...document.querySelectorAll('.BasicHome .RecentGamesBackgroundImage')]
      .find(i => !i.classList.contains('OffScreen')) || null;

    // the background component knows its game (props.appid a few fibers up); custom and
    // cached URLs carry it too
    const appOf = img => {
      const key = Object.keys(img).find(k => k.startsWith('__reactFiber'));
      for (let f = key && img[key], i = 0; f && i < 8; f = f.return, i++) {
        const p = f.memoizedProps;
        if (p && typeof p.appid === 'number') return p.appid;
      }
      const m = (img.src || '').match(/\/(?:customimages|assets)\/(\d+)/);
      return m ? Number(m[1]) : null;
    };

    const ago = ts => {
      const say = W().ago;
      if (!ts) return say.never;
      const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
      if (m < 60) return say.min(m);
      if (m < 1440) return say.h(Math.round(m / 60));
      const d = Math.round(m / 1440);
      if (d === 1) return W().yday.toLowerCase();
      if (d < 45) return say.days(d);
      // past a month and a half, months; past a year, years ("843 days ago" says little)
      if (d < 365) return say.months(Math.round(d / 30.44));
      return say.years(Math.floor(d / 365.25));
    };
    const hours = min => (min < 60 ? `${min} ${W().min}`
      : `${(min / 60).toLocaleString(locale(), { maximumFractionDigits: min < 6000 ? 1 : 0 })} ${W().h}`);

    /* the art layer */
    // The canvas has the shape of the screen it fills and about as many pixels as 480×270, which
    // is what it is on a 16:9 screen. With one fixed shape the picture was pulled a third wider on
    // an ultrawide and taller on 4:3; now it is cropped to the screen, once, as it is drawn.
    // (No name here may be `W`: that is the word list, and a canvas width by that name once hid it
    // inside this block, "3 h ago" threw, and the chip that stood where the marquee is never showed.)
    const AREA = 480 * 270;
    const layer = document.createElement('div');
    layer.id = 'gd-bpm-bg';
    const planes = [0, 1].map(() => layer.appendChild(document.createElement('canvas')));
    const shapeOf = () => {
      const bw = layer.clientWidth || innerWidth, bh = layer.clientHeight || innerHeight;
      const ratio = Math.min(Math.max(bw / Math.max(1, bh), 0.5), 4);
      const h = Math.round(Math.sqrt(AREA / ratio));
      return [Math.round(h * ratio), h];
    };
    let front = -1;
    const paintArt = img => {
      const next = front === 0 ? 1 : 0;
      const c = planes[next];
      const [aw, ah] = shapeOf();
      if (c.width !== aw || c.height !== ah) { c.width = aw; c.height = ah; }
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, aw, ah);
      // 3 px of blur on 270 lines, the same softness on a canvas of any other height
      ctx.filter = `blur(${(ah / 90).toFixed(2)}px) brightness(.56) saturate(1.3)`;
      // cover the screen with a margin past every edge, so the blur does not fade at the border
      const pad = Math.ceil(ah / 15);
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      const r = Math.max((aw + pad * 2) / iw, (ah + pad * 2) / ih);
      const w = iw * r, h = ih * r;
      ctx.drawImage(img, (aw - w) / 2, (ah - h) / 2, w, h);
      c.classList.add('on');
      if (front >= 0 && front !== next) planes[front].classList.remove('on');
      front = next;
      return aw + 'x' + ah;
    };

    /* the marquee: what Steam knows about the focused game, at the right of its own label */
    // Switch «Big Picture hours chip» (css/options/bpm-chip-hide.css hides it). Time played, when
    // it was last played, and achievements with their bar, the last only for a game that has any
    // and that Steam has looked at. It hangs on the row that holds the carousel, which stays put
    // while the covers move, at the height of the label under them.
    const marquee = document.createElement('div');
    marquee.id = 'gd-bpm-marquee';
    const achOf = (o, id) => {
      try {
        const e = o.appAchievementProgressCache.m_achievementProgress.mapCache.get(id);
        return e && e.total > 0 ? e : null;
      } catch (e) { return null; }
    };
    const renderMarquee = (o, app) => {
      if (!o || !app) { marquee.remove(); delete marquee.dataset.app; return; }
      const say = W().bpm;
      const min = app.minutes_playtime_forever || 0;
      // a game from outside Steam has no playtime Steam knows of: no "0 h" for it
      const timed = min > 0 || (app.rt_last_time_played && app.app_type !== SHORTCUT);
      const ach = achOf(o, app.appid);
      const cells = [];
      if (timed) cells.push([say.played, hours(min)]);
      cells.push([say.last, ago(app.rt_last_time_played)]);
      if (ach) cells.push([say.ach, `${ach.unlocked}/${ach.total}`, Math.round(ach.unlocked / ach.total * 100)]);
      marquee.innerHTML = cells.map(([k, v, pct]) =>
        `<div><small>${esc(k)}</small><b>${esc(v)}</b>${pct === undefined ? '' : `<i><u style="width: ${pct}%"></u></i>`}</div>`).join('');
      marquee.dataset.app = String(app.appid);
    };
    const placeMarquee = () => {
      const row = document.querySelector('.RecentGamesInnerContainer');
      if (!row || !marquee.dataset.app) { marquee.remove(); return; }
      if (marquee.parentElement !== row) row.appendChild(marquee);
    };
    const appRecord = (o, id) => {
      try { return o.appStore.GetAppOverviewByAppID(id) || o.appStore.allApps.find(a => a.appid === id) || null; }
      catch (e) { return null; }
    };

    /* the Steam menu and the Quick Access menu */
    // Each is a page of its own (MainMenu_uid…, QuickAccess_uid…) that Steam draws into this
    // window, and Millennium loads nothing into them: no style sheet, no script. This window can
    // reach them, though. Steam keeps a navigation tree for every part the controller can walk,
    // and a tree knows its window. So each of those pages is given css/bigpicture.css, by the
    // address this window loaded it from, a mark on <html> for the rules written for it
    // (data-gd-bpm-view="menu | quick | side"), and the colours in use here, as they change.
    // If a client update moves those trees, nothing is found and the menus stay Steam's own.
    const sideViews = () => {
      const found = new Map();
      try {
        for (const ctx of shared().SteamUIStore.WindowStore.m_Parent.m_GamepadNavigationManager.m_rgAllContexts) {
          for (const tree of ctx.m_rgGamepadNavigationTrees) {
            const w = tree.m_window;
            if (w && w !== window && w.document && !found.has(w)) found.set(w, String(tree.m_ID || ''));
          }
        }
      } catch (e) { /* no such trees in this client */ }
      return found;
    };
    const dressViews = on => {
      const sheet = [...document.querySelectorAll('link[rel=stylesheet]')].find(l => /\/css\/bigpicture\.css(\?|$)/.test(l.href));
      const mine = getComputedStyle(root);
      for (const [w, id] of sideViews()) {
        try {
          const d = w.document, r = d.documentElement;
          const link = d.getElementById('gd-bpm-sheet');
          if (!on || !sheet) {
            if (link) link.remove();
            r.removeAttribute('data-gd-bpm-view');
            continue;
          }
          if (!d.head) continue;
          if (!link) {
            const l = d.createElement('link');
            l.id = 'gd-bpm-sheet';
            l.rel = 'stylesheet';
            l.href = sheet.href;
            d.head.appendChild(l);
          }
          const kind = /MainNav/i.test(id) ? 'menu' : /QuickAccess/i.test(id) ? 'quick' : 'side';
          if (r.getAttribute('data-gd-bpm-view') !== kind) r.setAttribute('data-gd-bpm-view', kind);
          for (const name of ['--gd-bpm-accent', '--gd-bpm-accent-2', '--gd-bpm-cut']) {
            const v = mine.getPropertyValue(name).trim();
            if (r.style.getPropertyValue(name) !== v) { if (v) r.style.setProperty(name, v); else r.style.removeProperty(name); }
          }
        } catch (e) { /* a page being closed */ }
      }
    };
    let viewsDue = 0;

    /* one game at a time, after it is decoded */
    let want = null, timer = 0, token = 0, busy = 0, shownApp = null, minute = 0, where = '';
    let painted = null;   // what is on the layer: { src, id, shape }
    // Fetched and scaled down to 640 px off the main thread. Drawing the full decoded
    // 1920×620 hero into a canvas that is then read back pulled it off the GPU and held
    // a frame for 50–240 ms, right in the middle of Steam's cross-fade.
    // Custom art can be huge (animated PNGs of 10–75 MB here), so each picture is fetched
    // once and kept small: the last 16 of them, 640 px wide (about half a megabyte each).
    // One request per picture, however often it is asked for while it loads; and a request for a
    // game the carousel has already left is dropped instead of being read to the end for nothing.
    const small = new Map();     // address → picture
    const loading = new Map();   // address → { ctrl, promise }
    const shrink = async (src, opts, signal) => {
      const res = await fetch(src, { signal });
      if (!res.ok) throw new Error(String(res.status));
      return createImageBitmap(await res.blob(), opts);   // a 40-byte "missing" stub rejects here
    };
    const remember = (key, bmp) => {
      const had = small.get(key);
      if (had && had !== bmp) had.close();
      small.delete(key);
      small.set(key, bmp);
      while (small.size > 16) {
        const [oldKey, oldBmp] = small.entries().next().value;
        small.delete(oldKey);
        oldBmp.close();
      }
      return bmp;
    };
    const loadSmall = src => {
      if (small.has(src)) { const b = small.get(src); small.delete(src); small.set(src, b); return Promise.resolve(b); }
      let job = loading.get(src);
      if (!job) {
        const ctrl = new AbortController();
        job = { ctrl };
        job.promise = shrink(src, { resizeWidth: 640, resizeQuality: 'medium' }, ctrl.signal)
          .then(bmp => remember(src, bmp))
          .finally(() => { if (loading.get(src) === job) loading.delete(src); });
        loading.set(src, job);
      }
      return job.promise;
    };
    const dropOthers = src => { for (const [key, job] of loading) if (key !== src) job.ctrl.abort(); };
    const forget = () => {
      for (const job of loading.values()) job.ctrl.abort();
      for (const bmp of small.values()) bmp.close();
      small.clear();
    };
    const apply = async (src, id) => {
      const mine = ++token;
      dropOthers(src);
      let img;
      busy++;
      try { img = await loadSmall(src); } catch (e) { return; } finally { busy--; }
      if (mine !== token || !enabled()) return;
      painted = { src, id, shape: paintArt(img) };
      layer.classList.add('show');
      root.classList.add('gd-bpm-bg');
      // The game's colours: the pair its art gave on the desktop where there is one, so the two
      // modes agree (this picture is a smaller copy and can come out a different hue); worked
      // out here for a game the desktop has not seen.
      const known = id ? appAccents.get(String(id)) : null;
      const picked = accentLocked() ? null : known && known.length > 2 ? { accent: known[0], ink: known[1], second: known[2] } : accentFrom(img);
      if (picked) root.style.setProperty('--gd-bpm-accent', picked.accent);
      else root.style.removeProperty('--gd-bpm-accent');
      // a light accent (the one the desktop writes on in dark ink) is cut deeper, so the white
      // words Big Picture puts on filled surfaces still read
      if (picked && picked.ink && !/^#f{3,6}$/i.test(picked.ink)) root.style.setProperty('--gd-bpm-cut', '54%');
      else root.style.removeProperty('--gd-bpm-cut');
      if (picked && picked.second && twoTone()) root.style.setProperty('--gd-bpm-accent-2', picked.second);
      else root.style.removeProperty('--gd-bpm-accent-2');
      const o = shared();
      shownApp = o && id ? appRecord(o, id) : null;
      minute = Math.floor(Date.now() / 60000);
      renderMarquee(o, shownApp);
    };
    const schedule = (src, id) => {
      clearTimeout(timer);
      timer = setTimeout(() => { timer = 0; apply(src, id); }, 160);
    };

    const teardown = () => {
      clearTimeout(timer); timer = 0;
      token++;
      forget(); painted = null;
      marquee.remove(); layer.remove();
      delete marquee.dataset.app;
      root.classList.remove('gd-bpm-bg');
      root.removeAttribute('data-gd-bpm');
      root.style.removeProperty('--gd-bpm-accent');
      root.style.removeProperty('--gd-bpm-accent-2');
      root.style.removeProperty('--gd-bpm-cut');
      layer.classList.remove('show');
      want = null; shownApp = null; front = -1; where = '';
      planes.forEach(c => c.classList.remove('on'));
      dressViews(false);
    };

    const step = () => {
      if (document.hidden) return;   // Big Picture minimised, or behind a game: nothing to keep up with
      if (!enabled()) { if (want !== null || layer.isConnected) teardown(); return; }
      const frame = document.getElementById('GamepadUI_Full_Root');
      if (frame && layer.parentElement !== frame) frame.insertBefore(layer, frame.firstChild);
      if (--viewsDue <= 0) { viewsDue = 4; dressViews(true); }   // once a second
      // the screen changed shape (the window was resized, or moved to another monitor): the
      // picture on it is drawn again to fit, once nothing newer is on its way
      if (painted && !timer && !busy && shapeOf().join('x') !== painted.shape) schedule(painted.src, painted.id);
      const img = bgImage();
      // a game's page shows its own hero
      const hero = img ? null : [...document.querySelectorAll('.ImgContainer img.ImgSrc')].find(i => /hero/.test(i.src));
      const now = img ? 'home' : hero ? 'game' : 'far';
      if (now !== where) { where = now; root.setAttribute('data-gd-bpm', now); }
      if (!img) {
        marquee.remove();
        if (hero && hero.src !== want) {
          want = hero.src;
          const m = /\/(?:customimages|assets)\/(\d+)[/_]/.exec(hero.src);
          schedule(hero.src, m ? Number(m[1]) : null);
        }
        return;
      }
      if (img.src !== want) { want = img.src; schedule(img.src, appOf(img)); return; }
      placeMarquee();
      // "N min ago" moves on by itself
      const minuteNow = Math.floor(Date.now() / 60000);
      if (shownApp && minuteNow !== minute) { minute = minuteNow; renderMarquee(shared(), shownApp); }
    };
    let bpmTimer = 0;
    const stopBpm = () => { if (bpmTimer) { clearInterval(bpmTimer); bpmTimer = 0; } };
    const startBpm = () => {
      if (bpmTimer || document.hidden) return;
      bpmTimer = setInterval(() => { if (document.hidden) { stopBpm(); return; } try { step(); } catch (e) { /* Big Picture extras are a bonus, never break it */ } }, 250);
    };
    const onBpmVis = () => { if (document.hidden) stopBpm(); else { try { step(); } catch (e) {} startBpm(); } };
    document.addEventListener('visibilitychange', onBpmVis);
    addEventListener('pagehide', () => { stopBpm(); document.removeEventListener('visibilitychange', onBpmVis); }, { once: true });
    startBpm();
    return;
  }

  // What the block shows can change underneath it — a game just played, custom
  // art set from the library — so it is rebuilt whenever that picture changes,
  // checked at most every couple of seconds.
  let homeChecked = 0;
  let homeSig = '';

  // Space taken in every mounted Steam library folder: games, DLC, workshop
  // items, shader caches and staged updates — the parts Settings → Storage lists.
  // Steam answers asynchronously, so the header keeps the last answer and asks
  // again once a minute, or at once when something is installed or removed.
  let diskBytes = null;
  let diskDrives = 0;   // library folders that actually hold something
  let diskAsked = 0;
  let diskFor = -1;

  const askDisk = (o, installedCount) => {
    const now = Date.now();
    if (installedCount === diskFor && now - diskAsked < 60000) return;
    diskFor = installedCount;
    diskAsked = now;
    try {
      o.SteamClient.InstallFolder.GetInstallFolders().then(folders => {
        const mounted = folders.filter(f => f && f.bIsMounted !== false);
        diskBytes = mounted.reduce((sum, f) => {
          const parts = [f.nAppSize, f.nDLCSize, f.nWorkshopSize, f.nShaderSize, f.nStagedSize].map(Number);
          return sum + (parts.every(Number.isFinite) ? parts.reduce((a, b) => a + b, 0) : Number(f.nUsedSize) || 0);
        }, 0);
        diskDrives = mounted.filter(f => Number(f.nUsedSize) > 0).length;
        homeChecked = 0;   // show it on the next pass
      }).catch(() => {});
    } catch (e) { /* a client without this call: the per-app sizes stand in */ }
  };

  // Which numbers the header shows: the switches «Home number: …» (css/options/stat-*.css).
  // Option files load before css/steam.css, so a default written there would always win.
  // Hence no defaults in CSS at all: a number that is on by default stays on unless its
  // variable says "off", and one that is off by default needs "on".
  const STATS = [
    ['games', 'games', true],
    ['hours', 'hours', true],
    ['twoWeeks', 'two-weeks', false],
    ['unplayed', 'unplayed', false],
    ['perfect', 'perfect', false],
    ['disk', 'disk', true],
  ];
  const statsShown = () => {
    const st = readCssOpts().stats;
    const says = name => st[name] || '';
    return {
      list: STATS.filter(([, name, byDefault]) => (byDefault ? says(name) !== 'off' : says(name) === 'on')).map(([key]) => key),
      sub: says('sub') === 'on',
    };
  };

  // Achievement progress as Steam caches it for the library: an entry for every game it
  // has looked at, which covers the ones ever started. A game counts as perfect when all
  // of its achievements are unlocked; `average` is over the games with at least one.
  // Null when the client has no such cache.
  const achievements = (o, games) => {
    try {
      const mine = new Set(games.map(a => a.appid));
      let perfect = 0, started = 0, percent = 0;
      for (const [id, e] of o.appAchievementProgressCache.m_achievementProgress.mapCache) {
        if (!e || !(e.total > 0) || !mine.has(Number(id))) continue;
        if (e.all_unlocked) perfect++;
        if (e.unlocked > 0) { started++; percent += Number(e.percentage) || 0; }
      }
      return { perfect, average: started ? Math.round(percent / started) : 0 };
    } catch (e) { return null; }
  };

  // That cache goes stale on its own. Steam renews an entry only when something asks about
  // a game played since it was cached, and never for a game that got new achievements with
  // a DLC: two such games stayed "perfect" here for a month. So while the number is on,
  // the header keeps the cache current itself, through Steam's own queue (one batched
  // request for everything queued). A played game is asked about when it has no entry,
  // when it was played after the entry was made (Steam's own test), or when the entry is
  // older than a day. A hundred games at a time, the next hundred once Steam has its
  // answer, and no game more often than every six hours whatever comes back.
  const ACH_MAX_AGE = 24 * 3600;       // seconds, like cache_time
  const ACH_ASK_GAP = 6 * 3600 * 1000;
  const ACH_BATCH = 100;
  const achAsked = new Map();          // appid → when it was last asked about
  let achSent = 0;
  const renewAchievements = (o, games) => {
    try {
      const cache = o.appAchievementProgressCache;
      const now = Date.now();
      const waiting = cache.m_mapQueuedCacheMisses ? cache.m_mapQueuedCacheMisses.size : 0;
      if (waiting && now - achSent < 60000) return;   // a minute without an answer: stop waiting for it
      const known = (cache.m_achievementProgress && cache.m_achievementProgress.mapCache) || new Map();
      let room = ACH_BATCH;
      for (const a of games) {
        if (a.app_type === SHORTCUT) continue;   // nothing to ask Steam about a game from outside it
        if (!(a.minutes_playtime_forever > 0) || now - (achAsked.get(a.appid) || 0) < ACH_ASK_GAP) continue;
        const e = known.get(a.appid);
        if (e && a.rt_last_time_played <= e.cache_time && now / 1000 - e.cache_time < ACH_MAX_AGE) continue;
        achAsked.delete(a.appid);
        achAsked.set(a.appid, now);
        while (achAsked.size > 500) achAsked.delete(achAsked.keys().next().value);
        cache.QueueCacheUpdate(a.appid);
        achSent = now;
        if (!--room) break;
      }
    } catch (e) { /* no such cache in this client: the number shows a dash */ }
  };

  // One game's entry in that cache, for the Continue card (switch «Continue card: achievements»,
  // css/options/cont-ach-on.css). Null for a game with no achievements, or none known yet.
  const achievementsOf = (o, app) => {
    try {
      const e = o.appAchievementProgressCache.m_achievementProgress.mapCache.get(app.appid);
      return e && e.total > 0 ? e : null;
    } catch (e) { return null; }
  };

  // "· 1.4 h in two weeks" for the Continue card. Nothing when it would say zero or only
  // repeat the total next to it.
  const twoWeeksOf = app => {
    const recent = app.minutes_playtime_last_two_weeks || 0;
    if (!(recent > 0 && recent < (app.minutes_playtime_forever || 0))) return '';
    const t = hoursOf(recent);
    return ` · ${W().twoWeeksFmt ? W().twoWeeksFmt(t) : `${t} ${W().inTwoWeeks}`}`;
  };

  // The Continue button follows its game the way the button on the game's own page does:
  // Play, Cancel while Steam is starting it, Stop while it runs (#11), Install when the game
  // is not on this machine (it can be, with «Home games → Whole library»). Steam keeps the
  // state per client; the numbers are its EDisplayStatus.
  const LAUNCHING = 1, RUNNING = 4, TERMINATING = 36;
  const playState = app => {
    let status;
    try {
      const local = app.local_per_client_data;
      status = local && local.display_status !== undefined ? local.display_status : app.display_status;
    } catch (e) { /* an overview without it: Play */ }
    return status === LAUNCHING ? 'cancel' : status === RUNNING || status === TERMINATING ? 'stop'
      : isInstalled(app) ? 'play' : 'install';
  };
  const PLAY_ICONS = {
    play: '<path fill="currentColor" d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.9-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2z"/>',
    cross: '<path fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" d="M6.5 6.5l11 11m0-11l-11 11"/>',
    install: '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5.5 19.5h13"/>',
  };
  const paintPlay = (button, state) => {
    if (button.dataset.state === state) return;
    button.dataset.state = state;
    // "Play: Haste": the word alone says nothing of which game to someone who hears the button
    if (button.dataset.name) button.setAttribute('aria-label', `${W()[state] || ''}: ${button.dataset.name}`);
    button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${PLAY_ICONS[state] || PLAY_ICONS.cross}</svg>${W()[state]}`;
  };
  // The header is rebuilt only when what it shows changes, and that would redraw the art
  // too. A game starting or stopping changes the button alone, so it is repainted in place.
  const syncPlay = () => {
    const button = document.querySelector('.gd-continue .gd-play');
    const o = shared();
    if (!button || !o) return;
    try {
      const app = o.appStore.GetAppOverviewByAppID(Number(button.closest('.gd-continue').dataset.app));
      if (app) paintPlay(button, playState(app));
    } catch (e) { /* the button stays as it is */ }
  };

  /* ── the recent row: a look at the game under the pointer ── */

  // Switch «Recently played: preview» (on by default; css/options/recent-preview-off.css turns it
  // off), an idea from #13.
  // Nothing is asked for until a cover has been pointed at for a moment. Then the game's hero
  // art goes up at once, and over it, in turn: the user's own screenshots of that game, newest
  // first (Steam's list of them, read once), and the store's (its small versions, asked once
  // per game). The card sits on <body>: the pane the home is in clips anything fixed inside it.
  const SHOT_EVERY = 3500;
  const storeShots = new Map();   // appid → promise of addresses
  const storeShotsOf = appid => {
    if (!storeShots.has(appid)) {
      storeShots.set(appid, fetch(`https://store.steampowered.com/api/appdetails?appids=${appid}&filters=screenshots`)
        .then(r => r.json())
        .then(j => ((j && j[appid] && j[appid].data && j[appid].data.screenshots) || [])
          .map(s => s && s.path_thumbnail).filter(u => /^https:\/\//.test(u || '')).slice(0, 8))
        .catch(() => { storeShots.delete(appid); return []; }));
      capMap(storeShots, 32);
    }
    return storeShots.get(appid);
  };
  let ownShots = null, ownShotsTimer = 0;   // promise of every local screenshot's record
  const ownShotsOf = (o, app) => {
    if (!ownShots) {
      try {
        const api = o.SteamClient.Screenshots;
        ownShots = api.GetAllAppsLocalScreenshotsCount()
          .then(n => (n > 0 ? api.GetAllAppsLocalScreenshotsRange(0, n - 1) : []))
          .then(all => (Array.isArray(all) ? all : [])
            .filter(s => s && s.strUrl)
            .map(s => ({ strGameID: String(s.strGameID ?? ''), strUrl: s.strUrl, nCreated: s.nCreated || 0 })))
          .catch(() => { ownShots = null; return []; });
      } catch (e) { return Promise.resolve([]); }
    }
    clearTimeout(ownShotsTimer);
    ownShotsTimer = setTimeout(() => { ownShotsTimer = 0; ownShots = null; }, 60000);
    const ids = new Set([String(app.appid), gameIdOf(app)]);
    return ownShots.then(all => all
      .filter(s => ids.has(s.strGameID))
      .sort((a, b) => b.nCreated - a.nCreated)
      .slice(0, 4).map(s => '/' + String(s.strUrl).replace(/^\/+/, '')));
  };

  let peek = null;                // the card of the home that is on screen, and how to put it away
  const dropPeek = () => { if (peek) { peek.hide(); peek.card.remove(); peek = null; } };
  addEventListener('scroll', () => peek && peek.hide(), { capture: true, passive: true });
  const wirePeek = (o, block, shelf) => {
    const card = document.createElement('div');
    card.className = 'gd-peek';
    card.hidden = true;
    card.setAttribute('aria-hidden', 'true');   // it shows what the cover's own name already says
    card.innerHTML = '<img alt=""><div><strong></strong><span></span></div>';
    const img = card.querySelector('img'), title = card.querySelector('strong'), line = card.querySelector('span');
    let wait = 0, turn = 0, shown = null;
    const hide = () => { clearTimeout(wait); clearTimeout(turn); shown = null; card.hidden = true; };
    const show = cap => {
      const app = shelf.find(a => String(a.appid) === cap.dataset.app);
      if (!app) return;
      shown = app.appid;
      title.textContent = app.display_name;
      line.textContent = playedOf(app);
      img.onerror = null;
      img.removeAttribute('src');
      const at = cap.getBoundingClientRect();
      card.hidden = false;
      const w = card.offsetWidth, h = card.offsetHeight;
      card.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, at.left + at.width / 2 - w / 2))}px`;
      // under the cover while there is room: over it, the card would hide the Continue card's button
      card.style.top = `${at.bottom + 12 + h <= innerHeight - 12 ? at.bottom + 12 : Math.max(12, at.top - h - 12)}px`;
      detailsReady(o, app).promise.then(() => { if (shown === app.appid && !img.getAttribute('src')) chain(img, artFor(o, app).hero); });
      // the store knows nothing of a game from outside Steam; its screenshots carry its long id
      Promise.all([ownShotsOf(o, app), app.app_type === SHORTCUT ? [] : storeShotsOf(app.appid)]).then(([own, store]) => {
        const urls = [...own, ...store];
        let i = 0;
        const next = () => {
          if (shown !== app.appid || !urls.length) return;
          const url = urls[i % urls.length];
          const probe = new Image();
          probe.onload = () => {
            probe.onload = probe.onerror = null;
            if (shown !== app.appid) return;
            img.onerror = null;
            img.src = url;
            i++;
            if (urls.length > 1) turn = setTimeout(next, SHOT_EVERY);
          };
          probe.onerror = () => { probe.onload = probe.onerror = null; urls.splice(i % urls.length, 1); next(); };
          probe.src = url;
        };
        next();
      });
    };
    block.addEventListener('pointerover', e => {
      const cap = e.target.closest('.gd-cap');
      if (!cap || cap.contains(e.relatedTarget)) return;
      clearTimeout(wait);
      wait = setTimeout(() => { if (cap.isConnected) show(cap); }, 350);
    });
    block.addEventListener('pointerout', e => {
      const cap = e.target.closest('.gd-cap');
      if (cap && !cap.contains(e.relatedTarget)) hide();
    });
    block.addEventListener('pointerdown', hide);
    // The same look for the keyboard: the cover Tab has landed on shows its card after the same
    // moment, and Escape or moving on puts it away. Only the keyboard's focus counts
    // (:focus-visible): a click focuses the cover as well, on its way to the game's page.
    block.addEventListener('focusin', e => {
      const cap = e.target.closest('.gd-cap');
      if (!cap || !cap.matches(':focus-visible')) return;
      clearTimeout(wait);
      wait = setTimeout(() => { if (cap.isConnected && document.activeElement === cap) show(cap); }, 350);
    });
    block.addEventListener('focusout', e => { if (e.target.closest('.gd-cap')) hide(); });
    block.addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden) hide(); });
    document.body.appendChild(card);
    peek = { card, hide };
  };

  /* ── every game's own colours ── */

  // gd-app-accents holds the pair each game's art gave the last time its page was open. The
  // home's two weeks in colour and the game list use them for games that are not the open one;
  // a game not seen yet has them worked out here, once, from its hero.
  const learning = new Map();   // appid → who waits for its colours
  // known: looked at, even if its art had no colour to give. A pair kept before the two-tone
  // accent has no second colour and is worked out again.
  const coloursKnown = id => { const v = appAccents.get(id); return appAccents.has(id) && (!v || v.length > 2); };
  const learnColours = (o, app, done) => {
    const id = String(app.appid);
    if (coloursKnown(id)) { done(appAccents.get(id)); return; }
    if (learning.has(id)) { learning.get(id).push(done); return; }
    learning.set(id, [done]);
    const tell = pair => { for (const fn of learning.get(id) || []) fn(pair); learning.delete(id); };
    detailsReady(o, app).promise.then(() => {
      const urls = artFor(o, app).hero;
      const attempt = i => {
        if (i >= urls.length) { tell(null); return; }
        const src = new URL(urls[i], location.href).href;
        loadArtBundle(src, false).promise.then(({ picked }) => {
          keepAppAccent(id, picked);
          tell(appAccents.get(id));
        }).catch(() => attempt(i + 1));
      };
      attempt(0);
    });
  };

  // Game list hover: apply already-cached colours from RAM in 0ms; never trigger
  // 1920x620 hero network loads / image decoding while moving the pointer in the list.
  let listScrollingUntil = 0;
  addEventListener('scroll', e => {
    if (e.target && e.target.closest && e.target.closest('.LeftListSizableContainer')) {
      listScrollingUntil = performance.now() + 140;
    }
  }, { capture: true, passive: true });
  addEventListener('pointerover', e => {
    if (performance.now() < listScrollingUntil) return;
    const entry = e.target.closest && e.target.closest('.GameListEntryContainer');
    const row = entry && (entry.closest('.Container') || entry.parentElement);
    if (!row) return;
    const img = entry.querySelector('.GameIcon img');
    const id = (img && (/\/assets\/(\d+)\//.exec(img.getAttribute('src') || '') || [])[1]) || '';
    const locked = accentLocked();
    const pair = !locked && id ? appAccents.get(id) : null;
    const cacheKey = pair ? pair[0] + '|' + (pair[2] || '') : 'none';
    if (row.dataset.gdOwnKey === cacheKey) return;
    row.dataset.gdOwnKey = cacheKey;
    if (pair) {
      row.style.setProperty('--gd-own', pair[0]);
      row.style.setProperty('--gd-own-2', (twoTone() && pair[2]) || pair[0]);
      row.setAttribute('data-gd-own', '');
    } else if (row.hasAttribute('data-gd-own')) {
      row.removeAttribute('data-gd-own');
    }
    /* Hover prefetch disabled to keep sidebar smooth */
  }, { passive: true });

  const buildHome = () => {
    const o = shared();
    const host = document.querySelector('.LibraryHome');
    if (!o || !host) { dropPeek(); return; }
    // switch «Library home → Steam» (css/options/home-steam.css)
    if (readCssOpts().home === 'steam') {
      host.querySelectorAll('.gd-home').forEach(b => b.remove());
      dropPeek();
      homeSig = '';
      return;
    }
    const anchor = host.closest('.Body.InnerContainer') || host.parentElement || host;
    const existing = anchor.querySelector(':scope > .gd-home');
    if (existing && anchor.firstElementChild !== existing) anchor.insertBefore(existing, anchor.firstElementChild);

    const now = Date.now();
    if (existing && now - homeChecked < 5000) return;
    // Nobody is looking (Steam minimised or in the tray, or a web page up, which keeps the library
    // mounted underneath): the library is not counted again until someone is.
    if (existing && (document.hidden || onWebPage())) return;
    homeChecked = now;

    const apps = installedApps(o);
    const games = libraryGames(o);
    const last = lastPlayed(o);   // null when nothing the home may show has been played yet
    if (!games.length && !apps.length) return;

    const oCss = readCssOpts();
    const rowOff = oCss.recent === 'off';
    const shelf = !last || rowOff ? [] : homeApps(o).filter(a => a.rt_last_time_played && playable(a) && a.appid !== last.appid)
      .sort((a, b) => b.rt_last_time_played - a.rt_last_time_played)
      .slice(0, 11);
    const peeking = oCss.recentPreview !== 'off';
    const wantAch = !!last && oCss.contAch === 'on';
    if (wantAch) renewAchievements(o, [last]);
    const lastAch = wantAch ? achievementsOf(o, last) : null;
    const minutes = games.reduce((s, a) => s + (a.minutes_playtime_forever || 0), 0);
    askDisk(o, apps.length);
    // until Steam answers, the installed apps' own sizes (no workshop items or shaders)
    const bytes = diskBytes !== null ? diskBytes : apps.reduce((s, a) => s + Number(a.size_on_disk || 0), 0);
    // 2^30, like Steam's own Storage page, which also calls the unit GB
    const gigs = Math.round(bytes / 2 ** 30);
    const name = (document.querySelector('.SuperNav .MenuButton span') || {}).textContent || '';

    // every number the header can show, with the small line that may go under it
    const shown = statsShown();
    const installed = new Set(apps.map(a => a.appid));
    const played = games.filter(wasPlayed).length;
    const recent = games.filter(a => a.minutes_playtime_last_two_weeks > 0);
    // switch «Home: two weeks in colour» (css/options/fortnight-off.css): the games of the last
    // fortnight, most played first. One game alone makes no picture.
    const fortnight = oCss.fortnight === 'off' || recent.length < 2 ? []
      : recent.slice().sort((a, b) => b.minutes_playtime_last_two_weeks - a.minutes_playtime_last_two_weeks).slice(0, 14);
    if (shown.list.includes('perfect')) renewAchievements(o, games);
    const ach = shown.list.includes('perfect') ? achievements(o, games) : null;
    const numbers = {
      games: [games.length, () => W().sub.games(games.filter(a => installed.has(a.appid)).length)],
      hours: [Math.round(minutes / 60), () => W().sub.inGames(played)],
      twoWeeks: [Math.round(recent.reduce((s, a) => s + a.minutes_playtime_last_two_weeks, 0) / 60), () => W().sub.inGames(recent.length)],
      unplayed: [games.length - played, () => W().sub.share(games.length ? Math.round((games.length - played) / games.length * 100) : 0)],
      perfect: [ach ? ach.perfect : '–', () => (ach ? W().sub.average(ach.average) : '')],
      disk: [gigs, () => (diskDrives ? W().sub.drives(diskDrives) : '')],
    };
    const stats = shown.list.map(key => ({ label: W()[key], value: numbers[key][0], sub: shown.sub ? numbers[key][1]() : '' }));

    const customHome = last ? ensureHomeCustomHero(last.appid) : null;
    const customHomeSig = customHome === KEEP
      ? 'custom:pending'
      : (customHome && customHome.url
          ? `custom:${customHome.url}:${customHome.mode || ''}:${customHome.crop ? `${customHome.crop.x.toFixed(3)},${customHome.crop.y.toFixed(3)},${customHome.crop.w.toFixed(3)},${customHome.crop.h.toFixed(3)}` : ''}`
          : 'custom:none');

    const greetHour = new Date().getHours();
    const sig = [locale(), greetingCode, greetingSlot(greetHour), name, ...stats.map(s => `${s.label}=${s.value}/${s.sub}`),
      ...(last ? [last.rt_last_time_played, last.minutes_playtime_forever, last.minutes_playtime_last_two_weeks || 0] : []),
      lastAch ? `${lastAch.unlocked}/${lastAch.total}` : '',
      customHomeSig,
      ...fortnight.map(a => `${a.appid}~${a.minutes_playtime_last_two_weeks}`),
      ...(last ? [last, ...shelf] : []).map(a => `${a.appid}:${a.rt_custom_image_mtime || 0}`)].join('|');
    if (existing && sig === homeSig) return;
    homeSig = sig;
    dropPeek();

    const block = document.createElement('div');
    block.className = 'gd-home';
    block.innerHTML = `
      <div class="gd-top">
        <div class="gd-hello">
          <small>${esc(greetingText(greetHour))}</small>
          <strong>${esc(name)}</strong>
        </div>
        ${!stats.length ? '' : `<div class="gd-stats">${stats.map(s => `
          <div><small>${s.label}</small><b class="gd-num">${s.value}</b>${s.sub ? `<i>${esc(s.sub)}</i>` : ''}</div>`).join('')}
        </div>`}
      </div>${!fortnight.length ? '' : `
      <div class="gd-fortnight">
        <div class="gd-fortnight-bar" role="group" aria-label="${esc(W().twoWeeks)}">${fortnight.map(a => `
          <button data-app="${a.appid}" style="flex-grow: ${a.minutes_playtime_last_two_weeks}" aria-label="${esc(`${a.display_name}, ${hoursOf(a.minutes_playtime_last_two_weeks)}`)}"></button>`).join('')}
        </div>
        <div class="gd-fortnight-note"></div>
      </div>`}${!last ? '' : `
      <div class="gd-continue" data-app="${last.appid}" tabindex="0" role="link" aria-label="${esc(last.display_name)}">
        <img class="gd-cont-art" alt="">
        <div class="gd-cont-body">
          <small>${W().cont}</small>
          <img class="gd-cont-logo" alt="">
          <span class="gd-cont-name">${esc(last.display_name)}</span>
          <div class="gd-cont-meta">${relDay(last.rt_last_time_played)}, ${clock.format(new Date(last.rt_last_time_played * 1000))}${
            playedOf(last) ? ` · ${playedOf(last)}` : ''}</div>${!lastAch ? '' : `
          <div class="gd-cont-ach"><i><b style="width: ${Math.round(lastAch.unlocked / lastAch.total * 100)}%"></b></i>${esc(W().ach(lastAch.unlocked, lastAch.total))}</div>`}
          <button class="gd-play" data-game="${esc(gameIdOf(last))}" data-name="${esc(last.display_name)}"></button>
        </div>
      </div>${!shelf.length ? '' : `
      <h4 class="gd-label">${W().recent}</h4>
      <div class="gd-shelf">
        ${shelf.map(a => `
          <button class="gd-cap" data-app="${a.appid}" aria-label="${esc(`${a.display_name}, ${relDay(a.rt_last_time_played)}`)}"${peeking ? '' : ` title="${esc(a.display_name)}"`}>
            <img alt="">
            <span>${relDay(a.rt_last_time_played)}</span>
          </button>`).join('')}
      </div>`}`}`;

    if (last) {
      paintPlay(block.querySelector('.gd-play'), playState(last));
      const hero = block.querySelector('.gd-cont-art');
      const logo = block.querySelector('.gd-cont-logo');
      const title = block.querySelector('.gd-cont-name');
      logo.addEventListener('load', () => title.remove(), { once: true });
      if (customHome && customHome !== KEEP && customHome.url) {
        hero.dataset.fadedCustom = '1';
        const isCroppedGif = customHome.isGif && customHome.mode === 'crop' && customHome.crop
          && !(customHome.crop.x <= 0.002 && customHome.crop.y <= 0.002 && customHome.crop.w >= 0.998 && customHome.crop.h >= 0.998);
        if (isCroppedGif) {
          const c = customHome.crop;
          hero.style.inset = 'auto';
          hero.style.objectFit = 'fill';
          hero.style.objectPosition = '0 0';
          hero.style.width = (100 / c.w).toFixed(3) + '%';
          hero.style.height = (100 / c.h).toFixed(3) + '%';
          hero.style.left = (-(c.x / c.w) * 100).toFixed(3) + '%';
          hero.style.top = (-(c.y / c.h) * 100).toFixed(3) + '%';
          hero.style.transformOrigin = `${((c.x + c.w / 2) * 100).toFixed(2)}% ${((c.y + c.h / 2) * 100).toFixed(2)}%`;
        } else {
          hero.style.objectPosition = 'center center';
        }
        hero.onerror = () => {
          hero.onerror = null;
          delete hero.dataset.fadedCustom;
          hero.style.cssText = '';
          detailsReady(o, last).promise.then(() => {
            chain(hero, artFor(o, last).hero, () => hero.remove());
          });
        };
        hero.src = customHome.url;
      }
      // logo (and stock hero only when no custom hero is present/pending) wait until Steam knows file paths
      detailsReady(o, last).promise.then(() => {
        const art = artFor(o, last);
        if (customHome === null) chain(hero, art.hero, () => hero.remove());
        // the logo is optional; the game's name stands in when there is none
        chain(logo, art.logo, () => { logo.remove(); title.classList.add('on'); });
      });
    }

    // a game with no cover at all gets its name on a plain tile
    block.querySelectorAll('.gd-cap').forEach((cap, i) => {
      const img = cap.querySelector('img');
      chain(img, artFor(o, shelf[i]).portrait, () => {
        const tile = document.createElement('span');
        tile.className = 'gd-cap-text';
        tile.textContent = shelf[i].display_name;
        img.replaceWith(tile);
      });
    });

    // two weeks in colour: each segment in its game's colours, and the line under the bar says
    // what the whole is, or which game is under the pointer (or has the keyboard's focus)
    const bar = block.querySelector('.gd-fortnight-bar');
    if (bar) {
      const note = block.querySelector('.gd-fortnight-note');
      const total = fortnight.reduce((s, a) => s + a.minutes_playtime_last_two_weeks, 0);
      const whole = () => {
        const t = hoursOf(total);
        note.textContent = `${W().twoWeeksFmt ? W().twoWeeksFmt(t) : `${t} ${W().inTwoWeeks}`} · ${W().sub.inGames(fortnight.length)}`;
      };
      const one = a => { note.innerHTML = `<b>${esc(a.display_name)}</b> · ${hoursOf(a.minutes_playtime_last_two_weeks)}`; };
      const softBarPair = pair => {
        const base = toRgb(pair[0]);
        if (!base) return [pair[0], (twoTone() && pair[2]) || pair[0]];
        const [h, s] = rgb2hsv(base[0], base[1], base[2]);
        const sat = Math.min(Math.max(s * 0.88, 0.42), 0.64);
        const rgb1 = hsl2rgb(h, sat, 0.56);
        const lumOf = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
        const lum = lumOf(rgb1);
        const c1 = '#' + rgb1.map(hex).join('');
        if (!twoTone()) return [c1, c1];
        const alt = toRgb(pair[2]);
        const hAlt = alt ? rgb2hsv(alt[0], alt[1], alt[2])[0] : (h + 1 / 12) % 1;
        const turn = ((hAlt - h + 1.5) % 1) - 0.5;
        const way = Math.abs(turn) > 0.04 ? turn : 1 / 12;
        const h2 = (h + Math.sign(way || 1) * Math.min(Math.max(Math.abs(way), 0.072), 0.125) + 1) % 1;
        let lo = 0.3, hi = 0.76, rgb2 = rgb1;
        for (let k = 0; k < 8; k++) {
          const mid = (lo + hi) / 2;
          rgb2 = hsl2rgb(h2, sat, mid);
          if (lumOf(rgb2) > lum) hi = mid; else lo = mid;
        }
        return [c1, '#' + rgb2.map(hex).join('')];
      };
      [...bar.children].forEach((seg, i) => {
        learnColours(o, fortnight[i], pair => {
          if (!pair) return;
          const [c1, c2] = softBarPair(pair);
          seg.style.setProperty('--gd-own', c1);
          seg.style.setProperty('--gd-own-2', c2);
        });
        seg.addEventListener('pointerenter', () => one(fortnight[i]));
        seg.addEventListener('focus', () => one(fortnight[i]));
      });
      bar.addEventListener('pointerleave', whole);
      bar.addEventListener('focusout', whole);
      whole();
    }

    block.addEventListener('click', e => {
      const play = e.target.closest('.gd-play');
      if (play) {
        e.stopPropagation();
        const id = play.dataset.game;
        if (!id) { console.warn('[Faded] немає ідентифікатора гри для запуску'); return; }
        try {
          if (play.dataset.state === 'stop') o.SteamClient.Apps.TerminateApp(id, false);
          else if (play.dataset.state === 'cancel') o.SteamClient.Apps.CancelLaunch(id);
          else if (play.dataset.state === 'install') o.SteamClient.URL.ExecuteSteamURL('steam://install/' + play.closest('.gd-continue').dataset.app);
          else o.SteamClient.Apps.RunGame(id, '', -1, 100);
        } catch (err) { console.warn('[Faded] кнопка гри не спрацювала', err); }
        return;
      }
      const card = e.target.closest('[data-app]');
      if (card) {
        try { o.SteamClient.URL.ExecuteSteamURL('steam://nav/games/details/' + card.dataset.app); } catch (err) { /* ignore */ }
      }
    });

    // The Continue card is a link in all but its tag (the Play button inside it is a control of
    // its own): Enter or Space on the card opens the game's page, as a click on it does.
    block.addEventListener('keydown', e => {
      if (e.target.classList.contains('gd-continue') && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.target.click();
      }
    });

    // a rebuild must not take the keyboard's place away: what had the focus has it again
    const focused = existing && existing.contains(document.activeElement) ? document.activeElement : null;
    const again = !focused ? '' : focused.classList.contains('gd-play') ? '.gd-play'
      : !focused.dataset.app ? '' : focused.parentElement.classList.contains('gd-fortnight-bar')
        ? `.gd-fortnight-bar button[data-app="${focused.dataset.app}"]` : `.${focused.classList[0]}[data-app="${focused.dataset.app}"]`;
    if (existing) existing.replaceWith(block);
    else anchor.insertBefore(block, anchor.firstElementChild);
    if (peeking && shelf.length) wirePeek(o, block, shelf);
    const same = again && block.querySelector(again);
    if (same) same.focus({ preventScroll: true });
    state.home++;
  };

  /* ═════════════ the divider beside a game list on the right ═════════════ */

  // Steam sizes the list from the list's own left edge to the pointer. That holds while the
  // list is on the left; on the right (the theme's default) the edge under the pointer is the
  // one that moves, so the list snapped to its narrowest and would not come back (#13).
  // While that divider is held, Steam is handed a pointer position that yields the width the
  // real pointer asks for. The width stays Steam's own setting, kept across restarts.
  let held = null;
  const steered = new WeakSet();
  const steer = e => {
    if (!held || steered.has(e)) return;
    const list = held.layout.querySelector(':scope > .LeftListSizableContainer');
    if (!list || (e.type === 'mousemove' && !e.buttons)) { held = null; return; }
    e.stopImmediatePropagation();
    const width = held.layout.getBoundingClientRect().right - (e.clientX - held.grab);
    const told = new MouseEvent(e.type, { bubbles: true, cancelable: true, view: window,
      clientX: list.getBoundingClientRect().left + width, clientY: e.clientY,
      screenX: e.screenX, screenY: e.screenY, button: e.button, buttons: e.buttons });
    steered.add(told);
    e.target.dispatchEvent(told);
    if (e.type === 'mouseup') held = null;
  };
  addEventListener('mousedown', e => {
    const divider = e.button === 0 && e.target.closest ? e.target.closest('.LibraryWindowDivider') : null;
    const layout = divider && divider.parentElement;
    const list = layout && layout.querySelector(':scope > .LeftListSizableContainer');
    if (list && getComputedStyle(layout).flexDirection === 'row-reverse') {
      held = { layout, grab: e.clientX - list.getBoundingClientRect().left };
    }
  }, true);
  addEventListener('mousemove', steer, true);
  addEventListener('mouseup', steer, true);

  /* ═════════════ the game list beside the store ═════════════ */

  // Switch «Store: game list» (css/options/storelist-*.css → --gd-store-list): Steam's own game
  // list stays beside the web pages of the main window (store, community) — pinned, coming out
  // when pointed at, or as a rail of the last games' covers that opens into it (#17). Steam
  // hides the library under .LocalContentContainer with an inline display: none and keeps it
  // mounted once it has been shown; css/steam.css brings the list back as a layer, and the page,
  // a separate view that takes its bounds from .BrowserWrapper, narrows beside it.
  // Marks on <html>: gd-sl-<mode>, gd-on-web while a web page is shown, gd-sl-open while the
  // list is out (On hover, Rail). --gd-list-w is the list's width, which stays Steam's setting.
  const SL_MODES = ['pinned', 'hover', 'rail'];
  let slMode = '', slPrimed = false, slTimer = 0, slWatched = null, slWatchedWeb = null, slLcMo = null, slWebMo = null;
  const slRailKept = () => { try { return localStorage.getItem('gd-sl-rail-open') === '1'; } catch (e) { return false; } };
  const slSetOpen = (open, delay) => {
    clearTimeout(slTimer);
    slTimer = setTimeout(() => {
      root.classList.toggle('gd-sl-open', open);
      if (slMode === 'rail') { try { localStorage.setItem('gd-sl-rail-open', open ? '1' : '0'); } catch (e) { /* not kept */ } }
    }, delay || 0);
  };
  // On hover: out after a moment over the list, back in when the pointer leaves for the page.
  // A menu keeps the list out while it is out, but no menu brings it out: the main window has
  // menus of its own away from the list, as on Millennium's settings page (#19). The page is not
  // part of this document, so leaving for it shows as a pointerout with nowhere to go.
  const slInside = el => !!(el && el.closest && (el.closest('.LeftListSizableContainer') ||
    (root.classList.contains('gd-sl-open') && el.closest('.contextMenu, .DropDown'))));
  addEventListener('pointerover', e => {
    if (slMode === 'hover' && root.classList.contains('gd-on-web') && slInside(e.target)) slSetOpen(true, 120);
  }, true);
  addEventListener('pointerout', e => {
    if (slMode === 'hover' && root.classList.contains('gd-on-web') && slInside(e.target) && !slInside(e.relatedTarget)) slSetOpen(false, 200);
  }, true);
  // The list is only there once the library has been shown in this session. When Steam starts
  // on a web page, the library is visited for a moment and the page comes straight back. Steam
  // unloads the page for that visit (its place in the page's history goes to a blank stand-in)
  // and loads it again on the way back, as it does whenever you switch Library → Store; going
  // back before the stand-in is in left the page blank, so the return waits for it.
  const slPrime = () => {
    if (slPrimed) return;
    let o = null, h = null;
    try { o = shared(); h = o.SteamUIStore.WindowStore.MainWindowInstance.m_history; } catch (e) { return; }
    // only once the window is really on a web page (at start it is still on /init)
    if (!h || !/^\/browser/.test(h.location.pathname)) return;
    const m = o.MainWindowBrowserManager;
    const url = m && m.m_URL;
    // and once the page itself is in: at start Steam shows a blank one first, and coming back
    // to that would leave the window empty
    if (m && (!url || /^data:/.test(url))) return;
    slPrimed = true;
    const t0 = Date.now();
    h.push('/library/home');
    const back = () => {
      const ready = document.querySelector('.LeftListSizableContainer') && (!m || /^data:/.test(m.m_URL || ''));
      if (!ready && Date.now() - t0 < 6000) { setTimeout(back, 100); return; }
      setTimeout(() => {
        h.goBack();
        setTimeout(() => {
          try {
            // no "forward" to that visit: Steam's arrow would offer it
            const e = h.entries;
            if (Array.isArray(e) && e.length === h.index + 2 && /^\/library\/home/.test(e[e.length - 1].pathname)) { e.splice(h.index + 1); h.length = e.length; }
            // and if the page did not come back, it is opened again
            if (m && url && /^data:/.test(m.m_URL || '')) m.ShowURL(url);
          } catch (err) { /* the page is a click away */ }
        }, 1500);
      }, 300);
    };
    setTimeout(back, 100);
  };
  const slRail = o => {
    const frame = document.querySelector('.ContentFrame');
    if (!frame) return;
    let rail = document.getElementById('gd-rail');
    if (!rail) {
      rail = document.createElement('div');
      rail.id = 'gd-rail';
      rail.innerHTML = '<button class="gd-rail-open"><svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M14.5 6l-6 6 6 6"/></svg></button><div class="gd-rail-caps"></div>';
      const close = document.createElement('button');
      close.id = 'gd-rail-close';
      close.innerHTML = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M9.5 6l6 6-6 6"/></svg>';
      rail.addEventListener('click', e => {
        if (e.target.closest('.gd-rail-open')) { slSetOpen(true); return; }
        const cap = e.target.closest('.gd-rail-cap');
        if (cap) { try { shared().SteamUIStore.Navigate('/library/app/' + cap.dataset.app); } catch (err) { /* stays */ } }
      });
      close.addEventListener('click', () => slSetOpen(false));
      rail.close = close;
    }
    for (const [button, say] of [[rail.querySelector('.gd-rail-open'), W().slOpen], [rail.close, W().slClose]]) {
      if (button.title !== say) { button.title = say; button.setAttribute('aria-label', say); }
    }
    if (rail.parentElement !== frame) frame.appendChild(rail);
    if (rail.close.parentElement !== frame) frame.appendChild(rail.close);
    const hidden = hiddenIn(o);
    const games = o.appStore.allApps.filter(a => playable(a) && a.rt_last_time_played && a.visible_in_game_list !== false && !hidden(a.appid))
      .sort((a, b) => b.rt_last_time_played - a.rt_last_time_played).slice(0, 14);
    const sig = games.map(a => `${a.appid}:${a.rt_custom_image_mtime || 0}`).join('|');
    // kept on the rail itself: Steam may throw it out with the frame's content, and a new one is empty
    if (sig === rail.dataset.sig) return;
    rail.dataset.sig = sig;
    const caps = rail.querySelector('.gd-rail-caps');
    caps.innerHTML = games.map(a => `<button class="gd-rail-cap" data-app="${a.appid}" title="${esc(a.display_name)}" aria-label="${esc(a.display_name)}"><img alt=""></button>`).join('');
    caps.querySelectorAll('.gd-rail-cap').forEach((cap, i) => {
      const img = cap.querySelector('img');
      chain(img, artFor(o, games[i]).portrait, () => {
        const tile = document.createElement('span');
        tile.textContent = games[i].display_name;
        img.replaceWith(tile);
      });
    });
  };
  const storeList = () => {
    const want = readCssOpts().storeList;
    const mode = SL_MODES.includes(want) ? want : '';
    if (mode !== slMode) {
      for (const m of SL_MODES) root.classList.toggle('gd-sl-' + m, m === mode);
      slMode = mode;
      root.classList.toggle('gd-sl-open', mode === 'rail' && slRailKept());
    }
    const lc = document.querySelector('.LocalContentContainer');
    const web = document.querySelector('.BrowserWrapper');
    // a web page in the main window: Steam hides the library and shows the web view; watch both
    // come and go. Pages of the client's own with the library hidden, such as Millennium's
    // settings, hide the web view too: they are not drawn to make room, so the list stays off
    // them (#19).
    if (lc && lc !== slWatched) {
      slWatched = lc;
      if (!slLcMo) slLcMo = new MutationObserver(() => soon());
      else slLcMo.disconnect();
      slLcMo.observe(lc, { attributes: true, attributeFilter: ['style'] });
    }
    if (web && web !== slWatchedWeb) {
      slWatchedWeb = web;
      if (!slWebMo) slWebMo = new MutationObserver(() => soon());
      else slWebMo.disconnect();
      slWebMo.observe(web, { attributes: true, attributeFilter: ['style'] });
    }
    const onWeb = onWebPage();
    root.classList.toggle('faded-on-web', onWeb);
    root.classList.toggle('gd-on-web', !!mode && onWeb);
    if (!mode || !onWeb) return;
    const list = document.querySelector('.LeftListSizableContainer');
    if (!list) slPrime();   // at start, whatever the mode: opening the rail later then reloads nothing
    if (list) {
      const w = Math.round(list.getBoundingClientRect().width);
      if (w > 0) root.style.setProperty('--gd-list-w', w + 'px');
    }
    const o = shared();
    if (mode === 'rail' && o) slRail(o);
  };

  /* ═════════════ a fix for Millennium's reclass ═════════════ */

  // Reclass gives Steam's hashed classes the readable names this theme is written against, and
  // it does so to every name in Steam's CSS-module maps: an entry reads "hash Readable". Steam
  // compares one of those entries to the name of an animation that has just ended. That is how
  // the "Copied!" tip after a click on a page's address is taken down, and since the comparison
  // can no longer succeed, the tip stayed on screen for good (#22). That entry gets its hash
  // alone back; nothing in the theme styles it by the readable name. One look, in the main
  // window: the map lives in the shared context every window draws from.
  let reclassDone = false;
  const fixReclassAnimation = () => {
    if (!isMain || reclassDone) return;
    reclassDone = true;
    try {
      let map = null;
      for (const host of [window, window.opener]) {
        const api = host && host.MILLENNIUM_API;
        if (api && typeof api.findModule === 'function') {
          map = api.findModule(m => m && typeof m.FloatingConfirmationAnimation === 'string');
          if (map) break;
        }
      }
      const name = map && map.FloatingConfirmationAnimation;
      if (typeof name === 'string' && name.includes(' ')) map.FloatingConfirmationAnimation = name.split(' ')[0];
    } catch (e) {}
  };
  if (isMain) {
    setTimeout(() => {
      if (window.requestIdleCallback) requestIdleCallback(fixReclassAnimation);
      else setTimeout(fixReclassAnimation, 500);
    }, 10000);
  }

  /* ═════════════ the Recent Games shelf: its big card like the home's Continue ═════════════ */

  // Steam shows the last game on its header capsule, logo baked in low down, right where the
  // time played goes. The card gets the hero and the logo the home's Continue card uses, laid
  // over Steam's picture inside its own frame; Steam's picture stays under them until the hero
  // has decoded, and stays alone for a game with no hero. css/steam.css draws the rest.
  const appOfCard = card => {
    const key = Object.keys(card).find(k => k.startsWith('__reactFiber'));
    for (let f = key && card[key], i = 0; f && i < 10; f = f.return, i++) {
      const p = f.memoizedProps;
      if (p && p.app && typeof p.app.appid === 'number') return p.app;
    }
    return null;
  };
  const dressFeatured = () => {
    if (!isMain) return;
    const o = shared();
    const card = o && document.querySelector('.RecentGames .FeaturedCapsule');
    const frame = card && card.querySelector('.LandscapeImage');
    if (!frame) return;
    const app = appOfCard(card);
    if (!app) return;
    let art = frame.querySelector(':scope > .gd-feat');
    if (art && art.dataset.app === String(app.appid)) return;
    if (art) art.remove();
    card.removeAttribute('data-gd-feat');
    art = document.createElement('div');
    art.className = 'gd-feat';
    art.dataset.app = String(app.appid);
    art.innerHTML = '<img class="gd-feat-art" alt=""><img class="gd-feat-logo" alt="">';
    frame.append(art);
    const hero = art.querySelector('.gd-feat-art');
    const logo = art.querySelector('.gd-feat-logo');
    // only a hero with a logo replaces Steam's picture: the hero has no name on it. A game
    // missing either keeps the element, empty, so it is not asked for again every second.
    const both = () => {
      if (hero.complete && hero.naturalWidth && logo.complete && logo.naturalWidth && art.isConnected) card.setAttribute('data-gd-feat', '');
    };
    hero.addEventListener('load', both);
    logo.addEventListener('load', both);
    detailsReady(o, app).promise.then(() => {
      const urls = artFor(o, app);
      chain(hero, urls.hero, () => { art.hidden = true; });
      chain(logo, urls.logo, () => { art.hidden = true; });
    });
  };

  /* ═════════════ the still ═════════════ */

  // Switch «When idle» (css/options/still-*.css set --gd-still, the minutes: 5 without a file, 0
  // is never). Steam left alone on the library becomes the picture of the game in view: its art
  // unblurred, its logo, the time and the date (css/steam.css, #gd-still). The first move of the
  // pointer, a key or a click brings the client back.
  // It stays away from a web page (the pointer over the store never reaches this document, so
  // its stillness says nothing), from a hidden window, and while a video plays or something is
  // downloading: a download left to run is being watched, not abandoned.
  const stillMinutes = () => {
    const v = readCssOpts().still;
    return v === '' ? 5 : parseFloat(v) || 0;
  };
  let lastMove = Date.now(), lastAt = '', stillLayer = null, stillShown = '';
  const wake = e => {
    // Chromium sends a pointer move of its own when the page changes under a pointer at rest
    if (e && e.type === 'pointermove') {
      const at = e.screenX + ',' + e.screenY;
      if (at === lastAt) return;
      lastAt = at;
    }
    lastMove = Date.now();
    if (root.classList.contains('gd-still')) root.classList.remove('gd-still');
  };
  for (const type of ['pointermove', 'pointerdown', 'wheel']) addEventListener(type, wake, { capture: true, passive: true });
  addEventListener('focus', wake);
  // The key that wakes the client stops here, or it would also act on whatever has the focus under
  // the still (Enter on Play). The click is taken by the layer itself, which lies over everything.
  addEventListener('keydown', e => {
    const still = root.classList.contains('gd-still');
    wake(e);
    if (still) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, { capture: true });
  // Steam's own record of what it is downloading, one entry for this machine and one for each it
  // is linked to
  const downloading = () => {
    try {
      for (const d of shared().downloadsStore.m_DownloadOverview.values()) {
        if (d && d.update_appid && d.update_state !== 'None' && d.update_state !== 'Paused') return true;
      }
    } catch (e) { /* no such record in this client: downloads do not hold the still back */ }
    return false;
  };

  const stillFits = () => !!state.src && document.visibilityState === 'visible' && !onWebPage() && !downloading() &&
    ![...document.querySelectorAll('video')].some(v => !v.paused && !v.ended);
  const stillDress = () => {
    if (!stillLayer) {
      stillLayer = document.createElement('div');
      stillLayer.id = 'gd-still';
      stillLayer.setAttribute('aria-hidden', 'true');
      stillLayer.innerHTML = '<div class="gd-still-stage"><div class="gd-still-fill"></div><div class="gd-still-art"></div></div>' +
        '<div class="gd-still-words">' +
        '<img class="gd-still-logo" alt="" hidden><div class="gd-still-name" hidden></div>' +
        '<div class="gd-still-clock gd-num"></div><div class="gd-still-date"></div></div>';
    }
    if (!stillLayer.isConnected) document.body.appendChild(stillLayer);
    const key = state.src + '|' + (state.app || '');
    if (key !== stillShown) {
      stillShown = key;
      for (const e of stillLayer.querySelectorAll('.gd-still-fill, .gd-still-art')) e.style.backgroundImage = `url("${state.src}")`;
      const logo = stillLayer.querySelector('.gd-still-logo'), name = stillLayer.querySelector('.gd-still-name');
      logo.hidden = true;
      name.hidden = true;
      name.textContent = '';
      const o = shared();
      let app = null;
      try { app = o && state.app ? o.appStore.GetAppOverviewByAppID(Number(state.app)) : null; } catch (e) { /* the art alone */ }
      if (app) {
        // the logo; a game without one is named in words
        name.textContent = app.display_name || '';
        logo.onload = () => { if (stillShown === key) { logo.hidden = false; name.hidden = true; } };
        chain(logo, artFor(o, app).logo, () => { if (stillShown === key) name.hidden = !name.textContent; });
      }
    }
    // the hour and the minute large, AM or PM (where the language has them) small beside them
    const now = new Date();
    const parts = new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).formatToParts(now);
    const period = (parts.find(p => p.type === 'dayPeriod') || {}).value || '';
    const time = parts.filter(p => p.type !== 'dayPeriod').map(p => p.value).join('').trim();
    if (stillLayer.gdTime !== time + period) {
      stillLayer.gdTime = time + period;
      stillLayer.querySelector('.gd-still-clock').innerHTML = esc(time) + (period ? `<small>${esc(period)}</small>` : '');
      stillLayer.querySelector('.gd-still-date').textContent =
        new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    }
  };
  // Once a second is as often as anything it looks at changes. The tick also runs on every burst
  // of changes in the page, each frame while a list scrolls, and this asked Steam about its
  // downloads and looked for a playing video on each of those.
  let stillAt = 0;
  const stillCheck = () => {
    const at = Date.now();
    if (at - stillAt < 900) return;
    stillAt = at;
    root.classList.toggle('faded-dl-active', Boolean(document.querySelector('.BottomBar .DownloadStatus .DetailedDownloadProgress')));
    const on = root.classList.contains('gd-still');
    const minutes = stillMinutes();
    if (!minutes || !stillFits()) { if (on) root.classList.remove('gd-still'); return; }
    if (on) { stillDress(); return; }
    if (Date.now() - lastMove < minutes * 60000) return;
    stillDress();
    root.classList.add('gd-still');
  };

  const ADD_GAME_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5z"/></svg>';
  const DOWNLOADS_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 4h2v8.17l2.59-2.58L17 11l-5 5-5-5 1.41-1.41L11 12.17V4zm-6 11h2v3h10v-3h2v3a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-3z"/></svg>';
  const FRIENDS_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.31 0-6 2.24-6 5v1h12v-1c0-2.76-2.69-5-6-5zm7.5-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 2c-.73 0-1.41.14-2.02.39 1.24 1.07 2.02 2.61 2.02 4.36v1.25H21v-1c0-2.21-2.01-4-4.5-4z"/></svg>';

  const TOP_QUICK_SPECS = [
    {
      cls: 'AddGameHeaderButton',
      wrapCls: 'gd-addgame-top-wrap',
      fallbackSvg: ADD_GAME_SVG,
      cloneFrom: null,
      labels: { tr: 'Oyun Ekle', en: 'Add a Game', fr: 'Ajouter un jeu', uk: 'Додати гру' },
      action(btn, origEvent) {
        const bottomBtn = document.querySelector('.BottomBar .AddGameButton');
        if (bottomBtn) {
          const r = btn.getBoundingClientRect();
          const propsKey = Object.keys(bottomBtn).find(k => k.startsWith('__reactProps'));
          const reactClick = propsKey && bottomBtn[propsKey] && typeof bottomBtn[propsKey].onClick === 'function'
            ? bottomBtn[propsKey].onClick
            : null;
          if (reactClick) {
            try {
              reactClick({
                type: 'click',
                target: btn,
                currentTarget: btn,
                nativeEvent: origEvent || null,
                clientX: (origEvent && origEvent.clientX) || Math.round(r.left + r.width / 2),
                clientY: (origEvent && origEvent.clientY) || Math.round(r.bottom),
                pageX: (origEvent && origEvent.pageX) || Math.round(r.left + r.width / 2),
                pageY: (origEvent && origEvent.pageY) || Math.round(r.bottom),
                screenX: (origEvent && origEvent.screenX) || Math.round(window.screenX + r.left + r.width / 2),
                screenY: (origEvent && origEvent.screenY) || Math.round(window.screenY + r.bottom),
                button: 0,
                buttons: 1,
                view: window,
                bubbles: true,
                cancelable: true,
                preventDefault() {},
                stopPropagation() {},
              });
              return;
            } catch (err) { /* fall through to native click */ }
          }
          bottomBtn.click();
          return;
        }
        try { (shared() || window).SteamClient.URL.ExecuteSteamURL('steam://open/addnonsteamgame'); } catch (err) { /* ignore */ }
      },
    },
    {
      cls: 'DownloadsHeaderButton',
      wrapCls: 'gd-downloads-top-wrap',
      fallbackSvg: DOWNLOADS_SVG,
      cloneFrom: '.BottomBar .DownloadStatus .Icon svg',
      labels: { tr: 'İndirmeler', en: 'Downloads', fr: 'Téléchargements', uk: 'Завантаження' },
      action() {
        const dlTarget = document.querySelector('.BottomBar .DownloadStatus .DownloadStatusContent')
          || document.querySelector('.BottomBar .DownloadStatus');
        if (dlTarget) { dlTarget.click(); return; }
        try { (shared() || window).SteamClient.URL.ExecuteSteamURL('steam://nav/downloads'); } catch (err) { /* ignore */ }
      },
    },
    {
      cls: 'FriendsHeaderButton',
      wrapCls: 'gd-friends-top-wrap',
      fallbackSvg: FRIENDS_SVG,
      cloneFrom: '.BottomBar .FriendsButton .Icon svg',
      labels: { tr: 'Arkadaşlar', en: 'Friends', fr: 'Amis', uk: 'Друзі' },
      action() {
        const bottomBtn = document.querySelector('.BottomBar .FriendsButton');
        if (bottomBtn) { bottomBtn.click(); return; }
        try { (shared() || window).SteamClient.URL.ExecuteSteamURL('steam://open/friends'); } catch (err) { /* ignore */ }
      },
    },
  ];

  let quickBtnLayoutKey = '';
  const readHeaderModeKey = () => root.classList.contains('faded-menu-classic')
    ? 'classic'
    : (getComputedStyle(root).getPropertyValue('--faded-header-mode').trim() === 'compact' ? 'compact' : 'normal');
  addEventListener('resize', () => { quickBtnLayoutKey = ''; }, { passive: true });
  addEventListener('faded-visual-setting', () => { quickBtnLayoutKey = ''; });
  let quickDprMq = null;
  const watchQuickDpr = () => {
    if (typeof matchMedia !== 'function') return;
    try {
      if (quickDprMq) quickDprMq.removeEventListener('change', onQuickDpr);
      quickDprMq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      quickDprMq.addEventListener('change', onQuickDpr, { once: true });
    } catch (e) {}
  };
  const onQuickDpr = () => {
    quickBtnLayoutKey = '';
    watchQuickDpr();
    ensureTopQuickButtons();
  };
  watchQuickDpr();
  const ensureTopQuickButtons = () => {
    if (!isMain) return;
    const controls = document.querySelector('.TitleBarControls');
    if (!controls) return;
    const loc = locale();
    const dpr = Math.round((window.devicePixelRatio || 1) * 100);
    const hdrMode = readHeaderModeKey();
    const fastKey = `${controls.childElementCount}|${innerWidth}|${dpr}|${hdrMode}|${loc}`;
    if (quickBtnLayoutKey === fastKey && controls.querySelector('.' + TOP_QUICK_SPECS[0].cls)
        && controls.querySelector('.' + TOP_QUICK_SPECS[1].cls)
        && controls.querySelector('.' + TOP_QUICK_SPECS[2].cls)) {
      return;
    }
    for (const stale of controls.querySelectorAll('.gd-news-top-wrap')) {
      if (stale.classList.contains('gd-addgame-top-wrap')
          || stale.classList.contains('gd-downloads-top-wrap')
          || stale.classList.contains('gd-friends-top-wrap')) {
        stale.classList.remove('gd-news-top-wrap');
      }
    }
    const newsBtn = [...controls.querySelectorAll('.AnnouncementsButton')].find(el => {
      if (el.classList.contains('AddGameHeaderButton')
          || el.classList.contains('DownloadsHeaderButton')
          || el.classList.contains('FriendsHeaderButton')) return false;
      let w = el;
      while (w.parentElement && w.parentElement !== controls) w = w.parentElement;
      return !w.classList.contains('gd-addgame-top-wrap')
        && !w.classList.contains('gd-downloads-top-wrap')
        && !w.classList.contains('gd-friends-top-wrap');
    });
    if (newsBtn) {
      let newsWrap = newsBtn;
      while (newsWrap.parentElement && newsWrap.parentElement !== controls) newsWrap = newsWrap.parentElement;
      if (newsWrap.parentElement === controls && !newsWrap.classList.contains('gd-news-top-wrap')) {
        newsWrap.classList.add('gd-news-top-wrap');
      }
    }
    const notifBtn = controls.querySelector('.NotificationsButton');
    const anchorBtn = newsBtn || notifBtn;
    if (!anchorBtn) return;
    let anchorWrap = anchorBtn;
    while (anchorWrap.parentElement && anchorWrap.parentElement !== controls) anchorWrap = anchorWrap.parentElement;
    if (anchorWrap.parentElement !== controls) return;

    const newsRect = newsBtn ? newsBtn.getBoundingClientRect() : null;
    const notifRect = notifBtn ? notifBtn.getBoundingClientRect() : null;
    const refBtn = (newsRect && newsRect.width > 0 ? newsBtn : null)
      || (notifRect && notifRect.width > 0 ? notifBtn : anchorBtn);
    const refSvg = refBtn.querySelector('svg');
    const refRect = refBtn.getBoundingClientRect();

    const mounted = [];
    for (const spec of TOP_QUICK_SPECS) {
      let wrap = controls.querySelector('.' + spec.wrapCls);
      let btn = controls.querySelector('.' + spec.cls);
      if (!btn) {
        btn = document.createElement('div');
        const copied = String(refBtn.className || '')
          .split(/\s+/)
          .filter(c => c && !/^(AnnouncementsButton|NotificationsButton|Active|Button|AddGameHeaderButton|DownloadsHeaderButton|FriendsHeaderButton)$/.test(c));
        btn.className = [...copied, 'Button', spec.cls, 'Active'].join(' ');
        btn.setAttribute('role', 'button');
        btn.tabIndex = 0;

        const bottomSvg = spec.cloneFrom ? document.querySelector(spec.cloneFrom) : null;
        if (bottomSvg) {
          btn.appendChild(bottomSvg.cloneNode(true));
        } else {
          btn.innerHTML = spec.fallbackSvg;
        }
        const iconSvg = btn.querySelector('svg');
        if (iconSvg) {
          iconSvg.className.baseVal = refSvg ? (refSvg.getAttribute('class') || 'SVGIcon_Button Icon') : 'SVGIcon_Button Icon';
          iconSvg.setAttribute('aria-hidden', 'true');
        }

        const runAction = e => {
          e.preventDefault();
          e.stopPropagation();
          spec.action(btn, e);
        };
        btn.addEventListener('click', runAction);
        btn.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') runAction(e);
        });

        if (anchorWrap !== anchorBtn) {
          wrap = document.createElement(anchorWrap.tagName);
          wrap.className = anchorWrap.className + ' ' + spec.wrapCls;
          wrap.appendChild(btn);
        } else {
          wrap = btn;
          wrap.classList.add(spec.wrapCls);
        }
      } else if (!wrap) {
        wrap = btn;
        wrap.classList.add(spec.wrapCls);
      }

      const label = spec.labels[loc] || spec.labels.tr;
      if (btn.title !== label) {
        btn.title = label;
        btn.setAttribute('aria-label', label);
      }
      if (hdrMode === 'classic' && refRect.width > 0 && refRect.height > 0) {
        const w = Math.round(refRect.width) + 'px';
        const h = Math.round(refRect.height) + 'px';
        if (btn.style.width !== w) btn.style.width = w;
        if (btn.style.height !== h) btn.style.height = h;
      } else {
        if (btn.style.width) btn.style.width = '';
        if (btn.style.height) btn.style.height = '';
      }
      mounted.push({ wrap, btn });
    }

    // Keep exact DOM order: AddGame, Downloads, Friends, then anchorWrap (Steam News / Notifications)
    for (let i = 0; i < mounted.length; i++) {
      const { wrap } = mounted[i];
      const nextTarget = i + 1 < mounted.length ? mounted[i + 1].wrap : anchorWrap;
      if (wrap.parentElement !== controls || wrap.nextElementSibling !== nextTarget) {
        controls.insertBefore(wrap, anchorWrap);
      }
    }

    // Match the exact pixel gap between Steam News and Notifications across all visible quick buttons
    const refGap = (newsRect && notifRect && newsRect.width > 0 && notifRect.width > 0)
      ? Math.max(0, Math.round(notifRect.left - newsRect.right))
      : null;

    if (refGap !== null) {
      // Read phase: batch all getBoundingClientRect() calls BEFORE any style writes (zero layout thrashing)
      const visible = [];
      for (let i = 0; i < mounted.length; i++) {
        const rect = mounted[i].btn.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          visible.push({
            wrap: mounted[i].wrap,
            rect,
            curMargin: parseFloat(mounted[i].wrap.style.marginRight) || 0,
          });
        }
      }
      const anchorVisRect = (newsRect && newsRect.width > 0)
        ? newsRect
        : (notifRect && notifRect.width > 0 ? notifRect : null);
      const writes = [];
      let shiftAcc = 0;
      for (let i = visible.length - 1; i >= 0; i--) {
        const { wrap, rect, curMargin } = visible[i];
        const nextLeft = i + 1 < visible.length
          ? (visible[i + 1].rect.left - shiftAcc)
          : (anchorVisRect && anchorVisRect.width > 0 ? anchorVisRect.left : null);
        if (nextLeft === null) continue;
        const curGap = Math.round(nextLeft - (rect.right - shiftAcc));
        const naturalGap = curGap - curMargin;
        const wantMargin = refGap - naturalGap;
        const delta = wantMargin - curMargin;
        shiftAcc += delta;
        if (Math.abs(delta) > 0.5) {
          writes.push({ wrap, val: wantMargin === 0 ? '' : `${wantMargin}px` });
        }
      }
      // Write phase
      for (let i = 0; i < writes.length; i++) {
        writes[i].wrap.style.marginRight = writes[i].val;
      }
    } else {
      for (const { wrap } of mounted) {
        if (wrap.style.marginRight) wrap.style.marginRight = '';
      }
    }
    quickBtnLayoutKey = `${controls.childElementCount}|${innerWidth}|${dpr}|${hdrMode}|${loc}`;
  };

  let cachedTg = null, cachedLl = null, cachedTb = null, lastTopBarH = 0, topBarRo = null;
  const ensureTopBarObserver = () => {
    if (!isMain || typeof ResizeObserver !== 'function') return;
    if (!cachedTb || !cachedTb.isConnected) {
      const el = document.querySelector('.OuterFrame > .TopBar');
      if (!el) return;
      if (topBarRo && cachedTb) { try { topBarRo.unobserve(cachedTb); } catch (e) {} }
      cachedTb = el;
      if (!topBarRo) {
        topBarRo = new ResizeObserver(entries => {
          for (const entry of entries) {
            const h = Math.round((entry.borderBoxSize?.[0]?.blockSize) || entry.contentRect?.height || 0);
            if (h > 20 && h !== lastTopBarH) {
              lastTopBarH = h;
              root.style.setProperty('--faded-topbar-h', h + 'px');
              postTopbarMetricsToBrowser(h);
            }
          }
        });
      }
      topBarRo.observe(cachedTb);
    }
  };
  let lastMaxInsetTop = -1, lastMaxInsetX = -1;
  const syncMaximizedInset = () => {
    if (!isMain) return;
    const isMaxDom = Boolean(document.querySelector('.Maximized'));
    const avW = Number(window.screen?.availWidth) || 0;
    const avH = Number(window.screen?.availHeight) || 0;
    const avTop = Number.isFinite(window.screen?.availTop) ? window.screen.availTop : 0;
    const iw = Math.round(window.innerWidth || 0);
    const ih = Math.round(window.innerHeight || 0);
    const sy = Math.round(window.screenY || 0);
    let topInset = 0, xInset = 0;
    if (avH > 0 && ih > avH + 2 && ih <= avH + 32) {
      topInset = Math.min(12, Math.max(0, Math.round((ih - avH) / 2)));
    } else if (isMaxDom && sy < avTop && (avTop - sy) <= 16 && ih >= avH) {
      topInset = Math.min(12, Math.max(0, Math.round(avTop - sy)));
    }
    if (avW > 0 && iw > avW + 2 && iw <= avW + 32) {
      xInset = Math.min(12, Math.max(0, Math.round((iw - avW) / 2)));
    }
    if (topInset !== lastMaxInsetTop) {
      lastMaxInsetTop = topInset;
      if (topInset > 0) root.style.setProperty('--faded-max-inset-top', topInset + 'px');
      else root.style.removeProperty('--faded-max-inset-top');
    }
    if (xInset !== lastMaxInsetX) {
      lastMaxInsetX = xInset;
      if (xInset > 0) root.style.setProperty('--faded-max-inset-x', xInset + 'px');
      else root.style.removeProperty('--faded-max-inset-x');
    }
  };
  const currentMainPath = () => {
    try {
      return String(
        shared()?.SteamUIStore?.WindowStore?.MainWindowInstance?.m_history?.location?.pathname ||
        window.SteamUIStore?.WindowStore?.MainWindowInstance?.m_history?.location?.pathname || ''
      );
    } catch (e) { return ''; }
  };
  const syncLayoutFlags = () => {
    if (!cachedTg || !cachedTg.isConnected) cachedTg = document.querySelector('.MainPanel > .AppDetailsTransitionGroup');
    if (!cachedLl || !cachedLl.isConnected) cachedLl = document.querySelector('.LeftListSizableContainer');
    const onWeb = onWebPage();
    const path = currentMainPath();
    const isAppRoute = /^\/library\/app\/\d+/i.test(path);
    const isHomeRoute = /^\/library(?:\/home)?\/?$/i.test(path);
    const isDlRoute = /^\/library\/downloads(?:\/|$)/i.test(path);
    const isHome = !onWeb && !isAppRoute && (
      isHomeRoute ||
      Boolean(cachedTg && (cachedTg.querySelector('.LibraryHome') || cachedTg.querySelector('.gd-home')))
    );
    const isDl = !onWeb && (isDlRoute || Boolean(cachedTg && cachedTg.querySelector('.DownloadsPage')));
    root.classList.toggle('faded-on-web', onWeb);
    root.classList.toggle('faded-view-home', isHome);
    root.classList.toggle('faded-view-downloads', isDl);
    syncMaximizedInset();
    ensureTopBarObserver();
    if (onWeb) {
      root.classList.toggle('faded-web-neutral', !webScreenPick && !restAccent());
    } else {
      root.classList.remove('faded-web-neutral');
      clearTopbarMedia();
    }
    if (cachedLl) cachedLl.classList.toggle('faded-adv-open', Boolean(cachedLl.querySelector('.AdvancedSearchPaneContainer.Visible')));
  };
  const tick = (navOnly = false) => {
    mountLayer();
    syncLayoutFlags();
    if (!navOnly) {
      try { ensureTopQuickButtons(); } catch (e) { /* top quick buttons stay optional */ }
    }
    if (signIn()) return;
    const onWebNow = onWebPage();
    const activeWebRoute = onWebNow ? webRoute() : '';
    const activeWebHost = onWebNow ? activeBrowserHost() : '';
    const activeWebKey = onWebNow ? (activeWebHost + activeWebRoute) : '';
    if (!onWebNow || isFlatColorModeNow()) {
      pendingTopbarMedia = null;
      clearTopbarMedia();
    }
    if (activeWebKey !== observedWebRoute) {
      observedWebRoute = activeWebKey;
      if (!activeWebRoute || !webScreenPick || normRoute(webScreenPick.route) !== activeWebRoute || (webScreenPick.host && webScreenPick.host !== activeWebHost)) {
        webScreenPick = null;
      }
      if (onWebNow) {
        if (pendingTopbarMedia && normRoute(pendingTopbarMedia.route) === activeWebRoute && (!pendingTopbarMedia.host || pendingTopbarMedia.host === activeWebHost) && Date.now() - pendingTopbarMedia.at < 2500) {
          const pm = pendingTopbarMedia.media;
          pendingTopbarMedia = null;
          if (pm) syncTopbarMedia(pm);
          else clearTopbarMedia();
        } else if (webScreenPick && webScreenPick.media) syncTopbarMedia(webScreenPick.media);
        else if (routeMediaCache.has(activeWebKey)) syncTopbarMedia(routeMediaCache.get(activeWebKey));
        else clearTopbarMedia();
      } else {
        pendingTopbarMedia = null;
        clearTopbarMedia();
      }
      // Force the accent to be resolved again for the page now in view.
      state.art = null;
      localScreenPick = null;
      localScreenKey = '';
    } else if (onWebNow && pendingTopbarMedia && normRoute(pendingTopbarMedia.route) === activeWebRoute && (!pendingTopbarMedia.host || pendingTopbarMedia.host === activeWebHost) && Date.now() - pendingTopbarMedia.at < 2500) {
      const pm = pendingTopbarMedia.media;
      pendingTopbarMedia = null;
      if (pm) syncTopbarMedia(pm);
      else clearTopbarMedia();
    } else if (onWebNow && !topbarMediaEl.childElementCount) {
      if (webScreenPick && webScreenPick.media) syncTopbarMedia(webScreenPick.media);
      else if (routeMediaCache.has(activeWebKey)) syncTopbarMedia(routeMediaCache.get(activeWebKey));
    }
    try { storeList(); } catch (e) { /* the list beside the store is a bonus */ }
    if (fadeStatic()) {
      if (artShown || layer.style.backgroundImage) paint(null, null, null, null);
      else tint(null, null, null);
      state.art = null;
    } else {
      const want = wantedArt();
      if (want !== KEEP) applyArt(want);
      try { scanVisibleScreen(); } catch (e) { /* screen sampling is optional; Steam's page remains usable */ }
    }
    if (navOnly) return;
    if (root.classList.contains('faded-view-home')) {
      try { buildHome(); } catch (e) { /* the home header is a bonus, never break the client over it */ }
      try { dressFeatured(); } catch (e) { /* Steam's own card stays */ }
    }
    syncPlay();
    try { stillCheck(); } catch (e) { /* the client as it is */ }
  };

  // Scroll-aware throttled scheduler: never run layout/DOM work mid-scroll so
  // Library scrolling stays locked at 60/120fps, while clicks still respond fast.
  let queued = 0, soonTimer = 0, lastTickAt = 0, lastScrollAt = 0;
  const markScrolling = () => { lastScrollAt = performance.now(); };
  addEventListener('wheel', markScrolling, { capture: true, passive: true });
  addEventListener('scroll', markScrolling, { capture: true, passive: true });
  const runTick = () => {
    queued = 0;
    soonTimer = 0;
    const sinceScroll = performance.now() - lastScrollAt;
    if (sinceScroll < 90) {
      soonTimer = setTimeout(runTick, 90 - sinceScroll);
      return;
    }
    lastTickAt = performance.now();
    tick();
  };
  const soon = (immediate = false, navOnly = false) => {
    if (immediate) {
      if (soonTimer) { clearTimeout(soonTimer); soonTimer = 0; }
      if (queued) { cancelAnimationFrame(queued); queued = 0; }
      queued = requestAnimationFrame(() => { queued = 0; lastTickAt = performance.now(); tick(navOnly); });
      return;
    }
    if (queued || soonTimer) return;
    const sinceTick = performance.now() - lastTickAt;
    const wait = Math.max(0, 220 - sinceTick);
    if (wait > 0) {
      soonTimer = setTimeout(() => { soonTimer = 0; queued = requestAnimationFrame(runTick); }, wait);
    } else {
      queued = requestAnimationFrame(runTick);
    }
  };
  // One observer, on the main panel once there is one (until then, and in the sign-in window,
  // on the whole body). Should Steam ever build that panel anew, the observer moves to the new
  // one: left on a block no longer in the page it would hear nothing, and the theme would be a
  // second behind everything.
  const observer = new MutationObserver(records => {
    for (let i = 0; i < records.length; i++) {
      const t = records[i].target;
      if (!t || !t.closest || !t.closest('.LeftListSizableContainer')) { soon(); return; }
    }
  });
  let watched = null;
  const watch = () => {
    if (watched && watched.isConnected && watched !== document.body) return;
    const target = document.querySelector('.MainPanel') || document.body;
    if (!target || target === watched) return;
    observer.disconnect();
    observer.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'data-faded-user-gif'] });
    watched = target;
  };

  const bootWatchTimers = [];
  for (const ms of [500, 2000, 5000]) {
    bootWatchTimers.push(setTimeout(() => { if (!document.hidden) { watch(); tick(); } }, ms));
  }
  let warmBootTimer = 0, lastWarmAt = 0;
  // Defer sign-in cache indexing past T+15s so launch & Library entry stay lag-free.
  if (isMain) {
    setTimeout(() => {
      const runSignInIndex = () => {
        if (document.hidden || fadeStatic()) return;
        try { rememberGamesForSignIn(); } catch (e) {}
        rememberHeroesForSignIn().catch(() => {});
      };
      if (window.requestIdleCallback) requestIdleCallback(runSignInIndex, { timeout: 4000 });
      else runSignInIndex();
    }, 16000);
    // Warm the cache with the art of the games most likely to be opened next, one by one,
    // only while the UI is idle (js/faded-cache.js decides when; it stops by itself at 24 MB).
    const warmRecent = () => {
      if (!fadedCache || document.hidden || fadeStatic()) return;
      lastWarmAt = Date.now();
      const o = shared();
      if (!o) return;
      let games = [];
      try {
        games = libraryGames(o).filter(a => a.rt_last_time_played)
          .sort((a, b) => b.rt_last_time_played - a.rt_last_time_played).slice(0, 8);
      } catch (e) { return; }
      for (const app of games) {
        fadedCache.prefetch('hero:' + app.appid, async () => {
          await detailsReady(o, app).promise;
          const src = artFor(o, app).hero.find(u => !isGifUrl(u));
          if (!src) return;
          const abs = new URL(src, location.href).href;
          if (picks.has(abs) && blurredArt.has(abs)) return;
          await loadArtBundle(abs, true).promise;
        });
      }
    };
    warmBootTimer = setTimeout(() => { warmBootTimer = 0; warmRecent(); }, 20000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && lastWarmAt && Date.now() - lastWarmAt >= 10 * 60 * 1000) {
        warmRecent();
      }
    });
  }
  // Wake immediately after React commits an explicit sidebar game click or keyboard selection
  // (bypasses the 240ms throttle & 180ms scroll lockout without colliding with React's mount frame).
  let navWakeTimer = 0;
  const scheduleNavWake = () => {
    if (navWakeTimer) clearTimeout(navWakeTimer);
    navWakeTimer = setTimeout(() => { navWakeTimer = 0; watch(); soon(true, true); }, 45);
  };
  addEventListener('click', e => {
    if (e.target && e.target.closest && e.target.closest('.LeftListSizableContainer')) {
      if (e.target.closest('.AdvancedSearchButton, .AdvancedSearchPane')) {
        requestAnimationFrame(() => { syncLayoutFlags(); setTimeout(syncLayoutFlags, 80); });
      }
      scheduleNavWake();
    } else if (document.querySelector('.LeftListSizableContainer.faded-adv-open')) {
      setTimeout(syncLayoutFlags, 60);
    }
  }, { capture: true, passive: true });
  addEventListener('keydown', e => {
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter') &&
        document.activeElement && document.activeElement.closest && document.activeElement.closest('.LeftListSizableContainer')) {
      scheduleNavWake();
    }
  }, { capture: true, passive: true });
  let sleptWhileHidden = false;
  addEventListener('faded-cache-sleep', () => {
    if (!document.hidden) return;
    sleptWhileHidden = true;
    releaseSamplingCanvas();
    stopCrossfade();
    clearTopbarMedia();
    resetHomeCustomHero(false);
    homeSig = '';
    homeChecked = 0;
    prevLayer.classList.remove('on');
    delete prevLayer.dataset.src;
    prevPlane.cv.width = 1;
    prevPlane.cv.height = 1;
  });
  addEventListener('faded-home-hero-sleep', () => {
    if (!document.hidden) return;
    resetHomeCustomHero(false);
    homeSig = '';
    homeChecked = 0;
  });
  addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (greetingTimer) { clearTimeout(greetingTimer); greetingTimer = 0; }
      releaseSamplingCanvas();
      pauseTopbarMedia(true);
    } else {
      readCssOpts(true);
      syncHomeGreeting(true);
      if (sleptWhileHidden) {
        sleptWhileHidden = false;
        // Re-warm active backdrop from IndexedDB (~3ms) while keeping mainPlane visibly painted
        if (artShown && !artShownGif && !blurredArt.has(artShown)) {
          loadArtBundle(artShown, true).promise.catch(() => {});
        }
      }
      pauseTopbarMedia(false);
      if (onWebPage()) ensureProfilePick();
      soon(true);
    }
  });
  addEventListener('focus', () => {
    if (!document.hidden && onWebPage()) ensureProfilePick();
  }, { passive: true });
  if (isMain) {
    // One-time idle prune of obsolete legacy versioned localStorage keys (~49 KB reclaimed)
    setTimeout(() => {
      const prune = () => {
        try {
          for (const k of [
            'gd-app-accents', 'gd-app-accents-v1', 'gd-app-accents-v2', 'gd-app-accents-v3',
            'gd-app-accents-v4', 'gd-app-accents-v5', 'gd-app-accents-v6', 'gd-app-accents-v7',
            'gd-app-accents-v8', 'gd-last-accent', 'gd-last-accent-v1', 'gd-last-accent-v2',
            'gd-last-accent-v3', 'gd-last-accent-v4', 'gd-last-accent-v5', 'gd-last-accent-v6',
            'gd-last-accent-v7', 'gd-last-accent-v8', 'gd-profile-accent-v1', 'gd-profile-accent-v2',
            'gd-profile-accent-v3', 'gd-profile-accent-v4'
          ]) {
            if (localStorage.getItem(k) !== null) localStorage.removeItem(k);
          }
        } catch (e) {}
      };
      if (window.requestIdleCallback) requestIdleCallback(prune, { timeout: 5000 });
      else prune();
    }, 5000);
  }
  addEventListener('faded-hero-gif-change', () => {
    resetHomeCustomHero(false);
    homeSig = '';
    homeChecked = 0;
    state.art = null;
    soon(true);
  });
  addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('.FriendsButton, .FriendsHeaderButton')) { try { const o = shared(); if (o) o.__fadedFriendsManualOpen = Date.now(); } catch (err) {} } }, { capture: true, passive: true });
  if (document.body) { syncHomeGreeting(true); tick(); watch(); }
  else addEventListener('DOMContentLoaded', () => { syncHomeGreeting(true); tick(); watch(); });

  if (isMain) {
    // Instant color & backdrop sync on top tab clicks (Store / Library / Community / Profile)
    addEventListener('click', e => {
      if (e.target && e.target.closest && e.target.closest('.SuperNavMenu')) {
        hookBrowser();
        setTimeout(() => soon(true, true), 16);
        setTimeout(() => soon(true, false), 110);
      }
    }, { capture: true, passive: true });
  }
  const onMaxInsetVis = () => { if (!document.hidden && isMain) syncMaximizedInset(); };
  if (isMain) {
    addEventListener('resize', syncMaximizedInset, { passive: true });
    document.addEventListener('visibilitychange', onMaxInsetVis, { passive: true });
  }
  addEventListener('focus', () => {
    if (!document.hidden) { watch(); syncHomeGreeting(true); if (isMain) { syncMaximizedInset(); hookBrowser(); } }
  });
  addEventListener('pagehide', () => {
    while (bootWatchTimers.length) clearTimeout(bootWatchTimers.pop());
    if (greetingTimer) { clearTimeout(greetingTimer); greetingTimer = 0; }
    if (navWakeTimer) { clearTimeout(navWakeTimer); navWakeTimer = 0; }
    if (soonTimer) { clearTimeout(soonTimer); soonTimer = 0; }
    if (warmBootTimer) { clearTimeout(warmBootTimer); warmBootTimer = 0; }
    if (queued) { cancelAnimationFrame(queued); queued = 0; }
    observer.disconnect();
    if (topBarRo) { topBarRo.disconnect(); topBarRo = null; }
    if (isMain) {
      removeEventListener('resize', syncMaximizedInset);
      document.removeEventListener('visibilitychange', onMaxInsetVis);
    }
    releaseSamplingCanvas();
    clearTopbarMedia();
    resetHomeCustomHero(true);
    if (slLcMo) slLcMo.disconnect();
    if (slWebMo) slWebMo.disconnect();
  }, { once: true });
})();
