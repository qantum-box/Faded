// Wheel inertia for the library's left game list only. Actual scrollTop is
// animated, so Steam's virtual list, selection and scrollbar stay in sync.
// Native drag/keyboard/zoom/horizontal input is left to Steam. No idle loop.
import { resolveLangCode, loadUiPack } from "./l10n/resolve.js";
(() => {
  "use strict";
  if (window.__fadedLibraryScroll) return;
  const SELECTOR = ".LeftListSizableContainer .ReactVirtualized__List";
  const MODES = { Standard: 0, Soft: 65, Cinematic: 150 };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let pane = null, frame = 0, target = 0, position = 0, written = 0, lastTime = 0;
  let duration = 0, direction = 0, previousBehavior = "", previewMode = null;
  let preview = null, settingMode = null, settingField = null;
  let trailLayer = null, trailRect = null, trailsEnabled = false, trailStrength = -1;
  let pointerX = 0, pointerY = 0, pointerKnown = false, focusKey = "";
  let trailMask = null, trailSteps = [], trailKey = "", previousFilter = null;
  let trailEnvelope = 0;
  const FILTER_ID = "faded-library-motion-trails";
  const NS = "http://www.w3.org/2000/svg";
  const svgNode = (tag, attrs = {}) => {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const hideTrails = () => {
    if (previousFilter !== null && pane) {
      if (previousFilter.value) pane.style.setProperty("filter", previousFilter.value, previousFilter.priority);
      else pane.style.removeProperty("filter");
      previousFilter = null;
    }
    if (trailLayer && !trailLayer.hidden) { trailLayer.hidden = true; trailLayer.style.opacity = "0"; }
    trailStrength = -1;
    trailEnvelope = 0;
  };
  const updateFocusMask = () => {
    if (!trailLayer || !trailRect || !trailMask) return;
    const x = Math.round(pointerKnown ? pointerX - trailRect.left : trailRect.width / 2);
    const y = Math.round(pointerKnown ? pointerY - trailRect.top : trailRect.height / 2);
    const width = Math.ceil(trailRect.width), height = Math.ceil(trailRect.height);
    const key = [x, y, width, height].join(",");
    if (key === focusKey) return;
    focusKey = key;
    trailLayer.style.setProperty("--faded-scroll-focus-x", x + "px");
    trailLayer.style.setProperty("--faded-scroll-focus-y", y + "px");
    // Alpha is zero around the cursor and grows towards the periphery.
    // Only regenerate this small mask when the pointer or viewport changes.
    const image = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '"><defs><radialGradient id="focus" gradientUnits="userSpaceOnUse" cx="' + x + '" cy="' + y + '" r="210" gradientTransform="translate(0 ' + (y * (1 - 150 / 210)) + ') scale(1 ' + (150 / 210) + ')"><stop offset="0.32" stop-color="white" stop-opacity="0"/><stop offset="1" stop-color="white"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#focus)"/></svg>';
    trailMask.setAttribute("href", "data:image/svg+xml," + encodeURIComponent(image));
    trailMask.setAttribute("width", width);
    trailMask.setAttribute("height", height);
  };
  const pointer = event => {
    pointerX = event.clientX; pointerY = event.clientY; pointerKnown = true;
    if (trailLayer && !trailLayer.hidden) updateFocusMask();
  };
  const prepareTrails = event => {
    if (!trailsEnabled) return;
    trailRect = pane.getBoundingClientRect();
    if (!trailLayer) {
      trailLayer = document.createElement("div");
      trailLayer.className = "faded-scroll-trails";
      trailLayer.setAttribute("aria-hidden", "true");
      trailLayer.hidden = true;
      const svg = svgNode("svg", { width: 0, height: 0, "aria-hidden": "true" });
      const defs = svgNode("defs");
      const filter = svgNode("filter", { id: FILTER_ID, x: 0, y: 0, width: "100%", height: "100%", "color-interpolation-filters": "sRGB" });
      // Three short shutter samples behind the current image, vertically only.
      // SourceGraphic is already the clipped viewport, never the whole list.
      filter.append(svgNode("feGaussianBlur", { in: "SourceGraphic", stdDeviation: "0.12 0.65", result: "ink" }));
      trailSteps = [0.38, 0.24, 0.14].map((weight, i) => {
        const offset = svgNode("feOffset", { in: "ink", dx: 0, dy: 0, result: "offset" + i });
        const alpha = svgNode("feColorMatrix", { in: "offset" + i, type: "matrix", values: "1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 0", result: "trail" + i });
        filter.append(offset, alpha);
        return { offset, alpha, weight };
      });
      const merge = svgNode("feMerge", { result: "trails" });
      for (let i = 2; i >= 0; i--) merge.append(svgNode("feMergeNode", { in: "trail" + i }));
      filter.append(merge);
      trailMask = svgNode("feImage", { x: 0, y: 0, preserveAspectRatio: "none", result: "focus" });
      filter.append(trailMask, svgNode("feComposite", { in: "trails", in2: "focus", operator: "in", result: "peripheralTrails" }));
      const final = svgNode("feMerge");
      final.append(svgNode("feMergeNode", { in: "peripheralTrails" }), svgNode("feMergeNode", { in: "SourceGraphic" }));
      filter.append(final); defs.append(filter); svg.append(defs); trailLayer.append(svg);
      document.body.append(trailLayer);
    }
    Object.assign(trailLayer.style, {
      left: trailRect.left + "px", top: trailRect.top + "px",
      width: trailRect.width + "px", height: trailRect.height + "px",
    });
    if (event.clientX >= trailRect.left && event.clientX <= trailRect.right
        && event.clientY >= trailRect.top && event.clientY <= trailRect.bottom) pointer(event);
    updateFocusMask();
  };
  const updateTrails = (speed, dt, remaining) => {
    if (!trailsEnabled || !trailLayer) { hideTrails(); return; }
    // No speed cutoff: the original 650 px/s gate hid the effect for most of
    // the glide. Build up gently, retain it through deceleration, and fade
    // over the last few pixels instead of switching off halfway to the target.
    const amount = Math.max(0, Math.min(1, speed / 2000));
    const desired = (0.38 + 0.62 * Math.sqrt(amount)) * Math.min(1, remaining / 12);
    const response = desired > trailEnvelope ? 40 : 120;
    trailEnvelope += (desired - trailEnvelope) * (1 - Math.exp(-dt / response));
    const strength = Math.round(trailEnvelope * 50) / 50;
    if (!strength) return;
    updateFocusMask(); trailLayer.hidden = false;
    if (previousFilter === null) {
      previousFilter = { value: pane.style.getPropertyValue("filter"), priority: pane.style.getPropertyPriority("filter") };
      pane.style.filter = 'url("#' + FILTER_ID + '")';
    }
    // When scrolling down, content moves up: older samples trail below it.
    const length = Math.round((3 + Math.sqrt(amount) * 15) * 2) / 2 * direction;
    const key = strength + ":" + length;
    if (key !== trailKey) {
      trailKey = key;
      trailSteps.forEach(({offset, alpha, weight}, i) => {
        offset.setAttribute("dy", (length * (i + 1) / 3).toFixed(2));
        alpha.setAttribute("values", "1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 " + (weight * strength).toFixed(3) + " 0");
      });
    }
    if (strength !== trailStrength) { trailLayer.style.opacity = String(strength); trailStrength = strength; }
  };

  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    direction = 0;
    hideTrails();
    if (pane && previousBehavior !== null) pane.style.scrollBehavior = previousBehavior;
    previousBehavior = null;
  };
  let cachedCssMode = null, cachedMotionOff = false;
  const refreshModeCache = () => {
    const css = getComputedStyle(document.documentElement);
    cachedMotionOff = css.getPropertyValue("--faded-motion").trim() === "0";
    cachedCssMode = css.getPropertyValue("--faded-library-scroll").trim();
  };
  addEventListener("faded-visual-setting", refreshModeCache);
  const mode = () => {
    if (reduced.matches) return "Standard";
    if (cachedCssMode === null) refreshModeCache();
    if (cachedMotionOff) return "Standard";
    const value = previewMode || settingMode || cachedCssMode;
    return Object.hasOwn(MODES, value) ? value : "Standard";
  };
  const step = (now) => {
    if (!pane?.isConnected || document.hidden) { stop(); return; }
    // Scrollbar dragging, selection navigation, filtering and Steam's own
    // scrollIntoView can change the position while inertia is running.
    if (Math.abs(pane.scrollTop - written) > 1) { stop(); return; }
    target = Math.max(0, Math.min(pane.scrollHeight - pane.clientHeight, target));
    const dt = Math.max(0, now - lastTime);
    lastTime = now;
    // Keep a fractional accumulator: CEF rounds scrollTop to device pixels.
    // Feeding that rounded value back into the easing would stall its tail.
    const distance = target - position;
    const settled = Math.abs(distance) < 0.5;
    position = settled ? target : position + distance * (1 - Math.exp(-dt / duration));
    updateTrails(Math.abs(distance) * 1000 / duration, dt, Math.abs(distance));
    pane.scrollTop = position;
    written = pane.scrollTop;
    if (settled) { stop(); return; }
    frame = requestAnimationFrame(step);
  };
  const wheel = (event) => {
    if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey
        || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const selected = mode();
    if (!MODES[selected]) { stop(); return; }
    // Nested controls inside a row keep their own wheel behavior.
    if (event.target instanceof Element && event.target.closest("input,textarea,select,[contenteditable=true]")) return;
    const height = pane.clientHeight, max = Math.max(0, pane.scrollHeight - height);
    if (!height || !max) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? height * 0.9 : 1);
    const sign = Math.sign(delta), current = pane.scrollTop;
    if ((current <= 0 && delta < 0) || (current >= max - 0.5 && delta > 0)) { stop(); return; }
    event.preventDefault();
    // Reverse immediately rather than paying off queued travel in the old
    // direction. Limit the tail to one viewport; distance is not amplified.
    if (!frame || sign !== direction || Math.abs(current - written) > 1) target = position = current;
    direction = sign;
    target = Math.max(0, Math.min(max, Math.max(current - height, Math.min(current + height, target + delta))));
    duration = MODES[selected];
    // Keep pure 60fps inertia physics without attaching heavy SVG feGaussianBlur filters
    // onto the live scrolling .ReactVirtualized__List (which dropped CEF to ~20fps).
    trailsEnabled = false;
    hideTrails();
    if (!frame) {
      previousBehavior = pane.style.scrollBehavior;
      pane.style.scrollBehavior = "auto";
      written = current;
      lastTime = performance.now();
      frame = requestAnimationFrame(step);
    }
  };
  const externalScroll = () => {
    if (frame && Math.abs(pane.scrollTop - written) > 1) stop();
  };
  const attach = () => {
    if (pane?.isConnected) return;
    stop();
    if (pane) {
      pane.removeEventListener("wheel", wheel);
      pane.removeEventListener("pointerdown", stop, true);
      pane.removeEventListener("scroll", externalScroll);
      pane.removeEventListener("pointermove", pointer);
    }
    pane = document.querySelector(SELECTOR);
    if (!pane) return;
    pane.addEventListener("wheel", wheel, { passive: false });
    pane.addEventListener("pointerdown", stop, true);
    pane.addEventListener("scroll", externalScroll, { passive: true });
    pane.addEventListener("pointermove", pointer, { passive: true });
  };
  // Disconnect the document-wide observer as soon as the virtual list is attached,
  // re-arming only if the list ever unmounts (zero per-mutation JS callbacks during scroll/switch).
  let attachFrame = 0, observingDoc = false;
  let observer = null;
  const setObserving = on => {
    if (!observer || observingDoc === on) return;
    observingDoc = on;
    if (on) observer.observe(document.documentElement, { childList: true, subtree: true });
    else observer.disconnect();
  };
  const scheduleAttach = () => {
    if (pane?.isConnected) { setObserving(false); return; }
    if (attachFrame) return;
    attachFrame = requestAnimationFrame(() => {
      attachFrame = 0;
      attach();
      setObserving(!pane?.isConnected);
    });
  };
  observer = new MutationObserver(scheduleAttach);
  attach();
  setObserving(!pane?.isConnected);
  const bootTimers = [];
  for (const ms of [600, 2000]) {
    bootTimers.push(setTimeout(() => {
      if (!document.hidden && !pane?.isConnected) { setObserving(true); scheduleAttach(); }
    }, ms));
  }
  const keydown = event => {
    if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", "Tab", "Escape"].includes(event.key)) stop();
  };
  const visibility = () => {
    if (document.hidden) stop();
    else if (!pane?.isConnected) { setObserving(true); scheduleAttach(); }
  };
  const lazyAttach = event => {
    if (pane?.isConnected) return;
    if (event.target?.closest?.(".LeftListSizableContainer")) {
      setObserving(true);
      scheduleAttach();
    }
  };
  document.addEventListener("keydown", keydown, true);
  document.addEventListener("visibilitychange", visibility);
  document.addEventListener("wheel", lazyAttach, { capture: true, passive: true });
  document.addEventListener("pointerdown", lazyAttach, { capture: true, passive: true });
  addEventListener("resize", stop, { passive: true });
  reduced.addEventListener("change", stop);

  // Millennium saves a newly added Condition immediately, but may not attach
  // its option stylesheet until the next client launch. Read this one editor
  // field while it is being used so all three modes also switch live. Keep
  // CSS as the startup source; never write theme preferences from this script.
  const settingLabels = {
    Standard: "Standard", Soft: "Soft", Cinematic: "Cinematic",
    "Standart": "Standard", "Yumuşak": "Soft", "Sinematik": "Cinematic",
    "Стандартная": "Standard", "Мягкая": "Soft", "Кинематографичная": "Cinematic",
  };
  const syncSetting = () => {
    if (!settingField?.isConnected) return;
    const label = settingField.querySelector(".DialogDropDown_CurrentDisplay")?.textContent.trim();
    const mapped = (typeof window.__fadedL10nToEn === "function" ? window.__fadedL10nToEn(label, "Library scrolling") : label);
    const next = settingLabels[mapped] || settingLabels[label];
    if (next && next !== settingMode) { stop(); settingMode = next; }
  };
  const settingObserver = new MutationObserver(syncSetting);
  const watchSetting = field => {
    if (!field || field === settingField) return;
    settingObserver.disconnect(); settingField = field;
    settingObserver.observe(field, { childList: true, characterData: true, subtree: true });
    syncSetting();
  };
  const settingInput = event => {
    const field = event.target instanceof Element ? event.target.closest("[data-condition]") : null;
    if (field?.dataset.condition === "Library scrolling") watchSetting(field);
  };
  document.addEventListener("click", settingInput, true);
  document.addEventListener("focusin", settingInput, true);
  watchSetting([...document.querySelectorAll("[data-condition]")].find(e => e.dataset.condition === "Library scrolling"));
  addEventListener("pagehide", () => {
    while (bootTimers.length) clearTimeout(bootTimers.pop());
    if (attachFrame) { cancelAnimationFrame(attachFrame); attachFrame = 0; }
    observer?.disconnect();
    settingObserver.disconnect();
    document.removeEventListener("keydown", keydown, true);
    document.removeEventListener("visibilitychange", visibility);
    document.removeEventListener("wheel", lazyAttach, true);
    document.removeEventListener("pointerdown", lazyAttach, true);
    document.removeEventListener("click", settingInput, true);
    document.removeEventListener("focusin", settingInput, true);
    removeEventListener("resize", stop);
    removeEventListener("faded-visual-setting", refreshModeCache);
    reduced.removeEventListener("change", stop);
    if (pane) {
      pane.removeEventListener("wheel", wheel);
      pane.removeEventListener("pointerdown", stop, true);
      pane.removeEventListener("scroll", externalScroll);
      pane.removeEventListener("pointermove", pointer);
    }
    stop();
  }, { once: true });

  const closePreview = () => {
    stop();
    previewMode = null;
    preview?.parentElement?.classList.remove("faded-scroll-preview-open");
    preview?.remove(); preview = null;
  };
  // Explicitly opened for live comparison, never shown on normal startup.
  const showPreview = () => {
    closePreview();
    const host = document.querySelector(".LeftListSizableContainer");
    if (!host) return false;
    preview = document.createElement("div");
    preview.className = "faded-scroll-preview";
    const EN_UI = { title: "Game list scrolling", close: "Close preview and restore setting", Standard: "Standard", Soft: "Soft", Cinematic: "Cinematic", cineTitle: "Cinematic" };
    const langCode = resolveLangCode(document.documentElement);
    const applyUi = (ui) => {
      preview.setAttribute("aria-label", ui.title);
      if (title.firstChild) title.firstChild.nodeValue = ui.title;
      close.title = ui.close;
      close.setAttribute("aria-label", close.title);
      for (const b of group.children) {
        const key = b.dataset.mode;
        b.textContent = ui[key] || EN_UI[key];
        b.title = key === "Cinematic" ? (ui.cineTitle || ui[key]) : (ui[key] || EN_UI[key]);
      }
    };
    preview.setAttribute("aria-label", EN_UI.title);
    const title = document.createElement("div"); title.className = "faded-scroll-preview-title";
    title.append(document.createTextNode(EN_UI.title));
    const close = document.createElement("button"); close.textContent = "×";
    close.title = EN_UI.close;
    close.setAttribute("aria-label", close.title); close.onclick = closePreview;
    title.append(close); preview.append(title);
    const group = document.createElement("div"); group.className = "faded-scroll-preview-modes";
    const initial = mode();
    for (const key of Object.keys(MODES)) {
      const button = document.createElement("button"); button.textContent = EN_UI[key];
      button.dataset.mode = key; button.title = key === "Cinematic" ? EN_UI.cineTitle : EN_UI[key];
      button.setAttribute("aria-pressed", String(key === initial));
      button.onclick = () => {
        stop(); previewMode = key;
        for (const b of group.children) b.setAttribute("aria-pressed", String(b === button));
      };
      group.append(button);
    }
    preview.append(group); host.classList.add("faded-scroll-preview-open"); host.append(preview);
    if (langCode !== "en") {
      loadUiPack(langCode).then((pack) => {
        if (preview?.isConnected && pack?.libraryScroll) applyUi(pack.libraryScroll);
      }).catch(() => {});
    }
    return true;
  };
  const destroy = () => {
    closePreview(); observer.disconnect(); settingObserver.disconnect();
    if (pane) {
      pane.removeEventListener("wheel", wheel);
      pane.removeEventListener("pointerdown", stop, true);
      pane.removeEventListener("scroll", externalScroll);
      pane.removeEventListener("pointermove", pointer);
    }
    document.removeEventListener("keydown", keydown, true);
    document.removeEventListener("visibilitychange", visibility);
    document.removeEventListener("click", settingInput, true);
    document.removeEventListener("focusin", settingInput, true);
    removeEventListener("resize", stop);
    removeEventListener("faded-visual-setting", refreshModeCache);
    if (attachFrame) cancelAnimationFrame(attachFrame);
    reduced.removeEventListener("change", stop);
    trailLayer?.remove();
    delete window.__fadedLibraryScroll;
  };
  window.__fadedLibraryScroll = { showPreview, closePreview, destroy, get mode() { return mode(); } };
})();
