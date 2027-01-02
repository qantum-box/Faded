#!/usr/bin/env node
/**
 * tools/build-fast-css.mjs — Reusable, url(%23...)-safe Faded CSS compiler.
 *
 * Eliminates Millennium 3.7.0 theme_class_remapper :is() bloat and Blink
 * universal-bucket style stalls across all Steam window & WebKit entry points:
 *   - main-client.css      -> main-client-fast.css          (^Steam$ / Steam Games List)
 *   - main-friends-src.css -> main-friends.css              (.friendsui-container)
 *   - main-modal-src.css   -> main-modal.css                (.ModalDialogPopup)
 *   - popup.css            -> popup-fast.css                (.ContextMenuPopup)
 *   - login.css            -> login-fast.css                (Sign in to Steam, 1 request)
 *   - options/preloader-*.css -> options/preloader-*-fast.css (inlined @imports, 1 request)
 *   - webkit.css           -> webkit-core-fast.css          (Steam-WebKit shared core)
 *                          -> webkit-store-fast.css         (store/checkout.steampowered.com)
 *                          -> webkit-market-fast.css        (steamcommunity.com/market*)
 *                          -> webkit-community-fast.css     (steamcommunity.com non-market)
 *
 * How it works:
 *   1. Syncs Millennium's live class map via CDP (--sync) AND parses Steam's
 *      local steamui JS/CSS bundles for exact per-module hash co-occurrence.
 *   2. Resolves mega-generic classes (.Container, .Header, .Active, .Selected,
 *      .Button, .Disabled, .Body, .Icon, .Title) to their exact module hash(es)
 *      instead of Millennium's 40-hash global union.
 *   3. Emits hash-only selectors (immune to Millennium 3.7.0 re-expansion) and
 *      flattens rightmost :is(...) into O(1) Blink class hash buckets.
 *   4. Preserves SVG url(%23...) / data: URIs verbatim and asserts brace balance.
 *
 * Usage:
 *   node tools/build-fast-css.mjs           # build using cached tools/millennium-classmap.json
 *   node tools/build-fast-css.mjs --sync    # refresh map + co-occurrence from Steam & rebuild
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STEAMUI_DIR = path.resolve(ROOT, "..", "..", "..", "steamui");
const MAP_PATH = path.join(__dirname, "millennium-classmap.json");
const CDP_URL = process.env.STEAM_CDP_URL || "http://127.0.0.1:8080/json";

// ONLY classes verified to appear literally WITHOUT a CSS-module hash in Steam's Windows client DOM.
// All other Steam classes (DialogButton, Primary, Secondary, Disabled, avatarHolder, etc.) already
// carry their CSS-module hash on the exact same element, so emitting [class~="..."] for them only
// pollutes Blink's attribute bucket unnecessarily.
const CLIENT_HASHLESS_LITERALS = new Set([
  "TitleBar",
  "SVGIcon_Button",
  "SVGIcon_X_Line",
  "SVGIcon_Restore",
  "SVGIcon_Maximize",
  "SVGIcon_Minimize",
  "DialogTextInputBase",
  "DialogButton",
  "Primary",
  "Secondary",
  "DialogContent",
  "DialogBody",
  "ModalPosition",
  "Small",
  "Medium",
  "Large",
  "right",
  "left",
  "online",
  "offline",
  "ingame",
  "AvatarAndUser",
  "Collapsed",
  "Active", // injected by theme on .AddGameHeaderButton/.DownloadsHeaderButton/.FriendsHeaderButton
]);

// Classes that are literal HTML classes on store.steampowered.com / steamcommunity.com
// (Millennium mistakenly expands these with unrelated Steam Client hashes!).
const WEBKIT_LITERAL_ONLY = new Set([
  "v6", "active", "selected", "disabled", "left", "right", "top", "bottom",
  "playerAvatar", "persona", "online", "offline", "in-game", "ingame",
  "dynamiclink_box", "subtitle", "title", "header", "footer", "content",
  "container", "button", "btn", "icon", "label", "text", "body", "row",
  "item", "list", "menu", "tab", "tabs", "panel", "card", "box", "bar",
  "badge", "tag", "price", "discount", "search", "input", "form", "modal",
  "popup", "overlay", "avatar", "avatarHolder", "avatarStatus", "Small",
  "Medium", "Large", "Primary", "Secondary", "Active", "Selected", "Disabled",
  "Button", "Header", "Container", "Title", "Content", "Body", "Icon",
  "DialogTextInputBase", "DialogButton", "DialogContent", "DialogCheckbox",
  "DialogCheckbox_Container", "DialogLabel", "DialogInputLabelGroup",
  "DialogInput_Wrapper", "ModalPosition", "ModalPosition_Content",
  "HorizontalTileCtn",
]);

// Verified cross-module Library/Client overrides where parent & child live in separate Steam CSS modules.
const CONTEXT_OVERRIDES = [
  { test: /\.LeftListSizableContainer\s*>\s*\.Container\b/, name: "Container", hashes: ["jsz9DAW75D8-"] },
  { test: /\.Library\s*>\s*\.Container\b/, name: "Container", hashes: ["vkanknXlxnc-", "jsz9DAW75D8-"] },
  { test: /\.LibraryItemBox\b.*\.GreyBackground\b|\.Container\.GreyBackground\b/, name: "Container", hashes: ["pkvzFzigwfA-"] },
  { test: /\.PlayBar\.Container\b|\.Container\.PlayBar\b/, name: "Container", hashes: ["Aq5NYlWgszU-"] },
  { test: /\.ReactVirtualized__List\b/, name: "Container", hashes: ["-RwMs73Mz64-", "FaUYZVAae0c-", "MSDmMwRUhl8-", "lg6-cwV02aQ-", "e7kJUePEtDg-", "Rt1W3uXgXFk-", "HqhSk-epkI4-", "Eduj5UGA4kg-"] },
  { test: /\.ReactVirtualized__List\b/, name: "Selected", hashes: ["ODPRTCMa5g0-", "o-m6qQ4jCNo-", "_1-3RAABnL-0-"] },
  { test: /\.LeftListSizableContainer\b/, name: "Container", hashes: ["jsz9DAW75D8-", "jMO7czlJARs-", "lg6-cwV02aQ-", "-RwMs73Mz64-", "FaUYZVAae0c-", "MSDmMwRUhl8-", "e7kJUePEtDg-", "Rt1W3uXgXFk-", "HqhSk-epkI4-", "Eduj5UGA4kg-"] },
  { test: /\.SearchBar\s*>\s*\.Container\b/, name: "Container", hashes: ["jMO7czlJARs-"] },
  { test: /\.AppGameInfoContainer\b/, name: "Container", hashes: ["_1Xf7shL-iHY-", "pkvzFzigwfA-", "HYKd6K0MQpQ-"] },
  { test: /\.AppDetailsMain\s*>\s*\.Container\b/, name: "Container", hashes: ["jMO7czlJARs-", "Aq5NYlWgszU-", "lg6-cwV02aQ-", "HYKd6K0MQpQ-", "pkvzFzigwfA-", "Rt1W3uXgXFk-"] },
  { test: /\.AppDetailsOverviewPanel\b/, name: "Container", hashes: ["jMO7czlJARs-", "lg6-cwV02aQ-", "HYKd6K0MQpQ-", "pkvzFzigwfA-", "Aq5NYlWgszU-"] },
  { test: /\.Header\s+(?:\.TopCapsule|\.HeaderFeatures|\.HeaderBackgroundImage|\.ImgBlurBackdrop|\.TopGradient|\.faded-gif-(?:button|status))\b/, name: "Header", hashes: ["tBc3IiNaaho-", "cwl6-3b5GoI-"] },
  { test: /\.Header\b.*\.(?:TopCapsule|HeaderFeatures|HeaderBackgroundImage|faded-gif-(?:button|status))\b/, name: "Header", hashes: ["tBc3IiNaaho-", "cwl6-3b5GoI-"] },
  { test: /\.MainPanel\s+\.Header\s*>\s*\.(?:Label|Rule|MoreInfoIcon)\b/, name: "Header", hashes: ["dAbleiHmMlo-", "tBc3IiNaaho-", "cwl6-3b5GoI-"] },
  { test: /\.Filters\b.*\.CheckboxWithImage\.Active\b|\.CheckboxWithImage\.Active\b/, name: "Active", hashes: ["RQcpt2-HN6o-"] },
  { test: /\.Shared_Radio_Group\b/, name: "Button", hashes: ["_6zj1EJeADnw-"] },
  { test: /\.Shared_Radio_Group\b/, name: "Active", hashes: ["mHUNUyJB78w-"] },
  { test: /\.(?:DialogButton|DialogCheckbox|DialogDropDown|SettingsDialogButton|ActionButton|PlayButton|MillenniumDesktopSidebar_LibraryItemButton)\b/, name: "Disabled", literalOnly: true },
  { test: /\.contextMenu\b/, name: "DialogHeader", literalOnly: true },
  { test: /\.DownloadsPage\b/, name: "Active", hashes: ["siWAbdBaY88-", "i2yxdCPQEsY-"] },
  { test: /\.DownloadsPage\b/, name: "Section", hashes: ["qydqUDB15Ng-", "_3oegnt29AL4-", "_--oJSZuFimU-"] },
  { test: /\.SuperNavMenu\b/, name: "Selected", hashes: ["_1CKlUMeUypQ-"] },
  { test: /\.HomeBox\b/, name: "Bar", hashes: ["B9s47JCLQwQ-"] },
  { test: /\.HomeBox\b/, name: "Selected", hashes: ["_6EmfyQtVTZs-"] },
  { test: /\.TitleBarControls\b|\.TitleBar\b/, name: "Button", hashes: ["_3pKfin8hHyw-"], literal: true },
  { test: /\.AppDetailsMain\b/, name: "Title", hashes: ["nZIJPOo7vBM-", "zoEfwsUDm0I-", "MKX16W30XZ8-", "ZXO97Clwnps-"] },
  { test: /\.contextMenu\b|\.contextMenuContents\b/, name: "Separator", hashes: ["W3k-lO8dAVk-"], literal: true },
  { test: /\.contextMenuItem\b/, name: "Active", hashes: ["Pq2le673QzY-"], literal: true },
  { test: /\.NotificationsMenu\b/, name: "Header", hashes: ["cfYT-RvHPnk-", "vS6yjX02GxM-"] },
  { test: /\.NotificationsMenu\b/, name: "Title", hashes: ["YhW9H-T-Hto-", "rGhgUBylzyI-"] },
  { test: /\.NotificationsMenu\b/, name: "Icon", hashes: ["JWXZwNncFjE-", "X7vR4UwyQ10-", "_3goi7KFbrx8-"] },
  { test: /\.OverlayClock\b/, name: "Active", hashes: ["v03ibNX7nVI-"], literal: true },
  { test: /\.RecordingModeOption\b/, name: "Content", hashes: ["HBoQhL-6o2c-"] },
  { test: /\.RecordingModeOption\b/, name: "Body", hashes: ["gxf2EZ21nhE-"] },
  { test: /\.RecordingModeOption\b/, name: "Header", hashes: ["EuXRWFfTTiU-"] },
  { test: /\.BottomBar\b/, name: "Icon", hashes: ["zxdpjCqJYFQ-"] },
  { test: /\.TitleBarControls\b/, name: "Icon", hashes: ["JWXZwNncFjE-", "ve8pNw-6x4Y-", "zxdpjCqJYFQ-"] },
  { test: /\.LibraryHome\b/, name: "Container", hashes: ["jsz9DAW75D8-"] },
  { test: /\.Body\.ScrollContainer\b|\.ScrollContainer\.Body\b/, name: "Body", hashes: ["yrydBXQCfps-"] },
  { test: /\.AppDetailsMain\s*>\s*\.Container\s*>\s*\.Body\b/, name: "Body", hashes: ["cBpThHSPMCk-", "yrydBXQCfps-"] },
  { test: /\.AppDetailsMain\b.*\.Body\.WorkshopContainer\b/, name: "Body", hashes: ["K-7DagUlU0Q-", "_7Ul8rpgfZss-"] },
  { test: /\.LaunchOptionDialog\b/, name: "ListHeader", hashes: ["x5RCvDpIEl8-"] },
  { test: /\.LaunchOptionDialog\b/, name: "ListContainer", hashes: ["zyhbxDURg58-"] },
  { test: /\.LaunchOptionDialog\b/, name: "ListItem", hashes: ["G4ycl6iKjew-"] },
  { test: /\.LaunchOptionDialog\b/, name: "SeeProperties", hashes: ["lW4kCjxd4kA-"] },
  { test: /\.LaunchOptionDialog\b/, name: "PlayButton", hashes: ["WheQEuSrcjw-"] },
  { test: /\.LaunchOptionDialog\b/, name: "CancelButton", hashes: ["OZPm0WvYsbY-"] },
];

// --- 1. Sync Millennium ClassMap + Local Steam Co-occurrence Graph -----------
function buildCooccurrenceFromSteamUI(classMap) {
  const allHashes = new Set();
  for (const hs of Object.values(classMap)) for (const h of hs) allHashes.add(h);

  // adjacency: hash -> Set(co-occurring hashes in same JS CSS-module cluster OR same Valve CSS rule)
  const adj = new Map();
  const addLink = (set) => {
    if (set.size < 2 || set.size > 180) return;
    const arr = [...set];
    for (let i = 0; i < arr.length; i++) {
      let s = adj.get(arr[i]);
      if (!s) { s = new Set(); adj.set(arr[i], s); }
      for (let j = 0; j < arr.length; j++) if (i !== j) s.add(arr[j]);
    }
  };

  if (!fs.existsSync(STEAMUI_DIR)) return {};

  // A. Scan steamui/*.js for contiguous CSS-module hash blocks (within 1500 chars)
  for (const f of fs.readdirSync(STEAMUI_DIR)) {
    if (!f.endsWith(".js")) continue;
    const txt = fs.readFileSync(path.join(STEAMUI_DIR, f), "utf8");
    const hits = [];
    const re = /[`"']([A-Za-z0-9_-]{8,16}-)[`"']/g;
    let m;
    while ((m = re.exec(txt))) {
      if (allHashes.has(m[1])) hits.push({ h: m[1], pos: m.index });
    }
    if (!hits.length) continue;
    let cur = new Set([hits[0].h]);
    let lastPos = hits[0].pos;
    for (let i = 1; i < hits.length; i++) {
      if (hits[i].pos - lastPos <= 1500) {
        cur.add(hits[i].h);
        lastPos = hits[i].pos;
      } else {
        addLink(cur);
        cur = new Set([hits[i].h]);
        lastPos = hits[i].pos;
      }
    }
    addLink(cur);
  }

  // B. Scan steamui/css/*.css for Valve's exact multi-hash selectors
  const cssDir = path.join(STEAMUI_DIR, "css");
  if (fs.existsSync(cssDir)) {
    for (const f of fs.readdirSync(cssDir)) {
      if (!f.endsWith(".css")) continue;
      const txt = fs.readFileSync(path.join(cssDir, f), "utf8");
      for (const blk of txt.split("}")) {
        const idx = blk.indexOf("{");
        if (idx < 0) continue;
        const ms = blk.slice(0, idx).match(/\.[A-Za-z0-9_-]{8,16}-/g);
        if (!ms || ms.length < 2) continue;
        const hs = new Set();
        for (const tok of ms) {
          const h = tok.slice(1);
          if (allHashes.has(h)) hs.add(h);
        }
        addLink(hs);
      }
    }
  }

  // Serialize compactly: only store edges involving ambiguous classes (hashes.length >= 4)
  const ambiguousHashes = new Set();
  for (const hs of Object.values(classMap)) {
    if (hs.length >= 4) for (const h of hs) ambiguousHashes.add(h);
  }
  const out = {};
  for (const [h, peers] of adj.entries()) {
    const keep = [...peers].filter(p => ambiguousHashes.has(p));
    if (keep.length) out[h] = keep;
  }
  return out;
}

async function syncClassMapFromCdp() {
  const targets = await (await fetch(CDP_URL)).json();
  const steam = targets.find(t => t.type === "page" && t.title === "Steam");
  if (!steam) throw new Error("Main Steam window not found on CDP " + CDP_URL);

  const ws = new WebSocket(steam.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message));
      else res(m.result);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const evalRes = await send("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `(async () => {
      const base = "https://millennium.host/v1/themes/Faded/";
      const texts = {};
      async function crawl(rel, seen = new Set()) {
        const url = new URL(rel, base).href;
        if (seen.has(url)) return;
        seen.add(url);
        const r = await fetch(url);
        if (!r.ok) return;
        const txt = await r.text();
        texts[url.replace(base, "")] = txt;
        const re = /@import\\s+url\\(["']?([^"')]+)["']?\\)\\s*;/g;
        let m;
        while ((m = re.exec(txt))) {
          const child = new URL(m[1], url).href;
          if (child.startsWith(base)) await crawl(child.replace(base, ""), seen);
        }
      }
      await crawl("main.css");
      await crawl("main-client.css");
      await crawl("main-friends-src.css");
      await crawl("main-modal-src.css");
      await crawl("webkit.css");
      await crawl("popup.css");
      await crawl("login.css");
      return texts;
    })()`,
  });
  ws.close();
  if (evalRes.exceptionDetails) {
    throw new Error(evalRes.exceptionDetails.exception?.description || evalRes.exceptionDetails.text);
  }

  const texts = evalRes.result.value || {};
  const map = {};
  const re = /:is\(\.([A-Za-z_][A-Za-z0-9_-]*),((?:\.[A-Za-z0-9_-]+,?)+)\)/g;
  for (const txt of Object.values(texts)) {
    let m;
    while ((m = re.exec(txt))) {
      const name = m[1];
      const hashes = m[2].split(",").map(s => s.trim().replace(/^\./, "")).filter(Boolean);
      if (!hashes.length) continue;
      if (!map[name] || hashes.length > map[name].length) {
        map[name] = [...new Set(hashes)];
      }
    }
  }
  const sorted = Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)));
  const cooc = buildCooccurrenceFromSteamUI(sorted);
  fs.writeFileSync(
    MAP_PATH,
    JSON.stringify({ syncedAt: new Date().toISOString(), count: Object.keys(sorted).length, map: sorted, cooc }, null, 2),
    "utf8"
  );
  console.log(`[sync] Saved ${Object.keys(sorted).length} class mappings + ${Object.keys(cooc).length} co-occurrence anchors to ${path.relative(ROOT, MAP_PATH)}`);
  return { map: sorted, cooc };
}

function loadClassData() {
  if (!fs.existsSync(MAP_PATH)) return null;
  const data = JSON.parse(fs.readFileSync(MAP_PATH, "utf8"));
  if (!data.map) return null;
  if (!data.cooc) data.cooc = buildCooccurrenceFromSteamUI(data.map);
  return { map: data.map, cooc: data.cooc };
}

// --- 2. url(%23...)-Safe @import Inliner --------------------------------------
function rewriteSafeUrls(css, fromFileDir, outDir = ROOT) {
  if (fromFileDir === outDir) return css;
  return css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, quote, rawUrl) => {
    const u = rawUrl.trim();
    // NEVER touch data URIs, fragment refs (# or %23), http/https, root-relative, or CSS vars!
    if (/^(?:data:|https?:|#|%23|\/|var\()/i.test(u)) return full;
    const abs = path.resolve(fromFileDir, u);
    let rel = path.relative(outDir, abs).replace(/\\/g, "/");
    if (!rel.startsWith(".")) rel = "./" + rel;
    return `url(${quote}${rel}${quote})`;
  });
}

function stripComments(css) {
  let out = "";
  let inStr = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (inStr) {
      out += c;
      if (c === "\\" && i + 1 < css.length) { out += css[++i]; continue; }
      if (c === inStr) inStr = "";
      continue;
    }
    if (c === '"' || c === "'") { inStr = c; out += c; continue; }
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      if (end < 0) break;
      i = end + 1;
      continue;
    }
    out += c;
  }
  return out;
}

function inlineEntry(entryRel, seen = new Set(), outDir = ROOT, skipFiles = null) {
  const normEntry = entryRel.replace(/\\/g, "/");
  if (skipFiles && skipFiles.has(normEntry)) return [];
  const full = path.resolve(ROOT, entryRel);
  if (seen.has(full)) return [];
  seen.add(full);
  if (!fs.existsSync(full)) throw new Error("Missing CSS file: " + entryRel);

  const raw = fs.readFileSync(full, "utf8");
  const clean = stripComments(raw);
  const dir = path.dirname(full);
  const chunks = [];
  const importRe = /@import\s+url\(\s*['"]?([^'")]+)['"]?\s*\)\s*;/g;

  let lastIdx = 0;
  let m;
  while ((m = importRe.exec(clean))) {
    const before = clean.slice(lastIdx, m.index).trim();
    if (before) chunks.push({ file: normEntry, css: rewriteSafeUrls(before, dir, outDir) });
    const childRel = path.relative(ROOT, path.resolve(dir, m[1])).replace(/\\/g, "/");
    chunks.push(...inlineEntry(childRel, seen, outDir, skipFiles));
    lastIdx = importRe.lastIndex;
  }
  const rest = clean.slice(lastIdx).trim();
  if (rest) chunks.push({ file: normEntry, css: rewriteSafeUrls(rest, dir, outDir) });
  return chunks;
}

// --- 3. CSS Parser & Selector Optimizer ---------------------------------------
function splitTopLevel(str, sep) {
  const out = [];
  let depth = 0, cur = "", inStr = "";
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (inStr) {
      cur += c;
      if (c === "\\" && i + 1 < str.length) { cur += str[++i]; continue; }
      if (c === inStr) inStr = "";
      continue;
    }
    if (c === '"' || c === "'") { inStr = c; cur += c; continue; }
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    if (c === sep && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else {
      cur += c;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function findMatchingParen(s, openIdx) {
  let d = 0, inStr = "";
  for (let i = openIdx; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (c === "\\" && i + 1 < s.length) { i++; continue; }
      if (c === inStr) inStr = "";
      continue;
    }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if (c === "(") d++;
    else if (c === ")") { d--; if (d === 0) return i; }
  }
  return -1;
}

function parseCss(css) {
  const nodes = [];
  let i = 0, n = css.length;
  while (i < n) {
    while (i < n && /\s/.test(css[i])) i++;
    if (i >= n) break;
    let open = -1, semi = -1, inStr = "", parenDepth = 0;
    for (let j = i; j < n; j++) {
      const c = css[j];
      if (inStr) {
        if (c === "\\" && j + 1 < n) { j++; continue; }
        if (c === inStr) inStr = "";
        continue;
      }
      if (c === '"' || c === "'") { inStr = c; continue; }
      if (c === "(") parenDepth++;
      else if (c === ")") parenDepth--;
      if (parenDepth === 0) {
        if (c === "{") { open = j; break; }
        if (c === ";") { semi = j; break; }
      }
    }
    if (semi >= 0 && (open < 0 || semi < open)) {
      nodes.push({ type: "atstmt", text: css.slice(i, semi + 1).trim() });
      i = semi + 1;
      continue;
    }
    if (open < 0) break;
    let d = 0, close = -1;
    inStr = "";
    for (let j = open; j < n; j++) {
      const c = css[j];
      if (inStr) {
        if (c === "\\" && j + 1 < n) { j++; continue; }
        if (c === inStr) inStr = "";
        continue;
      }
      if (c === '"' || c === "'") { inStr = c; continue; }
      if (c === "{") d++;
      else if (c === "}") { d--; if (d === 0) { close = j; break; } }
    }
    if (close < 0) break;
    const prelude = css.slice(i, open).trim();
    const inner = css.slice(open + 1, close).trim();
    if (prelude.startsWith("@")) {
      if (/^@(?:media|supports|container|layer|scope|document)\b/i.test(prelude)) {
        nodes.push({ type: "atblock", prelude, children: parseCss(inner) });
      } else {
        nodes.push({ type: "atraw", prelude, body: inner });
      }
    } else {
      nodes.push({ type: "rule", selector: prelude, body: inner });
    }
    i = close + 1;
  }
  return nodes;
}

const RE_WEBKIT_ONLY = /(?:\.faded-market\b|\.faded-points\b|\.faded-newshub\b|\.faded-comm-[a-z-]+\b|(?<!:not\()\.faded-profile-(?:seamless|static|animated)\b|\.MillenniumWindow_SteamBrowser\b|\.faded-search-(?:view-toggle|grid)\b|#BG_top(?:_workshop)?\b|#games_list_public\b|\.games_list_separator\b|#tabcontent_inventory\b|#inventories\b|\.inventory_iteminfo\b|#iteminfo[01]\b|\.item_desc_content\b|\.workshop_home_content\b|\.workshopItem|\.game_area_purchase_game\b|\.creatorsBlock\b|\.rightDetailsBlock\b|\.newmodal\b|#modalContent\b|\.report_profile_ctn\b|\bbody\.events_hub\b|\bbody\.v6\b|#hltb-store-data\b)/;
const RE_POPUP_ONLY = /(?:(?<!:not\()\.ContextMenuPopup\b|\[class\*="_Supernav"\]|\.(?:NotificationsMenu|Notifications_Menu|AccountMenuPopup|Account_Menu|AddGameMenu|faded-addgame-popup)\b|\.faded-menu-(?:open|js|anim-)|\[data-faded-menu-anim=|\[data-restart-steam-root-item|\.contextMenu(?:\.ready)?:has\(\.DialogHeader\))/;
const RE_FRIENDS_ONLY = /(?:html\.friendsui-container\b|\.MillenniumWindow_FriendsList\b|\.faded-friends-list\b|\.rcp-)/;
const RE_LIB_ONLY = /(?:\.LeftListSizableContainer\b|#gd-rail\b|#gd-art(?:-prev)?\b|#faded-topbar-media\b|\.MainPanel\b|\.AppDetails(?:Main|TransitionGroup|OverviewPanel|Section)\b|\.ActivityFeedContainer\b|\.CommunityContentContainer\b|\.ReactVirtualized__List\b|\.HomeBox\b|\.PlayButtonContainer\b|\.gd-(?:play|cont-ach|continue|fortnight-bar)\b|\.DetailsProgressBar\b|\.AchievementProgress\b|\.AchievementsPageContainer\b|\.LibraryItemActionButton\b|\.AdvancedSearchPane\b|\.AppPortraitHover\b|\.ScrollToTopButton\b|\.RootMenuBar\b|\.MillenniumWindow_MainSteamWindow\b|\.MillenniumWindow_SteamBrowser\b|#hltb-for-millennium\b|\.autoclaim-toolbar|\.faded-autoclaim\b|\.TopBar\b|\.BrowserWrapper\b|\.extensions-bar-container\b)/;
const RE_SETTINGS_ONLY = /(?:\.MillenniumSettings\b|\.MillenniumDesktopSidebar\b|\.PagedSettingsDialog\b|\.MillenniumWindow_Settings\b)/;

// Classes that appear literally in Steam's Login DOM and have unrelated 13-48 hash Library unions
const LOGIN_LITERAL_ONLY = new Set(["Icon", "Name", "Highlight"]);

function shouldDropSelector(sel, mode) {
  if (mode === "popup") {
    if (RE_WEBKIT_ONLY.test(sel) || RE_FRIENDS_ONLY.test(sel) || RE_LIB_ONLY.test(sel) || RE_SETTINGS_ONLY.test(sel)) return true;
    if (/\.ModalDialogPopup\b|\.extension-card\b|\.extension-main\b/.test(sel)) return true;
  }
  if (mode === "client") {
    if (RE_WEBKIT_ONLY.test(sel) || RE_FRIENDS_ONLY.test(sel) || RE_POPUP_ONLY.test(sel)) return true;
    if (/\.ModalDialogPopup\b/.test(sel)) return true;
  }
  if (mode === "modal") {
    if (RE_WEBKIT_ONLY.test(sel) || RE_FRIENDS_ONLY.test(sel) || RE_POPUP_ONLY.test(sel) || RE_LIB_ONLY.test(sel)) return true;
  }
  if (mode === "friends") {
    if (RE_WEBKIT_ONLY.test(sel) || RE_POPUP_ONLY.test(sel) || RE_LIB_ONLY.test(sel) || RE_SETTINGS_ONLY.test(sel)) return true;
    if (/\.ModalDialogPopup\b/.test(sel)) return true;
  }
  if (mode === "webkit") {
    if (RE_FRIENDS_ONLY.test(sel) || RE_POPUP_ONLY.test(sel) || RE_LIB_ONLY.test(sel) || RE_SETTINGS_ONLY.test(sel)) return true;
    if (/(?:\.ModalDialogPopup\b|(?<!:not\()\.HoverPopup\b|\bbody\.DesktopUI\b|\.ContentFrame\s+\.BrowserWrapper\s*>\s*\.URLBar\b|\.LocalContentContainer\s*>\s*\.URLBarReplacement\b|\.extension-card\b|\.extension-main\b|\.contextMenu\b)/.test(sel)) return true;
  }
  if (mode === "login") {
    if (RE_WEBKIT_ONLY.test(sel) || RE_FRIENDS_ONLY.test(sel) || RE_POPUP_ONLY.test(sel) || RE_LIB_ONLY.test(sel) || RE_SETTINGS_ONLY.test(sel)) return true;
    if (/(?:\.ModalDialogPopup\b|(?<!:not\()\.HoverPopup\b|(?<!:not\()\.DesktopToastContainer\b|\.faded-topbar-mp\b|\.SuperNav\b|\.TitleBarControls\b|\.GenericConfirmDialog\b|\.faded-pin-|\.DialogDropDown\b|\.CompatDropDown\b|\.DialogDropDownMenu\b|\.SliderControl\b|\.Shared_Radio_Group\b|\.LaunchOptionDialog\b|\.OverlayClock\b|\.ModalOverlayContent\b|\bbody\.DesktopUI\b)/.test(sel)) return true;
  }
  return false;
}

// Extract all readable class tokens from a single selector (for co-occurrence anchor narrowing)
function extractClassTokens(sel) {
  const tokens = [];
  let inStr = "", bracketDepth = 0;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (inStr) {
      if (c === "\\" && i + 1 < sel.length) { i++; continue; }
      if (c === inStr) inStr = "";
      continue;
    }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if (c === "[") { bracketDepth++; continue; }
    if (c === "]") { bracketDepth = Math.max(0, bracketDepth - 1); continue; }
    if (c === "." && bracketDepth === 0) {
      const m = /^[A-Za-z_][A-Za-z0-9_-]*/.exec(sel.slice(i + 1));
      if (m) { tokens.push(m[0]); i += m[0].length; }
    }
  }
  return tokens;
}

