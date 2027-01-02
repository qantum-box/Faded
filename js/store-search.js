// store-search.js — the store search page (Patch by the search URL in skin.json;
// the look is sections/store-search.css).
//
// 1. Lightweight static CSS aurora backdrop (.faded-aurora, zero WebGL2 loop).
// 2. "All products" folds in letter by letter — fold-in lettering.
// 3. Filter checkboxes — motion.dev "Base checkbox" SVG tick.
// 4. The price slider — motion.dev "Number slider" pendulum badge.
// 5. Currency formatting & query hint helpers.

(() => {
  "use strict";
  if (window.__fadedStoreSearch) return;
  window.__fadedStoreSearch = true;

  const root = document.documentElement;
  // Reduced motion or "Performance: Low" (--faded-motion: 0): the still path
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches
    || getComputedStyle(root).getPropertyValue("--faded-motion").trim() === "0";
  root.classList.add("faded-search-js");

  const ready = (fn) => document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn();
  const cssVar = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  const cssNum = (name, fallback) => { const v = parseFloat(cssVar(name)); return Number.isFinite(v) ? v : fallback; };
  const observers = [];
  const trackObserver = (o) => { observers.push(o); return o; };

  // ------------------------------------------------------------ 2. fold title
  const foldTitle = () => {
    const t = document.querySelector("#termsnone .pagesubheader");
    if (!t || "fadedFold" in t.dataset) return;
    if (reduced || t.children.length) { t.classList.add("faded-fold-skip"); return; }
    const text = t.textContent.trim();
    t.dataset.fadedFold = "";
    t.setAttribute("aria-label", text);
    let i = 0;
    const frag = document.createDocumentFragment();
    for (const part of text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { frag.append(" "); continue; }
      const word = document.createElement("span");
      word.className = "faded-fold-word";
      word.setAttribute("aria-hidden", "true");
      for (const ch of part) {
        const seg = document.createElement("span");
        seg.className = "faded-fold-seg";
        const piece = document.createElement("span");
        piece.className = "faded-fold-piece";
        piece.style.setProperty("--faded-fold-i", i++);
        piece.textContent = ch;
        seg.append(piece);
        word.append(seg);
      }
      frag.append(word);
    }
    t.replaceChildren(frag);
    t.classList.add("faded-fold");
    // A hidden page still runs the animation clock (the client loading curtain
    // keeps the store view hidden) — wait until it is shown
    if (document.hidden) {
      t.classList.add("faded-fold-wait");
      const go = () => { if (!document.hidden) { document.removeEventListener("visibilitychange", go); t.classList.remove("faded-fold-wait"); } };
      document.addEventListener("visibilitychange", go);
    }
  };

  // ---------------------------------------------------------- 3. checkboxes
  const SVG_NS = "http://www.w3.org/2000/svg";
  const tick = () => {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("faded-check");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M4 12L10 18L20 6");
    path.setAttribute("pathLength", "1");
    svg.append(path);
    return svg;
  };
  const checkboxes = (scope = document) => {
    for (const box of scope.querySelectorAll(".tab_filter_control_checkbox")) {
      if (!box.querySelector(".faded-check")) box.append(tick());
    }
  };

  // ------------------------------------------------------------- 4. slider
  const slider = () => {
    const input = document.getElementById("price_range");
    const display = document.getElementById("price_range_display");
    const host = input?.closest(".range_container_inner");
    if (!input || !display || !host || host.querySelector(".faded-price-badge")) return;

    const badge = document.createElement("span");
    badge.className = "faded-price-badge";
    badge.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.className = "faded-price-badge-label";
    badge.append(label);
    host.append(badge);
    root.classList.add("faded-price-slider");

    // The badge text: Steam's caption; the changed characters roll in from below
    let shown = "";
    const write = (text) => {
      if (text === shown) return;
      const prev = shown;
      shown = text;
      label.replaceChildren(...Array.from(text, (ch, i) => {
        const s = document.createElement("span");
        s.className = "faded-roll";
        s.textContent = ch === " " ? "\u00A0" : ch;
        if (/[\u00A2-\u00A5\u20A0-\u20CF]/.test(ch)) s.classList.add("faded-cur");   // set apart, as in the rows
        if (prev && prev[i] !== ch && !reduced) s.classList.add("is-new");
        return s;
      }));
    };

    // Position over the thumb (the native range keeps the thumb inside the track);
    // near the ends the label slides along so it stays inside the filter block
    const thumb = () => cssNum("--faded-range-thumb", 20);
    const place = () => {
      const min = +input.min || 0, max = +input.max || 100;
      const p = (input.value - min) / ((max - min) || 1);
      const w = input.getBoundingClientRect().width;
      const at = input.offsetLeft + thumb() / 2 + p * (w - thumb());
      badge.style.left = at + "px";
      const half = label.offsetWidth / 2, lo = input.offsetLeft, hi = input.offsetLeft + w;
      badge.style.setProperty("--faded-badge-shift", (Math.max(lo + half, Math.min(hi - half, at)) - at).toFixed(1) + "px");
      host.style.setProperty("--faded-range-pct", (p * 100).toFixed(2) + "%");
      return p * 100;
    };

    // Pendulum: rotate springs toward the value's velocity (×-0.1, in a 0..100 scale)
    let x = place(), lastX = x, lastT = performance.now(), vel = 0, rot = 0, rv = 0, raf = 0, idle = 0;
    const step = (now) => {
      const dt = Math.min(0.05, (now - lastT) / 1000) || 1 / 60;
      lastT = now;
      x = place();
      const v = ((x - lastX) * -0.1) / dt;   // deg/s, like useVelocity(value * -0.1)
      lastX = x;
      vel += (v - vel) * Math.min(1, dt * 30);   // a little smoothing of the frame-by-frame velocity
      for (let t = 0; t < dt; t += 1 / 240) {
        const h = Math.min(1 / 240, dt - t);
        rv += (-100 * (rot - vel) - 10 * rv) * h;
        rot += rv * h;
      }
      badge.style.setProperty("--faded-badge-rot", Math.max(-25, Math.min(25, rot)).toFixed(2) + "deg");
      idle = Math.abs(rot) < 0.05 && Math.abs(rv) < 0.05 && Math.abs(vel) < 0.05 ? idle + 1 : 0;
      raf = idle > 10 ? 0 : requestAnimationFrame(step);
    };
    const kick = () => { if (!raf && !reduced) { lastT = performance.now(); idle = 0; raf = requestAnimationFrame(step); } else if (reduced) place(); };

    write(display.textContent.trim());
    place();
    trackObserver(new MutationObserver(() => { write(display.textContent.trim()); place(); })).observe(display, { childList: true, characterData: true, subtree: true });
    input.addEventListener("input", () => { kick(); write(display.textContent.trim()); });
    input.addEventListener("pointerdown", () => badge.classList.add("is-active"));
    const onUp = () => badge.classList.remove("is-active");
    let resizeRaf = 0;
    const onResize = () => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; place(); });
    };
    addEventListener("pointerup", onUp);
    addEventListener("resize", onResize, { passive: true });
    addEventListener("pagehide", () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (resizeRaf) { cancelAnimationFrame(resizeRaf); resizeRaf = 0; }
      removeEventListener("pointerup", onUp);
      removeEventListener("resize", onResize);
    }, { once: true });
  };

  // ----------------------------------------------------- 5. currency signs
  const CURRENCY = /^([^\d\s.,]*)\s*([\d\s.,\u00A0]+?)\s*([^\d\s.,]*)$/;
  const currency = (scope = document) => {
    for (const el of scope.querySelectorAll(".search_result_row .discount_prices > div:not(.free):not([data-faded-cur])")) {
      const t = el.textContent, m = CURRENCY.exec(t.trim());
      el.dataset.fadedCur = "";
      if (!m || !(m[1] || m[3])) continue;
      const frag = document.createDocumentFragment();
      const sign = (s) => { const span = document.createElement("span"); span.className = "faded-cur"; span.textContent = s; return span; };
      if (m[1]) frag.append(sign(m[1]));
      frag.append(m[2].replace(/[.,]00$/, ""));   // "695,00" → "695": no zero cents (author 2026-10-12)
      if (m[3]) frag.append(sign(m[3]));
      el.replaceChildren(frag);
    }
  };

  // ----------------------------------------------------- 6. the query hint
  const termHint = () => {
    const term = document.getElementById("term");
    const hint = /this\.value\s*==\s*'([^']*)'/.exec(term?.getAttribute("onfocus") || "")?.[1];
    if (!term || !hint) return;
    const sync = () => term.classList.toggle("faded-term-hint", term.value === hint);
    for (const ev of ["focus", "blur", "input", "change"]) term.addEventListener(ev, () => setTimeout(sync));
    sync();
  };

  // --------------------------------------------------- 7. list / grid toggle
  const viewToggle = () => {
    if (cssVar("--faded-search-view-toggle") !== "1") return;
    const bar = document.querySelector(".searchbar");
    if (!bar) return;

    const labels = { list: "List view", grid: "Grid view" };
    const syncLabels = () => {
      const lBtn = bar.querySelector('[data-mode="list"]');
      const gBtn = bar.querySelector('[data-mode="grid"]');
      if (lBtn) { lBtn.title = labels.list; lBtn.setAttribute("aria-label", labels.list); }
      if (gBtn) { gBtn.title = labels.grid; gBtn.setAttribute("aria-label", labels.grid); }
    };
    import("./l10n/resolve.js").then((mod) => {
      if (!mod) return;
      const code = mod.resolveLangCode(document.documentElement) || "en";
      if (code === "en") return;
      return mod.loadUiPack(code).then((pack) => {
        if (pack && pack.storeSearch) {
          Object.assign(labels, pack.storeSearch);
          syncLabels();
        }
      });
    }).catch(() => {});

    const makeIcon = (mode) => {
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      if (mode === "list") {
        for (const y of [6, 12, 18]) {
          const line = document.createElementNS(SVG_NS, "line");
          line.setAttribute("x1", "4");
          line.setAttribute("x2", "20");
          line.setAttribute("y1", String(y));
          line.setAttribute("y2", String(y));
          svg.append(line);
        }
      } else {
        for (const [x, y] of [[4, 4], [14, 4], [4, 14], [14, 14]]) {
          const rect = document.createElementNS(SVG_NS, "rect");
          rect.setAttribute("x", String(x));
          rect.setAttribute("y", String(y));
          rect.setAttribute("width", "6");
          rect.setAttribute("height", "6");
          rect.setAttribute("rx", "1.5");
          svg.append(rect);
        }
      }
      return svg;
    };

    const wrap = document.createElement("div");
    wrap.className = "faded-search-view-toggle";
    wrap.setAttribute("role", "group");

    const listBtn = document.createElement("button");
    listBtn.type = "button";
    listBtn.className = "faded-sv-btn";
    listBtn.title = labels.list;
    listBtn.setAttribute("aria-label", labels.list);
    listBtn.append(makeIcon("list"));

    const gridBtn = document.createElement("button");
    gridBtn.type = "button";
    gridBtn.className = "faded-sv-btn";
    gridBtn.title = labels.grid;
    gridBtn.setAttribute("aria-label", labels.grid);
    gridBtn.append(makeIcon("grid"));

    const applyMode = (mode) => {
      const isGrid = mode === "grid";
      document.body.classList.toggle("faded-search-grid", isGrid);
      listBtn.classList.toggle("is-active", !isGrid);
      gridBtn.classList.toggle("is-active", isGrid);
      listBtn.setAttribute("aria-pressed", String(!isGrid));
      gridBtn.setAttribute("aria-pressed", String(isGrid));
    };

    let saved = "list";
    try { saved = localStorage.getItem("faded-search-view") === "grid" ? "grid" : "list"; } catch {}
    applyMode(saved);

    listBtn.addEventListener("click", () => {
      try { localStorage.setItem("faded-search-view", "list"); } catch {}
      applyMode("list");
    });
    gridBtn.addEventListener("click", () => {
      try { localStorage.setItem("faded-search-view", "grid"); } catch {}
      applyMode("grid");
    });

    wrap.append(listBtn, gridBtn);

    const mount = () => {
      if (bar.querySelector(".faded-search-view-toggle")) return;
      const sort = bar.querySelector(".sortbox");
      if (sort) sort.after(wrap);
      else bar.append(wrap);
    };
    mount();
    trackObserver(new MutationObserver(mount)).observe(bar, { childList: true });
  };

  ready(() => {
    if (!document.body.classList.contains("search_page")) return;
    termHint();
    foldTitle();
    checkboxes();
    slider();
    currency();
    viewToggle();
    const rows = document.getElementById("search_resultsRows");
    if (rows) trackObserver(new MutationObserver(() => currency(rows))).observe(rows, { childList: true, subtree: true });
    // Lightweight static CSS aurora glow (avoids continuous 60fps WebGL2 simplex-noise shader)
    if (cssVar("--faded-effects") !== "0") {
      const box = document.createElement("div");
      box.className = "faded-aurora";
      box.setAttribute("aria-hidden", "true");
      document.body.prepend(box);
    }
    // Filter blocks expand / tags load later — new checkboxes
    const side = document.querySelector(".rightcol") || document.body;
    trackObserver(new MutationObserver((recs) => { if (recs.some((r) => r.addedNodes.length)) checkboxes(side); })).observe(side, { childList: true, subtree: true });
    addEventListener("pagehide", () => {
      for (const o of observers) o.disconnect();
      observers.length = 0;
    }, { once: true });
  });
})();

