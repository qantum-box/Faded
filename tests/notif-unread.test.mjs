import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    NOTIF_UNREAD_ATTR,
    NOTIF_UNREAD_CHANNEL,
    hasUnreadServerNotifications,
    applyUnreadStateToBells,
    createNotifUnreadController,
} from '../js/notif-unread-core.js';

function createFakeBell({ hasNew = false } = {}) {
    const attrs = new Map();
    const classes = new Set(['NrXJnE7n0oc-', 'NotificationsButton', '_3pKfin8hHyw-']);
    if (hasNew) classes.add('EsVz4cR6b1w-');
    return {
        classList: {
            add: (c) => classes.add(c),
            remove: (c) => classes.delete(c),
            contains: (c) => classes.has(c),
        },
        getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
        setAttribute: (k, v) => attrs.set(k, String(v)),
        removeAttribute: (k) => attrs.delete(k),
        // Mirrors sections/faded-library.css LED selector logic:
        // [data-faded-has-unread="1"]::after OR :not([data-faded-has-unread="0"]).HasNew::after
        isLedLit() {
            const v = attrs.get(NOTIF_UNREAD_ATTR);
            if (v === '1') return true;
            if (v === '0') return false;
            return classes.has('EsVz4cR6b1w-');
        },
    };
}

function createFakeDoc(bells) {
    const listeners = new Map();
    return {
        visibilityState: 'visible',
        querySelectorAll: () => bells,
        addEventListener: (t, fn) => listeners.set(t, fn),
        removeEventListener: (t, fn) => { if (listeners.get(t) === fn) listeners.delete(t); },
        emit: (t) => listeners.get(t)?.(),
        listenerCount: () => listeners.size,
    };
}

function createFakeWin() {
    const listeners = new Map();
    return {
        addEventListener: (t, fn) => listeners.set(t, fn),
        removeEventListener: (t, fn) => { if (listeners.get(t) === fn) listeners.delete(t); },
        emit: (t) => listeners.get(t)?.(),
        listenerCount: () => listeners.size,
    };
}

function createFakeStore(tray = []) {
    const cbs = new Set();
    let viewedCalls = 0;
    let markReadCalls = 0;
    return {
        m_rgNotificationTray: tray,
        m_nUnviewedNotifications: 1,
        Viewed() { viewedCalls++; },
        MarkAllItemsViewed() { viewedCalls++; },
        MarkNotificationsRead() { markReadCalls++; },
        m_cbkNotificationTray: {
            Register(fn) {
                cbs.add(fn);
                return { Unregister() { cbs.delete(fn); } };
            },
            Dispatch(nextTray) {
                for (const fn of [...cbs]) fn(nextTray);
            },
        },
        subscriberCount: () => cbs.size,
        destructiveCalls: () => viewedCalls + markReadCalls,
    };
}

test('Scenario 1: unread server notification lights bell LED without touching Steam write APIs', () => {
    const bell = createFakeBell({ hasNew: true });
    const store = createFakeStore([
        { notifications: [{ eSource: 2, data: { rgunread: ['1001'], rgread: [], item: { read: false, hidden: false } } }] },
    ]);
    const ctrl = createNotifUnreadController({
        win: createFakeWin(),
        doc: createFakeDoc([bell]),
        getStore: () => store,
    });
    const res = ctrl.start();
    assert.equal(res.ready, true);
    assert.equal(res.hasUnread, true);
    assert.equal(bell.getAttribute(NOTIF_UNREAD_ATTR), '1');
    assert.equal(bell.isLedLit(), true);
    assert.equal(store.destructiveCalls(), 0);
    ctrl.destroy();
});

test('Scenario 2: LED stays lit after menu opens and Steam strips .HasNew (1.5s viewed timer)', () => {
    const bell = createFakeBell({ hasNew: true });
    const store = createFakeStore([
        { notifications: [{ eSource: 2, data: { rgunread: ['2001'], rgread: [], item: { read: false, hidden: false } } }] },
    ]);
    const win = createFakeWin();
    const ctrl = createNotifUnreadController({
        win,
        doc: createFakeDoc([bell]),
        getStore: () => store,
    });
    ctrl.start();
    // Simulate Steam opening Notifications Menu: unviewed -> 0 and 1.5s later .HasNew removed
    store.m_nUnviewedNotifications = 0;
    bell.classList.remove('EsVz4cR6b1w-');
    win.emit('focus');
    assert.equal(bell.classList.contains('EsVz4cR6b1w-'), false);
    assert.equal(bell.getAttribute(NOTIF_UNREAD_ATTR), '1');
    assert.equal(bell.isLedLit(), true);
    ctrl.destroy();
});

test('Scenario 3: 0 visible server unread (empty, eSource=1 client-only, or hidden) never lights LED', () => {
    assert.equal(hasUnreadServerNotifications(null), false);
    assert.equal(hasUnreadServerNotifications({ m_rgNotificationTray: [] }), false);
    assert.equal(hasUnreadServerNotifications({
        m_rgNotificationTray: [
            { notifications: [{ eSource: 1, data: { rgunread: ['999'], item: { read: false } } }] },
            { notifications: [{ eSource: 2, data: { rgunread: ['888'], item: { read: false, hidden: true } } }] },
            { notifications: [{ eSource: 2, data: { rgunread: [], rgread: ['777'], item: { read: true, hidden: false } } }] },
        ],
    }), false);

    const bell = createFakeBell({ hasNew: false });
    applyUnreadStateToBells(createFakeDoc([bell]), false);
    assert.equal(bell.getAttribute(NOTIF_UNREAD_ATTR), '0');
    assert.equal(bell.isLedLit(), false);
});

