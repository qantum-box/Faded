// js/market-multibuy.js — Faded Market Multi-Buy v2
// Strictly isolated to /market/multibuy.
// Relocates Steam's REAL #multibuy_ctn, table.market_multi_table, #buy_<nameid>_status,
// #market_multibuy_billinginfo, and #market_multibuy_commit so native order total,
// SSA validation, billing, confirmation, and error flows stay 100% intact.
import { resolveLangCode, loadUiPack, formatTpl } from "./l10n/resolve.js";
(() => {
  "use strict";
  if (window.__fadedMultibuyV2Loaded || window.top !== window) return;
  if (!/^\/market\/multibuy(?:\/|$)/i.test(location.pathname || "")) return;
  window.__fadedMultibuyV2Loaded = true;

  const root = document.documentElement;
  root.classList.add("faded-market", "faded-mkt-multibuy");

  function detectTurkish() {
    const lang = (root.lang || "").toLowerCase();
    if (lang.startsWith("tr")) return true;
    const bodyTxt = (document.body?.textContent || "").slice(0, 2500);
    return /Topluluk Pazarı|Birden fazla|Cüzdan bakiyesi|Sipariş|En yüksek fiyat/i.test(bodyTxt);
  }

  function makeEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function cleanText(raw) {
    return String(raw || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function parsePriceCents(val) {
    const s = cleanText(val);
    if (!s) return NaN;
    if (typeof window.GetPriceValueAsInt === "function") {
      try {
        const n = window.GetPriceValueAsInt(s);
        if (Number.isFinite(n) && n > 0) return n;
      } catch {}
    }
    const digits = s.replace(/[^\d.,]/g, "");
    if (!digits) return NaN;
    let normalized = digits;
    if (digits.includes(",") && digits.includes(".")) {
      normalized = digits.lastIndexOf(",") > digits.lastIndexOf(".")
        ? digits.replace(/\./g, "").replace(",", ".")
        : digits.replace(/,/g, "");
    } else if (digits.includes(",")) {
      const parts = digits.split(",");
      normalized = parts[parts.length - 1].length === 2 ? digits.replace(",", ".") : digits.replace(/,/g, "");
    }
    const f = parseFloat(normalized);
    return Number.isFinite(f) && f > 0 ? Math.round(f * 100) : NaN;
  }

  function formatCents(cents, sampleVal) {
    if (!Number.isFinite(cents) || cents <= 0) return "—";
    if (typeof window.v_currencyformat === "function" && typeof window.GetCurrencyCode === "function" && window.g_rgWalletInfo?.wallet_currency) {
      try {
        return cleanText(window.v_currencyformat(cents, window.GetCurrencyCode(window.g_rgWalletInfo.wallet_currency)));
      } catch {}
    }
    const sample = cleanText(sampleVal);
    const num = (cents / 100).toFixed(2);
    if (sample.includes("TL") || sample.includes("₺")) return `${num.replace(".", ",")} TL`;
    if (sample.includes("€")) return `€${num}`;
    if (sample.includes("£")) return `£${num}`;
    return `$${num}`;
  }

  const EN_T = {
    bcMarket: "COMMUNITY MARKET",
    bcSub: "MULTI-BUY",
    titleFallback: "Buy multiple items",
    backLink: "Back to Community Market",
    descFallback: "Place bulk buy orders using your Steam Wallet balance.",
    walletLabel: "WALLET BALANCE",
    selectedLabel: "SELECTED ITEMS",
    flowLabel: "MARKET FLOW",
    flowUnit: "+{n}/min",
    itemUnit: "{n} items",
    qtyUnit: "{n}",
    colItem: "ITEM NAME",
    colQty: "QTY",
    colPrice: "MAX PRICE",
    colAct: "Action and status",
    decQty: "Decrease quantity",
    incQty: "Increase quantity",
    clearRow: "Set quantity to 0",
    summaryTitle: "Order Summary",
    sumCount: "Selected items",
    sumRange: "Unit price range",
    sumWallet: "Wallet balance",
    insufficient: "Insufficient wallet balance — add funds to continue.",
    invBtn: "View Inventory",
    footnote: "Orders automatically fill at the lowest matching price.",
  };
  const activeCode = resolveLangCode(root);
  let activeDict = EN_T;
  const packPromise = activeCode === "en"
    ? Promise.resolve(EN_T)
    : Promise.race([
        loadUiPack(activeCode).then((p) => (p?.multibuy ? { ...EN_T, ...p.multibuy } : EN_T)).catch(() => EN_T),
        new Promise((r) => setTimeout(() => r(EN_T), 150)),
      ]);

  function readObservedMarketFlow(T) {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem("faded_mkt_sold_counter_v1") || "null");
      if (saved && saved.observed === true && Number(saved.ratePerMin) > 0 && Date.now() - Number(saved.at || 0) < 15 * 60 * 1000) {
        return formatTpl(T.flowUnit, { n: Math.max(1, Math.round(saved.ratePerMin)) });
      }
    } catch {}
    return "";
  }

  function readWalletText() {
    const domAmt = cleanText(document.querySelector("#marketWalletBalanceAmount")?.textContent);
    if (domAmt) return domAmt;
    const rawBal = document.querySelector("#marketWalletBalance, .market_header_wallet_balance")?.textContent;
    if (rawBal) {
      const m = cleanText(rawBal).match(/([$€£₺]\s*[\d.,]+|[\d.,]+\s*(?:TL|USD|EUR|GBP|RUB))/i);
      if (m) return cleanText(m[1]);
    }
    if (window.g_rgWalletInfo && Number.isFinite(window.g_rgWalletInfo.wallet_balance)) {
      return formatCents(Number(window.g_rgWalletInfo.wallet_balance), "");
    }
    return "—";
  }

  function isElementVisible(el) {
    if (!el) return false;
    if (el.hidden) return false;
    if (el.style && el.style.display === "none") return false;
    try {
      return window.getComputedStyle(el).display !== "none";
    } catch {
      return true;
    }
  }

  function setRowQuantity(qtyInput, nextVal) {
    if (!qtyInput) return;
    const clamped = Math.max(0, Math.floor(Number(nextVal) || 0));
    qtyInput.value = String(clamped);
    try {
      qtyInput.dispatchEvent(new Event("input", { bubbles: true }));
      qtyInput.dispatchEvent(new Event("change", { bubbles: true }));
    } catch {}
    if (typeof window.$J === "function") {
      try { window.$J(qtyInput).trigger("change"); } catch {}
    }
    if (typeof window.UpdateOrderTotal === "function") {
      try { window.UpdateOrderTotal(); } catch {}
    }
  }

  function reorderTable(table, T) {
    // Remove Steam's legacy <colgroup> widths (ordered for [qty, item, price, status])
    table.querySelectorAll("colgroup").forEach((cg) => cg.remove());

    const tbody = table.tBodies?.[0] || table.querySelector("tbody");
    if (!tbody) return 0;

    // Track column index mapping from the first valid body row
    let colOrder = null;
    const rows = [...tbody.querySelectorAll("tr")];

    for (let i = 0; i < rows.length; i++) {
      const tr = rows[i];
      const cells = [...tr.children].filter((c) => c.tagName === "TD" || c.tagName === "TH");
      if (!cells.length) continue;

      let itemIdx = -1, qtyIdx = -1, priceIdx = -1, statusIdx = -1;
      for (let c = 0; c < cells.length; c++) {
        const td = cells[c];
        if (qtyIdx < 0 && td.querySelector("input.market_multi_quantity")) qtyIdx = c;
        else if (priceIdx < 0 && td.querySelector("input.market_multi_price")) priceIdx = c;
        else if (statusIdx < 0 && (td.classList.contains("market_multi_status") || td.querySelector(".market_multi_status, .market_multi_throbber, [id$='_status']"))) statusIdx = c;
      }
      for (let c = 0; c < cells.length; c++) {
        if (c === qtyIdx || c === priceIdx || c === statusIdx) continue;
        if (cells[c].querySelector("img.market_listing_item_img") || itemIdx < 0) {
          itemIdx = c;
          if (cells[c].querySelector("img.market_listing_item_img")) break;
        }
      }

      if (!colOrder && itemIdx >= 0 && qtyIdx >= 0 && priceIdx >= 0) {
        colOrder = { itemIdx, qtyIdx, priceIdx, statusIdx };
      }

      const itemTd = itemIdx >= 0 ? cells[itemIdx] : null;
      const qtyTd = qtyIdx >= 0 ? cells[qtyIdx] : null;
      const priceTd = priceIdx >= 0 ? cells[priceIdx] : null;
      const statusTd = statusIdx >= 0 ? cells[statusIdx] : null;

      // Build clean item layout keeping original DOM nodes alive
      if (itemTd) itemTd.classList.add("faded-mb-item-cell");
      if (itemTd && !itemTd.querySelector(".faded-mb-item-inner")) {
        const img = itemTd.querySelector("img.market_listing_item_img");
        const qtyOwn = itemTd.querySelector(".market_multi_qtyown_container");
        const inner = makeEl("div", "faded-mb-item-inner");
        if (img) inner.append(img);
        const meta = makeEl("div", "faded-mb-item-meta");
        const nameWrap = makeEl("div", "faded-mb-item-name");
        const remainingNodes = [...itemTd.childNodes].filter((n) => n !== img && n !== qtyOwn);
        for (const n of remainingNodes) nameWrap.append(n);
        meta.append(nameWrap);
        if (qtyOwn) meta.append(qtyOwn);
        inner.append(meta);
        itemTd.innerHTML = "";
        itemTd.append(inner);
      }

      // Wrap real Steam quantity input inside - N + stepper
      if (qtyTd && !qtyTd.querySelector(".faded-mb-stepper")) {
        const qtyInput = qtyTd.querySelector("input.market_multi_quantity");
        if (qtyInput) {
          qtyTd.classList.add("faded-mb-qty-cell");
          const stepper = makeEl("div", "faded-mb-stepper");
          const decBtn = makeEl("button", "faded-mb-step-btn faded-mb-step-dec", "−");
          decBtn.type = "button";
          decBtn.setAttribute("aria-label", T.decQty);
          const incBtn = makeEl("button", "faded-mb-step-btn faded-mb-step-inc", "+");
          incBtn.type = "button";
          incBtn.setAttribute("aria-label", T.incQty);
          qtyInput.parentNode?.insertBefore(stepper, qtyInput);
          stepper.append(decBtn, qtyInput, incBtn);
        }
      }

      if (priceTd) priceTd.classList.add("faded-mb-price-cell");

      // Reuse or create action cell housing real #buy_<nameid>_status beside × (never overlapping)
      let actTd = statusTd;
      if (!actTd) {
        actTd = makeEl("td", "faded-mb-act-cell");
        tr.append(actTd);
      } else {
        actTd.classList.add("faded-mb-act-cell");
      }
      if (!actTd.querySelector(".faded-mb-act-wrap")) {
        const wrap = makeEl("div", "faded-mb-act-wrap");
        const existingChildren = [...actTd.childNodes];
        for (const ch of existingChildren) wrap.append(ch);
        const clearBtn = makeEl("button", "faded-mb-clear-btn", "×");
        clearBtn.type = "button";
        clearBtn.title = T.clearRow;
        clearBtn.setAttribute("aria-label", T.clearRow);
        wrap.append(clearBtn);
        actTd.append(wrap);
      }

      // Append cells in visual order: [item, qty, price, act] + any extra unexpected cells
      const ordered = [];
      if (itemTd) ordered.push(itemTd);
      if (qtyTd) ordered.push(qtyTd);
      if (priceTd) ordered.push(priceTd);
      if (actTd) ordered.push(actTd);
      for (let c = 0; c < cells.length; c++) {
        if (!ordered.includes(cells[c])) ordered.push(cells[c]);
      }
      for (const td of ordered) tr.append(td);
    }

    // Ensure clean thead matching reordered columns
    const thead = table.tHead || table.querySelector("thead");
    const headRow = thead?.querySelector("tr");
    if (headRow) {
      headRow.innerHTML = "";
      const thItem = makeEl("th", "faded-mb-col-item", T.colItem);
      const thQty = makeEl("th", "faded-mb-col-qty", T.colQty);
      const thPrice = makeEl("th", "faded-mb-col-price", T.colPrice);
      const thAct = makeEl("th", "faded-mb-col-act", "");
      thAct.setAttribute("aria-label", T.colAct);
      headRow.append(thItem, thQty, thPrice, thAct);
    }

    return rows.length;
  }

  function mount() {
    if (document.getElementById("faded-mb-shell")) {
      root.classList.add("faded-mb-ready", "faded-market-ready");
      return;
    }

    const bgBottom = document.getElementById("BG_bottom");
    const multibuyCtn = document.getElementById("multibuy_ctn");
    const table = document.querySelector("table.market_multi_table");
    const commitEl = document.getElementById("market_multibuy_commit");

    if (!bgBottom || !multibuyCtn || !table || !commitEl) {
      root.classList.add("faded-mb-fallback", "faded-market-ready");
      return;
    }

    const rawT = activeDict;
    const T = {
      ...rawT,
      itemUnit: (n) => formatTpl(rawT.itemUnit, { n }),
      qtyUnit: (n) => formatTpl(rawT.qtyUnit, { n }),
    };

    const legacyHeading = cleanText(document.querySelector(".market_multibuy > h2, #BG_bottom h2")?.textContent) || T.titleFallback;
    const legacySubtitle = cleanText(document.querySelector("#BG_top .market_header_text p, #BG_top .market_header_text .market_header_subtitle")?.textContent) || T.descFallback;
    const avatarSrc = document.querySelector("#BG_top .user_info img")?.getAttribute("src") || "";
    const invHref = document.querySelector('#BG_top .user_info a[href*="/inventory"]')?.getAttribute("href") || "";
    const walletText = readWalletText();
    const observedFlow = readObservedMarketFlow(T);

    // Remove unrelated Market widgets if injected earlier
    document.querySelector(".faded-mkt-ticker")?.remove();
    document.querySelector(".faded-mkt-orb")?.remove();
    document.querySelector(".faded-mkt-panel")?.remove();
    document.getElementById("faded-mkt-analyzer")?.remove();

    const rowCount = reorderTable(table, T);

    // Build #faded-mb-shell
    const shell = makeEl("div");
    shell.id = "faded-mb-shell";

    // Header
    const header = makeEl("header", "faded-mb-header");
    const headerLeft = makeEl("div", "faded-mb-header-left");
    if (avatarSrc) {
      const av = makeEl("img", "faded-mb-avatar");
      av.src = avatarSrc;
      av.alt = "";
      headerLeft.append(av);
    }
    const hStack = makeEl("div", "faded-mb-heading-stack");
    const bc = makeEl("div", "faded-mb-breadcrumb");
    bc.append(makeEl("span", "", T.bcMarket), makeEl("span", "faded-mb-sep", "›"), makeEl("span", "", T.bcSub));
    const titleRow = makeEl("div", "faded-mb-title-row");
    const countEl = makeEl("span", "faded-mb-count", `(${T.itemUnit(rowCount)})`);
    titleRow.append(makeEl("h1", "faded-mb-title", legacyHeading), countEl);
    hStack.append(bc, titleRow);
    headerLeft.append(hStack);
    const backLink = makeEl("a", "faded-mb-back-link", T.backLink);
    backLink.href = "https://steamcommunity.com/market/";
    header.append(headerLeft, backLink);
    shell.append(header);

    // Matte top summary bar
    const bar = makeEl("section", "faded-mb-bar");
    bar.append(makeEl("p", "faded-mb-bar-desc", legacySubtitle));
    const stats = makeEl("div", "faded-mb-stats");
    const makeStat = (label, value) => {
      const s = makeEl("div", "faded-mb-stat");
      const valEl = makeEl("span", "faded-mb-stat-val", value);
      s.append(makeEl("span", "faded-mb-stat-label", label), valEl);
      return { el: s, valEl };
    };
    const walletStat = makeStat(T.walletLabel, walletText);
    const selectedStat = makeStat(T.selectedLabel, T.qtyUnit(0));
    const flowStat = makeStat(T.flowLabel, observedFlow || "—");
    flowStat.el.hidden = !observedFlow;
    stats.append(walletStat.el, selectedStat.el, flowStat.el);
    bar.append(stats);
    shell.append(bar);

    // 2-column workspace
    const workspace = makeEl("div", "faded-mb-workspace");
    const listCard = makeEl("section", "faded-mb-list-card");
    const summaryCard = makeEl("aside", "faded-mb-summary-card");

    // Relocate real Steam table container & confirmation/throbber nodes into list card
    // (capture billingEl before moving #multibuy_ctn off document)
    const confirmEl = document.getElementById("market_buy_confirmation_required");
    const globalThrobber = document.getElementById("market_buy_commodity_throbber");
    const billingEl = document.getElementById("market_multibuy_billinginfo");
    if (confirmEl) listCard.append(confirmEl);
    if (globalThrobber) listCard.append(globalThrobber);
    listCard.append(multibuyCtn);

    // Build sticky summary card relocating real #market_multibuy_billinginfo & #market_multibuy_commit
    summaryCard.append(makeEl("h2", "faded-mb-summary-title", T.summaryTitle));
    const sumRows = makeEl("div", "faded-mb-summary-rows");
    const makeSumRow = (label, val) => {
      const r = makeEl("div", "faded-mb-sum-row");
      const valEl = makeEl("span", "faded-mb-sum-val", val);
      r.append(makeEl("span", "faded-mb-sum-label", label), valEl);
      return { el: r, valEl };
    };
    const sumCountRow = makeSumRow(T.sumCount, T.qtyUnit(0));
    const sumRangeRow = makeSumRow(T.sumRange, "—");
    const sumWalletRow = makeSumRow(T.sumWallet, walletText);
    sumRows.append(sumCountRow.el, sumRangeRow.el, sumWalletRow.el);
    summaryCard.append(sumRows, makeEl("div", "faded-mb-divider"));

    const insufficientEl = makeEl("p", "faded-mb-insufficient", T.insufficient);
    insufficientEl.hidden = true;

    // Restructure #market_multibuy_commit children into a vertical single-column flow
    // while keeping every real Steam node, ID, inline display flag, and handler intact.
    // Query inside commitEl first because #multibuy_ctn is detached until shell mounts.
    const totalContainer = commitEl.querySelector("#market_multibuy_order_total_container") || document.getElementById("market_multibuy_order_total_container");
    const restrictionsEl = commitEl.querySelector(".market_purchase_restrictions");
    const ssaContainer = commitEl.querySelector("#market_multi_accept_ssa_container") || document.getElementById("market_multi_accept_ssa_container");
    const purchaseBtn = commitEl.querySelector("#market_multibuy_purchase") || document.getElementById("market_multibuy_purchase");
    const addFundsBtnEl = commitEl.querySelector("#market_multibuy_addfunds") || document.getElementById("market_multibuy_addfunds");
    const closeBtnEl = commitEl.querySelector("#market_multibuy_close") || document.getElementById("market_multibuy_close");

    // Trim trailing ":" after "(?)" inside the order total label span
    if (totalContainer) {
      const labelSpan = totalContainer.firstElementChild;
      if (labelSpan && labelSpan.id !== "market_multibuy_order_total") {
        for (let i = labelSpan.childNodes.length - 1; i >= 0; i--) {
          const n = labelSpan.childNodes[i];
          if (n.nodeType === 3) {
            const trimmed = n.nodeValue.replace(/\s*:\s*$/, "");
            if (trimmed !== n.nodeValue) {
              n.nodeValue = trimmed;
              break;
            }
          } else if (n.classList?.contains("market_whatsthis")) {
            break;
          }
        }
      }
    }

    const oldFloatSpan = totalContainer?.closest('span[style*="float"]') || commitEl.querySelector(':scope > span[style*="float"]');
    const oldBtnWrap = purchaseBtn?.parentElement || addFundsBtnEl?.parentElement || closeBtnEl?.parentElement || null;
    const oldClearDivs = [...commitEl.querySelectorAll(':scope > div[style*="clear"]')];

    const ctaStack = makeEl("div", "faded-mb-cta-stack");
    if (purchaseBtn) ctaStack.append(purchaseBtn);
    if (addFundsBtnEl) ctaStack.append(addFundsBtnEl);
    if (closeBtnEl) ctaStack.append(closeBtnEl);

    if (totalContainer) commitEl.append(totalContainer);
    commitEl.append(insufficientEl);
    if (restrictionsEl) commitEl.append(restrictionsEl);
    if (billingEl) commitEl.append(billingEl);
    if (ssaContainer) commitEl.append(ssaContainer);
    if (ctaStack.children.length > 0) commitEl.append(ctaStack);

    // Clean up now-empty Steam layout wrappers
    if (oldBtnWrap && oldBtnWrap !== commitEl && oldBtnWrap !== ctaStack && !oldBtnWrap.children.length && !cleanText(oldBtnWrap.textContent)) {
      oldBtnWrap.remove();
    }
    if (oldFloatSpan && oldFloatSpan !== commitEl && !oldFloatSpan.querySelector("#market_multibuy_order_total_container, #market_multibuy_purchase, #market_multibuy_addfunds, #market_multibuy_close")) {
      oldFloatSpan.remove();
    }
    for (const d of oldClearDivs) {
      if (!d.children.length && !cleanText(d.textContent)) d.remove();
    }

    summaryCard.append(commitEl);

    if (invHref) {
      const invBtn = makeEl("a", "faded-mb-inv-btn", T.invBtn);
      invBtn.href = invHref;
      summaryCard.append(invBtn);
    }
    summaryCard.append(makeEl("p", "faded-mb-footnote", T.footnote));

    workspace.append(listCard, summaryCard);
    shell.append(workspace);

    bgBottom.insertBefore(shell, bgBottom.firstChild);

    // Live summary sync (reads real inputs & real Steam button visibility)
    let inSync = false;
    function syncSummary() {
      if (inSync) return;
      inSync = true;
      try {
        let totalQty = 0;
        let minCents = Infinity;
        let maxCents = 0;
        let samplePrice = "";
        let activeRows = 0;

        const priceInputs = table.querySelectorAll("input.market_multi_price");
        for (let i = 0; i < priceInputs.length; i++) {
          const pInp = priceInputs[i];
          const tr = pInp.closest("tr");
          const qInp = tr?.querySelector("input.market_multi_quantity");
          const qty = Math.max(0, parseInt(qInp?.value || "0", 10) || 0);
          if (qty <= 0) continue;
          activeRows++;
          totalQty += qty;
          if (!samplePrice) samplePrice = pInp.value || "";
          const cents = parsePriceCents(pInp.value);
          if (Number.isFinite(cents) && cents > 0) {
            if (cents < minCents) minCents = cents;
            if (cents > maxCents) maxCents = cents;
          }
        }

        const liveWallet = readWalletText();
        walletStat.valEl.textContent = liveWallet;
        sumWalletRow.valEl.textContent = liveWallet;
        selectedStat.valEl.textContent = T.qtyUnit(totalQty);
        sumCountRow.valEl.textContent = T.qtyUnit(totalQty);
        countEl.textContent = `(${T.itemUnit(activeRows || rowCount)})`;

        if (minCents !== Infinity && maxCents > 0) {
          const minTxt = formatCents(minCents, samplePrice);
          const maxTxt = formatCents(maxCents, samplePrice);
          sumRangeRow.valEl.textContent = minCents === maxCents ? minTxt : `${minTxt} – ${maxTxt}`;
        } else {
          sumRangeRow.valEl.textContent = "—";
        }

        const addFundsBtn = document.getElementById("market_multibuy_addfunds");
        insufficientEl.hidden = !(totalQty > 0 && isElementVisible(addFundsBtn));
      } finally {
        inSync = false;
      }
    }

    // Delegated click listener for -, +, ×
    table.addEventListener("click", (ev) => {
      const btn = ev.target?.closest?.("button.faded-mb-step-dec, button.faded-mb-step-inc, button.faded-mb-clear-btn");
      if (!btn) return;
      const tr = btn.closest("tr");
      const qtyInput = tr?.querySelector("input.market_multi_quantity");
      if (!qtyInput || qtyInput.disabled) return;
      const cur = Math.max(0, parseInt(qtyInput.value || "0", 10) || 0);
      if (btn.classList.contains("faded-mb-clear-btn")) setRowQuantity(qtyInput, 0);
      else if (btn.classList.contains("faded-mb-step-dec")) setRowQuantity(qtyInput, cur - 1);
      else setRowQuantity(qtyInput, cur + 1);
      syncSummary();
    });

    const onTableInput = (ev) => {
      const target = ev.target;
      if (!target?.matches?.("input.market_multi_quantity, input.market_multi_price")) return;
      if (typeof window.UpdateOrderTotal === "function") {
        try { window.UpdateOrderTotal(); } catch {}
      }
      syncSummary();
    };
    table.addEventListener("input", onTableInput);
    table.addEventListener("change", onTableInput);

    // Narrowly scoped observer ONLY on #market_multibuy_commit for Steam polling updates
    let commitMo = null;
    if (typeof MutationObserver !== "undefined") {
      commitMo = new MutationObserver(() => syncSummary());
      commitMo.observe(commitEl, { attributes: true, attributeFilter: ["style"], childList: true, subtree: true });
    }
    window.addEventListener("pagehide", () => {
      commitMo?.disconnect();
      commitMo = null;
    }, { once: true });

    syncSummary();
    root.classList.add("faded-mb-ready", "faded-market-ready");
    try { window.dispatchEvent(new Event("resize")); } catch {}
  }

  const start = async () => {
    activeDict = await packPromise;
    mount();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { start(); }, { once: true });
  } else {
    start();
  }
})();
