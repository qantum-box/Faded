// notif-unread.js — Main Steam window notification bell unread LED sync.
// Keeps data-faded-has-unread="1" on the bell while any server notification
// remains unread in SharedJSContext.NotificationStore.m_rgNotificationTray,
// even after Steam clears .HasNew 1.5s after opening the Notifications menu.

import { createNotifUnreadController } from "./notif-unread-core.js";

(() => {
    "use strict";
    if (window.__fadedNotifUnread) return;
    const title = document.title || "";
    const bodyCls = document.body ? document.body.className : "";
    if (/^(SP|Steam) Overlay/i.test(title) || /GamepadUIPopupWindowBody/.test(bodyCls) || /Big Picture/.test(title)) {
        return;
    }

    const resolveStore = () => {
        try {
            let host = window;
            for (let i = 0; i < 5 && host.opener && host.opener !== host; i++) {
                if (host.opener.NotificationStore) return host.opener.NotificationStore;
                host = host.opener;
            }
            if (window.NotificationStore) return window.NotificationStore;
        } catch { /* ignore cross-origin opener */ }
        return null;
    };

    const ctrl = createNotifUnreadController({
        win: window,
        doc: document,
        getStore: resolveStore,
        createChannel: (name) => (typeof BroadcastChannel === "function" ? new BroadcastChannel(name) : null),
    });

    window.__fadedNotifUnread = ctrl;

    const boot = () => ctrl.start();
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
        boot();
    }

    window.addEventListener("pagehide", () => {
        ctrl.destroy();
        if (window.__fadedNotifUnread === ctrl) delete window.__fadedNotifUnread;
    }, { once: true });
})();