function resolveHashesForToken(name, fullSel, selTokens, classMap, cooc, mode) {
  const all = classMap[name];
  if (!all || !all.length) return null;

  if (mode === "webkit") {
    if (WEBKIT_LITERAL_ONLY.has(name)) return { literalOnly: true };
    return { hashes: all, literal: false };
  }

  if (mode === "login" || mode === "preloader") {
    if (LOGIN_LITERAL_ONLY.has(name)) return { literalOnly: true };
    if (all.length > 10) return { literalOnly: true };
    return { hashes: all, literal: true };
  }

  // 1. Verified cross-module context overrides first
  for (const ov of CONTEXT_OVERRIDES) {
    if (ov.name === name && ov.test.test(fullSel)) {
      if (ov.literalOnly) return { literalOnly: true };
      return { hashes: ov.hashes, literal: Boolean(ov.literal) };
    }
  }

  // 2. Automatic co-occurrence narrowing for ambiguous classes (>= 4 hashes)
  //    using specific anchor classes (1-3 hashes) in the SAME selector!
  let narrowed = all;
  if (all.length >= 4 && cooc) {
    const targetSet = new Set(all);
    const matched = new Set();
    for (const tok of selTokens) {
      if (tok === name) continue;
      const anchorHashes = classMap[tok];
      if (!anchorHashes || anchorHashes.length > 5) continue;
      for (const ah of anchorHashes) {
        const peers = cooc[ah];
        if (!peers) continue;
        for (const p of peers) {
          if (targetSet.has(p)) matched.add(p);
        }
      }
    }
    if (matched.size > 0 && matched.size < all.length) {
      narrowed = [...matched];
    }
  }

  const keepLiteral = CLIENT_HASHLESS_LITERALS.has(name);
  return { hashes: narrowed, literal: keepLiteral };
}

