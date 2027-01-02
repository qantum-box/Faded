const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createClassList() {
  const set = new Set();
  return {
    add(...names) { for (const n of names) set.add(n); },
    remove(...names) { for (const n of names) set.delete(n); },
    contains(name) { return set.has(name); },
  };
}

function harness({modern = true, hostname = 'store.steampowered.com'} = {}) {
  const listeners = {}, location = {hostname, pathname: '/personalcalendar/'};
  const state = {loads: 0, starts: 0, stops: 0, removed: []};
  const window = {};
  const document = {documentElement: {classList: createClassList()}};
  const localStorage = {getItem() { return null; }};
  const module = {startWishlist() {
    if (window.__fadedStoreWishlist) return;
    state.starts++;
    window.__fadedStoreWishlist = {
      pathname: location.pathname,
      ensureMounted() {},
      destroy() { state.stops++; delete window.__fadedStoreWishlist; },
    };
  }};
  const navigation = {
    addEventListener(name, fn) { listeners[name] = fn; },
    removeEventListener(name, fn) { state.removed.push(name); if (listeners[name] === fn) delete listeners[name]; },
  };
  window.navigation = modern ? navigation : undefined;
  const origPush = function () {};
  const origReplace = function () {};
  const history = {pushState: origPush, replaceState: origReplace};
  let release;
  const context = vm.createContext({
    window, document, localStorage, location, navigation, console, history,
    addEventListener(name, fn) { listeners[name] = fn; },
    removeEventListener(name, fn) { state.removed.push(name); if (listeners[name] === fn) delete listeners[name]; },
    loadWishlist: () => { state.loads++; return new Promise(r => { release = () => r(module); }); },
    loadPoints: () => Promise.resolve({startPointsMediaGuard() {}}),
  });
  const source = fs.readFileSync('js/store-router.js', 'utf8')
    .replace("import('./store-wishlist.js')", 'loadWishlist()')
    .replace("import('./points-media-guard.js')", 'loadPoints()');
  vm.runInContext(source, context);
  return {
    state, window, context, history, origPush, origReplace, listeners,
    release: () => release && release(),
    async go(path) {
      location.pathname = path;
      const result = modern ? listeners.currententrychange() : context.history.pushState({}, '', path);
      await Promise.resolve();
      return result;
    },
  };
}

test('SPA wishlist starts once, stops on exit, and can start again', async () => {
  const h = harness();
  const first = h.go('/wishlist/id/example/'); h.release(); await first;
  assert.equal(h.state.starts, 1);
  const same = h.go('/wishlist/id/example/'); await same;
  assert.equal(h.state.starts, 1);
  await h.go('/personalcalendar/'); assert.equal(h.state.stops, 1);
  const second = h.go('/wishlist/'); h.release(); await second;
  assert.equal(h.state.starts, 2);
});

test('late import cannot start effects after leaving the wishlist', async () => {
  const h = harness();
  const pending = h.go('/wishlist/');
  await h.go('/personalcalendar/'); h.release(); await pending;
  assert.equal(h.state.starts, 0);
});

test('older history API navigation starts, stops, and restores history on pagehide', async () => {
  const h = harness({modern: false});
  assert.notEqual(h.history.pushState, h.origPush);
  assert.notEqual(h.history.replaceState, h.origReplace);
  await h.go('/wishlist/'); h.release(); await new Promise(setImmediate);
  assert.equal(h.state.starts, 1);
  await h.go('/personalcalendar/'); assert.equal(h.state.stops, 1);
  h.listeners.pagehide();
  assert.equal(h.history.pushState, h.origPush);
  assert.equal(h.history.replaceState, h.origReplace);
  assert(h.state.removed.includes('popstate'));
});

test('community pages do not install a store router', () => {
  const h = harness({hostname: 'steamcommunity.com'});
  assert.equal(h.window.__fadedStoreRouter, undefined);
  assert.equal(h.state.loads, 0);
});
