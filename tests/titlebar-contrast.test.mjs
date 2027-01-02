import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_TOPBAR_SCRIM_STOPS,
  computeCoverTopStripRect,
  contrastRatio,
  decideTitlebarContrast,
  relativeLuminance,
} from "../js/titlebar-contrast-core.js";

function makeStrip(width, height, pixelFn) {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = pixelFn(x, y, width, height);
      const off = (y * width + x) * 4;
      buf[off] = r;
      buf[off + 1] = g;
      buf[off + 2] = b;
      buf[off + 3] = a;
    }
  }
  return buf;
}

test("1. Full dark profile background stays in default dark mode", () => {
  const pixels = makeStrip(32, 8, () => [18, 22, 30, 255]);
  const res = decideTitlebarContrast({
    hasProfileMedia: true,
    isFlatMode: false,
    pixels,
    width: 32,
    height: 8,
  });
  assert.equal(res.mode, "dark");
  assert.equal(res.source, "pixels");
  assert.ok(res.meanL < 0.05);
});

test("2. ReaNMe-like bright sky/cloud profile (composited meanL ~0.47, p15 ~0.215) chooses light mode", () => {
  // Craft a sky + bright cloud strip whose composited luminance matches ReaNMe (meanL ~0.47, p15 >= 0.21)
  const pixels = makeStrip(40, 8, (x) => {
    const t = x / 39;
    if (t < 0.20) return [126, 148, 174, 255]; // deeper blue sky (~0.24 L after scrim)
    if (t < 0.75) return [142, 206, 232, 255]; // bright cyan/sky (~0.51 L after scrim)
    return [240, 245, 250, 255];               // white clouds (~0.80 L after scrim)
  });
  const res = decideTitlebarContrast({
    hasProfileMedia: true,
    isFlatMode: false,
    pixels,
    width: 40,
    height: 8,
    scrimStops: DEFAULT_TOPBAR_SCRIM_STOPS,
  });
  assert.equal(res.mode, "light");
  assert.ok(res.meanL >= 0.36, `expected meanL >= 0.36, got ${res.meanL}`);
  assert.ok(res.p15 >= 0.16, `expected p15 >= 0.16, got ${res.p15}`);
  const darkInkL = relativeLuminance(17, 19, 24);
  assert.ok(contrastRatio(darkInkL, res.meanL) >= 7.0);
});

test("3. Split half-black / half-bright-white-cloud strip (p15 < 0.16, p85 >= 0.50) chooses scrim mode", () => {
  const pixels = makeStrip(40, 8, (x) => (x < 20 ? [20, 24, 30, 255] : [248, 250, 252, 255]));
  const res = decideTitlebarContrast({
    hasProfileMedia: true,
    isFlatMode: false,
    pixels,
    width: 40,
    height: 8,
    scrimStops: DEFAULT_TOPBAR_SCRIM_STOPS,
  });
  assert.equal(res.mode, "scrim");
  assert.ok(res.p15 < 0.16, `expected p15 < 0.16, got ${res.p15}`);
  assert.ok(res.p85 >= 0.50, `expected p85 >= 0.50, got ${res.p85}`);
});

test("4. Bright sky under heavy customizer darkening opacity composites dark and stays in dark mode", () => {
  const pixels = makeStrip(32, 8, () => [225, 238, 248, 255]);
  const res = decideTitlebarContrast({
    hasProfileMedia: true,
    isFlatMode: false,
    pixels,
    width: 32,
    height: 8,
    scrimStops: DEFAULT_TOPBAR_SCRIM_STOPS,
    extraDimAlpha: 0.72,
    overlayRgb: [16, 17, 21],
  });
  assert.equal(res.mode, "dark");
  assert.ok(res.meanL < 0.12, `expected dimmed meanL < 0.12, got ${res.meanL}`);
});

test("5. Video/tainted canvas fallback chooses scrim for light accent and dark for dark accent", () => {
  const lightFallback = decideTitlebarContrast({
    hasProfileMedia: true,
    isFlatMode: false,
    tainted: true,
    fallbackAccent: "#b8e4f5",
    scrimStops: DEFAULT_TOPBAR_SCRIM_STOPS,
  });
  assert.equal(lightFallback.mode, "scrim");
  assert.equal(lightFallback.source, "fallback-accent");
  assert.ok(lightFallback.meanL >= 0.36);

  const darkFallback = decideTitlebarContrast({
    hasProfileMedia: true,
    isFlatMode: false,
    tainted: true,
    fallbackAccent: "#243044",
    scrimStops: DEFAULT_TOPBAR_SCRIM_STOPS,
  });
  assert.equal(darkFallback.mode, "dark");
  assert.equal(darkFallback.source, "fallback-accent");
  assert.ok(darkFallback.meanL < 0.36);
});

test("6. Flat mode immediately resets contrast decision to dark regardless of bright wallpaper", () => {
  const pixels = makeStrip(32, 8, () => [245, 248, 255, 255]);
  const res = decideTitlebarContrast({
    hasProfileMedia: true,
    isFlatMode: true,
    pixels,
    width: 32,
    height: 8,
  });
  assert.equal(res.mode, "dark");
  assert.equal(res.source, "inactive");
});

test("7. Leaving profile to Library/Store (hasProfileMedia: false) immediately resets decision to dark", () => {
  const pixels = makeStrip(32, 8, () => [245, 248, 255, 255]);
  const res = decideTitlebarContrast({
    hasProfileMedia: false,
    isFlatMode: false,
    pixels,
    width: 32,
    height: 8,
  });
  assert.equal(res.mode, "dark");
  assert.equal(res.source, "inactive");

  // Also sanity-check top-strip cover crop geometry stays within top ~8-18%
  const rect = computeCoverTopStripRect(1920, 1080, 1920, 1032, 82);
  assert.equal(rect.sy, 0);
  assert.ok(rect.sh > 70 && rect.sh < 200);
});
