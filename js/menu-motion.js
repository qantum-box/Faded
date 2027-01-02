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

    // 4. Compact 26x26 double-check "Mark all read" button in Notifications_Menu.
    // Uses Steam's own authenticated CM connection (zero cookies/tokens, 500-ID chunks)
    // and only updates local NotificationStore tray entries after CM Send returns true.
    const IS_NOTIF_MENU = html.classList.contains("Notifications_Menu");
    const NOTIF_MENU_SEL = ".NotificationsMenu, .utQL2z8t8js-";
    const NOTIF_HEADER_SEL = ".NotificationHeader, .JX7h-dItcEs-";
    const NOTIF_MARK_BTN_CLS = "faded-notif-mark-all";
    const NOTIF_JOB = "SteamNotification.MarkNotificationsRead#1";
    const NOTIF_CHUNK_SIZE = 500;
    const NOTIF_EN = Object.freeze({
        markAllRead: "Mark all read",
        noUnread: "No unread notifications",
        marking: "Marking as read\u2026",
        error: "Could not mark notifications as read",
    });
    const NOTIF_CHECK_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 8.5l3 3 6-6.5"/><path d="M6.5 8.5l3 3 5-6.5"/></svg>';
    let notifLabels = NOTIF_EN;
    let notifL10nLang = "";
    let notifBusy = false;
    let notifErrorTimer = 0;
    let notifObserver = null;
    let notifTrayReg = null;
    const notifUnreadChannel = (IS_NOTIF_MENU && typeof BroadcastChannel === "function")
        ? new BroadcastChannel("faded-notif-unread")
        : null;

    const loadNotifLabels = async () => {
        try {
            const mod = await import("./l10n/resolve.js");
            const code = mod.resolveLangCode(html);
            if (code === notifL10nLang) return;
            notifL10nLang = code;
            const pack = await mod.loadUiPack(code);
            notifLabels = (pack && pack.notifications) ? { ...NOTIF_EN, ...pack.notifications } : NOTIF_EN;
            syncNotifMarkAllBtn();
        } catch { /* keep English fallback */ }
    };

    const getNotifStore = () => {
        try { return host.NotificationStore || null; } catch { return null; }
    };

    const getUnreadServerIds = () => {
        const ns = getNotifStore();
        const tray = ns && Array.isArray(ns.m_rgNotificationTray) ? ns.m_rgNotificationTray : [];
        const ids = new Set();
        for (const grp of tray) {
            const n0 = grp && grp.notifications && grp.notifications[0];
            if (!n0 || n0.eSource !== 2) continue;
            const unread = n0.data && n0.data.rgunread;
            if (!Array.isArray(unread)) continue;
            for (const id of unread) {
                const s = String(id || "").trim();
                if (/^\d+$/.test(s)) ids.add(s);
            }
        }
        return [...ids];
    };

    const encodeVarint = (val, out) => {
        let n = BigInt(val);
        while (n >= 0x80n) {
            out.push(Number((n & 0x7fn) | 0x80n));
            n >>= 7n;
        }
        out.push(Number(n));
    };

    const buildMarkReadPacket = (jobName, ids) => {
        const hdr = [];
        const jobBytes = new TextEncoder().encode(jobName);
        hdr.push(0x62); // CMsgProtoBufHeader field 12 (target_job_name), wire type 2
        encodeVarint(jobBytes.length, hdr);
        for (let i = 0; i < jobBytes.length; i++) hdr.push(jobBytes[i]);

        const body = [];
        for (const id of ids) {
            body.push(0x18); // CSteamNotification_MarkNotificationsRead_Notification field 3 (notification_ids), wire type 0
            encodeVarint(id, body);
        }

        const total = new Uint8Array(8 + hdr.length + body.length);
        const dv = new DataView(total.buffer);
        dv.setUint32(0, (151 | 0x80000000) >>> 0, true);
        dv.setUint32(4, hdr.length, true);
        total.set(hdr, 8);
        total.set(body, 8 + hdr.length);
        return total;
    };

    const sendMarkReadChunk = (ids) => {
        try {
            const cm = host.cm;
            if (!cm || !cm.m_bLoggedOn) return false;
            const transport = typeof cm.GetServiceTransport === "function" ? cm.GetServiceTransport() : null;
            if (!transport || typeof transport.SendNotification !== "function") return false;
            let eMsg = 151;
            let jobName = NOTIF_JOB;
            const msg = {
                GetEMsg: () => eMsg,
                SetEMsg: (v) => { eMsg = v; },
                Hdr: () => ({ set_target_job_name: (n) => { jobName = n; } }),
                Serialize: () => buildMarkReadPacket(jobName, ids),
            };
            return transport.SendNotification(NOTIF_JOB, msg) === true;
        } catch {
            return false;
        }
    };

    const applySentIdsToTray = (sentSet) => {
        if (!sentSet.size) return;
        const ns = getNotifStore();
        if (!ns || !Array.isArray(ns.m_rgNotificationTray)) return;
        let changed = false;
        for (const grp of ns.m_rgNotificationTray) {
            const n0 = grp && grp.notifications && grp.notifications[0];
            if (!n0 || n0.eSource !== 2 || !n0.data) continue;
            const d = n0.data;
            if (!Array.isArray(d.rgunread) || d.rgunread.length === 0) continue;
            const remaining = [];
            const moved = [];
            for (const rawId of d.rgunread) {
                const s = String(rawId);
                if (sentSet.has(s)) moved.push(rawId);
                else remaining.push(rawId);
            }
            if (moved.length > 0) {
                d.rgunread = remaining;
                if (Array.isArray(d.rgread)) d.rgread.push(...moved);
                if (remaining.length === 0) {
                    if (d.item) d.item.read = true;
                    n0.bNewIndicator = false;
                }
                changed = true;
            }
        }
        if (changed) {
            try { ns.m_cbkNotificationTray?.Dispatch?.(ns.m_rgNotificationTray); } catch { /* ignore */ }
            try { notifUnreadChannel?.postMessage({ type: "tray-updated", ts: Date.now() }); } catch { /* ignore */ }
        }
    };

    const setBtnTooltip = (btn, text) => {
        if (btn.title !== text) btn.title = text;
        if (btn.getAttribute("aria-label") !== text) btn.setAttribute("aria-label", text);
    };

    const syncNotifMarkAllBtn = () => {
        if (!IS_NOTIF_MENU) return;
        const menu = document.querySelector(`:is(${NOTIF_MENU_SEL})`);
        const header = menu ? menu.querySelector(`:is(${NOTIF_HEADER_SEL})`) : null;
        if (!header) return;
        let btn = header.querySelector(`.${NOTIF_MARK_BTN_CLS}`);
        if (!btn) {
            const stray = menu.querySelector(`.${NOTIF_MARK_BTN_CLS}`);
            if (stray) {
                btn = stray;
                header.appendChild(btn);
            }
        }
        if (!btn) {
            btn = document.createElement("button");
            btn.type = "button";
            btn.className = NOTIF_MARK_BTN_CLS;
            btn.innerHTML = NOTIF_CHECK_SVG;
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (notifBusy || btn.disabled) return;
                const ids = getUnreadServerIds();
                if (!ids.length) { syncNotifMarkAllBtn(); return; }
                notifBusy = true;
                btn.disabled = true;
                btn.setAttribute("aria-disabled", "true");
                btn.classList.remove("is-error");
                setBtnTooltip(btn, notifLabels.marking);
                const sentIds = new Set();
                let failed = false;
                for (let i = 0; i < ids.length; i += NOTIF_CHUNK_SIZE) {
                    const chunk = ids.slice(i, i + NOTIF_CHUNK_SIZE);
                    if (!sendMarkReadChunk(chunk)) { failed = true; break; }
                    for (const id of chunk) sentIds.add(id);
                }
                if (sentIds.size > 0) applySentIdsToTray(sentIds);
                notifBusy = false;
                if (failed) {
                    btn.classList.add("is-error");
                    btn.disabled = false;
                    btn.removeAttribute("aria-disabled");
                    setBtnTooltip(btn, notifLabels.error);
                    if (notifErrorTimer) clearTimeout(notifErrorTimer);
                    notifErrorTimer = setTimeout(() => {
                        notifErrorTimer = 0;
                        btn.classList.remove("is-error");
                        syncNotifMarkAllBtn();
                    }, 3000);
                } else {
                    syncNotifMarkAllBtn();
                }
            });
            header.appendChild(btn);
        }
        if (notifBusy || btn.classList.contains("is-error")) return;
        const unreadCount = getUnreadServerIds().length;
        const disabled = unreadCount === 0;
        btn.disabled = disabled;
        if (disabled) btn.setAttribute("aria-disabled", "true");
        else btn.removeAttribute("aria-disabled");
        setBtnTooltip(btn, disabled ? notifLabels.noUnread : notifLabels.markAllRead);
    };

    const watchNotifMenu = () => {
        if (!IS_NOTIF_MENU || notifObserver) return;
        const menu = document.querySelector(`:is(${NOTIF_MENU_SEL})`);
        if (!menu) return;
        notifObserver = new MutationObserver(() => syncNotifMarkAllBtn());
        notifObserver.observe(menu, { childList: true });
        if (menu.firstElementChild) notifObserver.observe(menu.firstElementChild, { childList: true });
        try {
            const ns = getNotifStore();
            if (ns?.m_cbkNotificationTray?.Register && !notifTrayReg) {
                notifTrayReg = ns.m_cbkNotificationTray.Register(() => syncNotifMarkAllBtn());
            }
        } catch { /* ignore */ }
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
            if (IS_NOTIF_MENU) {
                watchNotifMenu();
                syncNotifMarkAllBtn();
            }
            if (document.visibilityState === "visible" && document.querySelector(MENU_VISIBLE)) {
                updateSlideDirection();
                retrigger();
            }
        });
        targetObserver.observe(target, { childList: true });
    };

    const sync = (forceRetrigger) => {
        if (IS_NOTIF_MENU) {
            loadNotifLabels();
            watchNotifMenu();
            syncNotifMarkAllBtn();
        }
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
        if (e?.detail?.key === "Language" && IS_NOTIF_MENU) {
            notifL10nLang = "";
            loadNotifLabels();
        }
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
        if (notifErrorTimer) { clearTimeout(notifErrorTimer); notifErrorTimer = 0; }
        notifObserver?.disconnect();
        notifObserver = null;
        try { notifTrayReg?.Unregister?.(); } catch { /* ignore */ }
        notifTrayReg = null;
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
        notifUnreadChannel?.close();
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
