// Reserve room for Auto-Claim's real toolbar button, which is inserted into
// Steam's URLBar. Scoped strictly to .URLBar (never documentElement) so Library
// virtualized scrolling and game switches pay zero MutationObserver cost.
(() => {
  if (window.__fadedPluginToolbar) return;
  const selector = ".autoclaim-toolbar-container";
  let bar = null, button = null;
  const sync = () => {
    button = bar?.isConnected ? bar.querySelector(selector) : null;
    document.documentElement.classList.toggle("faded-autoclaim", !!button);
  };
  const observer = new MutationObserver(sync);
  const timers = [];
  let navTimer = 0;
  const attach = () => {
    if (bar?.isConnected) return;
    const next = document.querySelector(".BrowserWrapper > .URLBar");
    if (!next || next === bar) return;
    bar = next;
    observer.disconnect();
    observer.observe(bar, { childList: true });
    sync();
  };
  attach();
  for (const ms of [1500, 4000]) {
    timers.push(setTimeout(() => { if (!document.hidden) attach(); }, ms));
  }
  const onVis = () => { if (!document.hidden) attach(); };
  const onNavClick = (e) => {
    if (bar?.isConnected || navTimer) return;
    if (!e.target?.closest?.(".SuperNavMenu")) return;
    navTimer = setTimeout(() => { navTimer = 0; if (!document.hidden) attach(); }, 250);
  };
  document.addEventListener("visibilitychange", onVis);
  document.addEventListener("click", onNavClick, { capture: true, passive: true });
  const destroy = () => {
    while (timers.length) clearTimeout(timers.pop());
    if (navTimer) { clearTimeout(navTimer); navTimer = 0; }
    document.removeEventListener("visibilitychange", onVis);
    document.removeEventListener("click", onNavClick, true);
    observer.disconnect();
    document.documentElement.classList.remove("faded-autoclaim");
    delete window.__fadedPluginToolbar;
  };
  window.addEventListener("pagehide", destroy, { once: true });
  window.__fadedPluginToolbar = { destroy };
})();
