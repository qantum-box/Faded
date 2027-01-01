// store-home.js — lightweight entry script for the store home page
// (skin.json: Patch by URL, store.steampowered.com/ with no path).
// Keeps the staggered headline entrance while avoiding per-frame pointermove
// getBoundingClientRect() reflows, MutationObserver DOM scans, and ~100
// scroll-driven view timelines so Store Home stays locked at 60fps on
// low-end and mid-range CPUs.

(() => {
  "use strict";
  if (window.__fadedStoreHome) return;
  window.__fadedStoreHome = true;

  const root = document.documentElement;
  const perf = getComputedStyle(root);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    || perf.getPropertyValue("--faded-motion").trim() === "0";

  // Disable CSS scroll-driven pop-up fallback so cards render immediately with zero timeline overhead
  root.classList.add("faded-pop-js");

  const splitTitle = () => {
    const t = document.getElementById("home_featured_and_recommended");
    if (!t || "fadedSplit" in t.dataset) return;
    if (t.children.length || still) { t.classList.add("faded-split-skip"); return; }
    const text = t.textContent.trim();
    t.dataset.fadedSplit = "";
    t.setAttribute("aria-label", text);
    let i = 0;
    const frag = document.createDocumentFragment();
    for (const part of text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { frag.append(" "); continue; }
      const word = document.createElement("span");
      word.className = "faded-split-word";
      word.setAttribute("aria-hidden", "true");
      for (const ch of part) {
        const c = document.createElement("span");
        c.className = "faded-split-char";
        c.style.setProperty("--faded-split-i", i++);
        c.textContent = ch;
        word.append(c);
      }
      frag.append(word);
    }
    t.replaceChildren(frag);
    t.classList.add("faded-split");
    if (document.hidden) {
      t.classList.add("faded-split-wait");
      const go = () => {
        if (document.hidden) return;
        document.removeEventListener("visibilitychange", go);
        t.classList.remove("faded-split-wait");
      };
      document.addEventListener("visibilitychange", go);
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", splitTitle, { once: true });
  else splitTitle();
})();