function rewriteSelectorClasses(sel, classMap, cooc, mode) {
  const selTokens = extractClassTokens(sel);
  let out = "";
  let inStr = "";
  let bracketDepth = 0;

  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (inStr) {
      out += c;
      if (c === "\\" && i + 1 < sel.length) { out += sel[++i]; continue; }
      if (c === inStr) inStr = "";
      continue;
    }
    if (c === '"' || c === "'") { inStr = c; out += c; continue; }
    if (c === "[") { bracketDepth++; out += c; continue; }
    if (c === "]") { bracketDepth = Math.max(0, bracketDepth - 1); out += c; continue; }

    if (c === "." && bracketDepth === 0) {
      const m = /^[A-Za-z_][A-Za-z0-9_-]*/.exec(sel.slice(i + 1));
      if (m) {
        const name = m[0];
        const info = resolveHashesForToken(name, sel, selTokens, classMap, cooc, mode);
        if (info) {
          if (info.literalOnly) {
            out += `[class~="${name}"]`;
          } else {
            const parts = info.hashes.map(h => `.${h}`);
            if (info.literal) parts.push(`[class~="${name}"]`);
            if (parts.length === 1) out += parts[0];
            else out += `:is(${parts.join(",")})`;
          }
          i += name.length;
          continue;
        }
      }
    }
    out += c;
  }
  return out;
}