test('Scenario 4: Mark all read turns LED off immediately via Dispatch or BroadcastChannel even before Steam clears .HasNew', () => {
    const bell = createFakeBell({ hasNew: true });
    const grp = {
        notifications: [{ eSource: 2, data: { rgunread: ['3001', '3002'], rgread: [], item: { read: false, hidden: false } } }],
    };
    const store = createFakeStore([grp]);
    let ch = null;
    const ctrl = createNotifUnreadController({
        win: createFakeWin(),
        doc: createFakeDoc([bell]),
        getStore: () => store,
        createChannel: (name) => {
            assert.equal(name, NOTIF_UNREAD_CHANNEL);
            ch = { onmessage: null, closed: false, close() { this.closed = true; } };
            return ch;
        },
    });
    ctrl.start();
    assert.equal(bell.isLedLit(), true);

    // User clicks Mark all read (✓✓) while Steam's 1.5s .HasNew is still attached
    grp.notifications[0].data.rgunread = [];
    grp.notifications[0].data.rgread = ['3001', '3002'];
    grp.notifications[0].data.item.read = true;
    store.m_cbkNotificationTray.Dispatch(store.m_rgNotificationTray);
    assert.equal(bell.getAttribute(NOTIF_UNREAD_ATTR), '0');
    assert.equal(bell.isLedLit(), false);

    // Also test BroadcastChannel path when new unread arrives
    grp.notifications[0].data.rgunread = ['3003'];
    grp.notifications[0].data.item.read = false;
    ch.onmessage({ data: { type: 'tray-updated' } });
    assert.equal(bell.getAttribute(NOTIF_UNREAD_ATTR), '1');
    assert.equal(bell.isLedLit(), true);

    ctrl.destroy();
    assert.equal(ch.closed, true);
});

test('Scenario 5: delayed NotificationStore startup retries cleanly, binds once ready, and cleans up on destroy', () => {
    const bell = createFakeBell({ hasNew: false });
    let availableStore = null;
    let nextId = 1;
    const timers = new Map();
    const win = createFakeWin();
    const doc = createFakeDoc([bell]);
    const ctrl = createNotifUnreadController({
        win,
        doc,
        getStore: () => availableStore,
        retryDelays: [100, 200, 300],
        setTimeoutFn: (fn) => { const id = nextId++; timers.set(id, fn); return id; },
        clearTimeoutFn: (id) => timers.delete(id),
    });

    // Tick 0: NotificationStore not ready yet
    const r0 = ctrl.start();
    assert.equal(r0.ready, false);
    assert.equal(ctrl.isSubscribed(), false);
    assert.equal(timers.size, 1);

    // Tick 1: still not ready
    const [[id1, fn1]] = [...timers.entries()];
    timers.delete(id1);
    fn1();
    assert.equal(ctrl.isSubscribed(), false);
    assert.equal(timers.size, 1);

    // Tick 2: NotificationStore becomes available with 1 unread item
    availableStore = createFakeStore([
        { notifications: [{ eSource: 2, data: { rgunread: ['5001'], rgread: [], item: { read: false } } }] },
    ]);
    const [[id2, fn2]] = [...timers.entries()];
    timers.delete(id2);
    fn2();
    assert.equal(ctrl.isSubscribed(), true);
    assert.equal(timers.size, 0);
    assert.equal(bell.getAttribute(NOTIF_UNREAD_ATTR), '1');
    assert.equal(bell.isLedLit(), true);

    // Destroy unregisters everything
    ctrl.destroy();
    assert.equal(availableStore.subscriberCount(), 0);
    assert.equal(win.listenerCount(), 0);
    assert.equal(doc.listenerCount(), 0);
});

test('In-memory cloned DOM bell: toggles data-faded-has-unread between "1" and "0" cleanly', () => {
    const liveCloneA = createFakeBell({ hasNew: false });
    const liveCloneB = createFakeBell({ hasNew: true });
    const doc = createFakeDoc([liveCloneA, liveCloneB]);
    applyUnreadStateToBells(doc, true);
    assert.equal(liveCloneA.getAttribute(NOTIF_UNREAD_ATTR), '1');
    assert.equal(liveCloneB.getAttribute(NOTIF_UNREAD_ATTR), '1');
    assert.equal(liveCloneA.isLedLit(), true);
    assert.equal(liveCloneB.isLedLit(), true);

    applyUnreadStateToBells(doc, false);
    assert.equal(liveCloneA.getAttribute(NOTIF_UNREAD_ATTR), '0');
    assert.equal(liveCloneB.getAttribute(NOTIF_UNREAD_ATTR), '0');
    assert.equal(liveCloneA.isLedLit(), false);
    assert.equal(liveCloneB.isLedLit(), false);
});
