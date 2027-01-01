// rootmenu-hover.js — smooth, dead-zone-free hover & drag handling for the
// top-left .RootMenuBar (Faded / View / Friends / Games / Help).
// Imported by js/main.js.
//
// In hover-only modes ("VHS hover" and "Steam classic: Hover on Steam"), the
// closed hidden items stay visibility:hidden + pointer-events:none +
// -webkit-app-region:drag so empty titlebar space keeps dragging normally and
// never triggers accidental reveals. Hovering the first item ("Faded"/"Steam")
// opens the bar (html.faded-rootmenu-open), which bridges the 2px flex gap
// with continuous -webkit-app-region:no-drag and pointer-events:auto.
// Leaving the bar waits GRACE_MS (220ms) before closing, and stays open while
// any Steam root dropdown popup is open (_--XFGHAJq5c- or aria-expanded=true).
(() => {
  "use strict";
  if (window.__fadedRootMenuHover) return;
  window.__fadedRootMenuHover = true;

  const OPEN_CLASS = "faded-rootmenu-open";
  const BAR_SELECTOR = ".TopBar > .TitleBar > .RootMenuBar";
  const FIRST_BTN_SELECTOR = ":scope > .RootMenuButton:first-child";
  const POPUP_OPEN_SELECTOR = "._--XFGHAJq5c-, [aria-expanded='true']";
  const GRACE_MS = 220;
  const RETRY_DELAYS = [50, 150, 350, 800, 1600, 3000, 5000];

  const root = document.documentElement;
  let bar = null;
  let firstBtn = null;
  let barObserver = null;
  let closeTimer = 0;
  let rebindTimer = 0;
  let retryIdx = 0;
  let wasPopupOpen = false;
  let wakeBound = false;
  let destroyed = false;

  const matchesFocusVisible = (el) => {
    if (!el || typeof el.matches !== "function") return false;
    try { return el.matches(":focus-visible"); } catch { return false; }
  };

  const isHoverOnlyMode = () => {
    if (root.classList.contains("faded-menu-always")) return false;
    if (root.classList.contains("faded-menu-vhs")) return true;
    if (root.classList.contains("faded-menu-classic")) {
      return !root.classList.contains("faded-classic-menu-open");
    }
    const cs = getComputedStyle(root);
    const isClassic = cs.getPropertyValue("--faded-menu-classic").trim() === "1";
    const isVhs = cs.getPropertyValue("--faded-menu-vhs").trim() === "1";
    if (isClassic) return cs.getPropertyValue("--faded-classic-menu-open").trim() !== "1";
    return isVhs;
  };

  const isPopupOpen = () => Boolean(bar?.isConnected && bar.querySelector(POPUP_OPEN_SELECTOR));
  const isPointerOverBar = () => Boolean(bar?.isConnected && bar.matches(":hover"));

  const clearCloseTimer = () => {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = 0;
    }
  };

  const clearRebindTimer = () => {
    if (rebindTimer) {
      clearTimeout(rebindTimer);
      rebindTimer = 0;
    }
  };

  const setOpen = (on) => {
    if (root.classList.contains(OPEN_CLASS) !== on) {
      root.classList.toggle(OPEN_CLASS, on);
    }
  };

  const openMenu = () => {
    clearCloseTimer();
    if (!isHoverOnlyMode()) {
      setOpen(false);
      return;
    }
    setOpen(true);
  };

  const scheduleClose = (delay = GRACE_MS) => {
    clearCloseTimer();
    closeTimer = setTimeout(() => {
      closeTimer = 0;
      if (destroyed) return;
      if (!bar?.isConnected) {
        detachBar();
        scheduleRebind();
        return;
      }
      if (!isHoverOnlyMode()) {
        setOpen(false);
        return;
      }
      if (isPopupOpen() || isPointerOverBar()) return;
      const active = document.activeElement;
      if (active && bar.contains(active) && matchesFocusVisible(active)) return;
      setOpen(false);
    }, delay);
  };

  const onFirstBtnEnter = () => {
    if (!isHoverOnlyMode()) return;
    openMenu();
  };

  const onBarEnter = (e) => {
    if (!isHoverOnlyMode()) return;
    if (root.classList.contains(OPEN_CLASS) || isPopupOpen()) {
      openMenu();
      return;
    }
    const target = e.target;
    if (firstBtn && (target === firstBtn || firstBtn.contains(target))) {
      openMenu();
    }
  };

  const onBarLeave = () => {
    if (!isHoverOnlyMode()) return;
    if (isPopupOpen()) return;
    scheduleClose(GRACE_MS);
  };

  const onBarFocusIn = (e) => {
    if (!isHoverOnlyMode()) return;
    if (matchesFocusVisible(e.target)) openMenu();
  };

  const onBarFocusOut = () => {
    if (!isHoverOnlyMode()) return;
    if (isPopupOpen()) return;
    scheduleClose(GRACE_MS);
  };

  const onWindowBlur = () => {
    if (!isHoverOnlyMode() || !root.classList.contains(OPEN_CLASS)) return;
    if (isPopupOpen()) return;
    scheduleClose(GRACE_MS);
  };

  const onBarMutations = () => {
    if (!bar?.isConnected) {
      detachBar();
      scheduleRebind();
      return;
    }
    // Keep firstBtn synced in case Steam re-renders a button child.
    const nextFirst = bar.querySelector(FIRST_BTN_SELECTOR);
    if (nextFirst !== firstBtn) {
      firstBtn?.removeEventListener("pointerenter", onFirstBtnEnter);
      firstBtn = nextFirst;
      firstBtn?.addEventListener("pointerenter", onFirstBtnEnter, { passive: true });
    }
    const nowOpen = isPopupOpen();
    if (nowOpen) {
      wasPopupOpen = true;
      openMenu();
    } else if (wasPopupOpen) {
      wasPopupOpen = false;
      if (!isPointerOverBar()) scheduleClose(GRACE_MS);
    }
  };

  const unbindWake = () => {
    if (!wakeBound) return;
    wakeBound = false;
    document.removeEventListener("pointerover", onWake, true);
    document.removeEventListener("focusin", onWake, true);
  };

  const onWake = () => {
    if (destroyed) return;
    if (findAndBind()) unbindWake();
  };

  const bindWake = () => {
    if (wakeBound || destroyed) return;
    wakeBound = true;
    document.addEventListener("pointerover", onWake, { capture: true, passive: true });
    document.addEventListener("focusin", onWake, true);
  };

  const detachBar = () => {
    clearCloseTimer();
    barObserver?.disconnect();
    barObserver = null;
    firstBtn?.removeEventListener("pointerenter", onFirstBtnEnter);
    firstBtn = null;
    if (bar) {
      bar.removeEventListener("pointerenter", onBarEnter);
      bar.removeEventListener("pointerleave", onBarLeave);
      bar.removeEventListener("focusin", onBarFocusIn);
      bar.removeEventListener("focusout", onBarFocusOut);
      bar = null;
    }
    wasPopupOpen = false;
    setOpen(false);
  };

  const findAndBind = () => {
    if (destroyed) return false;
    const nextBar = document.querySelector(BAR_SELECTOR);
    if (!nextBar) return false;
    if (nextBar === bar && bar.isConnected) return true;

    detachBar();
    clearRebindTimer();
    retryIdx = 0;
    unbindWake();

    bar = nextBar;
    firstBtn = bar.querySelector(FIRST_BTN_SELECTOR);
    bar.addEventListener("pointerenter", onBarEnter, { passive: true });
    bar.addEventListener("pointerleave", onBarLeave, { passive: true });
    bar.addEventListener("focusin", onBarFocusIn);
    bar.addEventListener("focusout", onBarFocusOut);
    firstBtn?.addEventListener("pointerenter", onFirstBtnEnter, { passive: true });

    // Strictly scoped to .RootMenuBar only (zero permanent global observer).
    barObserver = new MutationObserver(onBarMutations);
    barObserver.observe(bar, {
      attributes: true,
      attributeFilter: ["class", "aria-expanded"],
      childList: true,
      subtree: true,
    });

    wasPopupOpen = isPopupOpen();
    if (wasPopupOpen && isHoverOnlyMode()) setOpen(true);
    return true;
  };

  const scheduleRebind = () => {
    if (destroyed || rebindTimer) return;
    bindWake();
    if (retryIdx >= RETRY_DELAYS.length) return;
    const ms = RETRY_DELAYS[retryIdx++];
    rebindTimer = setTimeout(() => {
      rebindTimer = 0;
      if (destroyed) return;
      if (!findAndBind()) scheduleRebind();
    }, ms);
  };

  const onVisualSetting = () => {
    if (!isHoverOnlyMode()) {
      clearCloseTimer();
      setOpen(false);
    }
    if (!bar?.isConnected) {
      detachBar();
      retryIdx = 0;
      if (!findAndBind()) scheduleRebind();
    }
  };

  if (!findAndBind()) scheduleRebind();
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("faded-visual-setting", onVisualSetting);
  window.addEventListener("pagehide", () => {
    destroyed = true;
    clearRebindTimer();
    unbindWake();
    detachBar();
    window.removeEventListener("blur", onWindowBlur);
    window.removeEventListener("faded-visual-setting", onVisualSetting);
  }, { once: true });
})();
