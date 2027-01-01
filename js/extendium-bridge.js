// extendium-bridge.js — the Extendium button in the page address capsule
// (author 2026-10-20). Imported by js/main.js.
//
// Extendium puts its toolbar into Steam's address bar in the main window;
// the theme hides that bar and draws the address inside the page instead
// (js/url-capsule.js), so the toolbar's button is shown there too. The page
// can't reach the client, but its address can: a click on the capsule's
// button sets the hash #faded-extensions for a moment (history.replaceState),
// Steam mirrors it into its hidden address bar here, and this script clicks
// Extendium's real button. The real toolbar stays invisible, placed under the
// capsule's button so Extendium opens its menu next to it
// (sections/plugins.css).
(() => {
  "use strict";
  if (window.__fadedExtendiumBridge) return;
  window.__fadedExtendiumBridge = true;

  const MARK = "#faded-extensions";
  let bar = null, fired = false;

  const check = () => {
    const url = bar?.querySelector(".URL")?.textContent || "";
    if (!url.endsWith(MARK)) { fired = false; return; }
    if (fired) return;
    fired = true;
    document.querySelector(".BrowserWrapper .extensions-bar-container .extension-button")?.click();
  };

  const observer = new MutationObserver(check);
  const timers = [];
  let navTimer = 0;
  // Event-driven discovery: boot retries, tab switch (.SuperNavMenu), and visibilitychange
  const find = () => {
    if (bar && bar.isConnected) return;
    const next = document.querySelector(".BrowserWrapper > .URLBar");
    if (!next || next === bar) return;
    bar = next;
    observer.disconnect();
    observer.observe(bar, { childList: true, subtree: true, characterData: true });
  };
  find();
  for (const ms of [1500, 4000]) {
    timers.push(setTimeout(() => { if (!document.hidden) find(); }, ms));
  }
  const onVis = () => { if (!document.hidden) find(); };
  const onNavClick = (e) => {
    if (bar?.isConnected || navTimer) return;
    if (!e.target?.closest?.(".SuperNavMenu")) return;
    navTimer = setTimeout(() => { navTimer = 0; if (!document.hidden) find(); }, 250);
  };
  document.addEventListener("visibilitychange", onVis);
  document.addEventListener("click", onNavClick, { capture: true, passive: true });
  window.addEventListener("pagehide", () => {
    while (timers.length) clearTimeout(timers.pop());
    if (navTimer) { clearTimeout(navTimer); navTimer = 0; }
    document.removeEventListener("visibilitychange", onVis);
    document.removeEventListener("click", onNavClick, true);
    observer.disconnect();
    delete window.__fadedExtendiumBridge;
  }, { once: true });
})();
