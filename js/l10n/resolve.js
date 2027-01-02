// js/l10n/resolve.js — Shared lightweight 11-language resolver & dynamic loader.
// Keeps zero translation payloads in memory for English ("en"); loads only the
// active language pack on demand via ES dynamic import().

export const SUPPORTED = Object.freeze([
  "en", "tr", "ru", "zh-CN", "es", "pt-BR", "de", "ja", "fr", "ko", "pl",
]);

const SUPPORTED_SET = new Set(SUPPORTED);

export const CONDITION_TO_CODE = Object.freeze({
  "Auto": "",
  "English": "en",
  "Türkçe": "tr",
  "Русский": "ru",
  "简体中文": "zh-CN",
  "Español": "es",
  "Português - Brasil": "pt-BR",
  "Deutsch": "de",
  "日本語": "ja",
  "Français": "fr",
  "한국어": "ko",
  "Polski": "pl",
});

export const CODE_TO_STORE_LANG = Object.freeze({
  "en": "english",
  "tr": "turkish",
  "ru": "russian",
  "zh-CN": "schinese",
  "es": "spanish",
  "pt-BR": "brazilian",
  "de": "german",
  "ja": "japanese",
  "fr": "french",
  "ko": "koreana",
  "pl": "polish",
});

export const CODE_TO_COUNTRY = Object.freeze({
  "en": "US",
  "tr": "TR",
  "ru": "RU",
  "zh-CN": "CN",
  "es": "ES",
  "pt-BR": "BR",
  "de": "DE",
  "ja": "JP",
  "fr": "FR",
  "ko": "KR",
  "pl": "PL",
});

export const CODE_TO_INTL = Object.freeze({
  "en": "en-US",
  "tr": "tr-TR",
  "ru": "ru-RU",
  "zh-CN": "zh-CN",
  "es": "es-ES",
  "pt-BR": "pt-BR",
  "de": "de-DE",
  "ja": "ja-JP",
  "fr": "fr-FR",
  "ko": "ko-KR",
  "pl": "pl-PL",
});

const cleanToken = (raw) => String(raw || "").trim().replace(/^["']+|["']+$/g, "").trim();

export function mapSteamLang(raw) {
  const s = cleanToken(raw).toLowerCase().replace(/_/g, "-");
  if (!s) return "en";
  if (s === "tr" || s.startsWith("tr-") || s === "turkish") return "tr";
  if (s === "ru" || s.startsWith("ru-") || s === "russian") return "ru";
  if (s === "schinese" || s === "zh-cn" || s === "zh-hans" || s === "zh-sg") return "zh-CN";
  if (s === "spanish" || s === "latam" || s === "es" || s.startsWith("es-")) return "es";
  if (s === "brazilian" || s === "portuguese" || s === "pt" || s.startsWith("pt-")) return "pt-BR";
  if (s === "german" || s === "de" || s.startsWith("de-")) return "de";
  if (s === "japanese" || s === "ja" || s.startsWith("ja-")) return "ja";
  if (s === "french" || s === "fr" || s.startsWith("fr-")) return "fr";
  if (s === "koreana" || s === "korean" || s === "ko" || s.startsWith("ko-")) return "ko";
  if (s === "polish" || s === "pl" || s.startsWith("pl-")) return "pl";
  return "en";
}

export function normalizeCode(raw) {
  const v = cleanToken(raw);
  if (!v || v.toLowerCase() === "auto") return "";
  if (SUPPORTED_SET.has(v)) return v;
  const lo = v.toLowerCase();
  for (const code of SUPPORTED) {
    if (code.toLowerCase() === lo) return code;
  }
  return "";
}

export function readExplicitLang(root = document.documentElement) {
  if (!root) return "";
  const ds = normalizeCode(root.dataset?.fadedLang);
  if (ds) return ds;
  try {
    const inline = normalizeCode(root.style.getPropertyValue("--faded-lang"))
      || normalizeCode(root.style.getPropertyValue("--gd-lang"));
    if (inline) return inline;
    const cs = getComputedStyle(root);
    return normalizeCode(cs.getPropertyValue("--faded-lang"))
      || normalizeCode(cs.getPropertyValue("--gd-lang"));
  } catch {
    return "";
  }
}

export function readSteamLang(root = document.documentElement) {
  const probes = [];
  try { probes.push(new URLSearchParams(window.opener?.location?.search || "").get("LANGUAGE")); } catch {}
  try { probes.push(window.opener?.LocalizationManager?.m_rgLocalesToUse?.[0]); } catch {}
  try { probes.push(window.SSR?.renderContext?.localizationSettings?.strLanguage); } catch {}
  try { probes.push(new URLSearchParams(location.search || "").get("LANGUAGE")); } catch {}
  try { probes.push(new URLSearchParams(location.search || "").get("l")); } catch {}
  try { probes.push(root?.lang); } catch {}
  try { probes.push(navigator.language); } catch {}
  for (const p of probes) {
    const s = cleanToken(p);
    if (s) return s;
  }
  return "";
}

export function resolveLangCode(root = document.documentElement) {
  return readExplicitLang(root) || mapSteamLang(readSteamLang(root));
}

export function getStoreLang(code) {
  return CODE_TO_STORE_LANG[normalizeCode(code) || "en"] || "english";
}

export function getIntlLocale(code) {
  return CODE_TO_INTL[normalizeCode(code) || "en"] || "en-US";
}

export function formatTpl(tpl, vars) {
  if (typeof tpl !== "string") return "";
  if (!vars) return tpl;
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ""));
}

const settingsCache = new Map();
const uiCache = new Map();
const marketCache = new Map();

export function loadSettingsPack(code) {
  const c = normalizeCode(code) || "en";
  if (c === "en") return Promise.resolve(null);
  if (settingsCache.has(c)) return settingsCache.get(c);
  const p = import(`./${c}.js`)
    .then((m) => m?.default || null)
    .catch(() => null);
  settingsCache.set(c, p);
  return p;
}

export function loadUiPack(code) {
  const c = normalizeCode(code) || "en";
  if (c === "en") return Promise.resolve(null);
  if (uiCache.has(c)) return uiCache.get(c);
  const p = import(`./ui/${c}.js`)
    .then((m) => m?.default || null)
    .catch(() => null);
  uiCache.set(c, p);
  return p;
}

export function loadMarketPack(code) {
  const c = normalizeCode(code) || "en";
  if (c === "en") return Promise.resolve(null);
  if (marketCache.has(c)) return marketCache.get(c);
  const p = import(`./market/${c}.js`)
    .then((m) => m?.default || null)
    .catch(() => null);
  marketCache.set(c, p);
  return p;
}