// Flatten rightmost :is(...) into comma-separated O(1) class hash buckets.
// Guards against selector explosion: skips cloning huge prefixes (>12 branches or :has() prefixes).
function flattenRightmostIs(sel) {
  let depth = 0, lastComb = -1, inStr = "";
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (inStr) {
      if (c === "\\" && i + 1 < sel.length) { i++; continue; }
      if (c === inStr) inStr = "";
      continue;
    }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth === 0 && (c === " " || c === ">" || c === "+" || c === "~")) lastComb = i;
  }

  const prefix = sel.slice(0, lastComb + 1);
  const tail = sel.slice(lastComb + 1);

  let isPos = -1, d = 0;
  for (let i = 0; i < tail.length; i++) {
    if (tail[i] === "(" || tail[i] === "[") d++;
    else if (tail[i] === ")" || tail[i] === "]") d--;
    else if (d === 0 && tail.startsWith(":is(", i)) { isPos = i; break; }
  }
  if (isPos < 0) return [sel];

  const closePos = findMatchingParen(tail, isPos + 3);
  if (closePos < 0) return [sel];
  const before = tail.slice(0, isPos);
  const after = tail.slice(closePos + 1);

  // Check if the rightmost compound already has a concrete .class or #id OUTSIDE :is()/:not()/:has().
  // If NOT, Blink drops the rule into its universal bucket — so flatten up to 64 branches!
  const stripParens = s => {
    let r = "", pd = 0;
    for (const ch of s) { if (ch === "(") pd++; else if (ch === ")") pd = Math.max(0, pd - 1); else if (pd === 0) r += ch; }
    return r;
  };
  const outside = stripParens(before + after);
  const hasConcreteBucketKey = /(?:\.[A-Za-z_-]|#[A-Za-z_-])/.test(outside);

  // Never clone a :has() prefix across many branches; otherwise aggressively flatten unbucketed tails
  const maxBranches = prefix.includes(":has(")
    ? 3
    : (!hasConcreteBucketKey && prefix.length <= 220 ? 64 : (prefix.length > 260 ? 6 : 16));

  const inner = tail.slice(isPos + 4, closePos);
  const alts = splitTopLevel(inner, ",");
  if (!alts.length || alts.length > maxBranches) return [sel];

  const expanded = alts.map(a => prefix + before + a + after);

  // Flatten a second rightmost :is() only when total stays <= 16
  if (expanded.length <= 6 && expanded.some(x => x.slice(prefix.length).includes(":is("))) {
    const next = [];
    for (const item of expanded) next.push(...flattenRightmostIs(item));
    if (next.length <= 16) return next;
  }
  return expanded;
}

