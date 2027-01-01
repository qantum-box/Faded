// store-logo.js — appinfo artwork resolver for store game pages
// (store.steampowered.com/app/<appid>/).
// Resolves library_logo and library_hero from api.steamcmd.net (7-day cache)
// with CDN fallbacks and exposes window.__fadedStoreAssets ({ logo, hero }).
import { resolveLangCode, getStoreLang } from "./l10n/resolve.js";

(() => {
  "use strict";

  const match = location.pathname.match(/^\/app\/(\d+)/);
  if (!match || window.__fadedStoreAssets) return;

  const appid = match[1];
  const CDN = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/" + appid + "/";
  const CACHE_KEY = "faded-appart-v2-" + appid;
  const CACHE_DAYS = 7;
  const LANG = getStoreLang(resolveLangCode(document.documentElement));

  const cacheGet = () => {
    try {
      const v = JSON.parse(localStorage.getItem(CACHE_KEY));
      if (v && Date.now() - v.t < CACHE_DAYS * 864e5) return v;
    } catch { /* storage unavailable */ }
    return null;
  };

  const cacheSet = (files) => {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), ...files }));
    } catch { /* storage unavailable */ }
  };

  const pick = (asset) => {
    const img = asset?.image2x || asset?.image;
    return img ? (img[LANG] || img.english || Object.values(img)[0] || null) : null;
  };

  const fetchFiles = async () => {
    const cached = cacheGet();
    if (cached) return cached;
    try {
      const r = await fetch("https://api.steamcmd.net/v1/info/" + appid);
      if (!r.ok) return {};
      const j = await r.json();
      const assets = j?.data?.[appid]?.common?.library_assets_full;
      const files = {
        file: pick(assets?.library_logo),
        hero: pick(assets?.library_hero),
      };
      cacheSet(files);
      return files;
    } catch {
      return {};
    }
  };

  const loads = (src) => new Promise((resolve) => {
    const i = new Image();
    i.onload = () => resolve(i.naturalWidth > 0);
    i.onerror = () => resolve(false);
    i.src = src;
  });

  const firstLoading = async (candidates) => {
    for (const c of candidates) {
      if (await loads(c)) return c;
    }
    return null;
  };

  const files = fetchFiles();

  window.__fadedStoreAssets = (async () => {
    const f = await files;
    const [logo, hero] = await Promise.all([
      firstLoading([f.file && CDN + f.file, CDN + "logo_2x.png", CDN + "logo.png"].filter(Boolean)),
      f.hero ? Promise.resolve(CDN + f.hero) : firstLoading([CDN + "library_hero.jpg"]),
    ]);
    return { logo, hero };
  })();
})();
