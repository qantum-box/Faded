// cover-tilt.js — library covers turn toward the cursor in 3D
// (the "3D tilt" value of the "Library covers" setting; 
// "Holo Card" — the 3D inspection only, without the holographic foil).
// Imported by js/main.js; does nothing unless the option file sets
// --faded-covers-mode: tilt on :root (options/covers-tilt.css), so switching the
// setting takes effect right away.
//
// The hovered cover gets --faded-tilt-rx / -ry (degrees, numbers), -s (scale),
// -lx / -ly (where the light falls, %) and -on (0..1); CSS turns them into a
// perspective rotation, a moving glare and a shadow thrown the other way.
// No spring: every value eases toward its target exponentially,
// so it catches up with the cursor and settles without overshooting; on leave
// the cover eases back flat, then its properties are removed.

(() => {
  "use strict";
  if (window.__fadedCoverTilt) return;
  window.__fadedCoverTilt = true;

  const COVERS = ".Draggable.HoversEnabled .LibraryItemBox";
  const PROPS = ["--faded-tilt-rx", "--faded-tilt-ry", "--faded-tilt-s", "--faded-tilt-lx", "--faded-tilt-ly", "--faded-tilt-on"];
  const root = document.documentElement;
  let cachedEnabled = null;
  let cachedLow = null;
  const resetSettings = () => { cachedEnabled = null; cachedLow = null; };
  const isEnabled = () => {
    if (cachedEnabled === null) {
      cachedEnabled = getComputedStyle(root).getPropertyValue("--faded-covers-mode").trim() === "tilt";
    }
    return cachedEnabled;
  };
  // "Performance: Low" (--faded-motion: 0) and "Balanced" (--faded-decor: 0 —
  // "3D tilt" acts as "Lift" there, options/perf-balanced.css): the handlers
  // go away for good (switching back takes a restart)
  const isLow = () => {
    if (cachedLow === null) {
      const css = getComputedStyle(root);
      cachedLow = css.getPropertyValue("--faded-motion").trim() === "0" || css.getPropertyValue("--faded-decor").trim() === "0";
    }
    return cachedLow;
  };
  const cssNum = (name, fallback) => {
    const v = parseFloat(getComputedStyle(root).getPropertyValue(name));
    return Number.isFinite(v) ? v : fallback;
  };

  const live = new Map();     // cover → { cur, target, snapped }
  let hovered = null, hoveredRect = null, lastEvent = null, moveFrame = 0, loop = 0, lastT = 0;
  let max = 12, lift = 1.04, ease = 90;

  const invalidateRect = () => { hoveredRect = null; };
  const onVisibility = () => {
    if (document.hidden) {
      if (loop) { cancelAnimationFrame(loop); loop = 0; }
      if (moveFrame) { cancelAnimationFrame(moveFrame); moveFrame = 0; }
    }
  };

  const flat = () => ({ rx: 0, ry: 0, s: 1, lx: 50, ly: 0, on: 0 });

  const aim = () => {
    moveFrame = 0;
    const e = lastEvent;
    const candidate = e && e.target instanceof Element ? e.target.closest(COVERS) : null;
    // Navigation and list scrolling must not flush pending page styles just
    // to read cover settings when the pointer is outside every cover.
    if (!candidate) { onLeave(); return; }
    if (isLow()) {
      destroy();
      return;
    }
    const t = isEnabled() ? candidate : null;
    if (hovered && hovered !== t) {
      const prev = live.get(hovered);
      if (prev) { prev.target = flat(); prev.snapped = false; }   // released: ease back
    }
    if (t && t !== hovered) {
      max = cssNum("--faded-tilt-max", 12);
      lift = cssNum("--faded-tilt-lift", 1.04);
      ease = cssNum("--faded-tilt-ease", 90);
      hoveredRect = null;
      if (!live.has(t)) live.set(t, { cur: flat(), target: flat(), snapped: false });
    }
    hovered = t;
    if (t) {
      if (!hoveredRect) hoveredRect = t.getBoundingClientRect();
      const r = hoveredRect;
      if (r.width > 0 && r.height > 0) {
        const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
        const st = live.get(t);
        st.target = { rx: (0.5 - py) * 2 * max, ry: (px - 0.5) * 2 * max, s: lift, lx: px * 100, ly: py * 100, on: 1 };
        st.snapped = false;
      }
    }
    if (live.size && !loop && !document.hidden) { lastT = performance.now(); loop = requestAnimationFrame(step); }
  };

  const step = (now) => {
    if (document.hidden) { loop = 0; return; }
    const k = 1 - Math.exp(-(now - lastT) / ease);
    lastT = now;
    let needsFrame = false;
    for (const [el, st] of live) {
      if (!el.isConnected) {
        live.delete(el);
        if (el === hovered) hovered = null;
        continue;
      }
      if (st.snapped) continue;
      let settled = true;
      for (const key in st.cur) {
        const d = st.target[key] - st.cur[key];
        if (Math.abs(d) > 0.01) {
          st.cur[key] += d * k;
          settled = false;
        } else {
          st.cur[key] = st.target[key];
        }
      }
      if (settled && el !== hovered) {
        PROPS.forEach((p) => el.style.removeProperty(p));
        live.delete(el);
        continue;
      }
      if (settled) {
        st.snapped = true;
      } else {
        needsFrame = true;
      }
      const c = st.cur;
      el.style.setProperty("--faded-tilt-rx", c.rx.toFixed(2));
      el.style.setProperty("--faded-tilt-ry", c.ry.toFixed(2));
      el.style.setProperty("--faded-tilt-s", c.s.toFixed(4));
      el.style.setProperty("--faded-tilt-lx", c.lx.toFixed(1) + "%");
      el.style.setProperty("--faded-tilt-ly", c.ly.toFixed(1) + "%");
      el.style.setProperty("--faded-tilt-on", c.on.toFixed(3));
    }
    loop = needsFrame ? requestAnimationFrame(step) : 0;
  };

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  function onMove(e) {
    if (!(e.target instanceof Element) || !e.target.closest(COVERS)) {
      onLeave();
      return;
    }
    lastEvent = e;
    if (!moveFrame) moveFrame = requestAnimationFrame(aim);
  }
  function onLeave() {
    lastEvent = null;
    if (moveFrame) cancelAnimationFrame(moveFrame);
    moveFrame = 0;
    if (hovered) {
      const state = live.get(hovered);
      if (state) { state.target = flat(); state.snapped = false; }
      hovered = null;
      hoveredRect = null;
      if (live.size && !loop && !document.hidden) { lastT = performance.now(); loop = requestAnimationFrame(step); }
    }
  }
  const destroy = () => {
    document.removeEventListener("pointermove", onMove, { capture: true });
    document.removeEventListener("pointerleave", onLeave);
    window.removeEventListener?.("scroll", invalidateRect, { capture: true });
    window.removeEventListener?.("resize", invalidateRect);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener?.("faded-visual-setting", resetSettings);
    window.removeEventListener?.("pagehide", destroy);
    cancelAnimationFrame(moveFrame); moveFrame = 0;
    cancelAnimationFrame(loop); loop = 0;
    live.forEach((_, el) => PROPS.forEach(p => el.style.removeProperty(p)));
    live.clear();
    hovered = null;
    hoveredRect = null;
    delete window.__fadedCoverTilt;
  };
  document.addEventListener("pointermove", onMove, { passive: true, capture: true });
  document.addEventListener("pointerleave", onLeave);
  window.addEventListener?.("scroll", invalidateRect, { passive: true, capture: true });
  window.addEventListener?.("resize", invalidateRect, { passive: true });
  document.addEventListener("visibilitychange", onVisibility, { passive: true });
  window.addEventListener?.("faded-visual-setting", resetSettings);
  window.addEventListener?.("pagehide", destroy, { once: true });
  window.__fadedCoverTilt = { destroy };
})();