// Strip WebKit/Friends/Login-only custom properties from color-mode-vars.css in client mode
function filterBodyDecls(body, chunkFile, mode) {
  if (mode === "client" && chunkFile === "color-mode-vars.css") {
    return body
      .split("\n")
      .filter(line => !/^\s*--(?:fm-|fc-|nh-|pt-|faded-fl-|faded-store-|faded-explore-|faded-login-|faded-price-)/.test(line))
      .join("\n");
  }
  return body;
}

// Drop unreferenced @keyframes in client/login modes (e.g. popup-only menu animations in main-client-fast.css)
function pruneDeadKeyframes(cssText, mode) {
  if (mode !== "client" && mode !== "login") return { css: cssText, pruned: 0 };
  const ast = parseCss(cssText);
  const nonKfText = [];
  for (const node of ast) {
    if (node.type === "atraw" && /^@keyframes\b/i.test(node.prelude)) continue;
    if (node.type === "rule") nonKfText.push(node.body);
    else if (node.type === "atblock") {
      const collect = (arr) => {
        for (const c of arr) {
          if (c.type === "rule") nonKfText.push(c.body);
          else if (c.type === "atblock") collect(c.children);
        }
      };
      collect(node.children);
    }
  }
  const haystack = nonKfText.join("\n");
  let pruned = 0;
  const out = cssText.replace(/@keyframes\s+([A-Za-z0-9_-]+)\s*\{[\s\S]*?\n\}(?:\r?\n)?/g, (full, name) => {
    const re = new RegExp(`\\b${name}\\b`);
    if (!re.test(haystack)) {
      pruned++;
      return "";
    }
    return full;
  });
  return { css: out, pruned };
}

