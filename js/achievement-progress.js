// achievement-progress.js — the achievement bars fill in when a game page opens
// (idea: animate-ui "Progress", Radix: a full-width indicator slid in by
// translateX(-(100 - value)%) on a spring, stiffness 100 / damping 30).
// Imported by js/main.js.
//
// Two bars on the library game page: "Achievements" in the "Play" bar
// (.MiniAchievements, the "46/64" counter next to it) and the achievements block
// in the right column ("You've unlocked 46 of 64 (71%)"). Steam keeps the fill
// width inline; we never touch it — the fill slides in from the left with a WAAPI
// transform (the track clips it), and the numbers next to the bar count up on the
// same curve, frame by frame. The spring is overdamped (ζ = 1.5): it settles
// without overshooting, so it reads as a long,
// soft expo-out. A bar starts once it is on screen; a new game in a reused
// element (Steam changes the inline width) plays it again from zero.
// Reduced motion or --faded-motion: 0 — no animation.

(() => {
  "use strict";
  if (window.__fadedAchievementProgress) return;
  window.__fadedAchievementProgress = true;

  const BARS = [
    { track: ".MiniAchievements .DetailsProgressContainer", fill: ".DetailsProgressBar",
      labels: (t) => [t.closest(".AchievementProgressRow")?.querySelector(".AchievementCountLabel")] },
    { track: ".AchievementProgressContainer", fill: ".AchievementProgress",
      labels: (t) => {
        const h = t.closest(".Highlight");
        return h ? [h.querySelector(".UnlockedLabel > span:not(.UnlockedLabelPercent)"), h.querySelector(".UnlockedLabelPercent")] : [];
      } },
  ];
  const ANY_TRACK = BARS.map((b) => b.track).join(",");

  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let optCache = null, optAt = 0;
  const readOpts = () => {
    const now = performance.now();
    if (optCache && now - optAt < 3000) return optCache;
    const cs = getComputedStyle(root);
    const num = (name, fb) => {
      const v = parseFloat(cs.getPropertyValue(name));
      return Number.isFinite(v) ? v : fb;
    };
    optCache = {
      motion: num("--faded-motion", 1),
      stiffness: num("--faded-achv-stiffness", 100),
      damping: num("--faded-achv-damping", 30),
      delay: num("--faded-achv-delay", 140),
    };
    optAt = now;
    return optCache;
  };
  addEventListener("faded-visual-setting", () => { optAt = 0; });
  const off = () => reduced.matches || readOpts().motion === 0;

  // Spring progress 0 → 1 (mass 1, starting at rest), the analytic overdamped /
  // critically damped solution; duration — until it is within 0.1 % of the end.
  const spring = (k, d) => {
    const w = Math.sqrt(k), z = Math.max(1, d / (2 * w));
    let x;
    if (z === 1) x = (t) => (1 + w * t) * Math.exp(-w * t);
    else {
      const s = w * Math.sqrt(z * z - 1), r1 = -w * z + s, r2 = -w * z - s;
      x = (t) => (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
    }
    let dur = 0.1;
    while (x(dur) > 0.001 && dur < 5) dur += 0.01;
    const at = (p) => (p >= 1 ? 1 : 1 - x(p * dur));   // p — share of the duration
    const pts = [];
    for (let i = 0; i <= 40; i++) pts.push(at(i / 40).toFixed(4));
    return { ms: dur * 1000, at, easing: `linear(${pts.join(", ")})` };
  };

  const live = new WeakMap();   // fill → { width, anim, io, mo }

  const stop = (fill) => {
    const st = live.get(fill);
    if (!st) return;
    st.anim?.cancel();
    st.io?.disconnect();
    st.anim = st.io = null;
  };

  let cachedSpringKey = "", cachedSpring = null;
  const getSpring = (k, d) => {
    const key = `${k}|${d}`;
    if (cachedSpring && cachedSpringKey === key) return cachedSpring;
    cachedSpringKey = key;
    cachedSpring = spring(k, d);
    return cachedSpring;
  };

  const play = (_bar, track, fill) => {
    stop(fill);
    const st = live.get(fill);
    st.width = fill.style.width;
    if (off() || !(parseFloat(st.width) > 0)) return;

    const opts = readOpts();
    const sp = getSpring(opts.stiffness, opts.damping);
    // Pure GPU compositor transform (no per-frame DOM text-node mutations during game switch)
    st.anim = fill.animate(
      [{ transform: "translateX(-100%)" }, { transform: "translateX(0)" }],
      { duration: sp.ms, delay: opts.delay, easing: sp.easing, fill: "backwards" });
    st.anim.pause();

    st.io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      st.io.disconnect();
      st.io = null;
      st.anim?.play();
    });
    st.io.observe(track);
  };

  const activeFills = new Set();
  const pruneDisconnected = (all = false) => {
    for (const fill of activeFills) {
      if (all || !fill.isConnected) {
        const st = live.get(fill);
        st?.anim?.cancel();
        st?.io?.disconnect();
        st?.mo?.disconnect();
        live.delete(fill);
        activeFills.delete(fill);
      }
    }
  };

  const attach = (bar, track) => {
    const fill = track.querySelector(bar.fill);
    if (!fill || live.has(fill)) return;
    const mo = new MutationObserver(() => {
      const st = live.get(fill);
      if (st && fill.style.width !== st.width) play(bar, track, fill);
    });
    mo.observe(fill, { attributes: true, attributeFilter: ["style"] });
    live.set(fill, { width: "", mo });
    activeFills.add(fill);
    play(bar, track, fill);
  };

  let scanTimer = 0, observedMain = null, clickTimer = 0;
  const bootTimers = [];
  const scan = () => {
    scanTimer = 0;
    pruneDisconnected(false);
    const scope = observedMain?.isConnected ? observedMain : document;
    for (const bar of BARS) for (const t of scope.querySelectorAll(bar.track)) attach(bar, t);
  };
  const mo = new MutationObserver((records) => {
    if (scanTimer) return;
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      if (!r.addedNodes.length) continue;
      const t = r.target;
      if (t && t.closest && t.closest(".LeftListSizableContainer, #gd-art, #gd-art-prev")) continue;
      scanTimer = setTimeout(scan, 120);
      return;
    }
  });
  const bindMain = () => {
    if (observedMain?.isConnected && observedMain !== document.body) return;
    const next = document.querySelector(".MainPanel") || document.body;
    if (!next || next === observedMain) return;
    mo.disconnect();
    mo.observe(next, { childList: true, subtree: true });
    observedMain = next;
  };
  bindMain();
  scan();
  for (const ms of [600, 2000, 5000]) {
    bootTimers.push(setTimeout(() => { if (!document.hidden) bindMain(); }, ms));
  }
  const onVis = () => { if (!document.hidden) bindMain(); };
  const onNavClick = (e) => {
    if (observedMain?.isConnected && observedMain !== document.body) return;
    if (clickTimer) return;
    if (!e.target?.closest?.(".LeftListSizableContainer, .SuperNavMenu")) return;
    clickTimer = setTimeout(() => { clickTimer = 0; if (!document.hidden) bindMain(); }, 180);
  };
  document.addEventListener("visibilitychange", onVis);
  document.addEventListener("click", onNavClick, { capture: true, passive: true });
  window.addEventListener("pagehide", () => {
    while (bootTimers.length) clearTimeout(bootTimers.pop());
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = 0; }
    if (clickTimer) { clearTimeout(clickTimer); clickTimer = 0; }
    pruneDisconnected(true);
    document.removeEventListener("visibilitychange", onVis);
    document.removeEventListener("click", onNavClick, true);
    mo.disconnect();
  }, { once: true });
})();
