// page-curtain.js — idempotent 0ms pass-through lock for main-window route switches.
// Keeps SPA/Store/Community/Library transitions completely non-blocking and removes
// any stale curtain handler or element so navigation can never trap on a black screen.

(() => {
  "use strict";
  const shared = window.opener;
  const history = shared?.MainWindowBrowserManager?.m_history;
  if (history) history.__fadedCurtainHandler = null;
  if (window.__fadedCurtain) return;
  window.__fadedCurtain = true;
  document.querySelectorAll(".faded-curtain").forEach((el) => el.remove());
})();