function compileNodes(nodes, classMap, cooc, mode, stats, seenKeyframes = new Set(), chunkFile = "", selFilter = null) {
  const out = [];
  let prevRuleKey = "";
  for (const node of nodes) {
    if (node.type === "atstmt") {
      if (!selFilter || selFilter(null, node)) out.push(node.text);
      prevRuleKey = "";
    } else if (node.type === "atraw") {
      if (selFilter && !selFilter(null, node)) continue;
      const text = `${node.prelude} {\n${node.body}\n}`;
      if (/^@keyframes\b/i.test(node.prelude)) {
        const kfKey = `${node.prelude.replace(/\s+/g, " ")}|${node.body.replace(/\s+/g, " ")}`;
        if (seenKeyframes.has(kfKey)) { stats.droppedDups++; continue; }
        seenKeyframes.add(kfKey);
      }
      out.push(text);
      prevRuleKey = "";
    } else if (node.type === "atblock") {
      const inner = compileNodes(node.children, classMap, cooc, mode, stats, seenKeyframes, chunkFile, selFilter);
      if (inner.length) {
        out.push(`${node.prelude} {\n${inner.join("\n")}\n}`);
        prevRuleKey = "";
      }
    } else if (node.type === "rule") {
      const rawSels = splitTopLevel(node.selector, ",");
      const keptSels = [];
      const seenSel = new Set();
      for (const s of rawSels) {
        const norm = s.replace(/\s+/g, " ").trim();
        if (!norm) continue;
        if (shouldDropSelector(norm, mode)) { stats.droppedSels++; continue; }
        if (selFilter && !selFilter(norm, node)) continue;
        const rewritten = rewriteSelectorClasses(norm, classMap, cooc, mode);
        const flat = mode === "preloader" ? [rewritten] : flattenRightmostIs(rewritten);
        for (const f of flat) {
          if (!seenSel.has(f)) {
            seenSel.add(f);
            keptSels.push(f);
          } else {
            stats.droppedDups++;
          }
        }
      }
      if (!keptSels.length) continue;
      const bodyFiltered = filterBodyDecls(node.body, chunkFile, mode);
      const selJoined = keptSels.join(",\n");
      const ruleKey = `${selJoined}|${bodyFiltered.replace(/\s+/g, " ").trim()}`;
      if (ruleKey === prevRuleKey) { stats.droppedDups++; continue; }
      prevRuleKey = ruleKey;
      stats.rules++;
      out.push(`${selJoined} {\n  ${bodyFiltered}\n}`);
    }
  }
  return out;
}

