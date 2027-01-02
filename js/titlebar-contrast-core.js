// titlebar-contrast-core.js — Pure WCAG gamma-linear top-strip luminance & contrast
// decision engine for Faded's seamless profile TopBar & WebKit profile header.
// Zero DOM dependencies so it runs identically in Chromium and Node unit tests.

export const DEFAULT_TOPBAR_SCRIM_STOPS = Object.freeze([
  Object.freeze({ t: 0.0, alpha: 0.24 }),
  Object.freeze({ t: 0.44, alpha: 0.06 }),
  Object.freeze({ t: 0.74, alpha: 0.0 }),
  Object.freeze({ t: 1.0, alpha: 0.0 }),
]);

export const LIGHT_MODE_MEAN_L_THRESHOLD = 0.36;
export const LIGHT_MODE_P15_L_THRESHOLD = 0.16;
export const SCRIM_MODE_P85_L_THRESHOLD = 0.50;

export function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : (n > 1 ? 1 : n);
}

export function clamp255(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : (n > 255 ? 255 : n);
}

export function srgbChannelToLinear(c255) {
  const c = clamp255(c255) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(r, g, b) {
  return 0.2126 * srgbChannelToLinear(r)
    + 0.7152 * srgbChannelToLinear(g)
    + 0.0722 * srgbChannelToLinear(b);
}

export function contrastRatio(l1, l2) {
  const a = Math.max(0, Number(l1) || 0);
  const b = Math.max(0, Number(l2) || 0);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

export function parseHexRgb(hex) {
  if (typeof hex !== "string") return null;
  const s = hex.trim();
  const m6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (m6) {
    const n = parseInt(m6[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    const h = m3[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  return null;
}

export function interpolateStopAlpha(yNorm, stops) {
  if (!Array.isArray(stops) || !stops.length) return 0;
  const t = clamp01(yNorm);
  if (t <= stops[0].t) return clamp01(stops[0].alpha);
  const last = stops[stops.length - 1];
  if (t >= last.t) return clamp01(last.alpha);
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t;
      if (span <= 0) return clamp01(b.alpha);
      const frac = (t - a.t) / span;
      return clamp01(a.alpha + (b.alpha - a.alpha) * frac);
    }
  }
  return 0;
}

export function compositePixel(r, g, b, a255, overlayRgb, overlayAlpha, baseRgb, brightness = 1) {
  const srcA = clamp255(a255) / 255;
  const br = Number.isFinite(brightness) && brightness >= 0 ? brightness : 1;
  let cr = clamp255(r) * srcA + clamp255(baseRgb[0]) * (1 - srcA);
  let cg = clamp255(g) * srcA + clamp255(baseRgb[1]) * (1 - srcA);
  let cb = clamp255(b) * srcA + clamp255(baseRgb[2]) * (1 - srcA);
  if (br !== 1) {
    cr = clamp255(cr * br);
    cg = clamp255(cg * br);
    cb = clamp255(cb * br);
  }
  const oa = clamp01(overlayAlpha);
  if (oa > 0) {
    cr = cr * (1 - oa) + clamp255(overlayRgb[0]) * oa;
    cg = cg * (1 - oa) + clamp255(overlayRgb[1]) * oa;
    cb = cb * (1 - oa) + clamp255(overlayRgb[2]) * oa;
  }
  return [cr, cg, cb];
}

// Computes the exact source crop rectangle behind the TopBar for an image/video
// rendered with `object-fit: cover; object-position: center top;`.
export function computeCoverTopStripRect(srcW, srcH, viewW = 1920, viewH = 1032, topbarH = 82) {
  const sw0 = Math.max(1, Number(srcW) || 1);
  const sh0 = Math.max(1, Number(srcH) || 1);
  const vw = Math.max(1, Number(viewW) || 1920);
  const vh = Math.max(1, Number(viewH) || 1032);
  const stripPx = Math.max(24, Number(topbarH) || Math.round(vh * 0.13));
  const scale = Math.max(vw / sw0, vh / sh0);
  const visW = Math.min(sw0, vw / scale);
  // Cover at least the exact topbar height and clamp to ~12-15% of the visible source height
  // when geometry is missing or unusually tall, keeping sampling tightly focused on the top bar.
  const rawVisH = stripPx / scale;
  const minH = Math.min(sh0, (vh / scale) * 0.08);
  const maxH = Math.min(sh0, (vh / scale) * 0.18);
  const visH = Math.max(1, Math.min(sh0, Math.max(minH, Math.min(maxH, rawVisH))));
  const sx = Math.max(0, (sw0 - visW) / 2);
  return { sx, sy: 0, sw: visW, sh: visH };
}

function quantileSorted(sorted, q) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * q)));
  return sorted[idx];
}

