// spotlight.js — cursor glow on large client surfaces
//. Attached by a Patch
// to the main window (skin.json, "^Steam$").
//
// One passive pointermove handler on the document, at most once per frame:
// finds the nearest surface from SURFACES and writes the cursor coordinates
// into its --faded-spot-x / --faded-spot-y. The glow itself is CSS
// (components/card.css, "Spotlight on Steam surfaces"); without the script
// it shines from the top center (the default token values).
//
// Only large blocks that appear a few at a time (not lists and not covers
// in a grid, performance).

(() => {
  "use strict";
  if (window.__fadedSpotlight) return;
  window.__fadedSpotlight = true;

  const SURFACES = [
    ".AppDetailsSection",                               // game page panels
    ".PartnerEventRowCapsule_Container.HoversEnabled",   // "What's New" cards
    ".CSSGrid.Grid .Collection",                         // collection tiles
  ].join(", ");

  let frame = 0;
  let lastEvent = null;
  let lastTarget = null;
  let cachedRect = null;
  let cachedOff = null;
  let lastSpotX = "";
  let lastSpotY = "";

  const root = document.documentElement;
  const refreshOff = () => {
    const css = getComputedStyle(root);
    cachedOff = css.getPropertyValue("--faded-motion").trim() === "0" || css.getPropertyValue("--faded-decor").trim() === "0";
  };
  const invalidateRect = () => { cachedRect = null; };

  const update = () => {
    frame = 0;
    const e = lastEvent;
    const t = e && e.target instanceof Element ? e.target.closest(SURFACES) : null;
    if (!t) { lastTarget = null; cachedRect = null; return; }
    if (cachedOff === null) refreshOff();
    if (cachedOff) {
      document.removeEventListener("pointermove", onMove, { capture: true });
      window.removeEventListener?.("scroll", invalidateRect, { capture: true });
      window.removeEventListener?.("resize", invalidateRect);
      return;
    }
    if (t !== lastTarget || !cachedRect) {
      cachedRect = t.getBoundingClientRect();
      if (t !== lastTarget) { lastSpotX = ""; lastSpotY = ""; }
      lastTarget = t;
    }
    const sx = Math.round(e.clientX - cachedRect.left) + "px";
    const sy = Math.round(e.clientY - cachedRect.top) + "px";
    if (sx !== lastSpotX) { lastSpotX = sx; t.style.setProperty("--faded-spot-x", sx); }
    if (sy !== lastSpotY) { lastSpotY = sy; t.style.setProperty("--faded-spot-y", sy); }
  };

  function onMove(e) {
    if (!(e.target instanceof Element) || !e.target.closest(SURFACES)) {
      lastEvent = lastTarget = cachedRect = null;
      lastSpotX = lastSpotY = "";
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      return;
    }
    lastEvent = e;
    if (!frame) frame = requestAnimationFrame(update);
  }
  const destroy = () => {
    document.removeEventListener("pointermove", onMove, { capture: true });
    window.removeEventListener?.("scroll", invalidateRect, { capture: true });
    window.removeEventListener?.("resize", invalidateRect);
    window.removeEventListener?.("faded-visual-setting", refreshOff);
    window.removeEventListener?.("pagehide", destroy);
    cancelAnimationFrame(frame);
    frame = 0;
    delete window.__fadedSpotlight;
  };
  document.addEventListener("pointermove", onMove, { passive: true, capture: true });
  window.addEventListener?.("scroll", invalidateRect, { passive: true, capture: true });
  window.addEventListener?.("resize", invalidateRect, { passive: true });
  window.addEventListener?.("faded-visual-setting", refreshOff);
  window.addEventListener?.("pagehide", destroy, { once: true });
  window.__fadedSpotlight = { destroy };
})();
