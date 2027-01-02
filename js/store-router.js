// Steam's React store can enter/leave Wishlist or Points Shop without a full
// document load. Millennium's URL patches only run on full loads, so also
// follow SPA routes and lazy-load route-scoped helpers on demand.
(() => {
  if (location.hostname !== 'store.steampowered.com' || window.__fadedStoreRouter) return;
  window.__fadedStoreRouter = true;
  let generation = 0;
  const WL_CLASSES = [
    'faded-wl-booting',
    'faded-wl-fallback',
    'faded-wl-mode-list',
    'faded-wl-mode-grid',
    'faded-wl-ready',
    'faded-wishlist-v2',
  ];
  const wishlist = () => /^\/wishlist(?:\/|$)/.test(location.pathname);
  const points = () => /^\/points(?:\/|$)/i.test(location.pathname);
  const route = async () => {
    const current = ++generation;
    const root = document.documentElement;
    if (!wishlist()) {
      window.__fadedStoreWishlist?.destroy();
      root.classList.remove(...WL_CLASSES);
    } else {
      const active = window.__fadedStoreWishlist;
      if (active && active.pathname === location.pathname) {
        active.ensureMounted?.();
      } else {
        if (active && active.pathname !== location.pathname) {
          active.destroy();
        }
        if (!root.classList.contains('faded-wl-ready')) {
          let savedList = false;
          try { savedList = localStorage.getItem('faded_wl_view_mode') === 'list'; } catch {}
          if (savedList) {
            root.classList.remove('faded-wl-booting', 'faded-wl-fallback');
            root.classList.add('faded-wl-mode-list');
          } else if (!window.SSR || window.SSR.hydrated === true) {
            root.classList.remove('faded-wl-fallback', 'faded-wl-mode-list');
            root.classList.add('faded-wl-booting');
          }
        }
        try {
          const module = await import('./store-wishlist.js');
          if (current === generation && wishlist()) module.startWishlist();
        } catch (error) {
          root.classList.remove('faded-wl-booting');
          root.classList.add('faded-wl-fallback');
          console.warn('[Faded] Wishlist route:', error);
        }
      }
    }
    if (!points()) { window.__fadedPointsMediaGuard?.destroy(); }
    else {
      try {
        const module = await import('./points-media-guard.js');
        if (current === generation && points()) module.startPointsMediaGuard();
      } catch (error) { console.warn('[Faded] Points media guard:', error); }
    }
  };
  let origPush = null, origReplace = null, wrappedPush = null, wrappedReplace = null;
  if (window.navigation) {
    navigation.addEventListener('currententrychange', route);
  } else {
    origPush = history.pushState;
    origReplace = history.replaceState;
    wrappedPush = function (...args) {
      const result = origPush.apply(this, args);
      route();
      return result;
    };
    wrappedReplace = function (...args) {
      const result = origReplace.apply(this, args);
      route();
      return result;
    };
    history.pushState = wrappedPush;
    history.replaceState = wrappedReplace;
    addEventListener('popstate', route);
  }
  addEventListener('pagehide', () => {
    if (window.navigation && typeof navigation.removeEventListener === 'function') {
      navigation.removeEventListener('currententrychange', route);
    }
    if (wrappedPush && history.pushState === wrappedPush) history.pushState = origPush;
    if (wrappedReplace && history.replaceState === wrappedReplace) history.replaceState = origReplace;
    if (typeof removeEventListener === 'function') removeEventListener('popstate', route);
  }, { once: true });
  route();
})();