export function decideTitlebarContrast(input = {}) {
  const {
    hasProfileMedia = true,
    isFlatMode = false,
    pixels = null,
    width = 0,
    height = 0,
    tainted = false,
    fallbackAccent = "",
    scrimStops = DEFAULT_TOPBAR_SCRIM_STOPS,
    scrimOpacity = 1,
    extraDimAlpha = 0,
    overlayRgb = [0, 0, 0],
    baseRgb = [16, 17, 21],
    brightness = 1,
    lightMeanThreshold = LIGHT_MODE_MEAN_L_THRESHOLD,
    lightP15Threshold = LIGHT_MODE_P15_L_THRESHOLD,
    scrimP85Threshold = SCRIM_MODE_P85_L_THRESHOLD,
  } = input;

  if (!hasProfileMedia || isFlatMode) {
    return { mode: "dark", meanL: 0, p15: 0, p85: 0, source: "inactive" };
  }

  const scrimMult = clamp01(scrimOpacity);
  const extraA = clamp01(extraDimAlpha);

  if (!tainted && pixels && width > 0 && height > 0 && pixels.length >= width * height * 4) {
    const count = width * height;
    const lums = new Float64Array(count);
    let sumL = 0;
    let pIdx = 0;
    for (let y = 0; y < height; y++) {
      const yNorm = height > 1 ? y / (height - 1) : 0;
      const baseScrimA = interpolateStopAlpha(yNorm, scrimStops) * scrimMult;
      const effA = clamp01(1 - (1 - baseScrimA) * (1 - extraA));
      for (let x = 0; x < width; x++) {
        const off = pIdx * 4;
        const [r, g, b] = compositePixel(
          pixels[off],
          pixels[off + 1],
          pixels[off + 2],
          pixels[off + 3],
          overlayRgb,
          effA,
          baseRgb,
          brightness
        );
        const l = relativeLuminance(r, g, b);
        lums[pIdx++] = l;
        sumL += l;
      }
    }
    const meanL = sumL / count;
    lums.sort();
    const p15 = quantileSorted(lums, 0.15);
    const p85 = quantileSorted(lums, 0.85);
    let mode = "dark";
    if (meanL >= lightMeanThreshold && p15 >= lightP15Threshold) {
      mode = "light";
    } else if (p85 >= scrimP85Threshold && p15 < lightP15Threshold) {
      mode = "scrim";
    }
    return { mode, meanL, p15, p85, source: "pixels" };
  }

  const accentRgb = parseHexRgb(fallbackAccent);
  if (accentRgb) {
    let meanScrimA = 0;
    const samples = 8;
    for (let i = 0; i < samples; i++) {
      meanScrimA += interpolateStopAlpha(i / (samples - 1), scrimStops) * scrimMult;
    }
    meanScrimA /= samples;
    const effA = clamp01(1 - (1 - meanScrimA) * (1 - extraA));
    const [r, g, b] = compositePixel(
      accentRgb[0],
      accentRgb[1],
      accentRgb[2],
      255,
      overlayRgb,
      effA,
      baseRgb,
      brightness
    );
    const lum = relativeLuminance(r, g, b);
    const mode = lum >= lightMeanThreshold ? "scrim" : "dark";
    return { mode, meanL: lum, p15: lum, p85: lum, source: "fallback-accent" };
  }

  return { mode: "dark", meanL: 0, p15: 0, p85: 0, source: "none" };
}
