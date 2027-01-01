// Production Steam clients can expose only CSS-module hashes. Faded's readable
// selectors need the export names too. Read the running client's own bundles:
// no hard-coded hashes, remote mappings, Quick CSS, or Steam file modification.
import { collectClassAliases, observeClassAliases, isLinuxClient } from './client-classes-core.js';

function sharedWindow() {
    let host = window;
    try {
        while (host.opener && host.opener !== host &&
               new URL(host.opener.document.baseURI).origin === 'https://steamloopback.host') {
            host = host.opener;
        }
    } catch { /* A cross-origin opener is not a client context. */ }
    return host;
}

export const ready = (async () => {
    // Windows already supplies readable names. Do not fetch/parse bundles or
    // observe class mutations there, and keep its existing menu presentation.
    if (!isLinuxClient(document.baseURI, navigator.platform)) return;
    document.documentElement.classList.add('faded-linux');
    if (window.__fadedClientClasses) return window.__fadedClientClasses;
    const host = sharedWindow();
    // Popups share one fetch/parse per Steam session. Deliberately do not store
    // maps in localStorage: a Steam update must never reuse an old hash map.
    if (!host.__fadedClassMapPromise) {
        host.__fadedClassMapPromise = Promise.all(['sp.js', 'library.js'].map(async file => {
            const response = await host.fetch(`https://steamloopback.host/${file}`, { signal: AbortSignal.timeout(10000) });
            if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
            return response.text();
        })).then(sources => {
            const map = collectClassAliases(sources);
            if (!Object.values(map).some(names => names.includes('SuperNav'))) {
                throw new Error('Steam CSS module format changed; no navigation mapping found');
            }
            return map;
        }).catch(error => {
            delete host.__fadedClassMapPromise;
            throw error;
        });
    }
    try {
        const map = await host.__fadedClassMapPromise;
        // Concurrent imports are harmless; install only one observer per window.
        if (!window.__fadedClientClasses) {
            window.__fadedClientClasses = observeClassAliases(document, map);
        }
        return window.__fadedClientClasses;
    } catch (error) {
        console.warn('[Faded] Client class compatibility:', error);
        // Keep the original theme scripts functional if Valve changes its format.
    }
})();
