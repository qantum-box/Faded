// notif-unread-core.js — Pure, read-only Steam NotificationStore unread tracker.
// Never mutates NotificationStore, never calls Viewed() or MarkNotificationsRead,
// and never reads cookies/tokens/PII.

export const NOTIF_UNREAD_ATTR = "data-faded-has-unread";
export const NOTIF_UNREAD_CHANNEL = "faded-notif-unread";
export const NOTIF_BELL_SELECTOR = ".TitleBarControls .NotificationsButton, .TitleBar .NotificationsButton, .NrXJnE7n0oc-";

const DEFAULT_RETRY_DELAYS = [250, 500, 1000, 1500, 2000, 3000, 5000, 5000, 5000, 5000];

/**
 * Inspects Steam's NotificationStore.m_rgNotificationTray in strictly read-only mode.
 * Mirrors Steam's tray renderer (YHi) by counting only visible server notifications
 * (eSource === 2, !hidden) so client-only items (eSource === 1) never trigger a false LED.
 */
export function hasUnreadServerNotifications(store) {
    if (!store || !Array.isArray(store.m_rgNotificationTray)) return false;
    for (const grp of store.m_rgNotificationTray) {
        const list = Array.isArray(grp?.notifications) ? grp.notifications : [];
        for (const n of list) {
            if (!n || n.eSource !== 2) continue;
            const d = n.data;
            if (!d) continue;
            if (d.item && d.item.hidden === true) continue;
            if (Array.isArray(d.rgunread)) {
                if (d.rgunread.some((id) => String(id ?? "").trim().length > 0)) return true;
                continue;
            }
            if (d.item && d.item.read === false) return true;
        }
    }
    return false;
}

export function applyUnreadStateToBells(doc, hasUnread) {
    const value = hasUnread ? "1" : "0";
    if (!doc || typeof doc.querySelectorAll !== "function") {
        return { count: 0, value };
    }
    const bells = doc.querySelectorAll(NOTIF_BELL_SELECTOR);
    let count = 0;
    for (const btn of bells) {
        if (!btn || typeof btn.setAttribute !== "function") continue;
        count++;
        if (typeof btn.getAttribute !== "function" || btn.getAttribute(NOTIF_UNREAD_ATTR) !== value) {
            btn.setAttribute(NOTIF_UNREAD_ATTR, value);
        }
    }
    return { count, value };
}

export function createNotifUnreadController({
    win,
    doc,
    getStore,
    createChannel,
    retryDelays = DEFAULT_RETRY_DELAYS,
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
} = {}) {
    let destroyed = false;
    let retryIdx = 0;
    let retryTimer = 0;
    let subscribedStore = null;
    let trayReg = null;
    let channel = null;

    const clearRetry = () => {
        if (retryTimer) {
            clearTimeoutFn(retryTimer);
            retryTimer = 0;
        }
    };

    const unbindStore = () => {
        try { trayReg?.Unregister?.(); } catch { /* ignore */ }
        trayReg = null;
        subscribedStore = null;
    };

    const scheduleRetry = () => {
        if (destroyed || retryTimer || retryIdx >= retryDelays.length) return;
        const delay = retryDelays[retryIdx++];
        retryTimer = setTimeoutFn(() => {
            retryTimer = 0;
            if (!destroyed) sync();
        }, delay);
    };

    const bindStore = (store) => {
        if (!store || typeof store.m_cbkNotificationTray?.Register !== "function") return false;
        if (subscribedStore === store && trayReg) return true;
        unbindStore();
        try {
            trayReg = store.m_cbkNotificationTray.Register(() => {
                if (!destroyed) sync();
            });
            subscribedStore = store;
            return true;
        } catch {
            trayReg = null;
            subscribedStore = null;
            return false;
        }
    };

    const sync = () => {
        if (destroyed) return { ready: false, count: 0, value: null };
        let store = null;
        try { store = typeof getStore === "function" ? getStore() : null; } catch { store = null; }
        if (!store || !Array.isArray(store.m_rgNotificationTray)) {
            scheduleRetry();
            return { ready: false, count: 0, value: null };
        }
        const bound = bindStore(store);
        const hasUnread = hasUnreadServerNotifications(store);
        const applied = applyUnreadStateToBells(doc, hasUnread);
        if (bound && applied.count > 0) {
            clearRetry();
            retryIdx = 0;
        } else {
            scheduleRetry();
        }
        return { ready: true, bound, hasUnread, ...applied };
    };

    const onVisibility = () => {
        if (destroyed) return;
        if (!doc || doc.visibilityState !== "hidden") sync();
    };

    const onFocus = () => {
        if (!destroyed) sync();
    };

    const start = () => {
        if (destroyed) return sync();
        if (!channel && typeof createChannel === "function") {
            try {
                channel = createChannel(NOTIF_UNREAD_CHANNEL);
                if (channel) {
                    channel.onmessage = (e) => {
                        if (!destroyed && e?.data?.type === "tray-updated") sync();
                    };
                }
            } catch { channel = null; }
        }
        if (doc && typeof doc.addEventListener === "function") {
            doc.addEventListener("visibilitychange", onVisibility);
        }
        if (win && typeof win.addEventListener === "function") {
            win.addEventListener("focus", onFocus);
        }
        return sync();
    };

    const destroy = () => {
        if (destroyed) return;
        destroyed = true;
        clearRetry();
        unbindStore();
        try { channel?.close?.(); } catch { /* ignore */ }
        channel = null;
        if (doc && typeof doc.removeEventListener === "function") {
            doc.removeEventListener("visibilitychange", onVisibility);
        }
        if (win && typeof win.removeEventListener === "function") {
            win.removeEventListener("focus", onFocus);
        }
    };

    return { start, sync, destroy, isSubscribed: () => Boolean(trayReg) };
}
