import "./dynamic-accent.js";
import { computeCoverTopStripRect, decideTitlebarContrast } from "./titlebar-contrast-core.js";

// Pick the accent from the large visual currently in the Steam web page, then
// offer that small colour sample to the Steam main window. No page content is sent.
(() => {
  "use strict";
  if (window.__fadedScreenAccentPage) return;
  window.__fadedScreenAccentPage = true;

  const root = document.documentElement;
  let _optCache = null, _optAt = 0;
  const _opts = () => {
    const now = performance.now();
    if (_optCache && now - _optAt < 4000) return _optCache;
    _optAt = now;
    const cs = getComputedStyle(root);
    _optCache = {
      locked: cs.getPropertyValue("--gd-accent-lock").trim() === "1",
      twoTone: cs.getPropertyValue("--gd-accent-style").trim() !== "solid",
      profileTheme: cs.getPropertyValue("--faded-community-profile-theme").trim() !== "0",
    };
    return _optCache;
  };
  const LOCKED = () => _opts().locked;
  const TWO_TONE = () => _opts().twoTone;
  const USE_PROFILE_THEME = () => _opts().profileTheme;
  const rgb2hsv = (r, g, b) => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, max ? d / max : 0, max];
  };
  const hsl2rgb = (h, s, l) => {
    const k = n => (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0) * 255, f(8) * 255, f(4) * 255];
  };
  const hex = v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");

  const rgb2hsl = (r, g, b) => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    let h = 0;
    if (d) h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
  };
  const hsl2rgbWrap = (h, s, l) => hsl2rgb(((h % 1) + 1) % 1, s, l);
  const clampVal = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const wcagLum = rgb => {
    const lin = c => { c = clampVal(c, 0, 255) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  };
  const hueDist = (a, b) => {
    const d = Math.abs(a - b) % 1;
    return d > 0.5 ? 1 - d : d;
  };
  const hueTurn = (from, to) => ((to - from + 1.5) % 1) - 0.5;
  const toHex = rgb => "#" + rgb.map(hex).join("");

  // Area-dominant multi-colour palette extractor for general scenes, profile backgrounds,
  // store artwork and avatars. Weights primarily by actual visible pixel area (including
  // dark and muted atmospheric hues) so tiny bright spots (e.g. two small red LEDs) never
  // override the rest of the scene, while genuinely multi-coloured scenes produce a smooth
  // 3-stop palette matching the Market item icons.
  let sharedCanvas = null, sharedContext = null;
  const accentFrom = image => {
    if (!sharedCanvas) {
      sharedCanvas = document.createElement("canvas");
      sharedCanvas.width = 32; sharedCanvas.height = 24;
      sharedContext = sharedCanvas.getContext("2d", { willReadFrequently: true });
    }
    if (!sharedContext) return null;
    sharedContext.clearRect(0, 0, sharedCanvas.width, sharedCanvas.height);
    try {
      sharedContext.drawImage(image, 0, 0, sharedCanvas.width, sharedCanvas.height);
      const pixels = sharedContext.getImageData(0, 0, sharedCanvas.width, sharedCanvas.height).data;
      const N = 36;
      const bins = Array.from({ length: N }, () => [0, 0, 0, 0, 0, 0]);
      const lumaHist = new Int32Array(32);
      let total = 0, darkCount = 0, lightCount = 0, sceneDark = 0;

      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 96) continue;
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        total++;
        const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, c = max - min;
        const s = max ? c / max : 0;
        const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        lumaHist[Math.min(31, Math.max(0, Math.floor(l * 32)))]++;
        if (l < 0.22) sceneDark++;

        if (c >= 0.028 && s >= 0.11 && max >= 0.075) {
          const [h] = rgb2hsv(r, g, b);
          // Area-first ranking weight (tiny bright dots cannot beat large surfaces), paired with
          // chroma-prioritized colour weighting so vivid subjects stay vibrant instead of being
          // washed out by dusty walls or shadows sharing the same hue family.
          const rankW = 1 + 0.55 * Math.min(c, 0.65);
          const colorW = 0.02 + 4 * c * c * c;
          const k = Math.floor(h * N) % N;
          const bin = bins[k];
          bin[0] += r * colorW; bin[1] += g * colorW; bin[2] += b * colorW;
          bin[3] += rankW; bin[4] += 1; bin[5] += colorW;
        } else {
          if (l < 0.24) darkCount++;
          else if (l > 0.68) lightCount++;
        }
      }
      if (total < 10) return null;

      const pct = p => {
        const target = total * p;
        let acc = 0;
        for (let i = 0; i < 32; i++) {
          acc += lumaHist[i];
          if (acc >= target) return (i + 0.5) / 32;
        }
        return 1;
      };
      const p10 = pct(0.10), p94 = pct(0.94);
      const darkShare = darkCount / total;
      const lightShare = lightCount / total;
      const sceneDarkShare = sceneDark / total;

      const used = new Uint8Array(N);
      const rawPeaks = [];
      for (;;) {
        let bestK = -1, bestW = 0;
        for (let k = 0; k < N; k++) {
          if (!used[k] && bins[k][3] > bestW) { bestW = bins[k][3]; bestK = k; }
        }
        if (bestK < 0) break;
        let sr = 0, sg = 0, sb = 0, sw = 0, sc = 0, scw = 0;
        for (const off of [-1, 0, 1]) {
          const idx = (bestK + off + N) % N;
          if (!used[idx] && bins[idx][4] > 0) {
            used[idx] = 1;
            const bin = bins[idx];
            sr += bin[0]; sg += bin[1]; sb += bin[2];
            sw += bin[3]; sc += bin[4]; scw += bin[5];
          }
        }
        if (sw <= 0 || scw <= 0) continue;
        const [h] = rgb2hsl(sr / scw, sg / scw, sb / scw);
        rawPeaks.push({ h, sr, sg, sb, scw, score: sw, share: sc / total });
      }
      rawPeaks.sort((a, b) => b.score - a.score);

      // Fold closely related hue peaks (< 32 deg) into their stronger parent so a single
      // colour family keeps its true combined area and vivid representative colour.
      const mergedRaw = [];
      for (const pk of rawPeaks) {
        const parent = mergedRaw.find(ex => hueDist(pk.h, ex.h) < 32 / 360);
        if (parent) {
          parent.sr += pk.sr; parent.sg += pk.sg; parent.sb += pk.sb; parent.scw += pk.scw;
          parent.score += pk.score;
          parent.share += pk.share;
        } else {
          mergedRaw.push({ ...pk });
        }
      }
      const merged = mergedRaw.map(m => {
        const [h, s, l] = rgb2hsl(m.sr / m.scw, m.sg / m.scw, m.sb / m.scw);
        const blueBoost = Math.max(0, 1 - hueDist(h, 245 / 360) / (65 / 360)) * 0.06;
        return {
          h,
          s: clampVal(s * 1.08 + 0.05, 0.22, 0.92),
          l: clampVal(0.28 + l * 0.34 + blueBoost, 0.36, 0.49 + blueBoost),
          score: m.score,
          share: m.share,
        };
      });
      merged.sort((a, b) => b.score - a.score);

      const distinct = [];
      for (const pk of merged) {
        if (!distinct.length) {
          if (pk.share >= 0.06) distinct.push(pk);
        } else {
          const p0 = distinct[0];
          if (pk.share >= 0.12 && pk.score >= p0.score * 0.30) distinct.push(pk);
        }
        if (distinct.length >= 3) break;
      }

      const normRgb = pk => hsl2rgbWrap(pk.h, pk.s, pk.l);
      const cWhite = [226, 232, 240];
      const cBlack = [28, 32, 40];
      const hasWhite = lightShare >= 0.24;
      const hasStrongDark = darkShare >= 0.36;

      let c1, cMid = null, c2;
      if (!distinct.length) {
        if (p94 - p10 >= 0.38 && p94 >= 0.60) {
          c1 = cWhite; cMid = [112, 120, 134]; c2 = cBlack;
        } else if (p94 < 0.60) {
          c1 = [126, 136, 152]; cMid = [72, 80, 94]; c2 = [32, 36, 46];
        } else {
          c1 = [228, 232, 238]; cMid = [176, 184, 196]; c2 = [104, 112, 128];
        }
      } else if (distinct.length >= 3 && !hasWhite) {
        const arr = distinct.slice().sort((a, b) => a.h - b.h);
        const g0 = arr[1].h - arr[0].h;
        const g1 = arr[2].h - arr[1].h;
        const g2 = (1 - arr[2].h) + arr[0].h;
        const ord = (g2 >= g0 && g2 >= g1) ? [arr[0], arr[1], arr[2]]
          : (g0 >= g1 && g0 >= g2) ? [arr[1], arr[2], arr[0]]
          : [arr[2], arr[0], arr[1]];
        c1 = normRgb(ord[0]); cMid = normRgb(ord[1]); c2 = normRgb(ord[2]);
      } else if (distinct.length >= 2 && hasWhite && distinct[0].share < 0.42) {
        c1 = normRgb(distinct[0]); cMid = cWhite; c2 = normRgb(distinct[1]);
      } else if (distinct.length === 2) {
        const p0 = distinct[0], p1 = distinct[1];
        c1 = normRgb(p0);
        c2 = normRgb(p1);
        if (hasStrongDark && darkShare >= 0.45) {
          cMid = c2;
          c2 = hsl2rgbWrap(p0.h, clampVal(p0.s * 0.45, 0.06, 0.24), 0.19);
        } else {
          const dt = hueTurn(p0.h, p1.h);
          if (Math.abs(dt) <= 0.34) {
            cMid = hsl2rgbWrap(p0.h + dt * 0.5, clampVal((p0.s + p1.s) * 0.52, 0.28, 0.90), clampVal((p0.l + p1.l) * 0.46, 0.34, 0.48));
          } else {
            // Complementary pair (e.g. Yellow + Blue): avoid chalky grey Oklab midpoint by
            // anchoring mid near the deeper-luminance hue at jewel-tone depth.
            const anchor = wcagLum(c2) < wcagLum(c1) ? p1 : p0;
            const other = anchor === p1 ? p0 : p1;
            const shiftDir = hueTurn(anchor.h, other.h);
            cMid = hsl2rgbWrap(anchor.h + shiftDir * 0.08, clampVal(anchor.s * 0.88, 0.34, 0.86), clampVal(anchor.l - 0.08, 0.28, 0.39));
          }
        }
      } else {
        const p0 = distinct[0];
        const main = normRgb(p0);
        if (hasWhite && hasStrongDark && p0.share < 0.42) {
          c1 = main; cMid = cWhite; c2 = cBlack;
        } else if (hasWhite && p0.share < 0.42) {
          c1 = main;
          cMid = hsl2rgbWrap(p0.h, p0.s * 0.65, clampVal(p0.l + 0.14, 0.56, 0.74));
          c2 = cWhite;
        } else if (sceneDarkShare >= 0.52 || darkShare >= 0.40) {
          c1 = hsl2rgbWrap(p0.h, clampVal(p0.s * 1.08, 0.22, 0.92), clampVal(p0.l + 0.05, 0.41, 0.52));
          cMid = hsl2rgbWrap(p0.h, clampVal(p0.s * 0.98, 0.18, 0.88), clampVal(p0.l - 0.05, 0.29, 0.40));
          c2 = hsl2rgbWrap(p0.h + 0.02, clampVal(p0.s * 0.68, 0.10, 0.50), clampVal(p0.l - 0.15, 0.18, 0.27));
        } else {
          c1 = hsl2rgbWrap(p0.h - 0.03, clampVal(p0.s * 1.02, 0.26, 0.92), clampVal(p0.l + 0.04, 0.42, 0.52));
          cMid = main;
          c2 = hsl2rgbWrap(p0.h + 0.04, clampVal(p0.s * 0.98, 0.24, 0.90), clampVal(p0.l - 0.08, 0.30, 0.42));
        }
      }

      const centerLum = cMid
        ? 0.60 * wcagLum(cMid) + 0.20 * wcagLum(c1) + 0.20 * wcagLum(c2)
        : 0.50 * wcagLum(c1) + 0.50 * wcagLum(c2);
      return {
        accent: toHex(c1),
        mid: cMid ? toHex(cMid) : "",
        second: toHex(c2),
        ink: centerLum > 0.46 ? "#10131a" : "#ffffff",
      };
    } catch (e) { sharedCanvas = null; sharedContext = null; return null; }
  };

  // Full-palette Market item extractor: uses chromatic hue peaks (36 bins = 10 deg resolution)
  // PLUS achromatic dark/mid/light & luminance percentile analysis so black/white/silver skins
  // render a true black-to-white CS2 Fade gradient and multi-colour skins (e.g. Red-White-Orange,
  // Asiimov, Nightwish, Fade) transition cleanly across their real 3-stop palette.
  let marketCanvas = null, marketContext = null;
  const releaseSampleCanvases = () => {
    if (sharedCanvas) { sharedCanvas.width = 0; sharedCanvas.height = 0; sharedCanvas = null; sharedContext = null; }
    if (marketCanvas) { marketCanvas.width = 0; marketCanvas.height = 0; marketCanvas = null; marketContext = null; }
  };

  const extractMarketPalette = image => {
    if (!marketCanvas) {
      marketCanvas = document.createElement("canvas");
      marketCanvas.width = 32; marketCanvas.height = 32;
      marketContext = marketCanvas.getContext("2d", { willReadFrequently: true });
    }
    if (!marketContext) return null;
    marketContext.clearRect(0, 0, marketCanvas.width, marketCanvas.height);
    try {
      marketContext.drawImage(image, 0, 0, marketCanvas.width, marketCanvas.height);
      const pixels = marketContext.getImageData(0, 0, marketCanvas.width, marketCanvas.height).data;
      const N = 36;
      const bins = Array.from({ length: N }, () => [0, 0, 0, 0, 0, 0]);
      const lumaHist = new Int32Array(32);
      let total = 0, chromCount = 0, darkCount = 0, lightCount = 0;

      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 120) continue;
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        total++;
        const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, c = max - min;
        const s = max ? c / max : 0;
        const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        lumaHist[Math.min(31, Math.max(0, Math.floor(l * 32)))]++;

        if (c >= 0.10 && s >= 0.20 && max >= 0.16) {
          chromCount++;
          const [h] = rgb2hsv(r, g, b);
          const w = 0.35 + 0.65 * c;
          const k = Math.floor(h * N) % N;
          const bin = bins[k];
          bin[0] += r * w; bin[1] += g * w; bin[2] += b * w;
          bin[3] += w; bin[4] += 1; bin[5] += c;
        } else {
          if (l < 0.24) darkCount++;
          else if (l > 0.64) lightCount++;
        }
      }
      if (total < 10) return null;

      const pct = p => {
        const target = total * p;
        let acc = 0;
        for (let i = 0; i < 32; i++) {
          acc += lumaHist[i];
          if (acc >= target) return (i + 0.5) / 32;
        }
        return 1;
      };
      const p10 = pct(0.10), p94 = pct(0.94);
      const darkShare = darkCount / total;
      const lightShare = lightCount / total;
      const chromShare = chromCount / total;

      // Greedy circular peak extraction (merging +-1 bin = +-10 deg so Red and Orange stay distinct)
      const used = new Uint8Array(N);
      const peaks = [];
      for (;;) {
        let bestK = -1, bestW = 0;
        for (let k = 0; k < N; k++) {
          if (!used[k] && bins[k][3] > bestW) { bestW = bins[k][3]; bestK = k; }
        }
        if (bestK < 0) break;
        let sr = 0, sg = 0, sb = 0, sw = 0, sc = 0, scSum = 0;
        for (const off of [-1, 0, 1]) {
          const idx = (bestK + off + N) % N;
          if (!used[idx] && bins[idx][4] > 0) {
            used[idx] = 1;
            const bin = bins[idx];
            sr += bin[0]; sg += bin[1]; sb += bin[2];
            sw += bin[3]; sc += bin[4]; scSum += bin[5];
          }
        }
        if (sw <= 0) continue;
        const [h, s, l] = rgb2hsl(sr / sw, sg / sw, sb / sw);
        const share = sc / total;
        const avgC = scSum / sc;
        if (share >= 0.025 || (share >= 0.015 && avgC >= 0.34)) {
          peaks.push({
            h,
            s: clampVal(s * 0.98, 0.44, 0.82),
            l: clampVal(l, 0.48, 0.64),
            score: sw,
            share,
            avgC,
          });
        }
      }
      peaks.sort((a, b) => b.score - a.score);
      const distinct = [];
      for (const pk of peaks) {
        if (!distinct.some(ex => hueDist(pk.h, ex.h) < 22 / 360)) distinct.push(pk);
        if (distinct.length >= 3) break;
      }

      const normRgb = pk => hsl2rgbWrap(pk.h, pk.s, pk.l);
      const cWhite = [238, 241, 246];
      const cBlack = [36, 39, 48];
      const hasWhite = lightShare >= 0.07;
      const hasStrongDark = darkShare >= 0.30;

      let c1, cMid, c2;
      if (!distinct.length || (chromShare < 0.045 && distinct[0].avgC < 0.34)) {
        // Pure monochrome / black-and-white / silver / carbon skin: CS2 Black-to-White Fade
        if (p94 - p10 >= 0.38) {
          c1 = cWhite; cMid = [126, 133, 146]; c2 = cBlack;
        } else if (p94 < 0.42) {
          c1 = [116, 123, 136]; cMid = [64, 70, 82]; c2 = [30, 33, 40];
        } else {
          c1 = [242, 244, 248]; cMid = [198, 204, 214]; c2 = [118, 125, 138];
        }
      } else if (distinct.length >= 3 && !hasWhite) {
        // Order 3 chromatic peaks along the shortest hue-wheel arc (e.g. Purple -> Pink -> Gold Fade)
        const arr = distinct.slice().sort((a, b) => a.h - b.h);
        const g0 = arr[1].h - arr[0].h;
        const g1 = arr[2].h - arr[1].h;
        const g2 = (1 - arr[2].h) + arr[0].h;
        const ord = (g2 >= g0 && g2 >= g1) ? [arr[0], arr[1], arr[2]]
          : (g0 >= g1 && g0 >= g2) ? [arr[1], arr[2], arr[0]]
          : [arr[2], arr[0], arr[1]];
        c1 = normRgb(ord[0]); cMid = normRgb(ord[1]); c2 = normRgb(ord[2]);
      } else if (distinct.length >= 2 && hasWhite) {
        // Two distinct chromatic colours + white (e.g. Red -> White -> Orange)
        c1 = normRgb(distinct[0]); cMid = cWhite; c2 = normRgb(distinct[1]);
      } else if (distinct.length === 2) {
        c1 = normRgb(distinct[0]);
        c2 = normRgb(distinct[1]);
        if (hasStrongDark && darkShare >= 0.45) {
          cMid = c2;
          c2 = cBlack;
        } else {
          cMid = [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2, (c1[2] + c2[2]) / 2];
        }
      } else {
        const p0 = distinct[0];
        const main = normRgb(p0);
        if (hasWhite && hasStrongDark) {
          // Chromatic + White + Black (e.g. Asiimov Orange -> White -> Black, Vulcan Blue -> White -> Black)
          c1 = main; cMid = cWhite; c2 = cBlack;
        } else if (hasWhite) {
          c1 = main;
          cMid = hsl2rgbWrap(p0.h, p0.s * 0.65, clampVal(p0.l + 0.16, 0.62, 0.80));
          c2 = cWhite;
        } else if (hasStrongDark && darkShare >= 0.42) {
          // Chromatic + Carbon Black (e.g. Redline Crimson -> Deep Red -> Black)
          c1 = hsl2rgbWrap(p0.h, clampVal(p0.s * 1.05, 0.46, 0.82), clampVal(p0.l + 0.06, 0.52, 0.66));
          cMid = hsl2rgbWrap(p0.h, clampVal(p0.s * 0.95, 0.42, 0.78), clampVal(p0.l - 0.10, 0.34, 0.48));
          c2 = cBlack;
        } else {
          // Single-hue Fade (e.g. Ruby, Sapphire, Emerald)
          c1 = hsl2rgbWrap(p0.h - 0.04, p0.s, clampVal(p0.l - 0.10, 0.36, 0.52));
          cMid = main;
          c2 = hsl2rgbWrap(p0.h + 0.05, clampVal(p0.s * 0.95, 0.42, 0.80), clampVal(p0.l + 0.10, 0.58, 0.72));
        }
      }

      const centerLum = 0.60 * wcagLum(cMid) + 0.20 * wcagLum(c1) + 0.20 * wcagLum(c2);
      return {
        accent: toHex(c1),
        mid: toHex(cMid),
        second: toHex(c2),
        ink: centerLum > 0.28 ? "#10131a" : "#ffffff",
      };
    } catch (e) { marketCanvas = null; marketContext = null; return null; }
  };

  const contentRoot = () => document.querySelector("#CommunityTemplate")
    || document.querySelector("#main_content")
    || document.querySelector(".responsive_page_template_content")
    || document.querySelector(".responsive_page_content") || document.body;
  const urlFromBackground = value => {
    const match = /url\(["']?(.*?)["']?\)/i.exec(value || "");
    return match ? match[1] : "";
  };
  const normalizeSampleUrl = rawUrl => {
    if (!rawUrl) return "";
    try {
      const u = new URL(rawUrl, location.href);
      // Steam Market item images on community.*.steamstatic.com lack Access-Control-Allow-Origin,
      // while steamcommunity.com/economy/image/... serves the exact same asset same-origin.
      if (location.hostname === "steamcommunity.com" && /^\/economy\/image\//i.test(u.pathname)) {
        return location.origin + u.pathname + u.search;
      }
      return u.href;
    } catch (e) { return ""; }
  };
  const visibleInfo = (element, minViewportRatio = 0.02) => {
    const rect = element.getBoundingClientRect();
    const width = Math.max(0, Math.min(rect.right, innerWidth) - Math.max(rect.left, 0));
    const height = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0));
    const area = width * height, viewport = Math.max(1, innerWidth * innerHeight);
    if (area < viewport * minViewportRatio) return null;
    let opacity = 1;
    for (let node = element; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") return null;
      opacity *= Number.parseFloat(style.opacity || "1");
      if (opacity < 0.04) return null;
    }
    const cx = Math.max(0, Math.min(rect.left + rect.width / 2, innerWidth));
    const cy = Math.max(0, Math.min(rect.top + rect.height / 2, innerHeight));
    const dx = (cx - innerWidth / 2) / Math.max(1, innerWidth / 2);
    const dy = (cy - innerHeight / 2) / Math.max(1, innerHeight / 2);
    const centrality = 1 - Math.min(1, Math.hypot(dx, dy) / Math.SQRT2);
    return { score: area * opacity * (0.55 + 0.45 * centrality) };
  };
  const isMarketRoute = () => location.hostname === "steamcommunity.com" && /^\/market(\/|$|\?)/.test(location.pathname);
  const isMarketListingRoute = () => location.hostname === "steamcommunity.com" && /^\/market\/listings\//.test(location.pathname);
  const isStoreHost = () => location.hostname === "store.steampowered.com";
  const isStoreAppRoute = () => isStoreHost() && /^\/app\/\d+/.test(location.pathname);
  const isStoreNewsRoute = () => isStoreHost() && /^\/(?:news|newshub|events)(?:\/|$)/i.test(location.pathname);
  const isStorePointsRoute = () => isStoreHost() && /^\/points(?:\/|$)/i.test(location.pathname);
  const storeNewsAppId = () => {
    if (!isStoreNewsRoute()) return "";
    const m = /^\/(?:news|newshub|events)\/app\/(\d+)/i.exec(location.pathname);
    return m ? m[1] : "";
  };
  const isProfilePageRoute = () => isCommunityHost() && /^\/(?:id|profiles|my)(?:\/|$)/i.test(location.pathname);
  const readStoreSteamId = () => {
    try {
      const cfg = document.getElementById("application_config") || document.querySelector("[data-userinfo]");
      if (cfg) {
        const ui = JSON.parse(cfg.getAttribute("data-userinfo") || "null");
        if (ui?.steamid && /^\d{17}$/.test(String(ui.steamid))) return String(ui.steamid);
        if (ui?.accountid && /^\d+$/.test(String(ui.accountid))) return (76561197960265728n + BigInt(ui.accountid)).toString();
      }
    } catch (e) {}
    try {
      if (window.g_steamID && /^\d{17}$/.test(String(window.g_steamID))) return String(window.g_steamID);
      if (window.g_AccountID && /^\d+$/.test(String(window.g_AccountID))) return (76561197960265728n + BigInt(window.g_AccountID)).toString();
    } catch (e) {}
    try {
      const saved = localStorage.getItem(OWN_PROFILE_URL_KEY) || "";
      const sm = /\/profiles\/(\d{17})/i.exec(saved);
      if (sm) return sm[1];
    } catch (e) {}
    const a = document.querySelector("#global_header a[href*='/profiles/'], #account_dropdown a[href*='/profiles/']");
    const m = a ? /\/profiles\/(\d{17})/i.exec(a.getAttribute("href") || a.href || "") : null;
    return m ? m[1] : "";
  };
  let storeWallpaperFetching = false;
  let storeWallpaperWaiters = [];
  const ensureStoreProfileWallpaper = done => {
    if (cachedProfilePick) setProfileVars(cachedProfilePick);
    const isFresh = Boolean(cachedProfilePick && cachedProfilePick.ts && Date.now() - cachedProfilePick.ts < PROFILE_THEME_TTL);
    if (isFresh) { if (done) done(cachedProfilePick); return; }
    if (cachedProfilePick && done) done(cachedProfilePick);
    const steamid = readStoreSteamId();
    if (!steamid) { fallbackAvatarAccent(done, ""); return; }
    if (storeWallpaperFetching) {
      if (done) storeWallpaperWaiters.push(done);
      return;
    }
    storeWallpaperFetching = true;
    if (done) storeWallpaperWaiters.push(done);
    const finishStore = pick => {
      storeWallpaperFetching = false;
      const list = storeWallpaperWaiters;
      storeWallpaperWaiters = [];
      for (const cb of list) {
        try { cb(pick || cachedProfilePick); } catch (e) {}
      }
    };
    fetch(`https://api.steampowered.com/IPlayerService/GetProfileItemsEquipped/v1/?steamid=${encodeURIComponent(steamid)}`)
      .then(res => (res.ok ? res.json() : null))
      .then(json => {
        const pb = json?.response?.profile_background || json?.response?.mini_profile_background;
        const imgPath = pb?.image_large || pb?.image_small || "";
        if (imgPath) {
          const url = /^https?:\/\//i.test(imgPath)
            ? imgPath
            : `https://shared.fastly.steamstatic.com/community_assets/images/${imgPath.replace(/^\/+/, "")}`;
          loadAccent(url, pick => {
            if (pick) {
              saveProfileTheme(pick, `https://steamcommunity.com/profiles/${steamid}/`, { bgUrl: url, source: "wallpaper" });
              finishStore(pick);
            } else {
              fallbackAvatarAccent(finishStore, "");
            }
          });
          return;
        }
        fallbackAvatarAccent(finishStore, "");
      })
      .catch(() => fallbackAvatarAccent(finishStore, ""));
  };
  const findStoreAppPoster = () => {
    const candidates = [
      document.querySelector(".game_page_background_ctn img.gameColor"),
      document.querySelector("img.game_header_image_full"),
      document.querySelector(".game_header_image_ctn img"),
    ];
    for (const img of candidates) {
      if (!img) continue;
      const src = normalizeSampleUrl(img.currentSrc || img.src || "");
      if (src) return { element: img, src, key: src };
    }
    return null;
  };
  const findStoreFeaturedPoster = () => {
    const candidates = document.querySelectorAll(
      ".home_page_takeover_link img, .store_main_capsule img, .carousel_items .focus img, .sale_header img, .page_background_holder img, [class*='Hero'] img"
    );
    let best = null, bestScore = 0;
    for (const img of candidates) {
      const info = visibleInfo(img, 0.01);
      if (!info) continue;
      const src = normalizeSampleUrl(img.currentSrc || img.src || "");
      if (!src) continue;
      if (info.score > bestScore) { bestScore = info.score; best = { element: img, src, key: src }; }
    }
    return best;
  };
  const extractPageBgPalette = () => {
    const sels = ["#BG_top", ".market_header_bg", ".page_background_holder", ".responsive_page_template_content", ".responsive_page_content", "body", "html"];
    const colors = [];
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const cs = getComputedStyle(el);
      const sources = [cs.backgroundImage, cs.backgroundColor];
      for (const s of sources) {
        if (!s || s === "none") continue;
        const matches = s.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}/gi);
        if (!matches) continue;
        for (const m of matches) {
          const parsed = parseCssColor(m);
          if (parsed && parsed.a >= 0.15 && Math.max(parsed.r, parsed.g, parsed.b) >= 18) colors.push(parsed);
        }
      }
      if (colors.length >= 2) break;
    }
    return paletteFromSteamThemeColors(colors);
  };
  const isMarketBetaLoading = () => {
    const loader = document.querySelector("[style*='--load-percentage']");
    if (!loader) return false;
    const val = parseFloat(loader.style.getPropertyValue("--load-percentage"));
    return Number.isFinite(val) && val > 0 && val < 0.999;
  };
  const listingItemBase = pathname => {
    try {
      return decodeURIComponent(pathname)
        .replace(/^\/market\/listings\/\d+\//, "")
        .replace(/^(?:StatTrak™|Souvenir|★\s*StatTrak™|★)\s+/i, "")
        .replace(/\s*\((?:Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)\s*$/i, "")
        .trim()
        .toLowerCase();
    } catch (e) { return pathname; }
  };

  const LISTING_ACCENT_CACHE_KEY = "gd-market-item-accent-v1";
  const LISTING_ACCENT_CACHE_MAX = 48;
  const LISTING_ACCENT_TTL = 24 * 60 * 60 * 1000;
  const listingCacheKey = pathname => {
    try {
      return decodeURIComponent(pathname || "")
        .replace(/^\/market\/listings\//i, "")
        .replace(/\/+$/, "")
        .trim()
        .toLowerCase();
    } catch (e) { return (pathname || "").toLowerCase(); }
  };
  const readCachedListingAccent = pathname => {
    const k = listingCacheKey(pathname);
    if (!k) return null;
    try {
      const store = JSON.parse(localStorage.getItem(LISTING_ACCENT_CACHE_KEY) || "{}");
      const entry = store && store[k];
      if (!entry || !/^#[0-9a-f]{6}$/i.test(entry.accent || "")) return null;
      if (entry.ts && Date.now() - entry.ts > LISTING_ACCENT_TTL) return null;
      return {
        accent: entry.accent,
        ink: /^#[0-9a-f]{6}$/i.test(entry.ink || "") ? entry.ink : "#ffffff",
        second: /^#[0-9a-f]{6}$/i.test(entry.second || "") ? entry.second : "",
        mid: /^#[0-9a-f]{6}$/i.test(entry.mid || "") ? entry.mid : "",
        src: typeof entry.src === "string" ? entry.src : "",
      };
    } catch (e) { return null; }
  };
  const saveCachedListingAccent = (pathname, pick, src) => {
    const k = listingCacheKey(pathname);
    if (!k || !pick || !/^#[0-9a-f]{6}$/i.test(pick.accent || "")) return;
    try {
      const store = JSON.parse(localStorage.getItem(LISTING_ACCENT_CACHE_KEY) || "{}") || {};
      const now = Date.now();
      store[k] = {
        accent: pick.accent,
        ink: pick.ink || "#ffffff",
        second: pick.second || "",
        mid: pick.mid || "",
        src: src || "",
        ts: now,
      };
      const keys = Object.keys(store);
      if (keys.length > LISTING_ACCENT_CACHE_MAX) {
        keys.sort((a, b) => (store[a]?.ts || 0) - (store[b]?.ts || 0));
        const drop = keys.length - LISTING_ACCENT_CACHE_MAX;
        for (let i = 0; i < drop; i++) delete store[keys[i]];
      }
      localStorage.setItem(LISTING_ACCENT_CACHE_KEY, JSON.stringify(store));
    } catch (e) {}
  };

  let appliedListingSrc = "", appliedListingBase = "", staleListingSrc = "", routeChangedAt = 0;
  let lockedListingRoute = "", lockedListingPick = null;
  let lockedHomeRoute = "", lockedHomePick = null, lockedHomeHasLock = false;
  const isMarketRouteLocked = () => {
    if (!isMarketAnyRoute()) return false;
    const route = location.pathname + location.search;
    if (isMarketListingRoute()) return lockedListingRoute === route && Boolean(lockedListingPick);
    return lockedHomeHasLock && lockedHomeRoute === route;
  };

  // On /market/listings/... ONLY sample the primary viewed item's showcase hero <img>
  // once per route — never case contents weapon cards, live ticker thumbnails, listing rows,
  // blurred --img-url background divs, or stale SPA images from the previous page.
  const findListingHeroVisual = () => {
    const base = contentRoot();
    if (!base) return { found: [], sawPending: false, sawStale: false };
    const ignored = "#global_header,header,#footer,footer,#store_nav_area,.responsive_page_header,.responsive_page_footer,[data-faded-case-contents-section],[data-faded-case-grid],[data-faded-case-card],[data-faded-case-rare-card],.faded-mkt-ticker,.faded-mkt-analyzer,.faded-mkt-panel,#searchResultsRows,.market_listing_row,.market_recent_listing_row,.market_listing_item_img,.market_listing_item_img_container";
    const found = [];
    let sawPending = false, sawStale = false;
    for (const img of base.querySelectorAll("img")) {
      if (img.closest?.(ignored)) continue;
      const rawSrc = img.currentSrc || img.src || "";
      if (!rawSrc) continue;
      const isEconomyUrl = /\/economy\/image\//i.test(rawSrc);
      const isExplicitShowcase = img.id === "largeiteminfo_item_image"
        || Boolean(img.closest?.(".market_listing_largeimage"))
        || (isEconomyUrl && img.classList.contains("IEoSyePu7DM-"));
      if (!isExplicitShowcase && !isEconomyUrl) continue;
      if (!isExplicitShowcase && /\/(?:32|48|62|64|72|96)fx(?:32|48|62|64|72|96)f/i.test(rawSrc)) continue;
      const normalized = normalizeSampleUrl(rawSrc);
      if (!normalized) continue;
      if (staleListingSrc && normalized === staleListingSrc && Date.now() - routeChangedAt < 1800) {
        sawStale = true;
        continue;
      }
      let opacity = 1, hidden = false;
      for (let node = img; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden") { hidden = true; break; }
        opacity *= Number.parseFloat(style.opacity || "1");
        if (opacity < 0.04) { hidden = true; break; }
      }
      if (hidden) continue;

      const rect = img.getBoundingClientRect();
      if (!img.complete || !img.naturalWidth) {
        const box = (rect.width > 0 && rect.height > 0) ? rect : img.parentElement?.getBoundingClientRect();
        const maybeHero = isExplicitShowcase || (!!box && box.width >= 140 && box.height >= 100 && (box.top + scrollY) < 900);
        if (maybeHero) {
          sawPending = true;
          if (img.__fadedWatchedSrc !== rawSrc) {
            img.__fadedWatchedSrc = rawSrc;
            img.addEventListener("load", () => scanNow(), { once: true });
          }
          // Silently pre-warm the same-origin color sample into imageCache while the visible
          // <img> downloads so the color is ready in 0ms the instant the item appears on screen.
          loadAccent(normalized, () => {}, true);
        }
        continue;
      }

      if (opacity < 0.4) { sawPending = true; continue; }

      // For the primary showcase hero image, do NOT require it to be inside the current viewport:
      // even if the user scrolled down immediately, we still lock onto the main item artwork
      // and never hijack the accent from lower case weapon cards or listing thumbnails.
      if (isExplicitShowcase) {
        if (img.naturalWidth < 32) continue;
        const area = Math.max(1, (rect.width || img.naturalWidth) * (rect.height || img.naturalHeight));
        found.push({
          element: img,
          src: normalized,
          key: normalized,
          score: area * opacity * 100,
        });
        continue;
      }

      // Non-explicit fallback: strictly upper hero region only, large primary item artwork.
      if ((rect.top + scrollY) > 900) continue;
      if (img.naturalWidth < 120 || rect.width < 140 || rect.height < 100) continue;
      found.push({
        element: img,
        src: normalized,
        key: normalized,
        score: rect.width * rect.height * opacity,
      });
    }
    return { found: found.sort((a, b) => b.score - a.score), sawPending, sawStale };
  };

  const findVisuals = () => {
    const base = contentRoot();
    if (!base) return [];
    const selector = "img,video,canvas,[style*='background-image'],[style*='--img-url'],[style*='--bg-image'],[class*='Background'],[class*='Hero'],.store_main_capsule,.home_page_takeover_link";
    const elements = new Set([base, ...base.querySelectorAll(selector)]);
    const ignored = "#global_header,header,#footer,footer,#store_nav_area,.responsive_page_header,.responsive_page_footer";
    const found = [];
    for (const element of elements) {
      if (element.closest?.(ignored)) continue;
      const visible = visibleInfo(element, 0.02);
      if (!visible) continue;
      const tag = element.tagName;
      let src = "", direct = null, animated = false;
      if (tag === "IMG") {
        if (!element.complete || !element.naturalWidth) continue;
        src = element.currentSrc || element.src;
        animated = /\.(gif|apng)(?:[?#]|$)/i.test(src);
      } else if (tag === "VIDEO") {
        if (element.readyState >= 2) direct = element;
        src = element.poster || "";
        animated = true;
      } else if (tag === "CANVAS") {
        if (element.width && element.height) direct = element;
      } else {
        const cs = getComputedStyle(element);
        src = urlFromBackground(cs.backgroundImage)
          || urlFromBackground(cs.getPropertyValue("--img-url"))
          || urlFromBackground(cs.getPropertyValue("--bg-image"));
      }
      if (!direct && !src) continue;
      const normalized = normalizeSampleUrl(src);
      const motion = animated && tag === "VIDEO" ? `:${Math.floor(element.currentTime / 2)}`
        : animated ? `:${Math.floor(Date.now() / 2000)}` : "";
      found.push({ element, src: normalized, direct, key: `${normalized || tag}:${element.className || element.id || ""}${motion}`, score: visible.score });
    }
    return found.sort((a, b) => b.score - a.score);
  };

  const imageCache = new Map();
  const inFlight = new Map();
  const capCache = () => {
    while (imageCache.size > 64) {
      const oldest = imageCache.keys().next().value;
      if (oldest === undefined) break;
      imageCache.delete(oldest);
    }
  };
  let pendingLoads = 0;
  const loadAccent = (src, done, marketPalette = false) => {
    const cleanSrc = normalizeSampleUrl(src);
    if (!cleanSrc) { done(null); return; }
    const cacheKey = marketPalette ? `m:${cleanSrc}` : cleanSrc;
    if (imageCache.has(cacheKey)) { done(imageCache.get(cacheKey)); return; }
    if (inFlight.has(cacheKey)) { inFlight.get(cacheKey).push(done); return; }
    const waiters = [done];
    inFlight.set(cacheKey, waiters);
    pendingLoads++;
    const finish = pick => {
      pendingLoads = Math.max(0, pendingLoads - 1);
      imageCache.set(cacheKey, pick);
      capCache();
      inFlight.delete(cacheKey);
      for (const cb of waiters) {
        try { cb(pick); } catch (e) {}
      }
    };
    const image = new Image();
    let sameOrigin = false;
    try { sameOrigin = new URL(cleanSrc, location.href).origin === location.origin; } catch (e) {}
    if (!sameOrigin) image.crossOrigin = "anonymous";
    image.onload = () => {
      image.onload = image.onerror = null;
      finish(marketPalette ? extractMarketPalette(image) : accentFrom(image));
    };
    image.onerror = () => {
      image.onload = image.onerror = null;
      finish(null);
    };
    image.src = sameOrigin ? cleanSrc : cleanSrc + (cleanSrc.includes("?") ? "&" : "?") + "_faded=1";
  };

  const isCommunityHost = () => /(^|\.)steamcommunity\.com$/i.test(location.hostname);
  const isProfileRootRoute = () => isCommunityHost() && /^\/(?:id|profiles)\/[^/]+\/?$/i.test(location.pathname);
  const isProfileEditRoute = () => isCommunityHost() && /^\/(?:id|profiles)\/[^/]+\/edit(\/|$)/i.test(location.pathname);
  const isProfileSubpageRoute = () => isCommunityHost() && /^\/(?:id|profiles)\/[^/]+\/(?:badges|gamecards|friends|friendsthatplay|groups|inventory|recommended|screenshots|videos|awards|followedgames|games|myworkshopfiles)(?:\/|$)/i.test(location.pathname);
  const isMarketAnyRoute = () => isCommunityHost() && /^\/market(\/|$)/i.test(location.pathname);

  const PROFILE_THEME_CACHE_KEY = "gd-steam-profile-wallpaper-v2";
  const PROFILE_THEME_LEGACY_KEY = "gd-steam-profile-theme-v1";
  const OWN_PROFILE_URL_KEY = "gd-steam-own-profile-url";
  const SUBJECT_PROFILE_CACHE_KEY = "gd-steam-subject-profiles-v1";
  const PROFILE_THEME_TTL = 30 * 60 * 1000;
  const subjectFetchInflight = new Map();

  const readSubjectProfilePalette = profileUrl => {
    if (!profileUrl) return null;
    const key = profileUrl.toLowerCase();
    try {
      const map = JSON.parse(sessionStorage.getItem(SUBJECT_PROFILE_CACHE_KEY) || "null");
      const entry = map && typeof map === "object" ? map[key] : null;
      if (entry && entry.accent && entry.ts && Date.now() - entry.ts < PROFILE_THEME_TTL) {
        return entry;
      }
    } catch (e) {}
    return null;
  };

  const saveSubjectProfilePalette = (profileUrl, pick) => {
    if (!profileUrl || !pick || !pick.accent) return;
    const key = profileUrl.toLowerCase();
    try {
      const raw = JSON.parse(sessionStorage.getItem(SUBJECT_PROFILE_CACHE_KEY) || "{}");
      const map = raw && typeof raw === "object" ? raw : {};
      map[key] = {
        accent: pick.accent,
        mid: pick.mid || "",
        second: pick.second || pick.accent,
        ink: pick.ink || "#ffffff",
        ts: Date.now(),
      };
      const keys = Object.keys(map);
      if (keys.length > 20) {
        keys.sort((a, b) => (map[a]?.ts || 0) - (map[b]?.ts || 0));
        while (keys.length > 20) delete map[keys.shift()];
      }
      sessionStorage.setItem(SUBJECT_PROFILE_CACHE_KEY, JSON.stringify(map));
    } catch (e) {}
  };

  const STEAM_BUILTIN_THEMES = {
    SummerTheme: { accent: "#d48c46", mid: "#c46b5c", second: "#8a4f6d", ink: "#ffffff" },
    MidnightTheme: { accent: "#4c6cb0", mid: "#354e82", second: "#5d6fa6", ink: "#ffffff" },
    SteelTheme: { accent: "#6b8299", mid: "#4f6378", second: "#8298b0", ink: "#ffffff" },
    CosmicTheme: { accent: "#98589c", mid: "#634385", second: "#b06589", ink: "#ffffff" },
    DarkModeTheme: { accent: "#78808d", mid: "#565d68", second: "#949ba8", ink: "#ffffff" },
  };

  const parseCssColor = raw => {
    if (!raw || typeof raw !== "string") return null;
    const s = raw.trim();
    const hex6 = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(s);
    if (hex6) {
      const h = hex6[1];
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
    }
    const hex3 = /^#([0-9a-f]{3})$/i.exec(s);
    if (hex3) {
      const h = hex3[1];
      return { r: parseInt(h[0] + h[0], 16), g: parseInt(h[1] + h[1], 16), b: parseInt(h[2] + h[2], 16), a: 1 };
    }
    const rgba = /rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i.exec(s);
    if (rgba) {
      let a = 1;
      if (rgba[4] !== undefined) a = rgba[4].endsWith("%") ? parseFloat(rgba[4]) / 100 : parseFloat(rgba[4]);
      return { r: Number(rgba[1]), g: Number(rgba[2]), b: Number(rgba[3]), a: Number.isFinite(a) ? a : 1 };
    }
    return null;
  };

  const liftThemeColor = c => {
    const [h, s, l] = rgb2hsl(c.r, c.g, c.b);
    const achromatic = s < 0.08;
    const outS = achromatic ? clampVal(s, 0, 0.08) : clampVal(s * 0.96, 0.24, 0.78);
    const outL = achromatic ? clampVal(Math.max(l, 0.44), 0.38, 0.62) : clampVal(Math.max(l, 0.36), 0.36, 0.56);
    return hsl2rgbWrap(h, outS, outL);
  };

  const paletteFromSteamThemeColors = colors => {
    const usable = [];
    for (const c of colors) {
      if (!c || c.a < 0.08) continue;
      const max = Math.max(c.r, c.g, c.b);
      if (max < 16) continue;
      const [h, s] = rgb2hsl(c.r, c.g, c.b);
      if (usable.some(ex => hueDist(ex.h, h) < 0.045 && Math.abs(ex.s - s) < 0.14)) continue;
      usable.push({ ...c, h, s });
    }
    if (!usable.length) return null;
    // Prefer chromatic theme stops first, fall back to monochrome if the theme itself is monochrome
    const chromatic = usable.filter(c => c.s >= 0.1);
    const ranked = chromatic.length ? chromatic : usable;
    const c1 = liftThemeColor(ranked[0]);
    let cMid, c2;
    if (ranked.length >= 3) {
      cMid = liftThemeColor(ranked[1]);
      c2 = liftThemeColor(ranked[2]);
    } else if (ranked.length === 2) {
      c2 = liftThemeColor(ranked[1]);
      const dt = hueTurn(ranked[0].h, ranked[1].h);
      cMid = hsl2rgbWrap(
        ranked[0].h + dt * 0.5,
        clampVal((ranked[0].s + ranked[1].s) * 0.48, 0.18, 0.72),
        0.44
      );
    } else {
      const [h, s, l] = rgb2hsl(c1[0], c1[1], c1[2]);
      cMid = hsl2rgbWrap(h + 0.045, clampVal(s * 0.88, 0.06, 0.7), clampVal(l - 0.06, 0.30, 0.48));
      c2 = hsl2rgbWrap(h - 0.055, clampVal(s * 0.78, 0.05, 0.64), clampVal(l - 0.10, 0.26, 0.44));
    }
    const lum = 0.5 * wcagLum(c1) + 0.3 * wcagLum(cMid) + 0.2 * wcagLum(c2);
    return {
      accent: toHex(c1),
      mid: toHex(cMid),
      second: toHex(c2),
      ink: lum > 0.48 ? "#10131a" : "#ffffff",
    };
  };

  const THEME_VAR_NAMES = [
    "--gradient-right",
    "--gradient-left",
    "--color-showcase-header",
    "--gradient-showcase-header-left",
    "--gradient-background-right",
    "--gradient-background-left",
    "--gradient-background",
    "--btn-background",
    "--color-accent",
  ];

  const extractThemeFromProfileDom = () => {
    const page = document.querySelector("div.profile_page, .profile_page");
    if (!page) return { pick: null, bgUrl: "" };
    const cs = getComputedStyle(page);
    const vars = [];
    for (const name of THEME_VAR_NAMES) {
      const parsed = parseCssColor(cs.getPropertyValue(name));
      if (parsed) vars.push(parsed);
    }
    let pick = paletteFromSteamThemeColors(vars);
    if (!pick) {
      for (const [cls, themePick] of Object.entries(STEAM_BUILTIN_THEMES)) {
        if (page.classList.contains(cls) || document.body?.classList.contains(cls)) {
          pick = { ...themePick };
          break;
        }
      }
    }
    // Prioritize actual profile wallpaper (animated poster OR static background image)
    // and skip <body> when it carries has_profile_background without a background-image.
    let bgUrl = "";
    const videos = document.querySelectorAll(".profile_animated_background video");
    for (const vid of videos) {
      const p = vid.poster || vid.getAttribute("poster") || "";
      if (p) { bgUrl = p; break; }
    }
    if (!bgUrl) {
      const holders = document.querySelectorAll(
        "div.profile_page.has_profile_background, .profile_background_image_content, .profile_background_holder_content, .has_profile_background"
      );
      for (const el of holders) {
        const u = urlFromBackground(el.style?.backgroundImage || "") || urlFromBackground(getComputedStyle(el).backgroundImage);
        if (u) { bgUrl = u; break; }
      }
    }
    if (!bgUrl) {
      const img = document.querySelector(".profile_animated_background img, .profile_background_image_content img, .profile_background_holder_content img");
      if (img) bgUrl = img.currentSrc || img.src || "";
    }
    return { pick, bgUrl: normalizeSampleUrl(bgUrl) };
  };

  const EMPTY_PROFILE_MEDIA = { bgMode: "gradient", mediaKind: "", bgImg: "", bgVideoWebm: "", bgVideoMp4: "", bgPoster: "", cutout: false, fullWidth: false };
  const safeCssBgUrl = u => {
    if (typeof u !== "string" || !u.trim()) return "";
    let resolved = u.trim();
    try {
      const parsed = new URL(resolved, location.href);
      if (parsed.protocol !== "https:") return "";
      resolved = parsed.href;
    } catch (e) { return ""; }
    return !/["'()\\\r\n]/.test(resolved) ? resolved : "";
  };
  const readWebClientWidth = () => Math.round(window.innerWidth || document.documentElement.clientWidth || 1920);
  const readWebCanvasHeight = () => {
    const hasGlobal = !!document.getElementById("global_header");
    const topH = hasGlobal ? 0 : (syncedParentTopbarH || parseFloat(getComputedStyle(root).getPropertyValue("--faded-topbar-h")) || 82);
    return Math.round((window.innerHeight || 0) + topH);
  };
  const cutoutCache = new Map();
  const cutoutInflight = new Set();
  const capCutoutCache = () => {
    while (cutoutCache.size > 24) {
      const oldest = cutoutCache.keys().next().value;
      if (oldest === undefined) break;
      cutoutCache.delete(oldest);
    }
  };
  const readCutoutEntry = url => {
    if (!url || !cutoutCache.has(url)) return null;
    const val = cutoutCache.get(url);
    return val && typeof val === "object" ? val : { isCutout: Boolean(val), aspect: 1920 / 1080 };
  };
  let lastAppliedIsOwn = false;
  let lastCutKey = "", lastSentViewportKey = "", lastSentMediaKey = "";
  let lastSeamlessMedia = EMPTY_PROFILE_MEDIA;
  let watchedCutVid = null;
  const detectProfileCutout = (url, onResolved) => {
    if (!url || typeof url !== "string") return false;
    if (cutoutCache.has(url)) return Boolean(readCutoutEntry(url).isCutout);
    if (cutoutInflight.has(url)) return false;
    cutoutInflight.add(url);
    const img = new Image();
    let sameOrigin = false;
    try { sameOrigin = new URL(url, location.href).origin === location.origin; } catch (e) {}
    if (!sameOrigin) img.crossOrigin = "anonymous";
    const finish = (isCutout, aspect = 1920 / 1080) => {
      cutoutInflight.delete(url);
      const validAspect = Number.isFinite(aspect) && aspect > 0.2 && aspect < 8 ? aspect : 1920 / 1080;
      cutoutCache.set(url, { isCutout: Boolean(isCutout), aspect: validAspect });
      capCutoutCache();
      if (isCutout && typeof onResolved === "function") {
        try { onResolved(true); } catch (e) {}
      }
    };
    img.onload = () => {
      img.onload = img.onerror = null;
      let isCutout = false;
      let aspect = 1920 / 1080;
      let c = null;
      try {
        const nw = img.naturalWidth || 0;
        const nh = img.naturalHeight || 0;
        if (nw > 0 && nh > 0) aspect = nw / nh;
        if (nw >= 320 && nh >= 180) {
          c = document.createElement("canvas");
          c.width = 160;
          c.height = 16;
          const ctx = c.getContext("2d", { willReadFrequently: true });
          const bandH = Math.max(1, Math.min(nh, Math.round(nw * 0.28)));
          ctx.drawImage(img, 0, 0, nw, bandH, 0, 0, 160, 16);
          const data = ctx.getImageData(0, 0, 160, 16).data;
          const colLum = new Float32Array(160);
          for (let x = 0; x < 160; x++) {
            let sum = 0;
            for (let y = 0; y < 16; y++) {
              const idx = (y * 160 + x) * 4;
              sum += 0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2];
            }
            colLum[x] = sum / 16;
          }
          const centerVals = [];
          let centerSum = 0;
          for (let x = 56; x <= 104; x++) {
            const v = colLum[x];
            centerVals.push(v);
            centerSum += v;
          }
          centerVals.sort((a, b) => a - b);
          const centerMean = centerSum / centerVals.length;
          const centerP90 = centerVals[Math.min(centerVals.length - 1, Math.floor(centerVals.length * 0.9))];
          let wingSum = 0, wingCount = 0, wingPeak = 0;
          for (let x = 5; x <= 36; x++) {
            const v = colLum[x];
            wingSum += v;
            wingCount++;
            if (v > wingPeak) wingPeak = v;
          }
          for (let x = 124; x <= 155; x++) {
            const v = colLum[x];
            wingSum += v;
            wingCount++;
            if (v > wingPeak) wingPeak = v;
          }
          const wingMean = wingCount ? wingSum / wingCount : 0;
          let borderPeak = 0;
          for (let x = 38; x <= 55; x++) if (colLum[x] > borderPeak) borderPeak = colLum[x];
          for (let x = 105; x <= 122; x++) if (colLum[x] > borderPeak) borderPeak = colLum[x];
          isCutout = centerMean < 11 && centerP90 < 18 && (borderPeak > centerMean + 38 || wingMean > centerMean + 6 || wingPeak > 36);
        }
      } catch (e) {
        isCutout = false;
      } finally {
        if (c) { c.width = 0; c.height = 0; }
      }
      finish(isCutout, aspect);
    };
    img.onerror = () => {
      img.onload = img.onerror = null;
      finish(false);
    };
    img.src = sameOrigin ? url : url + (url.includes("?") ? "&" : "?") + "_faded_cut=1";
    return false;
  };
  const computeCutoutMetrics = media => {
    if (!media || !media.cutout) return { cutIn: 0, cutOut: 0 };
    let aspect = 1920 / 1080;
    if (media.mediaKind === "animated") {
      const vid = document.querySelector(".profile_animated_background video");
      if (vid && vid.videoWidth > 0 && vid.videoHeight > 0) {
        aspect = vid.videoWidth / vid.videoHeight;
      } else {
        const entry = readCutoutEntry(media.bgPoster || media.bgImg || "");
        if (entry && entry.aspect) aspect = entry.aspect;
      }
    } else {
      const entry = readCutoutEntry(media.bgImg || media.bgPoster || "");
      if (entry && entry.aspect) aspect = entry.aspect;
    }
    const cw = readWebClientWidth();
    const totalH = readWebCanvasHeight();
    const renderedW = Math.max(cw, totalH * aspect);
    return {
      cutIn: Math.round(renderedW * (460 / 1920)),
      cutOut: Math.round(renderedW * (504 / 1920)),
    };
  };
  const applyCutoutVars = (media) => {
    if (!media || !media.cutout) {
      if (lastCutKey) {
        lastCutKey = "";
        root.style.removeProperty("--faded-cut-in");
        root.style.removeProperty("--faded-cut-out");
      }
      return { cutIn: 0, cutOut: 0 };
    }
    const { cutIn, cutOut } = computeCutoutMetrics(media);
    const key = `${cutIn}|${cutOut}`;
    if (key !== lastCutKey) {
      lastCutKey = key;
      root.style.setProperty("--faded-cut-in", cutIn + "px");
      root.style.setProperty("--faded-cut-out", cutOut + "px");
    }
    return { cutIn, cutOut };
  };
  const buildMediaSyncKey = (profileMedia, route, clientW, clientH, cutIn, cutOut) => {
    if (!profileMedia || profileMedia.bgMode !== "profile-media") return `${route}|none`;
    return `${route}|${profileMedia.mediaKind}|${profileMedia.bgImg}|${profileMedia.bgVideoWebm}|${profileMedia.bgVideoMp4}|${profileMedia.cutout ? 1 : 0}|${profileMedia.fullWidth ? 1 : 0}|${clientW}|${clientH}|${cutIn}|${cutOut}`;
  };
  const postToParentChannels = (type, message) => {
    const targets = new Set();
    try { if (window.opener && window.opener !== window) targets.add(window.opener); } catch (e) { /* no opener */ }
    try { if (window.parent && window.parent !== window) targets.add(window.parent); } catch (e) { /* no parent */ }
    for (const target of targets) {
      try { target.postMessage(message, "https://steamloopback.host"); } catch (e) { /* outside the Steam client */ }
    }
    try {
      const bridge = window.SteamClient && window.SteamClient.BrowserView;
      if (bridge && typeof bridge.PostMessageToParent === "function")
        bridge.PostMessageToParent(type, JSON.stringify(message));
    } catch (e) { /* not available on this page */ }
    try {
      if (window.top && window.top !== window && !targets.has(window.top))
        window.top.postMessage(message, "https://steamloopback.host");
    } catch (e) { /* no top */ }
  };
  const postTopbarMediaSync = (profileMedia, route, force = false) => {
    const curRoute = typeof route === "string" ? route : (location.pathname + location.search);
    if (profileMedia && profileMedia.bgMode === "profile-media") {
      const { cutIn, cutOut } = profileMedia.cutout ? applyCutoutVars(profileMedia) : { cutIn: 0, cutOut: 0 };
      const clientW = readWebClientWidth();
      const clientH = readWebCanvasHeight();
      const key = buildMediaSyncKey(profileMedia, curRoute, clientW, clientH, cutIn, cutOut);
      if (!force && key === lastSentMediaKey) return;
      lastSentMediaKey = key;
      lastSentViewportKey = `${clientW}|${clientH}|${cutIn}|${cutOut}|${Math.round((window.devicePixelRatio || 1) * 100)}`;
      const activeVid = profileMedia.mediaKind === "animated"
        ? document.querySelector(".profile_animated_background video")
        : null;
      postToParentChannels("faded-topbar-media-sync", {
        type: "faded-topbar-media-sync",
        route: curRoute,
        host: location.hostname,
        bgMode: "profile-media",
        bgImg: profileMedia.bgImg || "",
        bgVideoWebm: profileMedia.bgVideoWebm || "",
        bgVideoMp4: profileMedia.bgVideoMp4 || "",
        bgPoster: profileMedia.bgPoster || "",
        clientW,
        clientH,
        cutIn,
        cutOut,
        cutout: Boolean(profileMedia.cutout),
        fullWidth: Boolean(profileMedia.fullWidth),
        currentTime: activeVid && Number.isFinite(activeVid.currentTime) ? activeVid.currentTime : null,
        sentAt: activeVid ? Date.now() : 0,
      });
    } else {
      const key = buildMediaSyncKey(null, curRoute, 0, 0, 0, 0);
      if (!force && key === lastSentMediaKey) return;
      lastSentMediaKey = key;
      postToParentChannels("faded-topbar-media-sync", {
        type: "faded-topbar-media-sync",
        route: curRoute,
        host: location.hostname,
        bgMode: "none",
      });
    }
  };
  const postViewportSync = (media, force = false) => {
    const clientW = readWebClientWidth();
    const clientH = readWebCanvasHeight();
    const { cutIn, cutOut } = media && media.cutout ? applyCutoutVars(media) : { cutIn: 0, cutOut: 0 };
    const vpKey = `${clientW}|${clientH}|${cutIn}|${cutOut}|${Math.round((window.devicePixelRatio || 1) * 100)}`;
    if (!force && vpKey === lastSentViewportKey) return;
    lastSentViewportKey = vpKey;
    try {
      const bridge = window.SteamClient && window.SteamClient.BrowserView;
      if (bridge && typeof bridge.PostMessageToParent === "function") {
        bridge.PostMessageToParent("faded-topbar-viewport-sync", JSON.stringify({
          type: "faded-topbar-viewport-sync",
          route: location.pathname + location.search,
          host: location.hostname,
          clientW,
          clientH,
          cutIn,
          cutOut,
        }));
      }
    } catch (e) {}
  };
  const requestParentTopbarMetrics = () => {
    try {
      const bridge = window.SteamClient && window.SteamClient.BrowserView;
      if (bridge && typeof bridge.PostMessageToParent === "function") {
        bridge.PostMessageToParent("faded-request-topbar-metrics", "{}");
      }
    } catch (e) {}
  };
  const extractProfileMediaFromDom = () => {
    if (!isProfileRootRoute() || !document.querySelector(".profile_page")) return EMPTY_PROFILE_MEDIA;
    const fullWidth = Boolean(document.querySelector(".profile_page.full_width_background"));
    const withMeta = base => {
      const sampleImg = base.bgPoster || base.bgImg || "";
      const cached = readCutoutEntry(sampleImg);
      const cutout = Boolean(cached && cached.isCutout);
      if (sampleImg && !cached) {
        detectProfileCutout(sampleImg, () => {
          const updatedMedia = syncProfileSeamlessDom();
          if (!LOCKED() && currentPick && isProfileRootRoute()) {
            apply(currentPick, location.pathname + location.search, { isProfileWallpaper: lastAppliedIsOwn });
          } else if (isProfileRootRoute()) {
            postTopbarMediaSync(updatedMedia, location.pathname + location.search, true);
          }
        });
      }
      return { ...base, cutout, fullWidth };
    };
    const videos = document.querySelectorAll(".profile_animated_background video");
    for (const vid of videos) {
      let webm = "", mp4 = "";
      const directSrc = normalizeSampleUrl(vid.currentSrc || vid.src || vid.getAttribute("src") || "");
      if (directSrc) {
        if (/\.webm(?:$|[?#])/i.test(directSrc)) webm = directSrc;
        else if (/\.mp4(?:$|[?#])/i.test(directSrc)) mp4 = directSrc;
      }
      const sources = vid.querySelectorAll("source");
      for (const s of sources) {
        const type = (s.getAttribute("type") || "").toLowerCase();
        const su = normalizeSampleUrl(s.getAttribute("src") || s.src || "");
        if (!su) continue;
        if (!webm && (type.includes("webm") || /\.webm(?:$|[?#])/i.test(su))) webm = su;
        else if (!mp4 && (type.includes("mp4") || /\.mp4(?:$|[?#])/i.test(su))) mp4 = su;
      }
      const bgPoster = normalizeSampleUrl(vid.poster || vid.getAttribute("poster") || "");
      if (webm || mp4) {
        return withMeta({ bgMode: "profile-media", mediaKind: "animated", bgImg: bgPoster, bgVideoWebm: webm, bgVideoMp4: mp4, bgPoster });
      }
      if (bgPoster) {
        return withMeta({ bgMode: "profile-media", mediaKind: "static", bgImg: bgPoster, bgVideoWebm: "", bgVideoMp4: "", bgPoster: "" });
      }
    }
    let bgImg = "";
    const holders = document.querySelectorAll(
      "div.profile_page.has_profile_background, .profile_background_image_content, .profile_background_holder_content, .has_profile_background"
    );
    for (const el of holders) {
      const u = urlFromBackground(el.style?.backgroundImage || "") || urlFromBackground(getComputedStyle(el).backgroundImage);
      if (u) { bgImg = normalizeSampleUrl(u); break; }
    }
    if (!bgImg) {
      const img = document.querySelector(".profile_animated_background img, .profile_background_image_content img, .profile_background_holder_content img");
      if (img) bgImg = normalizeSampleUrl(img.currentSrc || img.src || "");
    }
    if (bgImg) {
      return withMeta({ bgMode: "profile-media", mediaKind: "static", bgImg, bgVideoWebm: "", bgVideoMp4: "", bgPoster: "" });
    }
    return EMPTY_PROFILE_MEDIA;
  };
  let syncedParentTopbarH = 0;
  const syncGlobalHeaderFlag = () => {
    const hasGlobal = !!document.getElementById("global_header");
    root.classList.toggle("faded-has-global-header", hasGlobal);
    if (!hasGlobal) {
      if (syncedParentTopbarH >= 24 && syncedParentTopbarH <= 180) {
        root.style.setProperty("--faded-topbar-h", syncedParentTopbarH + "px");
      } else {
        const availTop = window.screen && Number.isFinite(window.screen.availTop) ? window.screen.availTop : 0;
        const availW = window.screen && Number.isFinite(window.screen.availWidth) ? window.screen.availWidth : 0;
        const relY = Math.round(window.screenY - availTop);
        if (availW > 0 && Math.abs((window.outerWidth || 0) - availW) <= 24 && relY >= 36 && relY <= 120) {
          root.style.setProperty("--faded-topbar-h", relY + "px");
        }
      }
    }
  };
  syncGlobalHeaderFlag();
  requestParentTopbarMetrics();
  try {
    const bv = window.SteamClient && window.SteamClient.BrowserView;
    if (bv && typeof bv.RegisterForMessageFromParent === "function") {
      bv.RegisterForMessageFromParent((type, payload) => {
        if (type !== "faded-topbar-metrics") return;
        let data = null;
        try { data = typeof payload === "string" ? JSON.parse(payload) : payload; } catch (e) { return; }
        const h = Number(data && data.topbarH);
        if (Number.isFinite(h) && h >= 24 && h <= 180) {
          syncedParentTopbarH = Math.round(h);
          if (!document.getElementById("global_header")) {
            root.style.setProperty("--faded-topbar-h", syncedParentTopbarH + "px");
            if (isProfileRootRoute()) {
              const m = syncProfileSeamlessDom();
              postTopbarMediaSync(m, location.pathname + location.search, true);
            }
          }
        }
      });
    }
  } catch (e) {}

  let lastProfileBgCss = "";
  let lastHeaderContrastKey = "", headerContrastSeq = 0;
  let headerSampleCanvas = null, headerSampleCtx = null;
  const isFlatPageMode = () => (
    root.classList.contains("faded-color-flat")
    || getComputedStyle(root).getPropertyValue("--faded-color-mode").trim().replace(/["']/g, "").toLowerCase() === "flat"
  );
  const clearProfileHeaderContrast = () => {
    headerContrastSeq++;
    lastHeaderContrastKey = "";
    root.classList.remove("faded-profile-light-bg");
  };
  const applyProfileHeaderContrastDecision = res => {
    if (!isProfileRootRoute() || isFlatPageMode()) {
      root.classList.remove("faded-profile-light-bg");
      return;
    }
    root.classList.toggle("faded-profile-light-bg", Boolean(res && (res.mode === "light" || res.mode === "scrim")));
  };
  const sampleProfileHeaderElement = el => {
    if (!el) return null;
    const isVid = el.tagName === "VIDEO";
    const sw = isVid ? (el.videoWidth || 0) : (el.naturalWidth || 0);
    const sh = isVid ? (el.videoHeight || 0) : (el.naturalHeight || 0);
    if (!(sw > 0 && sh > 0)) return null;
    const vw = window.innerWidth || 1920;
    const vh = window.innerHeight || 950;
    const rect = computeCoverTopStripRect(sw, sh, vw, vh, Math.round(vh * 0.16));
    if (!headerSampleCanvas) {
      headerSampleCanvas = document.createElement("canvas");
      headerSampleCanvas.width = 64;
      headerSampleCanvas.height = 12;
      headerSampleCtx = headerSampleCanvas.getContext("2d", { willReadFrequently: true });
    }
    if (!headerSampleCtx) return null;
    headerSampleCtx.clearRect(0, 0, 64, 12);
    try {
      headerSampleCtx.drawImage(el, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, 64, 12);
      const data = headerSampleCtx.getImageData(0, 0, 64, 12).data;
      let hasOpaque = false;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 8) { hasOpaque = true; break; }
      }
      if (!hasOpaque) return null;
      return decideTitlebarContrast({
        hasProfileMedia: true,
        isFlatMode: false,
        pixels: data,
        width: 64,
        height: 12,
        scrimStops: [],
      });
    } catch (e) {
      headerSampleCanvas = null;
      headerSampleCtx = null;
      return "tainted";
    }
  };
  const syncProfileHeaderContrast = media => {
    if (!isProfileRootRoute() || !media || media.bgMode !== "profile-media" || isFlatPageMode()) {
      clearProfileHeaderContrast();
      return;
    }
    const sampleUrl = media.mediaKind === "animated" ? (media.bgPoster || media.bgImg || "") : (media.bgImg || "");
    const key = `${media.mediaKind}|${sampleUrl}|${media.bgVideoWebm || media.bgVideoMp4 || ""}`;
    if (key === lastHeaderContrastKey) return;
    lastHeaderContrastKey = key;
    const seq = ++headerContrastSeq;
    const fallbackWithAccent = () => {
      if (seq !== headerContrastSeq) return;
      const hex = (currentPick && currentPick.accent) || "";
      const res = decideTitlebarContrast({
        hasProfileMedia: true,
        isFlatMode: false,
        tainted: true,
        fallbackAccent: hex,
        scrimStops: [],
      });
      applyProfileHeaderContrastDecision(res);
    };
    if (media.mediaKind === "animated") {
      const vid = document.querySelector(".profile_animated_background video");
      if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
        const res = sampleProfileHeaderElement(vid);
        if (res && res !== "tainted") { applyProfileHeaderContrastDecision(res); return; }
      }
    }
    if (!sampleUrl) { fallbackWithAccent(); return; }
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.referrerPolicy = "no-referrer";
    im.onload = () => {
      im.onload = im.onerror = null;
      if (seq !== headerContrastSeq) return;
      const res = sampleProfileHeaderElement(im);
      if (res && res !== "tainted") applyProfileHeaderContrastDecision(res);
      else fallbackWithAccent();
    };
    im.onerror = () => {
      im.onload = im.onerror = null;
      fallbackWithAccent();
    };
    im.src = sampleUrl;
  };
  const clearProfileSeamlessClasses = () => {
    clearProfileHeaderContrast();
    root.classList.remove("faded-profile-seamless", "faded-profile-animated", "faded-profile-static", "faded-profile-cutout", "faded-profile-fullwidth");
    if (lastProfileBgCss) {
      lastProfileBgCss = "";
      root.style.removeProperty("--faded-profile-bg-img");
    }
    if (lastCutKey) {
      lastCutKey = "";
      root.style.removeProperty("--faded-cut-in");
      root.style.removeProperty("--faded-cut-out");
    }
  };
  const syncProfileSeamlessDom = () => {
    syncGlobalHeaderFlag();
    const media = extractProfileMediaFromDom();
    if (media.bgMode === "profile-media") {
      if (media.mediaKind === "static") {
        const cssUrl = safeCssBgUrl(media.bgImg);
        if (!cssUrl) {
          // Keep Steam's native profile background intact if URL cannot be safely mirrored to CSS
          clearProfileSeamlessClasses();
          return EMPTY_PROFILE_MEDIA;
        }
        root.classList.add("faded-profile-seamless", "faded-profile-static");
        root.classList.remove("faded-profile-animated");
        root.classList.toggle("faded-profile-cutout", Boolean(media.cutout));
        root.classList.toggle("faded-profile-fullwidth", Boolean(media.fullWidth));
        const nextVal = `url("${cssUrl}")`;
        if (nextVal !== lastProfileBgCss) {
          lastProfileBgCss = nextVal;
          root.style.setProperty("--faded-profile-bg-img", nextVal);
        }
        applyCutoutVars(media);
        syncProfileHeaderContrast(media);
        return media;
      }
      if (media.mediaKind === "animated") {
        const animEl = document.querySelector(".profile_animated_background video, .profile_animated_background img");
        if (!animEl) {
          clearProfileSeamlessClasses();
          return EMPTY_PROFILE_MEDIA;
        }
        if (animEl.tagName === "VIDEO" && animEl !== watchedCutVid && !(animEl.videoWidth > 0)) {
          watchedCutVid = animEl;
          animEl.addEventListener("loadedmetadata", () => {
            if (isProfileRootRoute()) postViewportSync(extractProfileMediaFromDom(), true);
          }, { once: true });
        }
        root.classList.add("faded-profile-seamless", "faded-profile-animated");
        root.classList.remove("faded-profile-static");
        root.classList.toggle("faded-profile-cutout", Boolean(media.cutout));
        root.classList.toggle("faded-profile-fullwidth", Boolean(media.fullWidth));
        const cssUrl = safeCssBgUrl(media.bgImg || media.bgPoster);
        if (cssUrl) {
          const nextVal = `url("${cssUrl}")`;
          if (nextVal !== lastProfileBgCss) {
            lastProfileBgCss = nextVal;
            root.style.setProperty("--faded-profile-bg-img", nextVal);
          }
        } else if (lastProfileBgCss) {
          lastProfileBgCss = "";
          root.style.removeProperty("--faded-profile-bg-img");
        }
        applyCutoutVars(media);
        syncProfileHeaderContrast(media);
        return media;
      }
    }
    clearProfileSeamlessClasses();
    return EMPTY_PROFILE_MEDIA;
  };

  const extractThemeFromProfileHtml = html => {
    if (!html || typeof html !== "string") return { pick: null, bgUrl: "" };
    const vars = [];
    for (const name of THEME_VAR_NAMES) {
      const re = new RegExp(name.replace(/[-]/g, "\\-") + "\\s*:\\s*([^;}\"']+)", "gi");
      let m;
      while ((m = re.exec(html)) !== null) {
        const parsed = parseCssColor(m[1]);
        if (parsed) vars.push(parsed);
      }
    }
    let pick = paletteFromSteamThemeColors(vars);
    if (!pick) {
      const classMatch = /class=["'][^"']*profile_page[^"']*["']/i.exec(html);
      if (classMatch) {
        for (const [cls, themePick] of Object.entries(STEAM_BUILTIN_THEMES)) {
          if (classMatch[0].includes(cls)) { pick = { ...themePick }; break; }
        }
      }
    }
    let bgUrl = "";
    const bgMatch = /profile_animated_background[\s\S]{0,900}?<video[^>]*\bposter=["']([^"']+)["']/i.exec(html)
      || /<video[^>]*\bposter=["']([^"']+)["'][^>]*>[\s\S]{0,450}?community_assets\/images\/items\//i.exec(html)
      || /has_profile_background[^>]*style=["'][^"']*background-image\s*:\s*url\(\s*['"]?([^'")\s]+)['"]?\s*\)/i.exec(html)
      || /profile_background_image_content[^>]*style=["'][^"']*background-image\s*:\s*url\(\s*['"]?([^'")\s]+)['"]?\s*\)/i.exec(html)
      || /profile_background_holder_content[^>]*style=["'][^"']*background-image\s*:\s*url\(\s*['"]?([^'")\s]+)['"]?\s*\)/i.exec(html)
      || /profile_(?:animated_background|background_image_content)[\s\S]{0,600}?<img[^>]*\bsrc=["']([^"']+)["']/i.exec(html);
    if (bgMatch && bgMatch[1]) bgUrl = normalizeSampleUrl(bgMatch[1]);
    return { pick, bgUrl };
  };

  const normalizeProfileUrl = href => {
    if (!href) return "";
    try {
      const u = new URL(href, location.origin);
      if (!/(^|\.)steamcommunity\.com$/i.test(u.hostname)) return "";
      const m = /^\/(id|profiles)\/([^/?#]+)/i.exec(u.pathname);
      return m ? `https://steamcommunity.com/${m[1]}/${m[2]}/` : "";
    } catch (e) { return ""; }
  };

  const findOwnProfileUrl = () => {
    const candidates = [
      "#global_header a.user_avatar[href]",
      "#global_header .user_avatar a[href]",
      "#account_dropdown a[href*='/profiles/']",
      "#account_dropdown a[href*='/id/']",
      ".supernav_container a.menuitem[href*='steamcommunity.com/profiles/']",
      ".supernav_container a.menuitem[href*='steamcommunity.com/id/']",
      "#BG_top .user_info a[href*='/profiles/']",
      "#BG_top .user_info a[href*='/id/']",
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      const u = el ? normalizeProfileUrl(el.getAttribute("href") || el.href) : "";
      if (u) {
        try { localStorage.setItem(OWN_PROFILE_URL_KEY, u); } catch (e) {}
        return u;
      }
    }
    if (isProfileRootRoute() && document.querySelector(".profile_header_actions a[href*='/edit']")) {
      const u = normalizeProfileUrl(location.href);
      if (u) {
        try { localStorage.setItem(OWN_PROFILE_URL_KEY, u); } catch (e) {}
        return u;
      }
    }
    if (isProfileEditRoute()) {
      const u = normalizeProfileUrl(location.href);
      if (u) {
        try { localStorage.setItem(OWN_PROFILE_URL_KEY, u); } catch (e) {}
        return u;
      }
    }
    try {
      const saved = normalizeProfileUrl(localStorage.getItem(OWN_PROFILE_URL_KEY) || "");
      if (saved) return saved;
    } catch (e) {}
    // Fallback to subpage breadcrumb link (Friends, Groups, Badges, Screenshots, Inventory)
    for (const sel of ["#HeaderUserInfoName a[href]", ".profile_small_header_name a[href]", ".friends_header_name a[href]"]) {
      const el = document.querySelector(sel);
      const u = el ? normalizeProfileUrl(el.getAttribute("href") || el.href) : "";
      if (u) return u;
    }
    return "";
  };

  const readCachedProfileTheme = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(PROFILE_THEME_CACHE_KEY) || "null");
      if (raw && raw.accent) {
        try { localStorage.removeItem(PROFILE_THEME_LEGACY_KEY); } catch (e) {}
        return raw;
      }
    } catch (e) {}
    try {
      const v1 = JSON.parse(localStorage.getItem(PROFILE_THEME_LEGACY_KEY) || "null");
      try { localStorage.removeItem(PROFILE_THEME_LEGACY_KEY); } catch (e) {}
      if (v1 && v1.accent) return { ...v1, ts: 0 };
    } catch (e) {}
    try {
      const legacy = JSON.parse(localStorage.getItem("gd-profile-accent-v5") || "null");
      if (legacy && legacy.accent) return { ...legacy, ts: 0 };
      if (Array.isArray(legacy) && legacy[0]) {
        return { accent: legacy[0], ink: legacy[1] || "#ffffff", second: legacy[2] || legacy[0], mid: legacy[3] || "", ts: 0 };
      }
    } catch (e) {}
    return null;
  };

  const setProfileVars = pick => {
    if (!pick || !pick.accent) return;
    root.style.setProperty("--faded-profile-accent", pick.accent);
    root.style.setProperty("--faded-profile-accent-2", pick.second || pick.accent);
    root.style.setProperty("--faded-profile-accent-mid", pick.mid || pick.accent);
  };

  let cachedProfilePick = readCachedProfileTheme();
  let profileThemeFetching = false;
  let profileThemeWaiters = [];
  let profileAvatarSrc = "";

  const PROFILE_SYNC_CHANNEL = "faded-profile-wallpaper-sync";
  let profileBc = null;
  let lastBgCheckAt = 0;
  let bgCheckInflight = false;

  const saveProfileTheme = (pick, url, meta = {}) => {
    if (!pick || !pick.accent) return;
    cachedProfilePick = {
      ...pick,
      ts: Date.now(),
      url: url || "",
      bgUrl: meta.bgUrl || "",
      source: meta.source || "wallpaper",
    };
    setProfileVars(cachedProfilePick);
    try { localStorage.setItem(PROFILE_THEME_CACHE_KEY, JSON.stringify(cachedProfilePick)); } catch (e) {}
    try { localStorage.removeItem(PROFILE_THEME_LEGACY_KEY); } catch (e) {}
    if (profileBc && !meta.fromBroadcast) {
      try { profileBc.postMessage({ type: "profile-wallpaper-updated", entry: cachedProfilePick }); } catch (e) {}
    }
  };

  const applyBroadcastProfile = entry => {
    if (!entry || !entry.accent || LOCKED()) return;
    cachedProfilePick = entry;
    setProfileVars(cachedProfilePick);
    const route = location.pathname + location.search;
    const isProfileView = (isCommunityHost() && !isMarketListingRoute() && USE_PROFILE_THEME())
      || isStorePointsRoute()
      || (isStoreNewsRoute() && !storeNewsAppId())
      || (isStoreHost() && USE_PROFILE_THEME() && (!currentPick || lastAppliedIsOwn));
    if (isProfileView) {
      if (isMarketAnyRoute() && !isMarketListingRoute()) lockedHomePick = entry;
      apply(entry, route, { isProfileWallpaper: true });
    }
  };

  const checkLiveProfileBgChange = (force = false) => {
    if (document.hidden || LOCKED() || bgCheckInflight) return;
    const now = Date.now();
    if (!force && now - lastBgCheckAt < 45000) return;
    const steamid = readStoreSteamId();
    if (!steamid) return;
    lastBgCheckAt = now;
    bgCheckInflight = true;
    const ac = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), 3500) : 0;
    fetch(`https://api.steampowered.com/IPlayerService/GetProfileItemsEquipped/v1/?steamid=${encodeURIComponent(steamid)}`, ac ? { signal: ac.signal } : undefined)
      .then(res => (res.ok ? res.json() : null))
      .then(json => {
        const pb = json?.response?.profile_background || json?.response?.mini_profile_background;
        const imgPath = pb?.image_large || pb?.image_small || "";
        if (!imgPath) return;
        const url = /^https?:\/\//i.test(imgPath)
          ? imgPath
          : `https://shared.fastly.steamstatic.com/community_assets/images/${imgPath.replace(/^\/+/, "")}`;
        if (cachedProfilePick && cachedProfilePick.bgUrl === url && cachedProfilePick.accent) {
          cachedProfilePick.ts = Date.now();
          try { localStorage.setItem(PROFILE_THEME_CACHE_KEY, JSON.stringify(cachedProfilePick)); } catch (e) {}
          return;
        }
        loadAccent(url, pick => {
          if (!pick) return;
          saveProfileTheme(pick, `https://steamcommunity.com/profiles/${steamid}/`, { bgUrl: url, source: "wallpaper" });
          applyBroadcastProfile(cachedProfilePick);
        });
      })
      .catch(() => {})
      .finally(() => {
        if (timer) clearTimeout(timer);
        bgCheckInflight = false;
      });
  };

  if (typeof BroadcastChannel === "function") {
    try {
      profileBc = new BroadcastChannel(PROFILE_SYNC_CHANNEL);
      profileBc.addEventListener("message", ev => {
        if (ev?.data?.type === "profile-wallpaper-updated" && ev.data.entry?.accent) {
          const e = ev.data.entry;
          if (!cachedProfilePick || cachedProfilePick.bgUrl !== e.bgUrl || cachedProfilePick.accent !== e.accent) {
            saveProfileTheme(e, e.url, { bgUrl: e.bgUrl, source: e.source, fromBroadcast: true });
            applyBroadcastProfile(cachedProfilePick);
          }
        }
      });
    } catch (e) {}
  }

  let sawEditOnFocus = isProfileEditRoute();
  const onProfileVisibility = () => {
    if (document.hidden) return;
    if (isProfileEditRoute()) { sawEditOnFocus = true; return; }
    const force = sawEditOnFocus;
    sawEditOnFocus = false;
    checkLiveProfileBgChange(force);
  };
  document.addEventListener("visibilitychange", onProfileVisibility, { passive: true });
  addEventListener("focus", onProfileVisibility, { passive: true });
  addEventListener("pagehide", () => {
    document.removeEventListener("visibilitychange", onProfileVisibility);
    removeEventListener("focus", onProfileVisibility);
    if (profileBc) { try { profileBc.close(); } catch (e) {} profileBc = null; }
  }, { once: true });

  if (cachedProfilePick) setProfileVars(cachedProfilePick);

  const fallbackAvatarAccent = (done, saveUrl) => {
    const av = (isProfileRootRoute()
      ? document.querySelector(".profile_header .playerAvatarAutoSizeInner > img:not(.profile_avatar_frame img), .profile_header .playerAvatar img:not(.profile_avatar_frame img)")
      : null)
      || document.querySelector(
        "#global_header .user_avatar img, #BG_top .user_info .playerAvatar img, .profile_small_header_avatar img, .friends_header_avatar img, img[src*='avatars.fastly.steamstatic.com'], img[src*='avatars.steamstatic.com']"
      );
    const src = av ? (av.currentSrc || av.src || "") : "";
    if (!src) {
      if (done) done(cachedProfilePick);
      return;
    }
    if (src === profileAvatarSrc && cachedProfilePick) {
      if (done) done(cachedProfilePick);
      return;
    }
    loadAccent(src, pick => {
      if (pick) {
        profileAvatarSrc = src;
        if (saveUrl !== false) saveProfileTheme(pick, saveUrl || "", { source: "avatar" });
      }
      if (done) done(pick || cachedProfilePick);
    });
  };

  const ensureProfileAccent = done => {
    if (cachedProfilePick) setProfileVars(cachedProfilePick);

    // If user is currently on a Steam profile page, sample the actual profile wallpaper FIRST
    // (static image or animated video poster), falling back to Steam profile theme -> avatar.
    if (isProfileRootRoute() && document.querySelector(".profile_page")) {
      const ownUrl = findOwnProfileUrl();
      const currentUrl = normalizeProfileUrl(location.href);
      const isOwnProfile = !!document.querySelector(".profile_header_actions a[href*='/edit']")
        || (ownUrl && currentUrl && ownUrl.toLowerCase() === currentUrl.toLowerCase());
      const { pick, bgUrl } = extractThemeFromProfileDom();
      const meta = { isOwnProfile };
      if (bgUrl) {
        loadAccent(bgUrl, bgPick => {
          if (bgPick) {
            saveSubjectProfilePalette(currentUrl, bgPick);
            if (isOwnProfile) saveProfileTheme(bgPick, currentUrl, { bgUrl, source: "wallpaper" });
            if (done) done(bgPick, meta);
          } else if (pick) {
            saveSubjectProfilePalette(currentUrl, pick);
            if (isOwnProfile) saveProfileTheme(pick, currentUrl, { source: "theme" });
            if (done) done(pick, meta);
          } else {
            fallbackAvatarAccent(p => {
              if (p) saveSubjectProfilePalette(currentUrl, p);
              if (done) done(p, meta);
            }, isOwnProfile ? currentUrl : false);
          }
        });
        return;
      }
      if (pick) {
        saveSubjectProfilePalette(currentUrl, pick);
        if (isOwnProfile) saveProfileTheme(pick, currentUrl, { source: "theme" });
        if (done) done(pick, meta);
        return;
      }
      fallbackAvatarAccent(p => {
        if (p) saveSubjectProfilePalette(currentUrl, p);
        if (done) done(p, meta);
      }, isOwnProfile ? currentUrl : false);
      return;
    }

    // On Profile Edit, invalidate cache timestamp so wallpaper changes are picked up right afterward.
    if (isProfileEditRoute() && cachedProfilePick) {
      cachedProfilePick.ts = 0;
    }

    // On a friend's profile subpages (/badges, /gamecards, /friends, /groups, etc.),
    // resolve and cache that subject profile's palette without polluting own profile cache.
    if (isProfileSubpageRoute()) {
      const subjectUrl = normalizeProfileUrl(location.href);
      const ownUrlCheck = findOwnProfileUrl();
      if (subjectUrl && (!ownUrlCheck || subjectUrl.toLowerCase() !== ownUrlCheck.toLowerCase())) {
        const subjCached = readSubjectProfilePalette(subjectUrl);
        if (subjCached) {
          if (done) done(subjCached, { isOwnProfile: false });
          return;
        }
        const sKey = subjectUrl.toLowerCase();
        const existingWaiters = subjectFetchInflight.get(sKey);
        if (existingWaiters) {
          if (done) existingWaiters.push(done);
          return;
        }
        const waiters = done ? [done] : [];
        subjectFetchInflight.set(sKey, waiters);
        const finishSubject = res => {
          const list = subjectFetchInflight.get(sKey) || [];
          subjectFetchInflight.delete(sKey);
          const chosen = res || cachedProfilePick;
          for (const cb of list) {
            try { cb(chosen, { isOwnProfile: false }); } catch (e) {}
          }
        };
        fetch(subjectUrl, { credentials: "same-origin" })
          .then(res => (res.ok ? res.text() : ""))
          .then(html => {
            const { pick, bgUrl } = extractThemeFromProfileHtml(html);
            if (bgUrl) {
              loadAccent(bgUrl, bgPick => {
                const chosen = bgPick || pick;
                if (chosen) saveSubjectProfilePalette(subjectUrl, chosen);
                finishSubject(chosen || cachedProfilePick);
              });
              return;
            }
            if (pick) {
              saveSubjectProfilePalette(subjectUrl, pick);
              finishSubject(pick);
              return;
            }
            finishSubject(cachedProfilePick);
          })
          .catch(() => finishSubject(cachedProfilePick));
        return;
      }
    }

    const ownUrl = findOwnProfileUrl();
    const isFresh = !!(
      cachedProfilePick &&
      cachedProfilePick.ts &&
      Date.now() - cachedProfilePick.ts < PROFILE_THEME_TTL &&
      (!ownUrl || !cachedProfilePick.url || cachedProfilePick.url.toLowerCase() === ownUrl.toLowerCase())
    );
    if (isFresh) {
      if (done) done(cachedProfilePick);
      return;
    }
    // Deliver cached palette immediately so there is zero default-purple flash while refreshing.
    if (cachedProfilePick && done) done(cachedProfilePick);

    if (!ownUrl || !isCommunityHost()) {
      fallbackAvatarAccent(done, "");
      return;
    }
    if (profileThemeFetching) {
      if (done) profileThemeWaiters.push(done);
      return;
    }
    profileThemeFetching = true;
    if (done) profileThemeWaiters.push(done);
    const finishFetch = pick => {
      profileThemeFetching = false;
      const list = profileThemeWaiters;
      profileThemeWaiters = [];
      for (const cb of list) {
        try { cb(pick || cachedProfilePick); } catch (e) {}
      }
    };
    fetch(ownUrl, { credentials: "same-origin" })
      .then(res => (res.ok ? res.text() : ""))
      .then(html => {
        const { pick, bgUrl } = extractThemeFromProfileHtml(html);
        // Priority 1: actual user profile wallpaper (static or animated video poster).
        if (bgUrl) {
          loadAccent(bgUrl, bgPick => {
            if (bgPick) {
              saveProfileTheme(bgPick, ownUrl, { bgUrl, source: "wallpaper" });
              finishFetch(bgPick);
            } else if (pick) {
              saveProfileTheme(pick, ownUrl, { source: "theme" });
              finishFetch(pick);
            } else {
              fallbackAvatarAccent(finishFetch, ownUrl);
            }
          });
          return;
        }
        // Priority 2: Steam built-in / custom profile color theme.
        if (pick) {
          saveProfileTheme(pick, ownUrl, { source: "theme" });
          finishFetch(pick);
          return;
        }
        // Priority 3: Profile avatar fallback.
        fallbackAvatarAccent(finishFetch, ownUrl);
      })
      .catch(() => fallbackAvatarAccent(finishFetch, ownUrl));
  };

  let listingPendingTimer = 0;
  const setListingPending = pending => {
    if (listingPendingTimer) { clearTimeout(listingPendingTimer); listingPendingTimer = 0; }
    if (pending) {
      if (!root.hasAttribute("data-faded-listing-pending")) {
        root.setAttribute("data-faded-listing-pending", "1");
      }
      listingPendingTimer = setTimeout(() => {
        listingPendingTimer = 0;
        root.removeAttribute("data-faded-listing-pending");
      }, 3500);
    } else if (root.hasAttribute("data-faded-listing-pending")) {
      root.removeAttribute("data-faded-listing-pending");
    }
  };

  const syncCommunityWallpaperFlag = () => {
    const onComm = isCommunityHost();
    const p = location.pathname || "";
    const s = location.search || "";
    const profileMedia = syncProfileSeamlessDom();
    const hasProfilePageEl = Boolean(document.querySelector(".profile_page"));
    const hasProfileBgClass = Boolean(document.querySelector(".profile_page.has_profile_background"));
    const hasRealProfileBg = profileMedia.bgMode === "profile-media"
      || hasProfileBgClass
      || (!hasProfilePageEl && Boolean(document.body?.classList.contains("has_profile_background")));
    const enable = onComm && !isMarketAnyRoute() && !hasRealProfileBg;
    root.classList.toggle("faded-comm-wallpaper", enable);

    // Lightweight URL-derived page-scope flags eliminate all root/body :has() selectors in Community CSS
    const isBroadcasts = onComm && (/[?&]subsection=broadcasts\b/i.test(s) || /^\/broadcast(\/|$)/i.test(p) || /^\/app\/\d+\/broadcasts(\/|$)/i.test(p));
    root.classList.toggle("faded-comm-home", onComm && /^\/?$/i.test(p) && !isBroadcasts);
    root.classList.toggle("faded-comm-notifications", onComm && /^\/(?:id|profiles)\/[^/]+\/notifications(\/|$)/i.test(p));
    root.classList.toggle("faded-comm-apphub", onComm && /^\/app\/\d+(\/|$)/i.test(p));
    root.classList.toggle("faded-comm-activity", onComm && /^\/(?:id|profiles)\/[^/]+\/home(\/|$)/i.test(p));
    root.classList.toggle("faded-comm-discussions", onComm && /(?:^\/discussions(\/|$)|\/discussions(\/|$)|\/tradingforum(\/|$))/i.test(p));
    root.classList.toggle("faded-comm-workshop", onComm && /(?:^\/workshop(\/|$)|^\/app\/\d+\/workshop(\/|$)|^\/sharedfiles(\/|$))/i.test(p));
    root.classList.toggle("faded-comm-filedetails", onComm && /^\/sharedfiles\/filedetails(\/|$)/i.test(p));
    root.classList.toggle("faded-comm-broadcasts", isBroadcasts);
    root.classList.toggle("faded-comm-badges", onComm && /^\/(?:id|profiles)\/[^/]+\/(?:badges|gamecards)(\/|$)/i.test(p));
    root.classList.toggle("faded-comm-gamecards", onComm && /^\/(?:id|profiles)\/[^/]+\/gamecards\/\d+(?:\/|$)/i.test(p));
    root.classList.toggle("faded-comm-friendsthatplay", onComm && /^\/(?:id|profiles)\/[^/]+\/friendsthatplay(\/|$)/i.test(p));
    root.classList.toggle("faded-comm-event", onComm && /(?:\/announcements\/detail\/|\/partnerevents\/)/i.test(p));
    root.classList.toggle("faded-newshub", isStoreNewsRoute());
    root.classList.toggle("faded-points", isStorePointsRoute());
    lastSeamlessMedia = profileMedia;
    return profileMedia;
  };

  const apply = (pick, route, opts = {}) => {
    if (!pick || LOCKED()) return;
    setListingPending(false);
    currentPick = pick;
    const second = TWO_TONE() ? (pick.second || "") : "";
    const mid = TWO_TONE() ? (pick.mid || "") : "";
    root.style.setProperty("--gd-accent", pick.accent);
    root.style.setProperty("--gd-accent-ink", pick.ink);
    if (second) root.style.setProperty("--gd-accent-2", second);
    else root.style.removeProperty("--gd-accent-2");
    if (mid) root.style.setProperty("--gd-accent-mid", mid);
    else root.style.removeProperty("--gd-accent-mid");
    if ((opts && opts.isProfileWallpaper) || isProfilePageRoute()) setProfileVars(pick);
    else if (cachedProfilePick) setProfileVars(cachedProfilePick);
    if (typeof window.__fadedSyncDynamicAccent === "function") {
      try { window.__fadedSyncDynamicAccent(); } catch (e) {}
    }
    const profileMedia = syncProfileSeamlessDom();
    const { cutIn, cutOut } = profileMedia.cutout ? applyCutoutVars(profileMedia) : { cutIn: 0, cutOut: 0 };
    const activeVid = profileMedia.mediaKind === "animated"
      ? document.querySelector(".profile_animated_background video")
      : null;
    lastAppliedIsOwn = Boolean(opts && opts.isProfileWallpaper);
    const clientW = readWebClientWidth();
    const clientH = readWebCanvasHeight();
    lastSentViewportKey = `${clientW}|${clientH}|${cutIn}|${cutOut}|${Math.round((window.devicePixelRatio || 1) * 100)}`;
    lastSentMediaKey = buildMediaSyncKey(profileMedia, route, clientW, clientH, cutIn, cutOut);
    const message = {
      type: "faded-visible-screen-accent",
      route,
      host: location.hostname,
      accent: pick.accent,
      ink: pick.ink,
      second,
      mid,
      isProfileWallpaper: lastAppliedIsOwn,
      bgUrl: (lastAppliedIsOwn && cachedProfilePick?.bgUrl) ? cachedProfilePick.bgUrl : "",
      bgMode: profileMedia.bgMode || "gradient",
      bgImg: profileMedia.bgImg || "",
      bgVideoWebm: profileMedia.bgVideoWebm || "",
      bgVideoMp4: profileMedia.bgVideoMp4 || "",
      bgPoster: profileMedia.bgPoster || "",
      clientW,
      clientH,
      cutIn,
      cutOut,
      cutout: Boolean(profileMedia.cutout),
      fullWidth: Boolean(profileMedia.fullWidth),
      currentTime: activeVid && Number.isFinite(activeVid.currentTime) ? activeVid.currentTime : null,
      sentAt: activeVid ? Date.now() : 0,
    };
    postToParentChannels("faded-visible-screen-accent", message);
    lastSentAt = Date.now();
  };
  const clearPageAccent = () => {
    root.style.removeProperty("--gd-accent");
    root.style.removeProperty("--gd-accent-ink");
    root.style.removeProperty("--gd-accent-2");
    root.style.removeProperty("--gd-accent-mid");
    if (typeof window.__fadedSyncDynamicAccent === "function") {
      try { window.__fadedSyncDynamicAccent(); } catch (e) {}
    }
  };

  let lastKey = "", lastRoute = "", queued = 0, lastScanAt = 0, lastSentAt = 0, currentPick = null, wasLocked = false, wasProfileTheme = true;
  let lastScrollAt = 0;

  // Detect Steam's React 19 full-document SSR (Market / Store) so we never mutate
  // <html> attributes before hydrateRoot(document, ...) finishes (prevents React #418).
  const isSsrDoc = () => Boolean(
    document.getElementById("CommunityTemplate") ||
    document.getElementById("StoreTemplate") ||
    document.getElementById("valve-ssr-data") ||
    document.querySelector("script#_R_")
  );
  const isReactDocHydrated = () => {
    if (!isSsrDoc()) return true;
    return Object.keys(root).some(k => k.startsWith("__reactFiber$") || k.startsWith("__reactProps$"))
      || Object.keys(document).some(k => k.startsWith("__reactContainer$"));
  };
  const whenSsrReady = fn => {
    if (isReactDocHydrated()) {
      if (isSsrDoc()) setTimeout(fn, 16);
      else fn();
      return;
    }
    const deadline = Date.now() + 1800;
    const waitHydrate = () => {
      if (isReactDocHydrated() || Date.now() >= deadline) setTimeout(fn, 16);
      else setTimeout(waitHydrate, 40);
    };
    setTimeout(waitHydrate, 40);
  };

  const applyInitialRouteAccent = () => {
    const initialMedia = syncCommunityWallpaperFlag();
    const route = location.pathname + location.search;
    if (LOCKED() || !USE_PROFILE_THEME()) {
      postTopbarMediaSync(initialMedia, route);
    }
    // On Market Listing pages, apply cached locked item palette in 0ms if already known;
    // otherwise hold neutral obsidian until the primary item image decodes once.
    if (isMarketListingRoute()) {
      const cachedListing = !LOCKED() ? readCachedListingAccent(location.pathname) : null;
      if (cachedListing) {
        lastRoute = route;
        lockedListingRoute = route;
        lockedListingPick = cachedListing;
        lastKey = `${route}|locked:${cachedListing.accent}`;
        appliedListingSrc = cachedListing.src || "";
        appliedListingBase = listingItemBase(location.pathname);
        apply(cachedListing, route);
      } else {
        clearPageAccent();
        setListingPending(true);
      }
      return;
    }
    // On Market Home (/market/), apply a single fixed palette immediately and lock it.
    if (isMarketAnyRoute()) {
      if (LOCKED() || !USE_PROFILE_THEME()) {
        clearPageAccent();
      } else if (cachedProfilePick) {
        lastRoute = route;
        lockedHomeRoute = route;
        lockedHomePick = cachedProfilePick;
        lockedHomeHasLock = true;
        lastKey = `${route}|market-home:${cachedProfilePick.accent}`;
        apply(cachedProfilePick, route, { isProfileWallpaper: true });
      }
      return;
    }
    // On Steam Points Shop (/points*), general News Hub, and Store pages without a poster yet,
    // paint cached profile wallpaper in 0ms so Store stays seamless with TopBar.
    if (isStoreHost() && cachedProfilePick && !LOCKED() && USE_PROFILE_THEME()) {
      apply(cachedProfilePick, route, { isProfileWallpaper: true });
      return;
    }
    // On friend profiles & subpages, paint cached subject palette in 0ms to avoid own-profile flash.
    if ((isProfileRootRoute() || isProfileSubpageRoute()) && !LOCKED() && USE_PROFILE_THEME()) {
      const subjUrl = normalizeProfileUrl(location.href);
      const subjPick = subjUrl ? readSubjectProfilePalette(subjUrl) : null;
      if (subjPick) {
        const ownUrl = findOwnProfileUrl();
        const isOwn = !!(ownUrl && subjUrl.toLowerCase() === ownUrl.toLowerCase());
        apply(subjPick, route, { isProfileWallpaper: isOwn });
        return;
      }
    }
    // On all other Community pages, paint cached profile wallpaper immediately.
    if (isCommunityHost() && cachedProfilePick && !LOCKED() && USE_PROFILE_THEME()) {
      apply(cachedProfilePick, route, { isProfileWallpaper: true });
    }
  };
  if (!isSsrDoc()) applyInitialRouteAccent();

  const scan = (immediate = false) => {
    queued = 0;
    if (document.hidden) return;
    const scannedMedia = syncCommunityWallpaperFlag();
    const route = location.pathname + location.search;
    const onListing = isMarketListingRoute();
    const onMarket = isMarketAnyRoute();
    const onMarketHome = onMarket && !onListing;
    const onCommunity = isCommunityHost();
    if (route !== lastRoute) {
      lastRoute = route;
      lastKey = "";
      currentPick = null;
      lastScrollAt = 0;
      lockedListingRoute = "";
      lockedListingPick = null;
      lockedHomeRoute = "";
      lockedHomePick = null;
      lockedHomeHasLock = false;
      if (onListing) {
        const cachedListing = !LOCKED() ? readCachedListingAccent(location.pathname) : null;
        if (cachedListing) {
          lockedListingRoute = route;
          lockedListingPick = cachedListing;
          lastKey = `${route}|locked:${cachedListing.accent}`;
          appliedListingSrc = cachedListing.src || "";
          appliedListingBase = listingItemBase(location.pathname);
          staleListingSrc = "";
          apply(cachedListing, route);
          return;
        }
        staleListingSrc = (appliedListingSrc && appliedListingBase && listingItemBase(location.pathname) !== appliedListingBase)
          ? appliedListingSrc : "";
        routeChangedAt = Date.now();
        clearPageAccent();
        setListingPending(true);
      } else if (onCommunity) {
        setListingPending(false);
        staleListingSrc = "";
        appliedListingSrc = "";
        appliedListingBase = "";
      } else {
        setListingPending(false);
        staleListingSrc = "";
        appliedListingSrc = "";
        appliedListingBase = "";
        clearPageAccent();
      }
    }
    // Never measure the page while it is scrolling: layout reads + canvas sampling mid-scroll
    // are what made it stutter. Wait until the scroll has been still for a moment (except
    // right after a Market listing navigation where SPA scrollTo(0, 0) fires automatically).
    const sinceScroll = Date.now() - lastScrollAt;
    const allowFastSync = onListing && (immediate || (!currentPick && Date.now() - routeChangedAt < 1500));
    if (!onMarket && !allowFastSync && sinceScroll < 220) { queued = setTimeout(scan, 220 - sinceScroll); return; }
    if (LOCKED()) {
      clearPageAccent();
      currentPick = null;
      lockedListingRoute = "";
      lockedListingPick = null;
      lockedHomeRoute = "";
      lockedHomePick = null;
      lockedHomeHasLock = false;
      wasLocked = true;
      postTopbarMediaSync(scannedMedia, route);
      return;
    }
    if (wasLocked) { wasLocked = false; lastKey = ""; }

    // Locked Market Listing: hold primary item palette rock-solid for this route
    // (never re-sample on scroll, ticker updates, or case contents card injection).
    if (onListing && lockedListingRoute === route && lockedListingPick) {
      const varsMissing = root.style.getPropertyValue("--gd-accent").trim() !== lockedListingPick.accent;
      if (varsMissing || Date.now() - lastSentAt > 3000) {
        apply(lockedListingPick, route);
      }
      return;
    }

    const elapsed = Date.now() - lastScanAt;
    const minGap = (onListing && !currentPick) ? (immediate ? 0 : 25) : 60;
    if (elapsed < minGap) {
      queued = setTimeout(() => scan(immediate), minGap - elapsed);
      return;
    }
    lastScanAt = Date.now();
    if (onCommunity) {
      const useProfile = USE_PROFILE_THEME();
      if (useProfile !== wasProfileTheme) {
        wasProfileTheme = useProfile;
        lastKey = "";
        lockedHomeHasLock = false;
        lockedHomeRoute = "";
        lockedHomePick = null;
      }
      // Locked Market Home: keep a single fixed palette (profile wallpaper or Faded theme)
      // with zero adaptive shifts on scroll, hover, or ticker ticks.
      if (onMarketHome && lockedHomeHasLock && lockedHomeRoute === route) {
        if (lockedHomePick) {
          const varsMissing = root.style.getPropertyValue("--gd-accent").trim() !== lockedHomePick.accent;
          if (varsMissing || Date.now() - lastSentAt > 3000) {
            apply(lockedHomePick, route, { isProfileWallpaper: true });
          }
        } else {
          clearPageAccent();
        }
        return;
      }
      if (!useProfile) {
        if (!onListing) {
          clearPageAccent();
          currentPick = null;
          postTopbarMediaSync(scannedMedia, route);
          if (onMarketHome) {
            lockedHomeRoute = route;
            lockedHomePick = null;
            lockedHomeHasLock = true;
          }
          return;
        }
      } else {
        ensureProfileAccent((profilePick, meta) => {
          const isOwn = !meta || meta.isOwnProfile !== false;
          if (!isMarketListingRoute() && USE_PROFILE_THEME() && profilePick && route === location.pathname + location.search) {
            const pKey = `${route}|profile:${profilePick.accent}|${profilePick.second || ""}|${profilePick.mid || ""}|${isOwn ? "own" : "other"}`;
            const varsMissing = root.style.getPropertyValue("--gd-accent").trim() !== profilePick.accent
              || root.style.getPropertyValue("--faded-profile-accent").trim() !== profilePick.accent;
            if (isMarketAnyRoute()) {
              lockedHomeRoute = route;
              lockedHomePick = profilePick;
              lockedHomeHasLock = true;
            }
            if (varsMissing || pKey !== lastKey || Date.now() - lastSentAt > 3000) {
              lastKey = pKey;
              apply(profilePick, route, { isProfileWallpaper: isOwn });
            }
          }
        });
        if (!onListing) return;
      }
    }
    if (onListing) {
      if (isMarketBetaLoading()) {
        if (!queued) queued = setTimeout(scan, 50);
        return;
      }
      const { found, sawPending, sawStale } = findListingHeroVisual();
      if (!found.length) {
        if ((sawPending || sawStale) && !queued) queued = setTimeout(scan, 50);
        return;
      }
      const item = found[0];
      const key = `${route}|${item.key}`;
      if (key === lastKey) {
        const missingLive = currentPick && root.style.getPropertyValue("--gd-accent").trim() !== currentPick.accent;
        if (currentPick && (missingLive || Date.now() - lastSentAt > 3000)) apply(currentPick, route);
        return;
      }
      lastKey = key;
      const domReady = typeof item.element.decode === "function"
        ? item.element.decode().catch(() => {})
        : Promise.resolve();
      const accentReady = new Promise(resolve => loadAccent(item.src, resolve, true));
      Promise.all([domReady, accentReady]).then(([, result]) => {
        if (key !== lastKey || !item.element.isConnected) return;
        if (route !== location.pathname + location.search) return;
        if (isMarketBetaLoading()) { lastKey = ""; schedule(); return; }
        const chosen = result || cachedProfilePick;
        if (!chosen) return;
        requestAnimationFrame(() => {
          if (key !== lastKey || !item.element.isConnected) return;
          if (route !== location.pathname + location.search) return;
          appliedListingSrc = item.src;
          appliedListingBase = listingItemBase(location.pathname);
          staleListingSrc = "";
          lockedListingRoute = route;
          lockedListingPick = chosen;
          if (result) saveCachedListingAccent(location.pathname, chosen, item.src);
          apply(chosen, route, { isProfileWallpaper: !result });
        });
      });
      return;
    }
    if (isStoreHost()) {
      // Steam News Hub (/news*): sync /news/app/<id> to that game's hero/header art
      // and general /news to the user's Steam profile wallpaper (seamless with TopBar).
      if (isStoreNewsRoute()) {
        const newsAppId = storeNewsAppId();
        if (newsAppId) {
          const heroUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${newsAppId}/library_hero.jpg`;
          const hdrUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${newsAppId}/header.jpg`;
          const key = `${route}|news-app:${newsAppId}`;
          if (key === lastKey) {
            if (currentPick && Date.now() - lastSentAt > 3000) apply(currentPick, route);
            return;
          }
          lastKey = key;
          loadAccent(heroUrl, result => {
            if (key !== lastKey || route !== location.pathname + location.search) return;
            if (result) { apply(result, route); return; }
            loadAccent(hdrUrl, res2 => {
              if (key !== lastKey || route !== location.pathname + location.search) return;
              if (res2) apply(res2, route);
            });
          });
          return;
        }
        ensureStoreProfileWallpaper(profilePick => {
          if (isStoreNewsRoute() && !storeNewsAppId() && profilePick && route === location.pathname + location.search) {
            const pKey = `${route}|news-profile:${profilePick.accent}|${profilePick.second || ""}|${profilePick.mid || ""}`;
            const varsMissing = root.style.getPropertyValue("--gd-accent").trim() !== profilePick.accent;
            if (varsMissing || pKey !== lastKey || Date.now() - lastSentAt > 3000) {
              lastKey = pKey;
              apply(profilePick, route, { isProfileWallpaper: true });
            }
          }
        });
        return;
      }
      // Steam Points Shop (/points*): keep a single fixed profile-wallpaper (or Faded
      // preset) palette seamlessly synced with TopBar — zero scroll re-sampling.
      if (isStorePointsRoute()) {
        if (!USE_PROFILE_THEME()) {
          clearPageAccent();
          currentPick = null;
          lastKey = `${route}|points-fixed`;
          postTopbarMediaSync(EMPTY_PROFILE_MEDIA, route);
          return;
        }
        ensureStoreProfileWallpaper(profilePick => {
          if (isStorePointsRoute() && profilePick && route === location.pathname + location.search) {
            const pKey = `${route}|points-profile:${profilePick.accent}|${profilePick.second || ""}|${profilePick.mid || ""}`;
            const varsMissing = root.style.getPropertyValue("--gd-accent").trim() !== profilePick.accent;
            if (varsMissing || pKey !== lastKey || Date.now() - lastSentAt > 3000) {
              lastKey = pKey;
              apply(profilePick, route, { isProfileWallpaper: true });
            }
          }
        });
        return;
      }
      const applyStoreProfileFallback = () => {
        if (!USE_PROFILE_THEME()) {
          clearPageAccent();
          currentPick = null;
          postTopbarMediaSync(EMPTY_PROFILE_MEDIA, route);
          return;
        }
        ensureStoreProfileWallpaper(profilePick => {
          if (isStoreHost() && profilePick && route === location.pathname + location.search) {
            const pKey = `${route}|store-profile:${profilePick.accent}|${profilePick.second || ""}|${profilePick.mid || ""}`;
            const varsMissing = root.style.getPropertyValue("--gd-accent").trim() !== profilePick.accent;
            if (varsMissing || pKey !== lastKey || Date.now() - lastSentAt > 3000) {
              lastKey = pKey;
              apply(profilePick, route, { isProfileWallpaper: true });
            }
          } else if (!profilePick && !currentPick) {
            clearPageAccent();
          }
        });
      };
      // Never crawl Store Home/Search/Wishlist DOM or call getImageData() on live videos:
      // sample only the single static header/featured poster image once per view, falling
      // back to the user's profile wallpaper palette (never static #8B7FF0).
      const poster = isStoreAppRoute() ? findStoreAppPoster() : findStoreFeaturedPoster();
      if (!poster) {
        const bgPick = extractPageBgPalette();
        if (bgPick) {
          const bgKey = `${route}|store-bg:${bgPick.accent}`;
          if (bgKey !== lastKey) { lastKey = bgKey; apply(bgPick, route); }
        } else {
          applyStoreProfileFallback();
        }
        return;
      }
      const key = `${route}|store:${poster.key}`;
      if (key === lastKey) {
        if (currentPick && Date.now() - lastSentAt > 3000) apply(currentPick, route);
        return;
      }
      lastKey = key;
      loadAccent(poster.src, result => {
        if (key !== lastKey || route !== location.pathname + location.search) return;
        if (result) apply(result, route);
        else applyStoreProfileFallback();
      });
      return;
    }
    const visuals = findVisuals();
    if (!visuals.length) {
      const bgPick = extractPageBgPalette();
      if (bgPick) {
        const bgKey = `${route}|bg:${bgPick.accent}`;
        if (bgKey !== lastKey) { lastKey = bgKey; apply(bgPick, route); }
      }
      return;
    }
    const tryNext = (index, key) => {
      if (key !== lastKey) return;
      if (index >= visuals.length) return;
      const item = visuals[index];
      let pick = null;
      if (item.direct) pick = accentFrom(item.direct);
      if (pick) { apply(pick, route); return; }
      if (!item.src) { tryNext(index + 1, key); return; }
      loadAccent(item.src, result => {
        if (key !== lastKey) return;
        if (result) apply(result, route); else tryNext(index + 1, key);
      });
    };
    const key = `${route}|${visuals[0].key}`;
    if (key === lastKey) {
      if (currentPick && Date.now() - lastSentAt > 3000) apply(currentPick, route);
      return;
    }
    lastKey = key;
    tryNext(0, key);
  };
  const schedule = (fromScroll = false) => {
    if (queued || document.hidden) return;
    const fastListing = !fromScroll && isMarketListingRoute() && (!currentPick || location.pathname + location.search !== lastRoute);
    const minGap = fastListing ? 25 : (fromScroll ? 240 : 120);
    const wait = Math.max(fastListing ? 16 : 40, minGap - (Date.now() - lastScanAt));
    queued = setTimeout(scan, wait);
  };
  const scanNow = () => {
    if (document.hidden) return;
    if (queued) { clearTimeout(queued); queued = 0; }
    scan(true);
  };

  const onStore = isStoreHost();
  const OWN_UI_SELECTOR = ".faded-mkt-ticker, .faded-mkt-analyzer, .faded-mkt-panel, .faded-mkt-orb, .faded-mkt-card-tools, .faded-case-price-row, .faded-url-capsule, [data-faded-case-contents-section], [data-faded-case-grid], [data-faded-case-card], [data-faded-case-rare-card]";
  const onGlobalScroll = () => {
    if (isMarketAnyRoute()) return;
    lastScrollAt = Date.now();
    schedule(true);
  };
  const onGlobalResize = () => {
    if (isMarketRouteLocked()) return;
    schedule(false);
  };
  const onGlobalPopstate = () => schedule(false);
  if (!onStore) {
    addEventListener("scroll", onGlobalScroll, { capture: true, passive: true });
    addEventListener("resize", onGlobalResize, { passive: true });
  }
  addEventListener("popstate", onGlobalPopstate);
  let canvasReleaseTimer = 0;
  const onGlobalVis = () => {
    if (document.hidden) {
      if (!canvasReleaseTimer) canvasReleaseTimer = setTimeout(() => { canvasReleaseTimer = 0; if (document.hidden) releaseSampleCanvases(); }, 5000);
    } else {
      if (canvasReleaseTimer) { clearTimeout(canvasReleaseTimer); canvasReleaseTimer = 0; }
      lastSentAt = 0;
      lastSentMediaKey = "";
      schedule(false);
    }
  };
  const onVisualSettingPage = () => {
    _optCache = null;
    _optAt = 0;
    lastSentMediaKey = "";
    lastHeaderContrastKey = "";
    if (isProfileRootRoute()) syncProfileHeaderContrast(extractProfileMediaFromDom());
    else clearProfileHeaderContrast();
    schedule(false);
  };
  document.addEventListener("visibilitychange", onGlobalVis, { passive: true });
  addEventListener("faded-visual-setting", onVisualSettingPage);
  addEventListener("pagehide", () => {
    if (!onStore) {
      removeEventListener("scroll", onGlobalScroll, true);
      removeEventListener("resize", onGlobalResize);
    }
    removeEventListener("popstate", onGlobalPopstate);
    removeEventListener("faded-visual-setting", onVisualSettingPage);
    document.removeEventListener("visibilitychange", onGlobalVis);
    if (queued) { clearTimeout(queued); queued = 0; }
    if (canvasReleaseTimer) { clearTimeout(canvasReleaseTimer); canvasReleaseTimer = 0; }
    releaseSampleCanvases();
  }, { once: true });
  const observer = new MutationObserver(records => {
    const curRoute = location.pathname + location.search;
    if (curRoute !== lastRoute) { schedule(false); return; }
    if (isMarketRouteLocked()) return;
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      if (r.type === "childList" && !r.addedNodes.length) continue;
      if (r.target === root && r.attributeName === "style") continue;
      if (r.target && r.target.closest && r.target.closest(OWN_UI_SELECTOR)) continue;
      schedule(false);
      return;
    }
  });
  let pollTimer = 0;
  const start = () => {
    if (isSsrDoc()) applyInitialRouteAccent();
    if (onStore) {
      // Store pages stay lightweight: sample once on load (and event-driven route checks on News Hub)
      schedule(false);
      if (isStoreAppRoute()) setTimeout(() => schedule(false), 900);
      if (isStoreNewsRoute()) {
        let newsCheckT1 = 0, newsCheckT2 = 0;
        const checkNewsRoute = () => {
          if (document.hidden) return;
          const rNow = location.pathname + location.search;
          if (rNow !== lastRoute || !currentPick) schedule(false);
        };
        const onNewsClick = () => {
          if (newsCheckT1) clearTimeout(newsCheckT1);
          if (newsCheckT2) clearTimeout(newsCheckT2);
          newsCheckT1 = setTimeout(() => { newsCheckT1 = 0; checkNewsRoute(); }, 180);
          newsCheckT2 = setTimeout(() => { newsCheckT2 = 0; checkNewsRoute(); }, 700);
        };
        const newsHost = document.getElementById("StoreTemplate");
        let newsMo = null;
        if (newsHost) {
          newsMo = new MutationObserver(() => checkNewsRoute());
          newsMo.observe(newsHost, { childList: true, subtree: true });
        }
        addEventListener("hashchange", checkNewsRoute);
        document.addEventListener("click", onNewsClick, { capture: true, passive: true });
        addEventListener("pagehide", () => {
          newsMo?.disconnect();
          if (newsCheckT1) { clearTimeout(newsCheckT1); newsCheckT1 = 0; }
          if (newsCheckT2) { clearTimeout(newsCheckT2); newsCheckT2 = 0; }
          if (canvasReleaseTimer) { clearTimeout(canvasReleaseTimer); canvasReleaseTimer = 0; }
          removeEventListener("hashchange", checkNewsRoute);
          document.removeEventListener("click", onNewsClick, true);
          releaseSampleCanvases();
        }, { once: true });
      }
      return;
    }
    const postTopbarVideoSync = (vid) => {
      if (!vid || document.hidden) return;
      const payload = {
        type: "faded-topbar-video-sync",
        route: location.pathname + location.search,
        host: location.hostname,
        currentTime: Number.isFinite(vid.currentTime) ? vid.currentTime : 0,
        paused: Boolean(vid.paused),
        sentAt: Date.now(),
      };
      try {
        const bridge = window.SteamClient && window.SteamClient.BrowserView;
        if (bridge && typeof bridge.PostMessageToParent === "function") {
          bridge.PostMessageToParent("faded-topbar-video-sync", JSON.stringify(payload));
        }
      } catch {}
    };
    let syncedVid = null, videoSyncTimer = 0;
    const stopVideoDriftTimer = () => {
      if (videoSyncTimer) { clearInterval(videoSyncTimer); videoSyncTimer = 0; }
    };
    const startVideoDriftTimer = () => {
      if (videoSyncTimer || document.hidden || !syncedVid || !syncedVid.isConnected || syncedVid.paused) return;
      videoSyncTimer = setInterval(() => {
        if (document.hidden || !syncedVid || !syncedVid.isConnected || syncedVid.paused) {
          stopVideoDriftTimer();
          return;
        }
        postTopbarVideoSync(syncedVid);
      }, 15000);
    };
    const onVidEvent = () => {
      if (!syncedVid) return;
      postTopbarVideoSync(syncedVid);
      if (syncedVid.paused) stopVideoDriftTimer();
      else startVideoDriftTimer();
    };
    const onVidPause = () => {
      stopVideoDriftTimer();
      if (syncedVid) postTopbarVideoSync(syncedVid);
    };
    const detachProfileVideoSync = () => {
      stopVideoDriftTimer();
      if (syncedVid) {
        syncedVid.removeEventListener("playing", onVidEvent);
        syncedVid.removeEventListener("loadedmetadata", onVidEvent);
        syncedVid.removeEventListener("seeked", onVidEvent);
        syncedVid.removeEventListener("pause", onVidPause);
        syncedVid = null;
      }
    };
    const syncProfileVideoClock = () => {
      const vid = document.querySelector(".profile_animated_background video");
      if (!vid) { detachProfileVideoSync(); return; }
      if (vid !== syncedVid) {
        detachProfileVideoSync();
        syncedVid = vid;
        vid.addEventListener("playing", onVidEvent, { passive: true });
        vid.addEventListener("loadedmetadata", onVidEvent, { passive: true });
        vid.addEventListener("seeked", onVidEvent, { passive: true });
        vid.addEventListener("pause", onVidPause, { passive: true });
        postTopbarVideoSync(vid);
        startVideoDriftTimer();
      }
    };
    const syncReportModalNav = (modal) => {
      const rep = modal.querySelector(".report_profile_ctn");
      if (!rep) return;
      const nav = rep.querySelector(".report_profile_nav_ctn");
      if (!nav) return;
      const txtCtn = rep.querySelector(".report_txt_ctn");
      const submitInsideTxt = txtCtn ? txtCtn.querySelector("#btn_submit_report") : null;
      if (submitInsideTxt) {
        const oldInNav = nav.querySelector("#btn_submit_report");
        if (oldInNav && oldInNav !== submitInsideTxt) oldInNav.remove();
        nav.appendChild(submitInsideTxt);
      } else if (!txtCtn) {
        const oldInNav = nav.querySelector("#btn_submit_report");
        if (oldInNav) oldInNav.remove();
      }
    };
    const ensureNewModalClose = () => {
      const modals = document.querySelectorAll(".newmodal");
      for (const modal of modals) {
        const titleEl = modal.querySelector(".newmodal_header .title_text");
        const isReport = Boolean(modal.querySelector(".report_profile_ctn"));
        const isHeadless = isReport || (Boolean(titleEl) && !titleEl.textContent.trim());
        modal.classList.toggle("faded-modal-headless", isHeadless);
        const targetHost = isHeadless
          ? modal
          : (modal.querySelector(".newmodal_header") || modal.querySelector(".newmodal_header_border") || modal);
        let closeBtn = modal.querySelector(".newmodal_close");
        if (!closeBtn) {
          closeBtn = document.createElement("div");
          closeBtn.className = "newmodal_close";
          closeBtn.setAttribute("role", "button");
          closeBtn.setAttribute("tabindex", "0");
          closeBtn.setAttribute("aria-label", "Close");
          const dismiss = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            try {
              if (window.CModal && typeof window.CModal.DismissActiveModal === "function") {
                window.CModal.DismissActiveModal();
                return;
              }
            } catch {}
            const bg = document.querySelector(".newmodal_background");
            if (bg) bg.click();
          };
          closeBtn.addEventListener("click", dismiss);
          closeBtn.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter" || ev.key === " ") dismiss(ev);
          });
          targetHost.insertBefore(closeBtn, targetHost.firstChild);
        } else if (closeBtn.parentElement !== targetHost) {
          targetHost.insertBefore(closeBtn, targetHost.firstChild);
        }
        if (isReport) syncReportModalNav(modal);
      }
    };
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    schedule(false);
    syncProfileVideoClock();
    ensureNewModalClose();
    // Heal once after initial hydration commit in case React reconciles <html> attributes
    setTimeout(() => {
      syncProfileVideoClock();
      ensureNewModalClose();
      if (LOCKED()) {
        const m = syncCommunityWallpaperFlag();
        if (isProfileRootRoute()) postTopbarMediaSync(m, location.pathname + location.search);
        return;
      }
      if (currentPick && root.style.getPropertyValue("--gd-accent").trim() !== currentPick.accent) {
        syncCommunityWallpaperFlag();
        apply(currentPick, location.pathname + location.search, { isProfileWallpaper: isCommunityHost() && !isMarketListingRoute() });
      }
    }, 650);
    // Event-driven root style heal (subtree: false, zero permanent 3s polling)
    let rootHealTimer = 0, commClickT = 0, modalCloseT1 = 0, modalCloseT2 = 0, resizeSyncT = 0;
    const rootHealMo = new MutationObserver(() => {
      if (document.hidden || LOCKED() || !currentPick) return;
      if (root.style.getPropertyValue("--gd-accent").trim() === currentPick.accent) return;
      if (rootHealTimer) return;
      rootHealTimer = setTimeout(() => {
        rootHealTimer = 0;
        if (document.hidden || LOCKED() || !currentPick) return;
        if (root.style.getPropertyValue("--gd-accent").trim() !== currentPick.accent) {
          syncCommunityWallpaperFlag();
          apply(currentPick, location.pathname + location.search, { isProfileWallpaper: isCommunityHost() && !isMarketListingRoute() && lastAppliedIsOwn });
        }
      }, 120);
    });
    rootHealMo.observe(root, { attributes: true, attributeFilter: ["style"] });
    const checkCommRoute = () => {
      if (document.hidden) return;
      syncProfileVideoClock();
      ensureNewModalClose();
      const route = location.pathname + location.search;
      if (route !== lastRoute || /\/inventory(?:\/|$)/i.test(location.pathname)) schedule(false);
    };
    const onCommVis = () => {
      if (document.hidden) {
        stopVideoDriftTimer();
      } else if (syncedVid && syncedVid.isConnected) {
        postTopbarVideoSync(syncedVid);
        startVideoDriftTimer();
      }
    };
    let vpRaf = 0, dprMq = null;
    const onCommResize = () => {
      if (document.hidden) return;
      if (!vpRaf) {
        vpRaf = requestAnimationFrame(() => {
          vpRaf = 0;
          if (document.hidden) return;
          syncGlobalHeaderFlag();
          requestParentTopbarMetrics();
          if (isProfileRootRoute()) {
            const media = extractProfileMediaFromDom();
            postViewportSync(media);
          }
        });
      }
      if (LOCKED() || !isProfileRootRoute() || !currentPick) return;
      if (resizeSyncT) clearTimeout(resizeSyncT);
      resizeSyncT = setTimeout(() => {
        resizeSyncT = 0;
        if (document.hidden || LOCKED() || !isProfileRootRoute() || !currentPick) return;
        syncGlobalHeaderFlag();
        apply(currentPick, location.pathname + location.search, { isProfileWallpaper: lastAppliedIsOwn });
      }, 180);
    };
    const bindDprWatch = () => {
      if (typeof matchMedia !== "function") return;
      try {
        if (dprMq) dprMq.removeEventListener("change", onDprChange);
        dprMq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
        dprMq.addEventListener("change", onDprChange, { once: true });
      } catch (e) {}
    };
    const onDprChange = () => {
      bindDprWatch();
      onCommResize();
    };
    bindDprWatch();
    const onCommClick = (e) => {
      const ddItem = e && e.target && e.target.closest && e.target.closest("#profile_action_dropdown .popup_menu_item");
      const inModal = e && e.target && e.target.closest && e.target.closest(".newmodal");
      if (ddItem) {
        setTimeout(() => {
          try { if (typeof window.HideMenu === "function") window.HideMenu("profile_action_dropdown_link", "profile_action_dropdown"); } catch {}
          const dd = document.getElementById("profile_action_dropdown");
          if (dd) dd.style.display = "none";
        }, 0);
        if (modalCloseT1) clearTimeout(modalCloseT1);
        if (modalCloseT2) clearTimeout(modalCloseT2);
        modalCloseT1 = setTimeout(() => { modalCloseT1 = 0; ensureNewModalClose(); }, 80);
        modalCloseT2 = setTimeout(() => { modalCloseT2 = 0; ensureNewModalClose(); }, 350);
      } else if (inModal) {
        if (modalCloseT1) clearTimeout(modalCloseT1);
        if (modalCloseT2) clearTimeout(modalCloseT2);
        modalCloseT1 = setTimeout(() => { modalCloseT1 = 0; ensureNewModalClose(); }, 40);
        modalCloseT2 = setTimeout(() => { modalCloseT2 = 0; ensureNewModalClose(); }, 260);
      }
      if (commClickT) return;
      commClickT = setTimeout(() => { commClickT = 0; checkCommRoute(); }, 220);
    };
    addEventListener("hashchange", checkCommRoute);
    addEventListener("resize", onCommResize, { passive: true });
    document.addEventListener("visibilitychange", onCommVis);
    document.addEventListener("click", onCommClick, { capture: true, passive: true });
    addEventListener("pagehide", () => {
      observer.disconnect();
      rootHealMo.disconnect();
      detachProfileVideoSync();
      if (rootHealTimer) { clearTimeout(rootHealTimer); rootHealTimer = 0; }
      if (commClickT) { clearTimeout(commClickT); commClickT = 0; }
      if (modalCloseT1) { clearTimeout(modalCloseT1); modalCloseT1 = 0; }
      if (modalCloseT2) { clearTimeout(modalCloseT2); modalCloseT2 = 0; }
      if (resizeSyncT) { clearTimeout(resizeSyncT); resizeSyncT = 0; }
      if (vpRaf) { cancelAnimationFrame(vpRaf); vpRaf = 0; }
      if (dprMq) { try { dprMq.removeEventListener("change", onDprChange); } catch (e) {} dprMq = null; }
      if (queued) { clearTimeout(queued); queued = 0; }
      if (canvasReleaseTimer) { clearTimeout(canvasReleaseTimer); canvasReleaseTimer = 0; }
      removeEventListener("hashchange", checkCommRoute);
      removeEventListener("resize", onCommResize);
      document.removeEventListener("visibilitychange", onCommVis);
      document.removeEventListener("click", onCommClick, true);
      if (headerSampleCanvas) { headerSampleCanvas.width = 0; headerSampleCanvas.height = 0; headerSampleCanvas = null; headerSampleCtx = null; }
      releaseSampleCanvases();
    }, { once: true });
  };
  const boot = () => whenSsrReady(start);
  if (document.body) boot(); else addEventListener("DOMContentLoaded", boot, { once: true });
})();
