(() => {
  "use strict";
  if (window.__fadedMenuGap) return;
  window.__fadedMenuGap = true;

  const MENU = ".contextMenu.ContextMenuPosition";
  let cachedGap = null;
  function gap() {
    if (cachedGap !== null) return cachedGap;
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--faded-submenu-gap"));
    cachedGap = Number.isNaN(v) ? 0 : v;
    return cachedGap;
  }
  function parentMenu(menu) {
    for (let e = menu.previousElementSibling; e; e = e.previousElementSibling) {
      if (e.matches(MENU) && e.offsetWidth) return e;
    }
    return null;
  }
  function place(menu) {
    if (!menu.isConnected) return;
    const parent = parentMenu(menu);
    if (!parent) {
      if (menu.style.translate) menu.style.removeProperty("translate");
      if ("fadedSub" in menu.dataset) delete menu.dataset.fadedSub;
      return;
    }
    const prevTranslate = menu.style.translate;
    if (prevTranslate) menu.style.removeProperty("translate");
    const m = menu.getBoundingClientRect(), p = parent.getBoundingClientRect();
    const toRight = m.left + m.width / 2 >= p.left + p.width / 2;
    const side = toRight ? "right" : "left";
    if (menu.dataset.fadedSub !== side) menu.dataset.fadedSub = side;
    const shift = toRight ? gap() - (m.left - p.right) : (p.left - m.right) - gap();
    const nextTranslate = `${Math.round(shift)}px 0`;
    if (menu.style.translate !== nextTranslate) menu.style.translate = nextTranslate;
  }

  let frame = 0;
  let bootTimer = 0;
  const queue = new Set();
  const watchedMenus = new WeakSet();
  const watchedHosts = new WeakSet();
  const allObservers = new Set();
  const LIB_SEL = ".LeftListSizableContainer, .MainPanel, #gd-art, #gd-art-prev";
  const PORTAL_SEL = "#popup_target, .FullModalOverlay";
  const flush = () => {
    frame = 0;
    queue.forEach(place);
    queue.clear();
  };
  const schedule = (menu) => {
    const at = menu.style.top + "|" + menu.style.left;
    if (menu.__fadedGapAt === at) return;
    menu.__fadedGapAt = at;
    queue.add(menu);
    if (!frame) frame = requestAnimationFrame(flush);
  };
  const trackMenu = (menu) => {
    if (watchedMenus.has(menu)) return;
    watchedMenus.add(menu);
    const mo = new MutationObserver(() => {
      if (!menu.isConnected) { mo.disconnect(); allObservers.delete(mo); return; }
      schedule(menu);
    });
    allObservers.add(mo);
    mo.observe(menu, { attributes: true, attributeFilter: ["style"] });
    schedule(menu);
  };

  const scanNode = (node) => {
    if (!node || node.nodeType !== 1) return;
    if (node.matches(MENU)) trackMenu(node);
    else if (node.firstElementChild && !node.matches(LIB_SEL)) {
      const found = node.querySelectorAll(MENU);
      for (let k = 0; k < found.length; k++) trackMenu(found[k]);
    }
  };
  const handleRecords = (records) => {
    for (let i = 0; i < records.length; i++) {
      const added = records[i].addedNodes;
      for (let j = 0; j < added.length; j++) scanNode(added[j]);
    }
  };
  const watchHost = (el) => {
    if (!el || el.nodeType !== 1 || watchedHosts.has(el)) return;
    if (el.id === "root" || el.matches(LIB_SEL) || el.querySelector?.(LIB_SEL)) return;
    watchedHosts.add(el);
    const hostMo = new MutationObserver(handleRecords);
    allObservers.add(hostMo);
    hostMo.observe(el, { childList: true, subtree: true });
    scanNode(el);
  };
  const scanPortals = () => {
    const portals = document.querySelectorAll(PORTAL_SEL);
    for (let i = 0; i < portals.length; i++) watchHost(portals[i]);
  };
  // Watch direct children of document.body ONLY (never subtree!) so Library
  // virtualized list scrolling inside #root triggers 0 MutationObserver callbacks.
  const bodyMo = new MutationObserver((records) => {
    for (let i = 0; i < records.length; i++) {
      const added = records[i].addedNodes;
      for (let j = 0; j < added.length; j++) {
        const n = added[j];
        if (n.nodeType !== 1) continue;
        if (n.id === "root" || n.matches(LIB_SEL)) continue;
        scanNode(n);
        if (!n.querySelector?.(LIB_SEL)) watchHost(n);
      }
    }
  });
  allObservers.add(bodyMo);
  if (document.body) {
    bodyMo.observe(document.body, { childList: true });
    scanPortals();
  }
  const onLazyPortal = () => {
    if (!document.hidden) scanPortals();
  };
  document.addEventListener("pointerdown", onLazyPortal, { capture: true, passive: true });
  document.addEventListener("contextmenu", onLazyPortal, { capture: true, passive: true });
  bootTimer = setTimeout(() => { bootTimer = 0; if (!document.hidden) scanPortals(); }, 1500);
  window.addEventListener("pagehide", () => {
    if (bootTimer) { clearTimeout(bootTimer); bootTimer = 0; }
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    queue.clear();
    document.removeEventListener("pointerdown", onLazyPortal, true);
    document.removeEventListener("contextmenu", onLazyPortal, true);
    for (const mo of allObservers) mo.disconnect();
    allObservers.clear();
  }, { once: true });
})();