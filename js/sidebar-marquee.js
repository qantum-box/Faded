// sidebar-marquee.js — opt-in GPU-only hover scroll for overflowing library
// game list row titles ("Game list text scroll" in theme settings).
// Zero MutationObserver on document.body, zero scroll listeners, single-row
// measurement only on pointerover.

(() => {
  "use strict";
  if (window.__fadedSidebarMarquee) return;
  window.__fadedSidebarMarquee = true;

  const root = document.documentElement;
  const reducedMq = matchMedia("(prefers-reduced-motion: reduce)");
  let cachedOn = false;
  let cachedAt = 0;

  const readEnabled = (force = false) => {
    const now = performance.now();
    if (!force && now - cachedAt < 2000) return cachedOn;
    cachedAt = now;
    if (reducedMq.matches) { cachedOn = false; return false; }
    const cs = getComputedStyle(root);
    const on = cs.getPropertyValue("--faded-sidebar-marquee").trim() === "1";
    const motion = cs.getPropertyValue("--faded-motion").trim();
    cachedOn = on && motion !== "0";
    return cachedOn;
  };

  let activeRow = null;
  let activeSpan = null;

  const clearActive = () => {
    if (activeRow) {
      activeRow.classList.remove("faded-marquee-active");
      activeRow.style.removeProperty("--faded-marquee-shift");
      activeRow.style.removeProperty("--faded-marquee-dur");
      activeRow = null;
    }
    if (activeSpan) {
      activeSpan.classList.remove("faded-marquee-label");
      activeSpan = null;
    }
  };

  const findRowLabel = (row) => {
    const spans = row.querySelectorAll("span");
    for (const s of spans) {
      if (s.children.length === 0 && s.textContent.trim().length > 0 && s.clientWidth > 0) {
        return s;
      }
    }
    return null;
  };

  const onOver = (e) => {
    if (!readEnabled()) return;
    const row = e.target.closest?.(".ReactVirtualized__List .-RwMs73Mz64-");
    if (!row || row === activeRow) return;
    clearActive();
    const span = findRowLabel(row);
    if (!span) return;
    const list = row.closest(".ReactVirtualized__List");
    const spanRect = span.getBoundingClientRect();
    const clipRight = (list ? list.getBoundingClientRect().right : row.getBoundingClientRect().right) - 12;
    const intrinsicOverflow = Math.max(0, Math.ceil(span.scrollWidth - span.clientWidth));
    const clippedOverflow = Math.max(0, Math.ceil(spanRect.right - clipRight));
    const overflow = Math.max(intrinsicOverflow, clippedOverflow);
    if (overflow <= 6) return;
    const shift = overflow + 8;
    const dur = Math.max(2, shift / 55).toFixed(2);
    activeRow = row;
    activeSpan = span;
    row.style.setProperty("--faded-marquee-shift", `${shift}px`);
    row.style.setProperty("--faded-marquee-dur", `${dur}s`);
    span.classList.add("faded-marquee-label");
    row.classList.add("faded-marquee-active");
  };

  const onOut = (e) => {
    if (!activeRow) return;
    if (!e.relatedTarget || !activeRow.contains(e.relatedTarget)) {
      clearActive();
    }
  };

  const onSetting = (e) => {
    if (e.detail?.key === "Game list text scroll" || e.detail?.key === "Performance") {
      clearActive();
      readEnabled(true);
    }
  };

  document.addEventListener("pointerover", onOver, { passive: true });
  document.addEventListener("pointerout", onOut, { passive: true });
  window.addEventListener("faded-visual-setting", onSetting);
  window.addEventListener("pagehide", () => {
    clearActive();
    document.removeEventListener("pointerover", onOver);
    document.removeEventListener("pointerout", onOut);
    window.removeEventListener("faded-visual-setting", onSetting);
    delete window.__fadedSidebarMarquee;
  }, { once: true });
})();
