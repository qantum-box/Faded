// friends-startup.js — Hides Steam's auto-popped Friends window ONCE on initial launch
// without EVER destroying the window or breaking manual opening later.
(() => {
  "use strict";
  if (window.__fadedFriendsStartupV2) return;
  window.__fadedFriendsStartupV2 = true;

  const root = document.documentElement;
  if (root.classList.contains("HoverPopup") || root.classList.contains("ChatPopup") || /^hover$/i.test(document.title || "")) return;
  // Guarantee window is ALWAYS visible whenever focused/shown manually
  const ensureVisible = () => {
    if (root.style.opacity) root.style.opacity = "";
    if (root.style.visibility) root.style.visibility = "";
  };
  ensureVisible();
  window.addEventListener("focus", ensureVisible);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ensureVisible(); });

  let shared = window.opener;
  try {
    for (let i = 0; i < 4 && shared && shared.opener && shared.opener !== shared; i++) {
      if (new URL(shared.opener.document.baseURI).origin !== "https://steamloopback.host") break;
      shared = shared.opener;
    }
  } catch {}
  if (!shared) return;
  if (!shared.__fadedSessionStart) shared.__fadedSessionStart = Date.now();

  const shouldHide = () => {
    const live = shared.__fadedLiveSettingValues?.["Friends on startup"];
    if (live === "Show (Steam default)") return false;
    if (live === "Hide on startup") return true;
    try {
      return getComputedStyle(root).getPropertyValue("--faded-friends-startup-hide").trim() === "1";
    } catch { return false; }
  };

  if (!shouldHide()) return;
  if (shared.__fadedFriendsAutoClosed) return;

  const now = Date.now();
  const sinceBoot = now - shared.__fadedSessionStart;
  const manualAt = shared.__fadedFriendsManualOpen || 0;
  if (sinceBoot > 16000 || (manualAt && now - manualAt < 4000)) return;

  shared.__fadedFriendsAutoClosed = true;

  // Use Steam's own non-destructive HideWindow or native closeButton (NEVER window.close())
  const hideGracefully = () => {
    try {
      if (window.SteamClient?.Window?.HideWindow) {
        window.SteamClient.Window.HideWindow();
        return true;
      }
    } catch {}
    try {
      const btn = document.querySelector(".WindowControls .closeButton, .title-area-icon.closeButton");
      if (btn) { btn.click(); return true; }
    } catch {}
    try {
      if (window.SteamClient?.Window?.Minimize) {
        window.SteamClient.Window.Minimize();
        return true;
      }
    } catch {}
    return false;
  };

  if (!hideGracefully()) {
    setTimeout(() => { hideGracefully(); ensureVisible(); }, 180);
  }
})();