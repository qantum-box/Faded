// menu-motion.js — menu windows (skin.json: Patch by .ContextMenuPopup).
//
// 1. Plays silky GPU-only menu & Supernav animations on every opening and tab switch.
//    Steam keeps popup windows (Supernav, Account, Root, Notifications) alive in RAM
//    with .visible permanently attached even while hidden. Chromium holds the animation
//    clock while hidden, so CSS animations triggered solely on .visible/.ready play
//    once or finish before the window is painted.
//    Here: html.faded-menu-open is added via double-rAF when visible (or synchronously
//    when animations are Off / reduced motion) and removed when hidden. Zero forced
//    reflows and ZERO document.body style/class MutationObserver (AGENTS.md Rule 4).
//    When Steam swaps contents directly inside #popup_target while visible, a narrow
//    non-subtree childList observer on #popup_target retriggers the entrance smoothly.
//
// 2. Tracks Supernav tab direction (Store 0 / Library 1 / Community 2 / Profile 3)
//    via BroadcastChannel so Morph mode glides naturally from the previous tab.
//
// 3. Keeps the Add a Game floating action button menu positioning (js/fab.js).

(() => {
    "use strict";
    if (window.__fadedMenuMotion) return;
    window.__fadedMenuMotion = true;

    const html = document.documentElement;
    html.classList.add("faded-menu-js");
    const linux = html.classList.contains("faded-linux");

    let host = window;
    try {
        for (let i = 0; i < 5 && host.opener && host.opener !== host; i++) {
            if (new URL(host.opener.document.baseURI).origin !== "https://steamloopback.host") break;
            host = host.opener;
        }
    } catch { /* Cross-origin opener is ignored. */ }

    const MENU_BOX = ".contextMenu.ContextMenuPosition";
    const MENU_VISIBLE = ".contextMenu.visible, .contextMenu.ContextMenuPosition";
    const FAB_MENU = ".contextMenu > .AddGameMenu";
    const ANCHOR_FRESH = 3000;

    const SUPERNAV_ORDER = {
        Store_Supernav: 0,
        Library_Supernav: 1,
        Community_Supernav: 2,
        Profile_Supernav: 3,
    };

    const detectSupernavIndex = () => {
        for (const [cls, idx] of Object.entries(SUPERNAV_ORDER)) {
            if (html.classList.contains(cls)) return idx;
        }
        return /_Supernav\b/.test(html.className) ? 3 : -1;
    };

    const supernavIdx = detectSupernavIndex();
    const dirChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("faded-supernav-dir") : null;
    const lastNav = (host.__fadedLastSupernav ||= { idx: -1, at: 0 });
    if (dirChannel) {
        dirChannel.onmessage = (e) => {
            if (e.data && typeof e.data.idx === "number") {
                lastNav.idx = e.data.idx;
                lastNav.at = e.data.at || Date.now();
            }
        };
    }

    const updateSlideDirection = () => {
        if (supernavIdx < 0) {
            html.style.setProperty("--faded-menu-slide-x", "0px");
            return;
        }
        const now = Date.now();
        const prev = lastNav.idx;
        const fresh = prev >= 0 && prev !== supernavIdx && (now - lastNav.at) < 12000;
        const shift = !fresh ? "0px" : (supernavIdx > prev ? "14px" : "-14px");
        html.style.setProperty("--faded-menu-slide-x", shift);
        lastNav.idx = supernavIdx;
        lastNav.at = now;
        dirChannel?.postMessage({ idx: supernavIdx, at: now });
    };

    const reducedQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const isAnimDisabled = () => {
        if (html.dataset.fadedMenuAnim === "off" || html.classList.contains("faded-menu-anim-off")) return true;
        if (reducedQuery && reducedQuery.matches) return true;
        return getComputedStyle(html).getPropertyValue("--faded-motion").trim() === "0";
    };

    const channel = "BroadcastChannel" in window ? new BroadcastChannel("faded-fab") : null;
    let anchor = null, fabShown = false, placing = false;
    if (channel) channel.onmessage = (e) => { if (e.data && e.data.type === "anchor") anchor = e.data; };

    const freshAnchor = () => {
        let a = anchor;
        try {
            const stored = JSON.parse(localStorage.getItem("faded-fab-anchor") || "null");
            if (stored && (!a || stored.t > a.t)) a = stored;
        } catch (e) { /* storage off */ }
        return a && Date.now() - a.t < ANCHOR_FRESH ? a : null;
    };

    function fit() {
        if (!linux || document.visibilityState !== "visible") return;
        const win = window.SteamClient && SteamClient.Window;
        const box = document.querySelector(MENU_BOX);
        if (!win || !win.ResizeTo || !box) return;
        const maxH = Math.max(1, Math.floor(Math.min(screen.availHeight - 4,
            (screen.availTop || 0) + screen.availHeight - window.screenY - 4)));
        const maxW = Math.max(1, Math.floor(Math.min(screen.availWidth - 4,
            (screen.availLeft || 0) + screen.availWidth - window.screenX - 4)));
        html.style.setProperty("--faded-linux-menu-max-height", maxH + "px");
        html.style.setProperty("--faded-linux-menu-max-width", maxW + "px");
        const contents = box.querySelector(":scope > .contextMenuContents");
        const r = box.getBoundingClientRect();
        const contentTop = contents ? contents.getBoundingClientRect().top : 0;
        const needH = Math.min(maxH, Math.ceil(Math.max(box.scrollHeight, r.bottom,
            contents ? contents.scrollHeight + contentTop : 0)));
        const needW = Math.min(maxW, Math.ceil(Math.max(box.scrollWidth, r.right)));
        if (Math.abs(needH - window.innerHeight) > 1 || Math.abs(needW - window.innerWidth) > 1) {
            try { win.ResizeTo(needW, needH, true); } catch (e) { /* keep Steam's size */ }
        }
    }

    let fitTimers = [];
    const cancelFit = () => { fitTimers.forEach(clearTimeout); fitTimers = []; };
    const fitSoon = () => {
        if (!linux) return;
        cancelFit();
        fitTimers = [0, 60, 160, 320, 520].map(t => setTimeout(fit, t));
    };

    let raf1 = 0, raf2 = 0;
    const cancelRafs = () => {
        if (raf1) { cancelAnimationFrame(raf1); raf1 = 0; }
        if (raf2) { cancelAnimationFrame(raf2); raf2 = 0; }
    };

    const open = () => {
        cancelRafs();
        if (isAnimDisabled()) {
            html.classList.add("faded-menu-open");
            fitSoon();
            return;
        }
        // Double-rAF starts animations on Chromium's live paint clock with zero forced reflow.
        raf1 = requestAnimationFrame(() => {
            raf1 = 0;
            raf2 = requestAnimationFrame(() => {
                raf2 = 0;
                if (document.visibilityState === "visible") {
                    html.classList.add("faded-menu-open");
                    fitSoon();
                }
            });
        });
    };

    const retrigger = () => {
        cancelRafs();
        if (isAnimDisabled()) {
            html.classList.add("faded-menu-open");
            fitSoon();
            return;
        }
        html.classList.remove("faded-menu-open");
        open();
    };

    const SETTLE_STEP = 32, SETTLE_TRIES = 8, SETTLE_SLACK = 8;
    function place(a, done) {
        const box = document.querySelector(MENU_BOX);
        const win = window.SteamClient && SteamClient.Window;
        const move = win && win.MoveTo;
        if (!box || !move) return false;
        const boxRect = box.getBoundingClientRect();
        const cardW = Math.max(264, Math.ceil(boxRect.width) || 264);
        const cardH = Math.max(139, Math.ceil(boxRect.height) || 139);
        const needW = cardW;
        const needH = cardH;
        try { html.scrollTop = 0; document.body.scrollTop = 0; window.scrollTo(0, 0); } catch (e) { /* ignore */ }
        if (win.ResizeTo && (Math.abs(needW - window.innerWidth) > 1 || Math.abs(needH - window.innerHeight) > 1)) {
            try { win.ResizeTo(needW, needH, true); } catch (e) { /* keep Steam's size */ }
        }
        const availLeft = screen.availLeft || 0;
        const availTop = screen.availTop || 0;
        const maxLeft = availLeft + screen.availWidth - needW - 8;
        const desiredLeft = a.left + a.width / 2 - needW / 2;
        const left = Math.max(availLeft + 8, Math.min(desiredLeft, maxLeft));
        const top = a.fromTop
            ? (a.top + a.height + 6)
            : Math.max(availTop + 8, a.top - needH - 8);
        const x = Math.round(left), y = Math.round(top);
        let tries = 0;
        const step = () => {
            win.MoveTo(x, y, true);
            setTimeout(() => {
                const held = Math.abs(window.screenX - x) <= SETTLE_SLACK && Math.abs(window.screenY - y) <= SETTLE_SLACK;
                if (held || ++tries >= SETTLE_TRIES) done(); else step();
            }, SETTLE_STEP);
        };
        step();
        return true;
    }

    const triggerNonSteamModal = (e) => {
        const item = e.target?.closest?.(FAB_MENU + " > .contextMenuItem:first-child");
        if (!item) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (channel) {
            channel.postMessage({ type: "open-nonsteam-modal" });
            channel.postMessage({ type: "closed" });
        }
        fabShown = false;
        html.classList.remove("faded-menu-open");
        const win = window.SteamClient && SteamClient.Window;
        try {
            if (win && typeof win.Close === "function") win.Close();
            else if (win && typeof win.HideWindow === "function") win.HideWindow();
        } catch (err) { /* ignore close error */ }
    };
    const onAddGameClick = (e) => triggerNonSteamModal(e);
    const onAddGameKeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") triggerNonSteamModal(e);
    };

    // Narrow non-subtree childList observer ONLY on #popup_target (never document.body class/style).
    let targetObserver = null;
    const watchPopupTarget = () => {
        if (targetObserver) return;
        const target = document.getElementById("popup_target");
        if (!target) return;
        targetObserver = new MutationObserver(() => {
            const hasFab = Boolean(document.querySelector(FAB_MENU));
            html.classList.toggle("faded-addgame-popup", hasFab);
            if (document.visibilityState === "visible" && document.querySelector(MENU_VISIBLE)) {
                updateSlideDirection();
                retrigger();
            }
        });
        targetObserver.observe(target, { childList: true });
    };

    const sync = (forceRetrigger) => {
        if (document.visibilityState !== "visible") {
            cancelRafs();
            cancelFit();
            html.classList.remove("faded-menu-open");
            html.classList.remove("faded-addgame-popup");
            if (fabShown && channel) channel.postMessage({ type: "closed" });
            fabShown = false;
            return;
        }
        watchPopupTarget();
        updateSlideDirection();
        const hasFab = Boolean(document.querySelector(FAB_MENU));
        html.classList.toggle("faded-addgame-popup", hasFab);
        if (hasFab) {
            if (!fabShown && channel) channel.postMessage({ type: "shown" });
            fabShown = true;
            const a = freshAnchor();
            if (!html.classList.contains("faded-menu-open") && !placing && a) {
                placing = true;
                if (place(a, () => { placing = false; open(); })) return;
                placing = false;
            }
            if (placing) return;
        }
        if (forceRetrigger) retrigger();
        else open();
    };

    const onVisibility = () => sync(true);
    const onFocus = () => {
        if (document.visibilityState === "visible" && !html.classList.contains("faded-menu-open")) {
            sync(false);
        }
    };
    const onSetting = (e) => {
        if (e?.detail?.key === "Menu animation" && document.visibilityState === "visible") {
            if (e.detail.value === "Off") {
                cancelRafs();
                html.classList.add("faded-menu-open");
            } else {
                retrigger();
            }
        }
    };

    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("click", onAddGameClick, true);
    document.addEventListener("keydown", onAddGameKeydown, true);
    window.addEventListener("focus", onFocus);
    window.addEventListener("faded-visual-setting", onSetting);
    window.addEventListener("pagehide", () => {
        cancelRafs();
        cancelFit();
        targetObserver?.disconnect();
        targetObserver = null;
        document.removeEventListener("visibilitychange", onVisibility);
        document.removeEventListener("click", onAddGameClick, true);
        document.removeEventListener("keydown", onAddGameKeydown, true);
        window.removeEventListener("focus", onFocus);
        window.removeEventListener("faded-visual-setting", onSetting);
        if (fabShown && channel) channel.postMessage({ type: "closed" });
        channel?.close();
        dirChannel?.close();
    }, { once: true });

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => {
            watchPopupTarget();
            sync(false);
        }, { once: true });
    } else {
        watchPopupTarget();
        sync(false);
    }
})();
