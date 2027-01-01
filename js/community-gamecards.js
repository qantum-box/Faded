// js/community-gamecards.js — Faded Gamecards v2
// Strictly isolated to /id|profiles/<user>/gamecards/<appid>.
// Reads ONLY real DOM data from Steam (zero hardcoded/fake metrics).
// Preserves native craft button, card drop help dialog, zoom modal, booster & trade links.
import { resolveLangCode, loadUiPack, formatTpl } from "./l10n/resolve.js";
(() => {
  "use strict";
  if (window.__fadedGamecardsV2Loaded || window.top !== window) return;

  const routeMatch = /^\/(?:id|profiles)\/[^/]+\/gamecards\/(\d+)(?:\/|$)/i.exec(location.pathname || "");
  if (!routeMatch) return;
  window.__fadedGamecardsV2Loaded = true;

  const appid = routeMatch[1];
  const isFoil = /[?&]border=1(?:&|$)/i.test(location.search || "");
  const root = document.documentElement;
  root.classList.add("faded-comm-gamecards");

  const HEX_SVG_NS = "http://www.w3.org/2000/svg";

  function detectTurkish() {
    const lang = (root.lang || "").toLowerCase();
    if (lang.startsWith("tr")) return true;
    const bodyTxt = (document.body?.textContent || "").slice(0, 2000);
    return /Rozeti|Rozetler|Kart hakk|kayıtlarda|Envanterimdeki/i.test(bodyTxt);
  }

  function makeEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function buildHexPlaceholder() {
    const svg = document.createElementNS(HEX_SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 40 40");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
    const outer = document.createElementNS(HEX_SVG_NS, "polygon");
    outer.setAttribute("points", "20,4 34,12 34,28 20,36 6,28 6,12");
    outer.setAttribute("stroke", "currentColor");
    outer.setAttribute("stroke-width", "1.6");
    outer.setAttribute("stroke-linejoin", "round");
    outer.setAttribute("opacity", "0.75");
    const inner = document.createElementNS(HEX_SVG_NS, "circle");
    inner.setAttribute("cx", "20");
    inner.setAttribute("cy", "20");
    inner.setAttribute("r", "5.5");
    inner.setAttribute("stroke", "currentColor");
    inner.setAttribute("stroke-width", "1.4");
    inner.setAttribute("opacity", "0.45");
    svg.append(outer, inner);
    return svg;
  }

  function cleanText(raw) {
    return String(raw || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function normalizePlaytime(raw, isTr) {
    let t = cleanText(raw);
    if (!t) return "";
    if (isTr) {
      t = t.replace(/^kayıtlarda\s+/i, "").trim();
    } else {
      t = t.replace(/\s+on record$/i, "").trim();
    }
    return t;
  }

  const EN_T = {
    badges: "Badges",
    dropHelpFallback: "How do I earn card drops?",
    notCrafted: "Not crafted",
    collectedLabel: "COLLECTED CARDS",
    playtimeLabel: "PLAYTIME",
    dropsLabel: "CARD DROPS",
    dropsNone: "None left",
    invBtn: "View Cards in Inventory",
    buyRemainingBtn: "Buy Remaining Cards",
    boosterBtn: "Booster Pack",
    tabAll: "All Cards",
    tabOwned: "Owned",
    tabMissing: "Missing",
    tabFoil: "Foil Series",
    tabNormal: "Normal Series",
    missingPill: "MISSING",
    craftedPill: "CRAFTED",
    qtyPill: "{n} OWNED",
    invCount: "In inventory: {n}",
    marketBtn: "View on Market",
    emptyOwned: "No cards currently in inventory.",
    emptyMissing: "No missing cards.",
    emptyGeneric: "No cards match this filter.",
  };
  let activeCode = resolveLangCode(root);
  let activeDict = EN_T;
  const packPromise = activeCode === "en"
    ? Promise.resolve(EN_T)
    : Promise.race([
        loadUiPack(activeCode).then((p) => (p?.gamecards ? { ...EN_T, ...p.gamecards } : EN_T)).catch(() => EN_T),
        new Promise((r) => setTimeout(() => r(EN_T), 150)),
      ]);

  function normalizeDropsText(dropsEl, isTr, T) {
    if (!dropsEl) return "";
    const clone = dropsEl.cloneNode(true);
    clone.querySelectorAll("a, .how_to_get_card_drops").forEach((n) => n.remove());
    let t = cleanText(clone.textContent);
    if (!t) return "";
    if (isTr) {
      if (/kart hakkınız kalmadı|düşecek kart kalmadı/i.test(t)) return T.dropsNone;
      const m = t.match(/(\d+\s*kart\s*hakk)/i);
      if (m) return cleanText(m[1]);
    } else {
      if (/no card drops remaining/i.test(t)) return T.dropsNone;
      const m = t.match(/(\d+\s*card drops?\s*remaining)/i);
      if (m) return cleanText(m[1]);
    }
    return t;
  }

  function extractAvatarSrc() {
    const imgs = document.querySelectorAll(".profile_small_header_avatar .playerAvatar img");
    for (let i = 0; i < imgs.length; i++) {
      const img = imgs[i];
      if (img.closest(".profile_avatar_frame")) continue;
      const src = img.getAttribute("src") || img.getAttribute("srcset") || "";
      if (src) {
        return src.split(",")[0].trim().split(/\s+/)[0];
      }
    }
    const sources = document.querySelectorAll(".profile_small_header_avatar .playerAvatar picture source");
    for (let i = 0; i < sources.length; i++) {
      const s = sources[i];
      if (s.closest(".profile_avatar_frame")) continue;
      const ss = s.getAttribute("srcset") || "";
      if (ss) return ss.split(",")[0].trim().split(/\s+/)[0];
    }
    return "";
  }

  function buildCardMarketUrl(cardTitle) {
    const borderFlag = isFoil ? "1" : "0";
    const params = new URLSearchParams();
    params.set("appid", "753");
    params.set("category_753_Game[]", "tag_app_" + appid);
    params.set("category_753_cardborder[]", "tag_cardborder_" + borderFlag);
    if (cardTitle) params.set("q", cardTitle);
    return "https://steamcommunity.com/market/search?" + params.toString();
  }

  function findCardDirectMarketHref(cardEl, cardTitle) {
    const inside = cardEl.querySelector('a[href*="/market/listings/"]');
    if (inside?.getAttribute("href")) return inside.getAttribute("href");
    if (cardTitle) {
      const normTitle = cardTitle.toLowerCase();
      const collectLinks = document.querySelectorAll('.badge_card_to_collect_links a[href*="/market/listings/"]');
      for (let i = 0; i < collectLinks.length; i++) {
        const href = collectLinks[i].getAttribute("href") || "";
        try {
          if (decodeURIComponent(href).toLowerCase().includes(normTitle)) return href;
        } catch {
          if (href.toLowerCase().includes(normTitle)) return href;
        }
      }
    }
    return "";
  }

  function mount() {
    if (document.getElementById("faded-gc-shell")) {
      root.classList.add("faded-gc-ready");
      return;
    }

    const badgePage = document.querySelector(".badge_row.badge_gamecard_page") || document.querySelector(".maincontent .badge_row");
    const nativeCards = [...document.querySelectorAll(".badge_card_set_card")];
    if (!badgePage || nativeCards.length === 0) {
      root.classList.add("faded-gc-fallback");
      return;
    }

    const isTr = detectTurkish();
    const rawT = activeDict;
    const T = {
      ...rawT,
      qtyPill: (n) => formatTpl(rawT.qtyPill, { n }),
      invCount: (n) => formatTpl(rawT.invCount, { n }),
    };

    // Parse header info
    const userAnchor = document.querySelector(".profile_small_header_name a");
    const userName = cleanText(userAnchor?.textContent);
    const userHref = userAnchor?.getAttribute("href") || "";
    const badgesAnchor = document.querySelector('.profile_small_header_text a[href*="/badges/"]');
    const badgesHref = badgesAnchor?.getAttribute("href") || "";
    const badgesLabel = cleanText(badgesAnchor?.textContent) || T.badges;
    const avatarSrc = extractAvatarSrc();

    const badgeTitle = cleanText(badgePage.querySelector(".badge_title")?.textContent) || document.title;
    const playtime = normalizePlaytime(badgePage.querySelector(".badge_title_stats_playtime")?.textContent, isTr);
    const dropsContainer = badgePage.querySelector(".badge_title_stats_drops");
    const dropsText = normalizeDropsText(dropsContainer, isTr, T);
    const nativeDropHelp = dropsContainer?.querySelector('a.how_to_get_card_drops, a[onclick*="ShowCardDropInfo"]') ||
      document.querySelector('a.how_to_get_card_drops, a[onclick*="ShowCardDropInfo"]');

    // Parse badge identity (crafted vs uncrafted)
    const craftedIconImg = badgePage.querySelector(".badge_info_image img.badge_icon");
    const craftedTitle = cleanText(badgePage.querySelector(".badge_info_title")?.textContent);
    const craftedSubParts = [];
    const infoDesc = badgePage.querySelector(".badge_info_description");
    if (infoDesc) {
      for (const child of infoDesc.children) {
        if (child.classList.contains("badge_info_title") || child.classList.contains("badge_info_unlocked")) continue;
        const txt = cleanText(child.textContent);
        if (txt) craftedSubParts.push(txt);
      }
      const unlockedTxt = cleanText(infoDesc.querySelector(".badge_info_unlocked")?.textContent);
      if (unlockedTxt) craftedSubParts.push(unlockedTxt);
    }

    const emptyNames = [...badgePage.querySelectorAll(".badge_empty_right .badge_empty_name")];
    const badgeName = craftedTitle || cleanText(emptyNames[0]?.textContent);
    let badgeSub = "";
    if (craftedIconImg) {
      badgeSub = craftedSubParts.join(" · ");
    } else if (emptyNames.length >= 2) {
      badgeSub = `${cleanText(emptyNames[1]?.textContent)} · ${T.notCrafted}`;
    } else if (emptyNames.length === 1) {
      badgeSub = T.notCrafted;
    }

    // Parse cards strictly from DOM
    const parsedCards = nativeCards.map((cardEl) => {
      const isUnowned = cardEl.classList.contains("unowned");
      const qtyEl = cardEl.querySelector(".badge_card_set_text_qty");
      const rawQty = cleanText(qtyEl?.textContent);
      const qtyNumMatch = rawQty.match(/\d+/);
      let inInventory = 0;
      let isCraftedSlot = false;
      if (qtyEl && qtyNumMatch) {
        inInventory = parseInt(qtyNumMatch[0], 10) || 0;
        if (!isUnowned && inInventory === 0) isCraftedSlot = true;
      } else if (isUnowned) {
        inInventory = 0;
      } else {
        inInventory = 1;
      }

      const titleEl = cardEl.querySelector(".badge_card_set_title");
      let cardTitle = "";
      if (titleEl) {
        const clone = titleEl.cloneNode(true);
        clone.querySelectorAll(".badge_card_set_text_qty").forEach((n) => n.remove());
        cardTitle = cleanText(clone.textContent);
      }

      let seriesText = "";
      const textEls = cardEl.querySelectorAll(".badge_card_set_text");
      for (let i = 0; i < textEls.length; i++) {
        if (textEls[i].classList.contains("badge_card_set_title")) continue;
        const txt = cleanText(textEls[i].textContent);
        if (txt) {
          seriesText = txt.replace(/,\s*/g, " · ");
          break;
        }
      }

      const imgEl = cardEl.querySelector("img.gamecard") || cardEl.querySelector("img");
      const imgSrc = imgEl?.getAttribute("src") || "";
      const nativeCtn = cardEl.querySelector(".game_card_ctn");
      const isZoomable = Boolean(nativeCtn && (nativeCtn.classList.contains("with_zoom") || nativeCtn.getAttribute("onclick")));
      const marketHref = findCardDirectMarketHref(cardEl, cardTitle) || buildCardMarketUrl(cardTitle);

      return {
        isOwned: inInventory > 0,
        isCraftedSlot,
        inInventory,
        title: cardTitle,
        series: seriesText,
        imgSrc,
        isZoomable,
        nativeCtn,
        marketHref,
      };
    });

    const totalCards = parsedCards.length;
    const ownedCount = parsedCards.filter((c) => c.isOwned).length;
    const missingCount = Math.max(0, totalCards - ownedCount);
    const pct = totalCards > 0 ? Math.min(100, Math.round((ownedCount / totalCards) * 100)) : 0;

    // Discover real action links & native craft buttons
    const nativeCraftBtns = [...badgePage.querySelectorAll(".badge_craft_button")];
    const nativeInvLink = badgePage.querySelector('.gamecards_inventorylink a, a.badge_view_inventory_btn, a[href*="/inventory/#753_6"]');
    const nativeMultibuyLink = badgePage.querySelector(
      '.badge_card_to_collect_links a[href*="/market/multibuy"], a[href*="/market/multibuy"]'
    );
    const nativeBoosterLink = badgePage.querySelector(
      '.badge_card_to_collect_links a[href*="boostercreator"], .badge_card_to_collect_links a[onclick*="ShowBoosterEligibility"], a[href*="boostercreator"]'
    );
    const nativeFoilLink = badgePage.querySelector('a[href*="border=1"]');
    const nativeNormalLink = badgePage.querySelector(`a[href*="/gamecards/${appid}"]`);

    // Build shell in a single DocumentFragment
    const frag = document.createDocumentFragment();
    const shell = makeEl("div");
    shell.id = "faded-gc-shell";

    // Header
    const header = makeEl("header", "faded-gc-header");
    const headerLeft = makeEl("div", "faded-gc-header-left");
    if (avatarSrc) {
      const avWrap = makeEl(userHref ? "a" : "div", "faded-gc-avatar-link");
      if (userHref) avWrap.href = userHref;
      const avImg = makeEl("img", "faded-gc-avatar");
      avImg.src = avatarSrc;
      avImg.alt = userName || "";
      avWrap.append(avImg);
      headerLeft.append(avWrap);
    }

    const hStack = makeEl("div", "faded-gc-heading-stack");
    if (userName || badgesHref) {
      const bc = makeEl("div", "faded-gc-breadcrumb");
      if (userName) {
        const uNode = makeEl(userHref ? "a" : "span", "", userName);
        if (userHref) uNode.href = userHref;
        bc.append(uNode);
      }
      if (userName && badgesLabel) bc.append(makeEl("span", "faded-gc-sep", "›"));
      if (badgesLabel) {
        const bNode = makeEl(badgesHref ? "a" : "span", "", badgesLabel);
        if (badgesHref) bNode.href = badgesHref;
        bc.append(bNode);
      }
      hStack.append(bc);
    }

    const titleRow = makeEl("div", "faded-gc-title-row");
    titleRow.append(
      makeEl("h1", "faded-gc-title", badgeTitle),
      makeEl("span", "faded-gc-count", `(${ownedCount}/${totalCards})`)
    );
    hStack.append(titleRow);
    headerLeft.append(hStack);
    header.append(headerLeft);

    if (nativeDropHelp) {
      const helpBtn = makeEl("button", "faded-gc-drop-help", cleanText(nativeDropHelp.textContent) || T.dropHelpFallback);
      helpBtn.type = "button";
      helpBtn.addEventListener("click", (e) => {
        e.preventDefault();
        nativeDropHelp.click();
      });
      header.append(helpBtn);
    }
    shell.append(header);

    // Matte summary bar
    const bar = makeEl("section", "faded-gc-bar");
    if (badgeName || craftedIconImg) {
      const idBlock = makeEl("div", "faded-gc-badge-id");
      const iconBox = makeEl("div", "faded-gc-badge-icon");
      if (craftedIconImg?.getAttribute("src")) {
        const bImg = document.createElement("img");
        bImg.src = craftedIconImg.getAttribute("src");
        bImg.alt = badgeName || "";
        iconBox.append(bImg);
      } else {
        iconBox.append(buildHexPlaceholder());
      }
      const meta = makeEl("div", "faded-gc-badge-meta");
      if (badgeName) meta.append(makeEl("div", "faded-gc-badge-name", badgeName));
      if (badgeSub) meta.append(makeEl("div", "faded-gc-badge-sub", badgeSub));
      idBlock.append(iconBox, meta);
      bar.append(idBlock);
    }

    const stats = makeEl("div", "faded-gc-stats");
    const colStat = makeEl("div", "faded-gc-stat");
    colStat.append(makeEl("span", "faded-gc-stat-label", T.collectedLabel));
    const colRow = makeEl("div", "faded-gc-stat-val-row");
    colRow.append(makeEl("span", "faded-gc-stat-val", `${ownedCount} / ${totalCards}`));
    const track = makeEl("div", "faded-gc-progress");
    const fill = makeEl("div", "faded-gc-progress-fill");
    fill.style.width = `${pct}%`;
    track.append(fill);
    colRow.append(track);
    colStat.append(colRow);
    stats.append(colStat);

    if (playtime) {
      const ptStat = makeEl("div", "faded-gc-stat");
      ptStat.append(makeEl("span", "faded-gc-stat-label", T.playtimeLabel));
      ptStat.append(makeEl("span", "faded-gc-stat-val", playtime));
      stats.append(ptStat);
    }

    if (dropsText) {
      const drStat = makeEl("div", "faded-gc-stat");
      drStat.append(makeEl("span", "faded-gc-stat-label", T.dropsLabel));
      drStat.append(makeEl("span", "faded-gc-stat-val", dropsText));
      stats.append(drStat);
    }
    bar.append(stats);

    const actions = makeEl("div", "faded-gc-actions");
    // Prioritize real Steam craft button(s) when badge is ready to craft
    for (let i = 0; i < nativeCraftBtns.length; i++) {
      actions.append(nativeCraftBtns[i]);
    }
    if (nativeInvLink?.getAttribute("href")) {
      const invBtn = makeEl("a", "faded-gc-btn", T.invBtn);
      invBtn.href = nativeInvLink.getAttribute("href");
      actions.append(invBtn);
    }
    if (nativeMultibuyLink?.getAttribute("href")) {
      const buyBtn = makeEl("a", "faded-gc-btn is-primary", T.buyRemainingBtn);
      buyBtn.href = nativeMultibuyLink.getAttribute("href");
      actions.append(buyBtn);
    }
    if (nativeBoosterLink) {
      const bHref = nativeBoosterLink.getAttribute("href");
      const bText = cleanText(nativeBoosterLink.textContent) || T.boosterBtn;
      if (bHref && !bHref.startsWith("javascript:")) {
        const booBtn = makeEl("a", "faded-gc-btn", bText);
        booBtn.href = bHref;
        actions.append(booBtn);
      } else {
        const booBtn = makeEl("button", "faded-gc-btn", bText);
        booBtn.type = "button";
        booBtn.addEventListener("click", (e) => {
          e.preventDefault();
          nativeBoosterLink.click();
        });
        actions.append(booBtn);
      }
    }
    if (actions.children.length > 0) bar.append(actions);
    shell.append(bar);

    // Filter tabs
    const tabs = makeEl("nav", "faded-gc-tabs");
    tabs.setAttribute("aria-label", T.badges);
    const filterDefs = [
      { key: "all", label: `${T.tabAll} (${totalCards})` },
      { key: "owned", label: `${T.tabOwned} (${ownedCount})` },
      { key: "missing", label: `${T.tabMissing} (${missingCount})` },
    ];
    const tabButtons = [];
    for (const def of filterDefs) {
      const btn = makeEl("button", "faded-gc-tab" + (def.key === "all" ? " is-active" : ""), def.label);
      btn.type = "button";
      btn.setAttribute("data-filter", def.key);
      btn.setAttribute("aria-pressed", def.key === "all" ? "true" : "false");
      tabs.append(btn);
      tabButtons.push(btn);
    }
    if (isFoil) {
      const normalHref = (nativeNormalLink && !/border=1/i.test(nativeNormalLink.getAttribute("href") || ""))
        ? nativeNormalLink.getAttribute("href")
        : location.pathname;
      const nTab = makeEl("a", "faded-gc-tab", T.tabNormal);
      nTab.href = normalHref;
      tabs.append(nTab);
    } else if (nativeFoilLink?.getAttribute("href")) {
      const fTab = makeEl("a", "faded-gc-tab", T.tabFoil);
      fTab.href = nativeFoilLink.getAttribute("href");
      tabs.append(fTab);
    }
    shell.append(tabs);

    // 4-column card grid
    const grid = makeEl("section", "faded-gc-grid");
    const cardNodes = [];
    for (let i = 0; i < parsedCards.length; i++) {
      const c = parsedCards[i];
      const cls = c.isOwned
        ? "faded-gc-card is-owned"
        : (c.isCraftedSlot ? "faded-gc-card is-crafted" : "faded-gc-card is-unowned");
      const card = makeEl("article", cls);
      card.setAttribute("data-owned", c.isOwned ? "1" : "0");

      const artBtn = makeEl(c.isZoomable ? "button" : "div", "faded-gc-art" + (c.isZoomable ? " is-zoomable" : ""));
      if (c.isZoomable) {
        artBtn.type = "button";
        artBtn.setAttribute("aria-label", c.title);
        artBtn.addEventListener("click", () => c.nativeCtn?.click());
      }
      if (c.imgSrc) {
        const img = document.createElement("img");
        img.src = c.imgSrc;
        img.alt = c.title || "";
        img.loading = i < 8 ? "eager" : "lazy";
        img.decoding = "async";
        artBtn.append(img);
      }

      const body = makeEl("div", "faded-gc-body");
      const metaTop = makeEl("div", "faded-gc-meta-top");
      metaTop.append(makeEl("span", "faded-gc-series", c.series || `${i + 1}/${totalCards}`));

      let pillClass = "faded-gc-pill";
      let pillText = T.missingPill;
      if (c.isOwned) {
        pillClass += " is-owned";
        pillText = T.qtyPill(c.inInventory);
      } else if (c.isCraftedSlot) {
        pillClass += " is-crafted";
        pillText = T.craftedPill;
      }
      metaTop.append(makeEl("span", pillClass, pillText));

      const title = makeEl("h2", "faded-gc-card-title", c.title);
      const inv = makeEl("div", "faded-gc-inv", T.invCount(c.inInventory));
      const mBtn = makeEl("a", "faded-gc-market-btn", T.marketBtn);
      mBtn.href = c.marketHref;

      body.append(metaTop, title, inv, mBtn);
      card.append(artBtn, body);
      grid.append(card);
      cardNodes.push(card);
    }

    const emptyMsg = makeEl("div", "faded-gc-empty", T.emptyGeneric);
    emptyMsg.hidden = true;
    grid.append(emptyMsg);
    shell.append(grid);

    // Filter switching (0 network, 0 reflow)
    tabs.addEventListener("click", (ev) => {
      const btn = ev.target?.closest?.("button.faded-gc-tab[data-filter]");
      if (!btn) return;
      const filter = btn.getAttribute("data-filter");
      for (let i = 0; i < tabButtons.length; i++) {
        const active = tabButtons[i] === btn;
        tabButtons[i].classList.toggle("is-active", active);
        tabButtons[i].setAttribute("aria-pressed", active ? "true" : "false");
      }
      let shown = 0;
      for (let i = 0; i < cardNodes.length; i++) {
        const isOwned = cardNodes[i].getAttribute("data-owned") === "1";
        const visible = filter === "all" || (filter === "owned" ? isOwned : !isOwned);
        cardNodes[i].hidden = !visible;
        if (visible) shown++;
      }
      emptyMsg.hidden = shown > 0;
      if (shown === 0) {
        emptyMsg.textContent = filter === "owned" ? T.emptyOwned : (filter === "missing" ? T.emptyMissing : T.emptyGeneric);
      }
    });

    // Preserve secondary native sections (trade with friends, friends earned, seasonal notice, favorite)
    const extras = makeEl("div", "faded-gc-extras");
    const extraSelectors = [
      ".badge_gamecard_seasonalnotice",
      ".badge_friendswithgamecards_section",
      ".badge_friends_have_earned",
      ".badge_details_set_favorite",
    ];
    for (let i = 0; i < extraSelectors.length; i++) {
      const node = badgePage.querySelector(extraSelectors[i]);
      if (!node || !cleanText(node.textContent)) continue;
      const wrap = makeEl("div", "faded-gc-extra-card");
      wrap.append(node);
      extras.append(wrap);
    }
    extras.hidden = extras.children.length === 0;
    shell.append(extras);

    frag.append(shell);
    const host = badgePage.parentElement || document.querySelector(".maincontent") || document.body;
    host.insertBefore(frag, badgePage);

    root.classList.add("faded-gc-ready");
    try { window.dispatchEvent(new Event("resize")); } catch {}
    let resizeTimer = 0;
    requestAnimationFrame(() => {
      try { window.dispatchEvent(new Event("resize")); } catch {}
    });
    resizeTimer = setTimeout(() => {
      resizeTimer = 0;
      try { window.dispatchEvent(new Event("resize")); } catch {}
    }, 120);
    window.addEventListener("pagehide", () => {
      if (resizeTimer) { clearTimeout(resizeTimer); resizeTimer = 0; }
    }, { once: true });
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
