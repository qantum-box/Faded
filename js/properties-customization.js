import {
  ACCEPT_TYPES,
  MAX_BYTES,
  CHANNEL_NAME,
  dbKeyFor,
  dbRequest,
  normalizeRecord,
  broadcastHeroChange,
  openBackgroundEditor,
} from "./hero-bg-media.js";

(() => {
  "use strict";

  const FLAG = "__fadedPropsCustomV1";
  if (window[FLAG]) return;
  window[FLAG] = true;

  if (!document.documentElement.classList.contains("ModalDialogPopup")) return;

  const HERO_SLOT_SEL = ".bI4Yp69lOXQ-";
  const ART_FALLBACK_SEL = ".LOb9gtHcVUU-, .tJPJ4FEpf-E-";
  const BG_CARD_ID = "faded-prop-custom-bg-card";
  const COLS_SECTION_ID = "faded-prop-collections-section";

  const EN_PC = Object.freeze({
    activeGif: "Custom background active · GIF",
    activeStatic: "Custom background active · Static",
    original: "Original Steam background",
    colUnreadable: "Collections are currently unavailable.",
    colEmpty: "This game is not in any collection yet.",
    colDynamic: "Dynamic",
    colRemoveAria: "Remove from {name} collection",
    colAdd: "+ Add to collection",
    title: "Custom Background (GIF / Image)",
    defaultLabel: "Default",
    desc: "Use a custom image or animated GIF for the library hero banner.",
    btnPick: "Choose background",
    btnEdit: "Edit",
    btnChange: "Change",
    btnRemove: "Remove",
    errRead: "Could not read custom background record.",
    errEditor: "Could not open editor.",
    removed: "Custom background removed; original restored.",
    errRemove: "Could not remove background.",
    errSize: "File size must be 50 MB or less.",
    errType: "Please select a valid image or GIF.",
    colHeader: "COLLECTIONS",
  });
  let PT = { ...EN_PC };
  const applyPropsL10n = () => {
    const card = document.getElementById(BG_CARD_ID);
    if (card) {
      const setT = (s, v) => { const e = card.querySelector(s); if (e) e.textContent = v; };
      setT(".faded-prop-title", PT.title);
      setT(".faded-prop-bg-empty", PT.defaultLabel);
      setT(".faded-prop-desc", PT.desc);
      setT('[data-action="pick"]', PT.btnPick);
      setT('[data-action="edit"]', PT.btnEdit);
      setT('[data-action="change"]', PT.btnChange);
      setT('[data-action="remove"]', PT.btnRemove);
      const badge = card.querySelector(".faded-prop-bg-badge");
      if (badge && !badge.classList.contains("is-active")) badge.textContent = PT.original;
    }
    const sec = document.getElementById(COLS_SECTION_ID);
    if (sec) {
      const hdr = sec.querySelector(".faded-prop-section-header");
      if (hdr) hdr.textContent = PT.colHeader;
      if (activeAppId) renderCollections(activeAppId);
    }
  };
  import("./l10n/resolve.js").then((mod) => {
    if (!mod) return;
    const code = mod.resolveLangCode(document.documentElement) || "en";
    if (code === "en") return;
    return mod.loadUiPack(code).then((pack) => {
      if (pack && pack.propsCustom) {
        PT = { ...EN_PC, ...pack.propsCustom };
        applyPropsL10n();
      }
    });
  }).catch(() => {});

  let previewUrl = "";
  let statusTimer = 0;
  let syncTimer = 0;
  let closeEditor = null;
  let syncChannel = null;
  let activeAppId = 0;
  let refreshSeq = 0;
  let menuDocClick = null;
  let menuKeyDown = null;

  const sharedOpener = () => {
    let host = window;
    try {
      while (
        host.opener &&
        host.opener !== host &&
        new URL(host.opener.document.baseURI).origin === "https://steamloopback.host"
      ) {
        host = host.opener;
      }
    } catch (e) {}
    return host;
  };

  const revokePreview = () => {
    if (!previewUrl) return;
    const old = previewUrl;
    previewUrl = "";
    try { URL.revokeObjectURL(old); } catch (e) {}
  };

  const closeAddMenu = () => {
    document.querySelectorAll(".faded-prop-add-menu").forEach(m => m.remove());
    if (menuDocClick) {
      document.removeEventListener("mousedown", menuDocClick, true);
      menuDocClick = null;
    }
    if (menuKeyDown) {
      window.removeEventListener("keydown", menuKeyDown, true);
      menuKeyDown = null;
    }
  };

  const cleanupCards = () => {
    closeAddMenu();
    document.getElementById(BG_CARD_ID)?.remove();
    document.getElementById(COLS_SECTION_ID)?.remove();
    revokePreview();
    activeAppId = 0;
  };

  function appIdFromFiber(el) {
    if (!el) return 0;
    const fiberKey = Object.keys(el).find(k => k.startsWith("__reactFiber") || k.startsWith("__reactInternalInstance"));
    if (!fiberKey) return 0;
    for (let f = el[fiberKey], i = 0; f && i < 45; f = f.return, i++) {
      const p = f.memoizedProps;
      if (!p) continue;
      const cand = p.overview?.appid ?? p.app?.appid ?? p.appId ?? p.appid ?? p.unAppID ?? p.nAppID;
      if (typeof cand === "number" && cand > 0) return cand;
      if (typeof cand === "string" && /^\d+$/.test(cand)) return Number(cand);
    }
    return 0;
  }

  function resolveModalAppId(anchor) {
    return (
      appIdFromFiber(anchor) ||
      appIdFromFiber(anchor?.closest(".Field")) ||
      appIdFromFiber(document.querySelector(".PagedSettingsDialog_PageContent")) ||
      appIdFromFiber(document.querySelector(".AppProperties")) ||
      0
    );
  }

  function getCollectionsState(appId) {
    const cs = sharedOpener()?.collectionStore;
    if (!cs || !appId) return { available: false, current: [], addable: [], cs: null };

    const isFav = !!cs.BIsFavorite?.(appId);
    const current = [];
    const seen = new Set();

    if (isFav) {
      const favCol = cs.GetCollection?.("favorite");
      current.push({
        id: "favorite",
        name: favCol?.displayName || "Favoriler",
        isDynamic: false,
        isFavorite: true,
      });
      seen.add("favorite");
    }

    const rawList = cs.GetCollectionListForAppID?.(appId) || [];
    for (const c of rawList) {
      if (!c || !c.id || seen.has(c.id)) continue;
      if (c.id === "favorite" || c.id === "uncategorized" || c.id === "hidden" || c.id === "all-games") continue;
      const isSys = typeof cs.BIsSystemCollectionId === "function" ? cs.BIsSystemCollectionId(c.id) : false;
      if (isSys && !c.id.startsWith("uc-")) continue;
      seen.add(c.id);
      current.push({
        id: c.id,
        name: c.displayName || c.id,
        isDynamic: !!c.bIsDynamic,
        isFavorite: false,
      });
    }

    const addable = [];
    if (!isFav) {
      const favCol = cs.GetCollection?.("favorite");
      addable.push({
        id: "favorite",
        name: favCol?.displayName || "Favoriler",
        isFavorite: true,
      });
    }
    const userCols = cs.userCollections || [];
    for (const c of userCols) {
      if (!c || !c.id || seen.has(c.id) || c.bIsDynamic || c.id === "favorite") continue;
      if (typeof c.AsDragDropCollection === "function" && !c.AsDragDropCollection()) continue;
      addable.push({
        id: c.id,
        name: c.displayName || c.id,
        isFavorite: false,
      });
    }

    return { available: true, current, addable, cs };
  }

  function setStatus(card, message) {
    const el = card?.querySelector(".faded-prop-status");
    if (!el) return;
    el.textContent = message || "";
    el.hidden = !message;
    if (statusTimer) clearTimeout(statusTimer);
    if (message) {
      statusTimer = setTimeout(() => {
        statusTimer = 0;
        if (el.isConnected) {
          el.textContent = "";
          el.hidden = true;
        }
      }, 3600);
    }
  }

  async function refreshBgState(appId) {
    const card = document.getElementById(BG_CARD_ID);
    if (!card || Number(card.dataset.fadedAppid) !== appId) return;
    const seq = ++refreshSeq;
    const key = dbKeyFor("app:" + appId);

    let rec = null;
    try {
      const raw = await dbRequest("readonly", "get", key);
      rec = normalizeRecord(raw);
    } catch (e) {}

    if (seq !== refreshSeq || !card.isConnected || Number(card.dataset.fadedAppid) !== appId) return;

    const badge = card.querySelector(".faded-prop-bg-badge");
    const preview = card.querySelector(".faded-prop-bg-preview");
    const img = preview?.querySelector("img");
    const placeholder = preview?.querySelector(".faded-prop-bg-empty");
    const pickBtn = card.querySelector("[data-action='pick']");
    const editBtn = card.querySelector("[data-action='edit']");
    const changeBtn = card.querySelector("[data-action='change']");
    const removeBtn = card.querySelector("[data-action='remove']");

    revokePreview();

    if (rec) {
      const blob = rec.renderedBlob || rec.sourceBlob;
      previewUrl = URL.createObjectURL(blob);
      if (img) {
        img.src = previewUrl;
        img.hidden = false;
      }
      if (placeholder) placeholder.hidden = true;
      if (badge) {
        badge.textContent = rec.isGif ? PT.activeGif : PT.activeStatic;
        badge.classList.add("is-active");
      }
      if (pickBtn) pickBtn.hidden = true;
      if (editBtn) editBtn.hidden = false;
      if (changeBtn) changeBtn.hidden = false;
      if (removeBtn) removeBtn.hidden = false;
    } else {
      if (img) {
        img.removeAttribute("src");
        img.hidden = true;
      }
      if (placeholder) placeholder.hidden = false;
      if (badge) {
        badge.textContent = PT.original;
        badge.classList.remove("is-active");
      }
      if (pickBtn) pickBtn.hidden = false;
      if (editBtn) editBtn.hidden = true;
      if (changeBtn) changeBtn.hidden = true;
      if (removeBtn) removeBtn.hidden = true;
    }
  }

  function renderCollections(appId) {
    const section = document.getElementById(COLS_SECTION_ID);
    if (!section || Number(section.dataset.fadedAppid) !== appId) return;
    const pillsEl = section.querySelector(".faded-prop-pills");
    const addWrap = section.querySelector(".faded-prop-add-wrap");
    if (!pillsEl || !addWrap) return;

    closeAddMenu();
    pillsEl.textContent = "";
    addWrap.textContent = "";

    const { available, current, addable, cs } = getCollectionsState(appId);
    if (!available || !cs) {
      const empty = document.createElement("span");
      empty.className = "faded-prop-empty";
      empty.textContent = PT.colUnreadable;
      pillsEl.appendChild(empty);
      return;
    }

    if (!current.length) {
      const empty = document.createElement("span");
      empty.className = "faded-prop-empty";
      empty.textContent = PT.colEmpty;
      pillsEl.appendChild(empty);
    } else {
      for (const col of current) {
        const pill = document.createElement("span");
        pill.className = "faded-prop-pill" + (col.isDynamic ? " faded-prop-pill--dynamic" : "");

        const label = document.createElement("span");
        label.className = "faded-prop-pill-label";
        label.textContent = col.name;
        pill.appendChild(label);

        if (col.isDynamic) {
          const tag = document.createElement("span");
          tag.className = "faded-prop-pill-tag";
          tag.textContent = PT.colDynamic;
          pill.appendChild(tag);
        } else {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "faded-prop-pill-remove";
          btn.textContent = "×";
          btn.setAttribute("aria-label", PT.colRemoveAria.replace("{name}", col.name));
          btn.addEventListener("click", async () => {
            btn.disabled = true;
            try {
              if (col.isFavorite) {
                cs.SetAppsAsFavorite([appId], false);
              } else {
                cs.AddOrRemoveApp([appId], false, col.id);
                await cs.GetCollection?.(col.id)?.Save?.();
              }
            } catch (e) {}
            setTimeout(() => renderCollections(appId), 80);
          });
          pill.appendChild(btn);
        }

        pillsEl.appendChild(pill);
      }
    }

    if (addable.length > 0) {
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "faded-prop-btn faded-prop-add-btn";
      addBtn.textContent = PT.colAdd;
      addBtn.addEventListener("click", e => {
        e.stopPropagation();
        if (addWrap.querySelector(".faded-prop-add-menu")) {
          closeAddMenu();
          return;
        }
        closeAddMenu();
        const menu = document.createElement("div");
        menu.className = "faded-prop-add-menu";
        menu.setAttribute("role", "menu");
        for (const item of addable) {
          const opt = document.createElement("button");
          opt.type = "button";
          opt.className = "faded-prop-add-item";
          opt.setAttribute("role", "menuitem");
          opt.textContent = item.name;
          opt.addEventListener("click", async () => {
            opt.disabled = true;
            try {
              if (item.isFavorite) {
                cs.SetAppsAsFavorite([appId], true);
              } else {
                cs.AddOrRemoveApp([appId], true, item.id);
                await cs.GetCollection?.(item.id)?.Save?.();
              }
            } catch (err) {}
            closeAddMenu();
            setTimeout(() => renderCollections(appId), 80);
          });
          menu.appendChild(opt);
        }
        addWrap.appendChild(menu);

        menuDocClick = ev => {
          if (!addWrap.contains(ev.target)) closeAddMenu();
        };
        menuKeyDown = ev => {
          if (ev.key === "Escape") {
            ev.stopPropagation();
            closeAddMenu();
          }
        };
        document.addEventListener("mousedown", menuDocClick, true);
        window.addEventListener("keydown", menuKeyDown, true);
      });
      addWrap.appendChild(addBtn);
    }
  }

  function buildBgCard(appId) {
    const card = document.createElement("div");
    card.id = BG_CARD_ID;
    card.className = "faded-prop-card faded-prop-bg-card";
    card.dataset.fadedAppid = String(appId);

    const head = document.createElement("div");
    head.className = "faded-prop-bg-head";

    const title = document.createElement("div");
    title.className = "faded-prop-title";
    title.textContent = PT.title;

    const badge = document.createElement("span");
    badge.className = "faded-prop-bg-badge";
    badge.textContent = PT.original;

    head.append(title, badge);

    const row = document.createElement("div");
    row.className = "faded-prop-bg-row";

    const left = document.createElement("div");
    left.className = "faded-prop-bg-left";

    const preview = document.createElement("div");
    preview.className = "faded-prop-bg-preview";
    const img = document.createElement("img");
    img.alt = "";
    img.hidden = true;
    const empty = document.createElement("span");
    empty.className = "faded-prop-bg-empty";
    empty.textContent = PT.defaultLabel;
    preview.append(img, empty);

    const descWrap = document.createElement("div");
    descWrap.className = "faded-prop-bg-info";
    const desc = document.createElement("div");
    desc.className = "faded-prop-desc";
    desc.textContent = PT.desc;
    const status = document.createElement("div");
    status.className = "faded-prop-status";
    status.hidden = true;
    descWrap.append(desc, status);

    left.append(preview, descWrap);

    const actions = document.createElement("div");
    actions.className = "faded-prop-actions";

    const input = document.createElement("input");
    input.type = "file";
    input.accept = ACCEPT_TYPES;
    input.hidden = true;
    input.tabIndex = -1;

    const triggerPick = () => {
      input.value = "";
      input.click();
    };

    const makeBtn = (text, action, cls = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "faded-prop-btn" + (cls ? " " + cls : "");
      b.dataset.action = action;
      b.textContent = text;
      return b;
    };

    const pickBtn = makeBtn(PT.btnPick, "pick", "faded-prop-btn--primary");
    const editBtn = makeBtn(PT.btnEdit, "edit");
    const changeBtn = makeBtn(PT.btnChange, "change");
    const removeBtn = makeBtn(PT.btnRemove, "remove", "faded-prop-btn--danger");
    editBtn.hidden = true;
    changeBtn.hidden = true;
    removeBtn.hidden = true;

    pickBtn.addEventListener("click", triggerPick);
    changeBtn.addEventListener("click", triggerPick);

    editBtn.addEventListener("click", async () => {
      const targetKey = "app:" + appId;
      editBtn.disabled = true;
      try {
        const raw = await dbRequest("readonly", "get", dbKeyFor(targetKey));
        const fullRec = normalizeRecord(raw);
        if (!fullRec || !fullRec.sourceBlob) {
          setStatus(card, PT.errRead);
          return;
        }
        if (closeEditor) { closeEditor(); closeEditor = null; }
        closeEditor = await openBackgroundEditor({
          doc: document,
          win: window,
          sourceBlob: fullRec.sourceBlob,
          targetKey,
          existingRecord: fullRec,
          onSaved: () => refreshBgState(appId),
          onStatus: msg => setStatus(card, msg),
          onRepick: triggerPick,
        });
      } catch (err) {
        setStatus(card, err?.message || PT.errEditor);
      } finally {
        editBtn.disabled = false;
      }
    });

    removeBtn.addEventListener("click", async () => {
      const targetKey = "app:" + appId;
      removeBtn.disabled = true;
      try {
        await dbRequest("readwrite", "delete", dbKeyFor(targetKey));
        broadcastHeroChange(targetKey, "removed");
        await refreshBgState(appId);
        setStatus(card, PT.removed);
      } catch (err) {
        setStatus(card, err?.message || PT.errRemove);
      } finally {
        removeBtn.disabled = false;
      }
    });

    input.addEventListener("change", async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      if (file.size > MAX_BYTES) {
        setStatus(card, PT.errSize);
        return;
      }
      if (file.type && !file.type.startsWith("image/")) {
        setStatus(card, PT.errType);
        return;
      }
      if (closeEditor) { closeEditor(); closeEditor = null; }
      closeEditor = await openBackgroundEditor({
        doc: document,
        win: window,
        sourceBlob: file,
        targetKey: "app:" + appId,
        existingRecord: null,
        onSaved: () => refreshBgState(appId),
        onStatus: msg => setStatus(card, msg),
        onRepick: triggerPick,
      });
    });

    actions.append(pickBtn, editBtn, changeBtn, removeBtn, input);
    row.append(left, actions);
    card.append(head, row);
    return card;
  }

  function buildCollectionsSection(appId) {
    const section = document.createElement("div");
    section.id = COLS_SECTION_ID;
    section.className = "faded-prop-cols-section";
    section.dataset.fadedAppid = String(appId);

    const header = document.createElement("div");
    header.className = "DialogControlsSectionHeader faded-prop-section-header";
    header.textContent = PT.colHeader;

    const card = document.createElement("div");
    card.className = "faded-prop-card faded-prop-collections";

    const pills = document.createElement("div");
    pills.className = "faded-prop-pills";

    const addWrap = document.createElement("div");
    addWrap.className = "faded-prop-add-wrap";

    card.append(pills, addWrap);
    section.append(header, card);
    return section;
  }

  function mountIfCustomization() {
    const pageContent = document.querySelector(".PagedSettingsDialog_PageContent");
    if (!pageContent) {
      cleanupCards();
      return;
    }

    const heroSlot = pageContent.querySelector(HERO_SLOT_SEL);
    const fallbackSlot = pageContent.querySelector(ART_FALLBACK_SEL);
    const anchor = heroSlot || fallbackSlot;
    if (!anchor) {
      cleanupCards();
      return;
    }

    const appId = resolveModalAppId(anchor);
    if (!appId) return;

    const existingBg = document.getElementById(BG_CARD_ID);
    const existingCols = document.getElementById(COLS_SECTION_ID);
    if (
      existingBg?.isConnected &&
      existingCols?.isConnected &&
      Number(existingBg.dataset.fadedAppid) === appId &&
      Number(existingCols.dataset.fadedAppid) === appId &&
      pageContent.contains(existingBg) &&
      pageContent.contains(existingCols)
    ) {
      return;
    }

    cleanupCards();
    activeAppId = appId;

    const heroField = (heroSlot || anchor).closest(".Field");
    const bgCard = buildBgCard(appId);
    if (heroField && heroField.parentElement) {
      heroField.insertAdjacentElement("afterend", bgCard);
    } else {
      pageContent.appendChild(bgCard);
    }

    const colsSection = buildCollectionsSection(appId);
    const artworkSection = heroField?.closest("[class*='DialogControlsSection']") || heroField?.parentElement;
    if (artworkSection && artworkSection.parentElement && artworkSection.parentElement !== pageContent) {
      artworkSection.insertAdjacentElement("afterend", colsSection);
    } else if (bgCard.parentElement) {
      bgCard.insertAdjacentElement("afterend", colsSection);
    } else {
      pageContent.appendChild(colsSection);
    }

    refreshBgState(appId);
    renderCollections(appId);
  }

  const scheduleSync = () => {
    if (syncTimer) return;
    syncTimer = setTimeout(() => {
      syncTimer = 0;
      mountIfCustomization();
    }, 60);
  };

  try {
    syncChannel = new BroadcastChannel(CHANNEL_NAME);
    syncChannel.onmessage = ev => {
      const msg = ev?.data;
      if (!msg || msg.type !== "hero-gif-sync" || !activeAppId) return;
      if (msg.appKey === "app:" + activeAppId) {
        refreshBgState(activeAppId);
      }
    };
  } catch (e) {}

  const target = document.getElementById("popup_target") || document.body;
  const mo = new MutationObserver(scheduleSync);
  if (target) mo.observe(target, { childList: true, subtree: true });

  window.addEventListener("pagehide", () => {
    if (syncTimer) clearTimeout(syncTimer);
    if (statusTimer) clearTimeout(statusTimer);
    mo.disconnect();
    closeAddMenu();
    if (closeEditor) { try { closeEditor(); } catch (e) {} closeEditor = null; }
    if (syncChannel) { try { syncChannel.close(); } catch (e) {} syncChannel = null; }
    revokePreview();
  }, { once: true });

  scheduleSync();
})();
