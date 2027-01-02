// store-app.js — entry point for Steam Store game pages
// (skin.json: ^https://store\.steampowered\.com/app/.*).
// Replaces the legacy fullscreen video layer with a Library (AppDetails)-style
// Hero Banner, PlayBar action/metrics strip, and preserved native 2-column layout.
import "./store-logo.js";

(() => {
  "use strict";
  if (window.__fadedStoreApp) return;
  window.__fadedStoreApp = true;

  const EN_APP = { reviews: "REVIEWS", release: "RELEASE DATE", dev: "DEVELOPER", buy: "Buy Now", free: "Free", comingSoon: "Coming Soon" };
  let L = { ...EN_APP };
  const applyAppL10n = () => {
    const map = [
      ["reviews", ".faded-app-metric-reviews .faded-app-metric-label"],
      ["release", ".faded-app-metric-release .faded-app-metric-label"],
      ["dev", ".faded-app-metric-dev .faded-app-metric-label"],
    ];
    for (const [k, sel] of map) {
      document.querySelectorAll(sel).forEach((el) => { el.textContent = L[k]; });
    }
    document.querySelectorAll("[data-faded-app-cta]").forEach((el) => {
      const k = el.getAttribute("data-faded-app-cta");
      if (k && L[k]) el.textContent = L[k];
    });
  };
  import("./l10n/resolve.js").then((mod) => {
    if (!mod) return;
    const code = mod.resolveLangCode(document.documentElement) || "en";
    if (code === "en") return;
    return mod.loadUiPack(code).then((pack) => {
      if (pack && pack.storeApp) {
        L = { ...EN_APP, ...pack.storeApp };
        applyAppL10n();
      }
    });
  }).catch(() => {});

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const cleanText = (node) => (node?.textContent || "").replace(/\s+/g, " ").trim();

  const shouldReduceMotion = () => {
    try {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
      const m = getComputedStyle(document.documentElement).getPropertyValue("--faded-motion").trim();
      return m === "0";
    } catch {
      return false;
    }
  };

  const mount = () => {
    if (window.__fadedStoreAppInit) return;

    const topArea = document.querySelector(".page_top_area");
    const highlights = document.querySelector("#game_highlights");
    if (!topArea || !highlights) return;

    window.__fadedStoreAppInit = true;

    const appName = cleanText(document.querySelector("#appHubAppName") || document.querySelector(".apphub_AppName"));
    const fallbackHero =
      document.querySelector(".game_page_background_ctn img.gameTexture")?.src ||
      document.querySelector(".game_page_background_ctn img:not(.gameColor)")?.src ||
      document.querySelector("img.game_header_image_full")?.src ||
      "";

    // Read-only extraction from primary purchase block
    const firstBuy = document.querySelector(".game_area_purchase_game_wrapper .game_area_purchase_game, .game_area_purchase_game");
    const discountPct = cleanText(firstBuy?.querySelector(".discount_pct"));
    const origPrice = cleanText(firstBuy?.querySelector(".discount_original_price"));
    const finalPrice = cleanText(
      firstBuy?.querySelector(".discount_final_price") ||
      firstBuy?.querySelector(".game_purchase_price")
    );
    const ownedPlayBtn = document.querySelector(".game_area_play_stats .btnv6_lightblue_blue");
    const comingSoon = document.querySelector(".game_area_comingsoon");
    const rawCta = cleanText(
      firstBuy?.querySelector(".btn_addtocart a, .btn_addtocart .btn_green_steamui, .btn_green_steamui")
    );
    const primaryTarget = firstBuy
      || (ownedPlayBtn ? document.querySelector(".game_area_play_stats") : null)
      || comingSoon
      || document.querySelector("#game_area_purchase");
    const ctaLabel = firstBuy
      ? (rawCta || L.buy)
      : ownedPlayBtn
        ? cleanText(ownedPlayBtn)
        : comingSoon
          ? L.comingSoon
          : "";

    // Reviews extraction (prefer "All Reviews" / "Bütün İncelemeler")
    const revRows = [...document.querySelectorAll(".glance_ctn .user_reviews_summary_row")];
    const searchRows = revRows.length ? revRows : [...document.querySelectorAll(".user_reviews_summary_row")];
    const isAllRow = (row) => /(all|bütün|tüm|все|genel)/i.test(cleanText(row.querySelector(".subtitle")));
    const pickedRevRow = searchRows.find((r) => isAllRow(r) && r.querySelector(".game_review_summary"))
      || searchRows.find((r) => r.querySelector(".game_review_summary"));
    const revSummaryEl = pickedRevRow?.querySelector(".game_review_summary");
    const reviewText = cleanText(revSummaryEl);
    const reviewTone = revSummaryEl?.classList.contains("positive")
      ? "is-positive"
      : revSummaryEl?.classList.contains("mixed")
        ? "is-mixed"
        : revSummaryEl?.classList.contains("negative")
          ? "is-negative"
          : "";
    const reviewCount = cleanText(pickedRevRow?.querySelector(".responsive_hidden"))
      || cleanText(searchRows.find((r) => cleanText(r.querySelector(".responsive_hidden")))?.querySelector(".responsive_hidden"));

    const releaseDate = cleanText(document.querySelector(".glance_ctn .release_date .date") || document.querySelector(".release_date .date"));
    const devLinks = [...document.querySelectorAll("#developers_list a")].map(cleanText).filter(Boolean);
    const devText = devLinks.join(", ") || cleanText(document.querySelector(".glance_ctn .dev_row .summary a"));

    // --- 1. Library-style Hero Banner ---
    const hero = el("section", "faded-app-hero");
    const heroBg = el("div", "faded-app-hero-bg");
    const heroArt = el("img", "faded-app-hero-art");
    heroArt.alt = "";
    heroArt.decoding = "async";
    const markArtReady = () => {
      if (heroArt.naturalWidth > 0) heroArt.classList.add("is-ready");
    };
    heroArt.addEventListener("load", markArtReady);
    if (fallbackHero) {
      heroArt.src = fallbackHero;
      if (heroArt.complete) markArtReady();
    }
    heroBg.append(heroArt);

    const heroScrim = el("div", "faded-app-hero-scrim");
    const heroRail = el("div", "faded-app-hero-rail");
    const heroCrumb = el("div", "faded-app-hero-crumb");
    const breadcrumbs = document.querySelector(".breadcrumbs");
    if (breadcrumbs) heroCrumb.append(breadcrumbs);

    const heroBrand = el("div", "faded-app-hero-brand");
    const heroTitle = el("h1", "faded-app-hero-title", appName);
    heroBrand.append(heroTitle);

    heroRail.append(heroCrumb, heroBrand);
    hero.append(heroBg, heroScrim, heroRail);

    // --- 2. Library "Play Bar" Action & Summary Strip ---
    const playbar = el("section", "faded-app-playbar");
    const barMain = el("div", "faded-app-bar-main");

    // Left: Price + Primary CTA
    const barLeft = el("div", "faded-app-bar-left");
    if (discountPct || origPrice || finalPrice) {
      const priceStack = el("div", "faded-app-price-stack");
      if (discountPct) priceStack.append(el("span", "faded-app-discount", discountPct));
      if (origPrice || finalPrice) {
        const priceCol = el("div", "faded-app-price-col");
        if (origPrice) priceCol.append(el("span", "faded-app-price-orig", origPrice));
        if (finalPrice) priceCol.append(el("span", "faded-app-price-final", finalPrice));
        priceStack.append(priceCol);
      }
      barLeft.append(priceStack);
    }

    if (ctaLabel && primaryTarget) {
      const primaryBtn = el("button", "faded-app-primary-btn", ctaLabel);
      primaryBtn.type = "button";
      primaryBtn.addEventListener("click", () => {
        const behavior = shouldReduceMotion() ? "auto" : "smooth";
        primaryTarget.scrollIntoView({ behavior, block: "center" });
        if (primaryTarget.classList.contains("game_area_purchase_game")) {
          primaryTarget.classList.remove("faded-app-buy-focus");
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              primaryTarget.classList.add("faded-app-buy-focus");
              window.setTimeout(() => primaryTarget.classList.remove("faded-app-buy-focus"), 1200);
            });
          });
        }
      });
      barLeft.append(primaryBtn);
    }

    // Center: 3 Library-style Metric Blocks
    const barMetrics = el("div", "faded-app-bar-metrics");
    const addMetric = (label, value, valueClass = "", sub = "") => {
      if (!value) return;
      const item = el("div", "faded-app-metric");
      item.append(el("span", "faded-app-metric-label", label));
      const valEl = el("span", "faded-app-metric-value" + (valueClass ? " " + valueClass : ""), value);
      valEl.title = sub ? value + " " + sub : value;
      if (sub) valEl.append(" ", el("span", "faded-app-metric-sub", sub));
      item.append(valEl);
      barMetrics.append(item);
    };

    addMetric(L.reviews, reviewText, reviewTone, reviewCount);
    addMetric(L.release, releaseDate);
    addMetric(L.dev, devText);

    // Right: Relocate live .apphub_OtherSiteInfo (Community Hub + 3rd-party plugins)
    const barRight = el("div", "faded-app-bar-right");
    const otherSiteInfo = document.querySelector(".apphub_OtherSiteInfo");
    if (otherSiteInfo) barRight.append(otherSiteInfo);

    if (barLeft.children.length) barMain.append(barLeft);
    if (barMetrics.children.length) barMain.append(barMetrics);
    if (barMain.children.length) playbar.append(barMain);

    // Integrated Actions Band: native #queueActionsCtn (left) + live .apphub_OtherSiteInfo (right)
    const queueActions = document.querySelector("#queueActionsCtn");
    if (queueActions || barRight.children.length) {
      const barActions = el("div", "faded-app-bar-actions");
      if (queueActions) {
        const queueOverflow = queueActions.closest(".queue_overflow_ctn");
        barActions.append(queueActions);

        if (queueOverflow) {
          const rowBtns = queueOverflow.querySelector("#rowBtnActions");
          const hasVisibleRowBtns = !!(rowBtns && (cleanText(rowBtns) || rowBtns.querySelector("a, button")));
          if (!hasVisibleRowBtns) queueOverflow.classList.add("faded-queue-docked");
        }
      }
      if (barRight.children.length) barActions.append(barRight);
      playbar.append(barActions);
    }

    topArea.prepend(hero, playbar);
    document.documentElement.classList.add("faded-store-app");

    // --- 3. Async upgrade to Library Hero & Logo ---
    const assetsPromise = window.__fadedStoreAssets;
    if (assetsPromise && typeof assetsPromise.then === "function") {
      assetsPromise.then(({ logo, hero: libHero }) => {
        if (libHero) {
          const probe = new Image();
          probe.decoding = "async";
          probe.onload = () => {
            if (probe.naturalWidth > 0) {
              heroArt.src = libHero;
              heroArt.classList.add("is-ready");
              hero.classList.add("has-library-hero");
            }
          };
          probe.src = libHero;
        }
        if (logo) {
          const logoImg = el("img", "faded-app-hero-logo");
          logoImg.alt = appName;
          logoImg.decoding = "async";
          logoImg.crossOrigin = "anonymous";
          const detectDarkLogo = () => {
            try {
              const w = Math.min(32, logoImg.naturalWidth || 32);
              const h = Math.min(32, logoImg.naturalHeight || 32);
              if (!w || !h) return;
              const cvs = document.createElement("canvas");
              cvs.width = w;
              cvs.height = h;
              const ctx = cvs.getContext("2d", { willReadFrequently: true });
              if (!ctx) return;
              ctx.drawImage(logoImg, 0, 0, w, h);
              const data = ctx.getImageData(0, 0, w, h).data;
              let sum = 0;
              let opaquePx = 0;
              let darkPx = 0;
              for (let i = 0; i < data.length; i += 4) {
                if (data[i + 3] > 32) {
                  const luma = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
                  sum += luma;
                  opaquePx++;
                  if (luma < 0.28) darkPx++;
                }
              }
              if (opaquePx > 0) {
                const avgLuma = sum / opaquePx;
                const darkRatio = darkPx / opaquePx;
                if (avgLuma < 0.35 || darkRatio >= 0.45) {
                  logoImg.dataset.fadedDarkLogo = "true";
                  heroBrand.dataset.fadedDarkLogo = "true";
                }
              }
            } catch { /* canvas tainted or unavailable */ }
          };
          logoImg.onerror = () => {
            if (logoImg.crossOrigin) {
              logoImg.removeAttribute("crossorigin");
              logoImg.src = logo;
            }
          };
          logoImg.onload = () => {
            if (logoImg.naturalWidth > 0 && !heroBrand.querySelector(".faded-app-hero-logo")) {
              heroBrand.append(logoImg);
              heroBrand.classList.add("has-logo");
              detectDarkLogo();
            }
          };
          logoImg.src = logo;
        }
      }).catch(() => { /* keep fallback hero & title */ });
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
})();