// --- 4. Verification Guards ---------------------------------------------------
function verifyOutput(outRel, css, mode) {
  const clean = stripComments(css).replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
  let d = 0, min = 0;
  for (const ch of clean) {
    if (ch === "{") d++;
    else if (ch === "}") { d--; if (d < min) min = d; }
  }
  if (d !== 0 || min < 0) {
    throw new Error(`[VERIFY FAIL] Brace imbalance in ${outRel}: end=${d}, min=${min}`);
  }
  if (/url\(\s*['"]?\.\/%23/i.test(css)) {
    throw new Error(`[VERIFY FAIL] Corrupted url("./%23...") detected in ${outRel}!`);
  }
  const isCount = (clean.match(/:is\(/g) || []).length;
  const hasCount = (clean.match(/:has\(/g) || []).length;
  const attrCount = (clean.match(/\[class~="/g) || []).length;
  if (mode === "client" && /html\.ModalDialogPopup:has\(/i.test(clean)) {
    throw new Error(`[VERIFY FAIL] Root html.ModalDialogPopup:has() leaked into ${outRel}`);
  }
  const bfBlur = (clean.match(/backdrop-filter\s*:\s*blur\(/gi) || []).length;
  if (bfBlur > 0) {
    throw new Error(`[VERIFY FAIL] Live backdrop-filter: blur( detected in ${outRel}: ${bfBlur}`);
  }
  return { kb: +(css.length / 1024).toFixed(1), isCount, hasCount, attrCount, bfBlur };
}

// --- 5. WebKit Route-Split Classifier ("When in doubt, keep in Core") --------
const WEBKIT_CORE_FILES = new Set([
  "colors.css", "dynamic-accent.css", "color-mode-vars.css",
  "tokens.css", "tokens-full.css", "tokens-webkit.css", "webkit-minimal.css",
  "base.css", "background.css",
  "components/button.css", "components/input.css",
  "components/web-modal.css", "components/url-capsule.css",
]);
const WEBKIT_STORE_FILES = new Set([
  "sections/store-home.css", "sections/store-explore.css",
  "sections/store-search.css", "sections/store-wishlist.css",
  "sections/store-checkout.css", "sections/store-app.css",
  "sections/store-newshub.css", "sections/store-points.css",
  "sections/plugins.css",
]);
const WEBKIT_MARKET_FILES = new Set([
  "sections/community-market.css", "sections/community-multibuy.css",
]);
const WEBKIT_COMMUNITY_FILES = new Set([
  "sections/community-profile.css", "sections/community-inventory.css",
  "sections/community-gamecards.css", "sections/community-workshop.css",
  "sections/community-notifications.css", "sections/content.css",
]);

function classifyWebkitAtNode(chunkFile) {
  if (WEBKIT_CORE_FILES.has(chunkFile) || chunkFile === "webkit.css" || chunkFile === "color-mode.css") return "core";
  if (WEBKIT_STORE_FILES.has(chunkFile) || chunkFile === "sections/store.css" || chunkFile === "selectors-webkit.css") return "store";
  if (WEBKIT_MARKET_FILES.has(chunkFile)) return "market";
  if (WEBKIT_COMMUNITY_FILES.has(chunkFile) || chunkFile === "sections/community.css") return "community";
  return "core";
}

function classifyWebkitSelector(chunkFile, normSel) {
  if (WEBKIT_CORE_FILES.has(chunkFile)) return "core";
  if (WEBKIT_STORE_FILES.has(chunkFile)) return "store";
  if (WEBKIT_MARKET_FILES.has(chunkFile)) return "market";
  if (WEBKIT_COMMUNITY_FILES.has(chunkFile)) return "community";

  if (chunkFile === "webkit.css") {
    if (/\bhtml\.faded-store-ssr\b/.test(normSel)) return "store";
    return "core";
  }
  if (chunkFile === "color-mode.css") {
    if (/\.faded-points\s+body\.v6\.rewards\b|\.faded-newshub\s+body\.events_hub\b|\.faded-search-(?:view-toggle|grid)\b/.test(normSel)) return "store";
    if (/(?:#games_list_public\b|\.games_list_separator\b|#tabcontent_inventory\b|#inventories\b|\.inventory_iteminfo\b|#iteminfo[01]\b|\.item_desc_content\b|#BG_top_workshop\b|\.workshop_home_content\b|\.faded-comm-(?:workshop|filedetails)\b|\.workshopItem|\.creatorsBlock\b|\.rightDetailsBlock\b)/.test(normSel)) return "community";
    // Shared core flat rules (canvas, .newmodal, #modalContent.modal_frame, .game_area_purchase_game, buttons)
    return "core";
  }
  if (chunkFile === "sections/store.css") {
    // Shared body.v6 variables & transparent canvas reset (used by help.steampowered.com & secondary v6 pages)
    if (/^:root\s+body\.v6$|^html\s+body\.v6\.v6\.v6$/.test(normSel)) return "core";
    return "store";
  }
  if (chunkFile === "sections/community.css") {
    // Shared WebKit shell: #global_header, .miniprofile_hover, .community_tooltip/.jsTooltip, #footer
    if (/(?:#global_header\b|\.miniprofile_hover\b|\.miniprofile_(?:container|playersection|gamesection|featuredcontainer|playtimesection)\b|\.(?:community_tooltip|jsTooltip)\b|\.faded-speed-defs\b|\.shared_autocollapse_|^html\s+body\.(?:flat_page|v6)\s+#footer$|^html\s+#footer(?:_spacer|\b))/.test(normSel)) return "core";
    return "community";
  }
  if (chunkFile === "selectors-webkit.css") {
    if (/footer\.TT1_g1XWXbbLgxOPIpczV\b|\.ModalOverlayContent\b/.test(normSel)) return "core";
    if (/(?:body\.profile_edit_page\b|\.(?:X9bYNT3rKpg6L1Cgq45pG|_1xwi06sEKXpwIpZcgHle_h|_2N55HNCo3jLIzL6RNNlRUo|_1HjkZ3ooQw-4TV518YPtvp|_2s393FLIe2l5quVJHoS53K)\b)/.test(normSel)) return "community";
    return "store";
  }
  return "core";
}

// --- 6. Main Build Targets & skin.json Verification ---------------------------
const PRELOADERS = ["aurora", "frame", "glitter", "hacknet", "horizon", "orbits", "terminal"];

const TARGETS = [
  { entry: "main-client.css",      out: "main-client-fast.css", mode: "client" },
  { entry: "main-friends-src.css", out: "main-friends.css",     mode: "friends" },
  { entry: "main-modal-src.css",   out: "main-modal.css",       mode: "modal" },
  { entry: "popup.css",            out: "popup-fast.css",       mode: "popup" },
  { entry: "login.css",            out: "login-fast.css",       mode: "login", skipFiles: new Set(["selectors.css"]) },
  ...PRELOADERS.map(name => ({
    entry: `options/preloader-${name}.css`,
    out: `options/preloader-${name}-fast.css`,
    mode: "preloader",
  })),
];

const WEBKIT_BUCKETS = [
  { id: "core",      out: "webkit-core-fast.css",      desc: "Steam-WebKit shared core" },
  { id: "store",     out: "webkit-store-fast.css",     desc: "store/checkout.steampowered.com (incl. Wishlist)" },
  { id: "market",    out: "webkit-market-fast.css",    desc: "steamcommunity.com/market* (SPA-unified)" },
  { id: "community", out: "webkit-community-fast.css", desc: "steamcommunity.com non-market" },
];

function verifySkinJsonCssPaths() {
  const skinPath = path.join(ROOT, "skin.json");
  const skin = JSON.parse(fs.readFileSync(skinPath, "utf8"));
  const refs = new Set();
  if (skin.RootColors) refs.add(skin.RootColors);
  if (skin["Steam-WebKit"]) refs.add(skin["Steam-WebKit"]);
  if (skin.Conditions) {
    for (const cond of Object.values(skin.Conditions)) {
      if (!cond.values) continue;
      for (const val of Object.values(cond.values)) {
        if (val?.TargetCss?.src) refs.add(val.TargetCss.src);
      }
    }
  }
  if (Array.isArray(skin.Patches)) {
    for (const p of skin.Patches) {
      if (p?.TargetCss) refs.add(p.TargetCss);
    }
  }
  const missing = [];
  const withBom = [];
  for (const rel of refs) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) {
      missing.push(rel);
      continue;
    }
    const buf = fs.readFileSync(abs);
    if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) {
      withBom.push(rel);
    }
  }
  if (missing.length) {
    throw new Error(`[VERIFY FAIL] Missing CSS paths in skin.json: ${missing.join(", ")}`);
  }
  if (withBom.length) {
    throw new Error(`[VERIFY FAIL] UTF-8 BOM detected in skin.json CSS files: ${withBom.join(", ")}`);
  }
  console.log(`[build-fast-css] Verified ${refs.size}/${refs.size} skin.json CSS paths exist on disk (0 missing, 0 BOM).`);
}

async function main() {
  const forceSync = process.argv.includes("--sync");
  let data = forceSync ? null : loadClassData();
  if (!data) data = await syncClassMapFromCdp();
  const { map: classMap, cooc } = data;

  const totalTargets = TARGETS.length + WEBKIT_BUCKETS.length;
  console.log(`\n[build-fast-css] Compiling ${totalTargets} bundles (${Object.keys(classMap).length} mappings, ${Object.keys(cooc).length} co-occurrence anchors)...`);

  // A. Standard window & login targets
  for (const t of TARGETS) {
    const outPath = path.join(ROOT, t.out);
    const outDir = path.dirname(outPath);
    const chunks = inlineEntry(t.entry, new Set(), outDir, t.skipFiles || null);
    const stats = { rules: 0, droppedSels: 0, droppedDups: 0 };
    const seenKeyframes = new Set();
    const header = [
      `/* AUTO-GENERATED by tools/build-fast-css.mjs — DO NOT EDIT DIRECTLY.`,
      `   Source: ${t.entry} | Mode: ${t.mode} | url(%23...)-safe | Blink O(1) class buckets. */`,
      "",
    ];
    const body = [];
    for (const ch of chunks) {
      const ast = parseCss(ch.css);
      const compiled = compileNodes(ast, classMap, cooc, t.mode, stats, seenKeyframes, ch.file);
      if (compiled.length) {
        body.push(`/* --- ${ch.file} --- */`);
        body.push(compiled.join("\n"));
      }
    }
    let finalCss = header.join("\n") + body.join("\n\n") + "\n";
    const prunedInfo = pruneDeadKeyframes(finalCss, t.mode);
    finalCss = prunedInfo.css;
    const v = verifyOutput(t.out, finalCss, t.mode);
    fs.writeFileSync(outPath, finalCss, "utf8");
    console.log(
      `  ${t.out.padEnd(36)} ${String(v.kb).padStart(6)} KB | rules=${String(stats.rules).padStart(4)} | :is()=${String(v.isCount).padStart(4)} | :has()=${String(v.hasCount).padStart(2)} | [class~=]=${String(v.attrCount).padStart(4)} | dropped=${stats.droppedSels} | dups=${stats.droppedDups}${prunedInfo.pruned ? ` | deadKf=${prunedInfo.pruned}` : ""}`
    );
  }

  // B. Route-split WebKit targets from webkit.css (100% deterministic, zero-loss partition)
  const webkitChunks = inlineEntry("webkit.css", new Set(), ROOT, null);
  const parsedWebkitChunks = webkitChunks.map(ch => ({ file: ch.file, ast: parseCss(ch.css) }));
  for (const bucket of WEBKIT_BUCKETS) {
    const stats = { rules: 0, droppedSels: 0, droppedDups: 0 };
    const seenKeyframes = new Set();
    const header = [
      `/* AUTO-GENERATED by tools/build-fast-css.mjs — DO NOT EDIT DIRECTLY.`,
      `   Source: webkit.css (${bucket.desc}) | Mode: webkit-${bucket.id} | url(%23...)-safe. */`,
      "",
    ];
    const body = [];
    for (const ch of parsedWebkitChunks) {
      const selFilter = (normSel) => {
        if (normSel === null) return classifyWebkitAtNode(ch.file) === bucket.id;
        return classifyWebkitSelector(ch.file, normSel) === bucket.id;
      };
      const compiled = compileNodes(ch.ast, classMap, cooc, "webkit", stats, seenKeyframes, ch.file, selFilter);
      if (compiled.length) {
        body.push(`/* --- ${ch.file} --- */`);
        body.push(compiled.join("\n"));
      }
    }
    const finalCss = header.join("\n") + body.join("\n\n") + "\n";
    const v = verifyOutput(bucket.out, finalCss, "webkit");
    fs.writeFileSync(path.join(ROOT, bucket.out), finalCss, "utf8");
    console.log(
      `  ${bucket.out.padEnd(36)} ${String(v.kb).padStart(6)} KB | rules=${String(stats.rules).padStart(4)} | :is()=${String(v.isCount).padStart(4)} | :has()=${String(v.hasCount).padStart(2)} | [class~=]=${String(v.attrCount).padStart(4)} | dropped=${stats.droppedSels} | dups=${stats.droppedDups}`
    );
  }

  verifySkinJsonCssPaths();
  console.log("[build-fast-css] All targets built and verified OK.");
}

main().catch(err => {
  console.error("[build-fast-css] ERROR:", err);
  process.exit(1);
});