/* FADED_SEARCH_NO_LIMIT_START */
(function () {
  if (window.__fadedSearchNoLimitInit) return;
  try {
    if (location.hostname !== "store.steampowered.com" || !/^\/search\b/i.test(location.pathname)) return;
  } catch { return; }
  window.__fadedSearchNoLimitInit = true;

  const TR_LABEL = "S\u0131n\u0131r yok";
  const EN_LABEL = "No Limit";
  const RE_TR_ANY = /^herhangi\s+bir\s+[\u00fc\u00dc]cret/i;
  const RE_EN_ANY = /^any\s+price$/i;

  function applyLabel() {
    const disp = document.getElementById("price_range_display");
    if (!disp) return;
    const inp = document.getElementById("price_range");
    const txt = (disp.textContent || "").trim();
    if (!txt || txt === TR_LABEL || txt === EN_LABEL) return;
    const lang = document.documentElement.lang || "";
    const isTr = /^tr\b/i.test(lang) || RE_TR_ANY.test(txt);
    const isEn = /^en\b/i.test(lang) || RE_EN_ANY.test(txt);
    const atMax = !!(inp && inp.max !== "" && Number(inp.max) > 0 && Number(inp.value) >= Number(inp.max));
    if (RE_TR_ANY.test(txt) || (atMax && isTr)) {
      disp.textContent = TR_LABEL;
    } else if (RE_EN_ANY.test(txt) || (atMax && isEn)) {
      disp.textContent = EN_LABEL;
    }
  }

  function bind() {
    const disp = document.getElementById("price_range_display");
    if (!disp) return false;
    const inp = document.getElementById("price_range");
    applyLabel();
    if (inp && !inp.dataset.fadedNoLimitBound) {
      inp.dataset.fadedNoLimitBound = "1";
      inp.addEventListener("input", applyLabel, { passive: true });
      inp.addEventListener("change", applyLabel, { passive: true });
    }
    if (!disp.dataset.fadedNoLimitObs) {
      disp.dataset.fadedNoLimitObs = "1";
      const obs = new MutationObserver(applyLabel);
      obs.observe(disp, { childList: true, characterData: true, subtree: true });
      window.addEventListener("pagehide", () => obs.disconnect(), { once: true });
    }
    return true;
  }

  if (!bind()) {
    document.addEventListener("DOMContentLoaded", () => { bind(); }, { once: true });
    setTimeout(() => { bind(); }, 600);
  }
})();
/* FADED_SEARCH_NO_LIMIT_END */
