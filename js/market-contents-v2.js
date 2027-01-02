/* Faded — Market Contents & Item Card Grid v2
 * Read-only DOM enhancement for all Steam Market containers/items.
 * No cookies, no auth tokens, no API spam, no React node mutation.
 */
(() => {
  'use strict';

  if (window.__fadedMarketContentsV2Loaded) return;
  if (!/^\/market(\/|$)/i.test(location.pathname)) return;
  if (/^\/market\/multibuy(\/|$)/i.test(location.pathname)) return;
  window.__fadedMarketContentsV2Loaded = true;

  const isListingPage = () => /^\/market\/listings\//i.test(location.pathname);

  const L10N = {
    en: {
      lowest: 'Lowest', view: 'View on Market ↗', pending: 'Price pending', all: 'All', items: 'items',
      consumer: 'Consumer', industrial: 'Industrial', milspec: 'Mil-Spec', restricted: 'Restricted',
      classified: 'Classified', covert: 'Covert', contraband: 'Contraband', gold: 'Special',
      rareSub: 'Gold Rarity · Special Item', chance: 'Odds', veryRare: '★ Exceedingly Rare'
    },
    tr: {
      lowest: 'En ucuz', view: 'Pazarda Gör ↗', pending: 'Fiyat bekleniyor', all: 'Tümü', items: 'öğe',
      consumer: 'Tüketici', industrial: 'Endüstriyel', milspec: 'Askeri Sınıf', restricted: 'Sınırlı',
      classified: 'Gizli', covert: 'Çok Gizli', contraband: 'Kaçak', gold: 'Özel',
      rareSub: 'Altın Nadirlik · Özel Eşya', chance: 'Şans', veryRare: '★ Çok Nadir'
    },
    ru: {
      lowest: 'От', view: 'На площадке ↗', pending: 'Цена ожидается', all: 'Все', items: 'предм.',
      consumer: 'Ширпотреб', industrial: 'Промышленное', milspec: 'Армейское', restricted: 'Запрещённое',
      classified: 'Засекреченное', covert: 'Тайное', contraband: 'Контрабанда', gold: 'Особое',
      rareSub: 'Золотая редкость · Особый предмет', chance: 'Шанс', veryRare: '★ Крайне редкий'
    },
    'zh-CN': {
      lowest: '最低', view: '在市场查看 ↗', pending: '待获取价格', all: '全部', items: '件物品',
      consumer: '消费级', industrial: '工业级', milspec: '军规级', restricted: '受限',
      classified: '保密', covert: '隐秘', contraband: '违禁', gold: '特殊',
      rareSub: '金色稀有度 · 特殊物品', chance: '概率', veryRare: '★ 极其罕见'
    },
    es: {
      lowest: 'Desde', view: 'Ver en Mercado ↗', pending: 'Precio pendiente', all: 'Todo', items: 'artículos',
      consumer: 'Consumidor', industrial: 'Industrial', milspec: 'Militar', restricted: 'Restringido',
      classified: 'Clasificado', covert: 'Encubierto', contraband: 'Contrabando', gold: 'Especial',
      rareSub: 'Rareza dorada · Artículo especial', chance: 'Prob.', veryRare: '★ Extremadamente raro'
    },
    'pt-BR': {
      lowest: 'A partir de', view: 'Ver no Mercado ↗', pending: 'Preço pendente', all: 'Todos', items: 'itens',
      consumer: 'Consumidor', industrial: 'Industrial', milspec: 'Militar', restricted: 'Restrito',
      classified: 'Classificado', covert: 'Oculto', contraband: 'Contrabando', gold: 'Especial',
      rareSub: 'Raridade Dourada · Item Especial', chance: 'Chance', veryRare: '★ Muito Raro'
    },
    de: {
      lowest: 'Ab', view: 'Im Markt ansehen ↗', pending: 'Preis ausstehend', all: 'Alle', items: 'Objekte',
      consumer: 'Verbraucher', industrial: 'Industrie', milspec: 'Militär', restricted: 'Limitiert',
      classified: 'Vertraulich', covert: 'Verdeckt', contraband: 'Schmuggelware', gold: 'Spezial',
      rareSub: 'Gold-Seltenheit · Spezialobjekt', chance: 'Chance', veryRare: '★ Äußerst selten'
    },
    ja: {
      lowest: '最安', view: 'マーケットで見る ↗', pending: '価格取得待ち', all: 'すべて', items: '件',
      consumer: 'コンシューマー', industrial: 'インダストリアル', milspec: 'ミルスペック', restricted: '規制',
      classified: '秘密', covert: '隠密', contraband: '禁制品', gold: 'スペシャル',
      rareSub: 'ゴールドレアリティ · 特別アイテム', chance: '確率', veryRare: '★ 極めてレア'
    },
    fr: {
      lowest: 'Dès', view: 'Voir sur le marché ↗', pending: 'Prix en attente', all: 'Tout', items: 'objets',
      consumer: 'Consommateur', industrial: 'Industriel', milspec: 'Militaire', restricted: 'Limité',
      classified: 'Classifié', covert: 'Secret', contraband: 'Contrebande', gold: 'Spécial',
      rareSub: 'Rareté Or · Objet spécial', chance: 'Chance', veryRare: '★ Très rare'
    },
    ko: {
      lowest: '최저가', view: '장터에서 보기 ↗', pending: '가격 대기 중', all: '전체', items: '개',
      consumer: '일반', industrial: '산업용', milspec: '군수용', restricted: '제한',
      classified: '비밀', covert: '은밀', contraband: '밀수품', gold: '특수',
      rareSub: '골드 희귀도 · 특수 아이템', chance: '확률', veryRare: '★ 매우 희귀'
    },
    pl: {
      lowest: 'Od', view: 'Zobacz na Rynku ↗', pending: 'Oczekiwanie na cenę', all: 'Wszystkie', items: 'przedm.',
      consumer: 'Konsumencka', industrial: 'Przemysłowa', milspec: 'Wojskowa', restricted: 'Ograniczona',
      classified: 'Poufna', covert: 'Tajna', contraband: 'Kontrabanda', gold: 'Specjalny',
      rareSub: 'Złota rzadkość · Specjalny przedmiot', chance: 'Szansa', veryRare: '★ Niezwykle rzadki'
    }
  };

  const RARITY_ORDER = ['consumer', 'industrial', 'milspec', 'restricted', 'classified', 'covert', 'contraband', 'gold'];
  const RARITY_LABEL_KEYS = new Set(RARITY_ORDER);
  const RARE_ITEM_RE = /(?:son\s+derece\s+nadir|exceedingly\s+rare|exceptionally\s+rare|özel\s+bir\s+eşya|крайне\s+редкий|très\s+rare)/i;
  let currentRareTitle = '';

  function getLang() {
    const raw = (
      document.documentElement.getAttribute('data-faded-lang') ||
      document.documentElement.lang ||
      navigator.language ||
      'en'
    ).toLowerCase();
    if (raw.startsWith('zh')) return 'zh-CN';
    if (raw.startsWith('pt')) return 'pt-BR';
    const short = raw.slice(0, 2);
    return L10N[short] ? short : 'en';
  }

  function t(key) {
    const ext = window.__fadedL10n;
    const fullKey = `market_contents_${key}`;
    if (typeof ext === 'function') {
      const val = ext(fullKey);
      if (val && val !== fullKey) return val;
    } else if (ext && typeof ext[fullKey] === 'string') {
      return ext[fullKey];
    }
    const pack = L10N[getLang()] || L10N.en;
    return pack[key] || L10N.en[key];
  }

  // Rarity palette aligned with real Steam DOM colors (CS2 verified: #4b69ff, #8847ff, #d32ce6, #eb4b4b, #e4ae39, #ffd700)
  const STEAM_HEX_MAP = {
    'ffd700': { key: 'gold', color: '#ffd700' },
    'e4ae39': { key: 'contraband', color: '#e4ae39' },
    'eb4b4b': { key: 'covert', color: '#eb4d4d' },
    'd32ce6': { key: 'classified', color: '#de52e8' },
    '8847ff': { key: 'restricted', color: '#9b6bff' },
    '4b69ff': { key: 'milspec', color: '#5c85ff' },
    '5e98d9': { key: 'industrial', color: '#5e98d9' },
    'b0c3d9': { key: 'consumer', color: '#b0c3d9' }
  };

  const RARITY_RULES = [
    { key: 'gold', color: '#ffd700', re: /(son derece nadir|ozel bir esya|exceedingly rare|exceptionally rare|unusual|arcana|★)/i },
    { key: 'contraband', color: '#e4ae39', re: /(contraband|kacak)/i },
    { key: 'covert', color: '#eb4d4d', re: /(covert|cok gizli|extraordinary|olaganustu|master agent|ancient|immortal|тайное|verdeckt|encubierto|oculto|secrete|秘密|隱秘|隐秘|은밀|tajne)/i },
    { key: 'classified', color: '#de52e8', re: /(\bgizli\b|classified|exotic|egzotik|superior|ustun|legendary|засекреченное|vertraulich|clasificado|classificado|classifie|秘密級|保密|비밀|poufne)/i },
    { key: 'restricted', color: '#9b6bff', re: /(sinirli|restricted|remarkable|dikkat cekici|exceptional|mythical|strange|запрещенное|eingeschrankt|restringido|restrito|restreint|限定|受限|제한|ograniczone)/i },
    { key: 'milspec', color: '#5c85ff', re: /(askeri|mil-?spec|military|high grade|yuksek sinif|distinguished|\brare\b|vintage|genuine|армейское|militar|militaire|軍用|军用|군용|wojskowe)/i },
    { key: 'industrial', color: '#5e98d9', re: /(endustriyel|industrial|uncommon|промышленное|industrie|산업|工业|工業|przemyslowe)/i },
    { key: 'consumer', color: '#b0c3d9', re: /(tuketici|consumer|base grade|common|temel sinif|ширпотреб|verbraucher|소비|消費|消费|konsumen)/i }
  ];

  const PRICE_CACHE_KEY = 'faded_case_prices_v4';
  const PRICE_FRESH_TTL = 60 * 60 * 1000;
  const PRICE_STALE_TTL = 24 * 60 * 60 * 1000;
  const livePrices = new Map();

  const WEAR_RULES = [
    ['FN', /\s*\((?:Fabrikadan Yeni Çıkmış|Factory New|Прямо с завода|崭新出厂|Recién fabricado|Nova de Fábrica|Fabrikneu|Neuve|工場出荷状態|공장 새제품|Prosto z fabryki)\)\s*$/i],
    ['MW', /\s*\((?:Az Aşınmış|Minimal Wear|Немного поношенное|略有磨损|Casi nuevo|Pouco Usada|Minimale Gebrauchsspuren|Très peu usée|ミントコンディション|최소 사용감|Lekkie zużycie)\)\s*$/i],
    ['FT', /\s*\((?:Görevde Kullanılmış|Field-Tested|После полевых испытаний|久经沙场|Algo desgastado|Testada em Campo|Einsatzerprobt|Testée sur le terrain|実地試験済み|현장 테스트|Po testach bojowych)\)\s*$/i],
    ['WW', /\s*\((?:Eskimiş|Well-Worn|Поношенное|破损不堪|Bastante desgastado|Bem Desgastada|Abgenutzt|Usée|かなり摩耗|상당히 낡음|Mocne zużycie)\)\s*$/i],
    ['BS', /\s*\((?:Savaş Görmüş|Battle-Scarred|Закаленное в боях|战痕累累|Deplorable|Veterana de Guerra|Kampfspuren|Marquée par les combats|戦場での傷あり|전투로 닳음|Zaprawiona w bojach)\)\s*$/i]
  ];

  const PRICE_RE = /(?:[$€£₽¥₩]|R\$|TL|USD|EUR|TRY|PLN|BRL|RUB|CNY|JPY|KRW)\s*\d[\d.,\s]*|\d[\d.,]*\s*(?:[$€£₽¥₩]|TL|zł|USD|EUR|TRY|PLN|BRL|RUB|р\.?|руб\.?)/i;
  const NEUTRAL_COLOR = '#7c8496';

  function normForMatch(str) {
    return (str || '')
      .replace(/İ/g, 'I').replace(/ı/g, 'i')
      .replace(/Ş/g, 'S').replace(/ş/g, 's')
      .replace(/Ğ/g, 'G').replace(/ğ/g, 'g')
      .replace(/Ç/g, 'C').replace(/ç/g, 'c')
      .replace(/Ö/g, 'O').replace(/ö/g, 'o')
      .replace(/Ü/g, 'U').replace(/ü/g, 'u')
      .toLowerCase();
  }

  function parseColor(str) {
    if (!str) return null;
    str = str.trim();
    if (str.startsWith('#')) {
      const hex = str.slice(1);
      if (hex.length === 3) {
        return {
          r: parseInt(hex[0] + hex[0], 16),
          g: parseInt(hex[1] + hex[1], 16),
          b: parseInt(hex[2] + hex[2], 16),
          a: 1
        };
      }
      if (hex.length >= 6) {
        return {
          r: parseInt(hex.slice(0, 2), 16),
          g: parseInt(hex.slice(2, 4), 16),
          b: parseInt(hex.slice(4, 6), 16),
          a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
        };
      }
    }
    const m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return { h, s, l };
  }

  function hslToRgb(h, s, l) {
    if (s === 0) {
      const v = Math.round(l * 255);
      return { r: v, g: v, b: v };
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (u) => {
      if (u < 0) u += 1;
      if (u > 1) u -= 1;
      if (u < 1 / 6) return p + (q - p) * 6 * u;
      if (u < 1 / 2) return q;
      if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
      return p;
    };
    return {
      r: Math.round(hue2rgb(h + 1 / 3) * 255),
      g: Math.round(hue2rgb(h) * 255),
      b: Math.round(hue2rgb(h - 1 / 3) * 255)
    };
  }

  function hexToRgb(hex) {
    return parseColor(hex) || { r: 124, g: 132, b: 150, a: 1 };
  }

  function rgbToHex({ r, g, b }) {
    const p = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${p(r)}${p(g)}${p(b)}`;
  }

  function rgbaStr({ r, g, b }, a) {
    return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
  }

  function normalizeAccentColor(rgb) {
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    const boosted = hslToRgb(
      hsl.h,
      Math.max(0.50, Math.min(0.86, hsl.s * 1.35)),
      Math.max(0.58, Math.min(0.70, hsl.l < 0.48 ? 0.64 : hsl.l))
    );
    return rgbToHex(boosted);
  }

  function detectCurrency() {
    try {
      const cur = Number(window.g_rgWalletInfo?.wallet_currency || 0);
      if (cur > 0) return cur;
    } catch {}
    try {
      const cfgEl = document.getElementById('application_config') || document.querySelector('[data-userinfo]');
      if (cfgEl) {
        const ui = JSON.parse(cfgEl.getAttribute('data-userinfo') || 'null');
        if (Number(ui?.wallet_currency) > 0) return Number(ui.wallet_currency);
      }
    } catch {}
    try {
      const walletEl = document.querySelector('#header_wallet_balance, #marketWalletBalanceAmount, [class*="WalletBalance"]');
      const txt = (walletEl?.textContent || '').trim();
      if (txt.includes('\u20ba') || /\bTL\b/i.test(txt)) return 17;
      if (txt.includes('\u20ac')) return 3;
      if (txt.includes('\u00a3')) return 2;
      if (txt.includes('\u20b4')) return 18;
      if (txt.includes('\u20bd') || /\u0440\u0443\u0431/i.test(txt)) return 5;
    } catch {}
    return 1;
  }

  function foldTitleKey(str) {
    return normForMatch(
      String(str || '')
        .replace(/^(?:StatTrak\u2122|StatTrak|Souvenir|Hatira|\u2605)\s+/i, '')
        .replace(/\s*\([^)]*\)?\s*(?:\u2026|\.{2,})?\s*$/i, '')
        .replace(/\s*(?:\u2026|\.{2,})\s*$/g, '')
        .trim()
    )
      .replace(/\s*\|\s*/g, ' | ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function readCachedPrice(keys) {
    for (const k of keys) {
      if (!k) continue;
      const live = livePrices.get(String(k).toLowerCase());
      if (live && live.price) return live;
    }
    try {
      const raw = localStorage.getItem(PRICE_CACHE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return null;
      const now = Date.now();
      const cur = detectCurrency();
      for (const k of keys) {
        if (!k) continue;
        const rec = obj[`${cur}|${k}`];
        if (rec && rec.price && typeof rec.t === 'number' && now - rec.t >= 0 && now - rec.t < PRICE_STALE_TTL) {
          return { price: String(rec.price), wear: String(rec.wear || '').trim() };
        }
      }
    } catch {}
    return null;
  }

  function extractItemColorVar(rootEl) {
    if (!rootEl) return '';
    const els = [];
    if (rootEl.getAttribute && (rootEl.getAttribute('style') || '').includes('--item-color')) els.push(rootEl);
    if (rootEl.querySelectorAll) {
      for (const el of rootEl.querySelectorAll('[style*="--item-color"]')) els.push(el);
    }
    for (const el of els) {
      const s = el.getAttribute('style') || '';
      const m = s.match(/--item-color\s*:[^;]*#([0-9a-f]{6})/i);
      if (m) return m[1].toLowerCase();
      const m3 = s.match(/--item-color\s*:[^;]*#([0-9a-f]{3})\b/i);
      if (m3) {
        const h = m3[1].toLowerCase();
        return `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
      }
    }
    return '';
  }

  const GAME_NAME_RE = /^(?:counter-?strike\s*2?|cs:?go|cs2|dota\s*2|team\s*fortress\s*2?|pubg(?:\s*:\s*battlegrounds)?|rust|unturned|payday\s*2|don't\s*starve\s*together|kf2|killing\s*floor\s*2|steam)$/i;
  const STRICT_GRADE_RE = /^(?:askeri\s+sinif|mil-?spec(?:\s+grade)?|military(?:\s+grade)?|high\s+grade|yuksek\s+sinif|sinirli|restricted|remarkable|dikkat\s+cekici|gizli|classified|exotic|egzotik|cok\s+gizli|covert|extraordinary|olaganustu|endustriyel|industrial(?:\s+grade)?|tuketici|consumer(?:\s+grade)?|temel\s+sinif|base\s+grade|contraband|kacak|master\s+agent|superior|ustun|exceptional|distinguished|тайное|засекреченное|запрещенное|армейское|промышленное|ширпотреб|verdeckt|vertraulich|eingeschrankt|militar|verbraucher|industrie|encubierto|clasificado|restringido|oculto|classificado|restrito|secrete|classifie|restreint|militaire|tajne|poufne|ograniczone|wojskowe|przemyslowe|konsumen)(?:\s+|$)|^(?:common|uncommon|rare|mythical|legendary|immortal|ancient|arcana|unusual|vintage|genuine|strange|secret|秘密|隱秘|隐秘|秘密級|保密|限定|受限|軍用|军用|工业|工業|소비|消費|消费|은밀|비밀|제한|군용|산업)(?:\s+(?:grade|sticker|agent|weapon|item|bundle|treasure|crate|set|wearable|courier|taunt|ward|loading\s+screen|music\s+pack|sinif|cikartma|tabanca|tufek|bicak|eldiven|ajan|esya|paket))?$/i;

  function isRarityGradeLine(line) {
    const raw = String(line || '').trim();
    if (!raw || raw.length > 32) return false;
    if (GAME_NAME_RE.test(raw)) return false;
    if (/[|★•™:'"()0-9]/.test(raw) || /StatTrak/i.test(raw)) return false;
    if (raw.split(/\s+/).length > 4) return false;
    for (const [, wre] of WEAR_RULES) {
      if (wre.test(raw)) return false;
    }
    const n = normForMatch(raw);
    return STRICT_GRADE_RE.test(n);
  }

  function matchRarityRule(text) {
    const n = normForMatch(text || '');
    for (const rule of RARITY_RULES) {
      if (rule.re.test(n)) return rule;
    }
    return null;
  }

  function safeChipLabel(rarityLine) {
    const clean = String(rarityLine || '').trim();
    if (!clean || clean.length > 28) return '';
    if (!isRarityGradeLine(clean)) return '';
    return clean;
  }

  function cleanChipLabel(key, rarityLine) {
    if (!safeChipLabel(rarityLine)) return '';
    return RARITY_LABEL_KEYS.has(key) ? t(key) : '';
  }

  function detectRarity(anchorEl, cardRoot, rarityLine, titleText) {
    const varHex = extractItemColorVar(cardRoot) || extractItemColorVar(anchorEl);
    if (varHex && STEAM_HEX_MAP[varHex]) {
      const mapped = STEAM_HEX_MAP[varHex];
      return { key: mapped.key, color: mapped.color, label: cleanChipLabel(mapped.key, rarityLine) };
    }
    if (varHex) {
      const c = parseColor(`#${varHex}`);
      if (c) {
        const max = Math.max(c.r, c.g, c.b);
        const min = Math.min(c.r, c.g, c.b);
        if (max - min >= 20 && max >= 72) {
          const hex = normalizeAccentColor(c);
          const rule = (rarityLine && matchRarityRule(rarityLine)) || matchRarityRule(titleText);
          const lbl = rule ? cleanChipLabel(rule.key, rarityLine) : '';
          return { key: rule ? rule.key : hex, color: hex, label: lbl };
        }
      }
    }

    const rule = (rarityLine && matchRarityRule(rarityLine)) || matchRarityRule(titleText);
    if (rule) {
      return { key: rule.key, color: rule.color, label: cleanChipLabel(rule.key, rarityLine) };
    }

    const nodes = [cardRoot, anchorEl, ...cardRoot.querySelectorAll('[style*="color"], [style*="border"]')].slice(0, 12);
    for (const el of nodes) {
      const cs = getComputedStyle(el);
      for (const raw of [el.style.borderTopColor, el.style.borderColor, el.style.color, cs.borderTopColor, cs.borderLeftColor, cs.color]) {
        const c = parseColor(raw);
        if (!c || c.a < 0.25) continue;
        const max = Math.max(c.r, c.g, c.b);
        const min = Math.min(c.r, c.g, c.b);
        if (max - min >= 20 && max >= 72) {
          const hex = normalizeAccentColor(c);
          return { key: hex, color: hex, label: '' };
        }
      }
    }

    return { key: 'neutral', color: NEUTRAL_COLOR, label: '' };
  }

  const SMALL_ICON_URL_RE = /\/public\/images\/apps\/|\/favicon|_icon\.(?:png|jpe?g|webp|gif)/i;

  function pickItemImage(anchorEl) {
    const imgs = anchorEl.querySelectorAll('img');
    let best = null;
    let bestScore = -1;
    for (const img of imgs) {
      const src = img.currentSrc || img.getAttribute('src') || '';
      if (!src) continue;
      if (SMALL_ICON_URL_RE.test(src)) continue;

      const nw = img.naturalWidth || 0;
      const nh = img.naturalHeight || 0;
      const aw = Number(img.getAttribute('width')) || 0;
      const ah = Number(img.getAttribute('height')) || 0;
      const rect = (nw === 0 && aw === 0) ? img.getBoundingClientRect() : null;
      const rw = rect ? rect.width : 0;
      const rh = rect ? rect.height : 0;

      const w = nw || aw || rw;
      const h = nh || ah || rh;
      if (w > 0 && h > 0 && w <= 48 && h <= 48) continue;

      const isEcon = /\/economy\/image\//i.test(src);
      const area = (w > 0 && h > 0) ? Math.min(w * h, 512 * 512) : 64 * 64;
      const score = (isEcon ? 1000000 : 0) + area;
      if (score > bestScore) {
        bestScore = score;
        best = img;
      }
    }
    return best;
  }

  function extractItemData(anchorEl) {
    const img = pickItemImage(anchorEl);
    if (!img) return null;
    const imgSrc = img.currentSrc || img.getAttribute('src') || '';
    if (!imgSrc) return null;
    if (anchorEl.querySelector('button, input, select')) return null;

    const rawLines = [];
    const seen = new Set();
    const walker = document.createTreeWalker(anchorEl, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (parent && parent.closest('.faded-case-price-row, [data-faded-case-hide="1"], [aria-hidden="true"]')) continue;
      const txt = node.nodeValue.replace(/\s+/g, ' ').trim();
      if (!txt || seen.has(txt)) continue;
      seen.add(txt);
      rawLines.push(txt);
    }
    if (!rawLines.length) return null;

    let priceText = '';
    const nonPriceLines = [];
    for (const line of rawLines) {
      if (!priceText && PRICE_RE.test(line) && line.length <= 28) {
        const m = line.match(PRICE_RE);
        priceText = m ? m[0].trim() : line;
        continue;
      }
      if (/^(en ucuz|lowest|from|starting at|ab|desde|dès|от|最低|最安|최저가|od)$/i.test(line)) {
        continue;
      }
      nonPriceLines.push(line);
    }

    let fullTitle = '';
    let rarityLine = '';
    let restLines = [];
    if (nonPriceLines.length >= 2 && isRarityGradeLine(nonPriceLines[0]) && !isRarityGradeLine(nonPriceLines[1])) {
      rarityLine = nonPriceLines[0];
      fullTitle = nonPriceLines[1];
      restLines = nonPriceLines.slice(2);
    } else if (nonPriceLines.length >= 1) {
      fullTitle = nonPriceLines[0];
      const others = nonPriceLines.slice(1);
      const rIdx = others.findIndex(isRarityGradeLine);
      if (rIdx >= 0) {
        rarityLine = others[rIdx];
        restLines = others.filter((_, i) => i !== rIdx);
      } else {
        restLines = others;
      }
    } else {
      fullTitle = img.getAttribute('alt') || '';
    }
    if (!fullTitle) return null;

    const subtitleParts = [];
    if (rarityLine) subtitleParts.push(rarityLine);
    for (const r of restLines) {
      if (r && r !== fullTitle && r !== rarityLine) subtitleParts.push(r);
    }
    const subtitle = subtitleParts.join(' · ');

    const href = anchorEl.getAttribute('href') || anchorEl.href || '';
    const rawSeg = ((href.split('/').pop() || '').split('?')[0] || '').split('#')[0];
    let hashOrBucket = rawSeg;
    try { hashOrBucket = decodeURIComponent(rawSeg); } catch {}
    const isOpaque = /^G?[0-9A-F]{12,}$/i.test(hashOrBucket);
    const bucketId = isOpaque ? hashOrBucket : '';
    const hashName = isOpaque ? '' : hashOrBucket;

    let wear = '';
    let cleanTitle = fullTitle;
    for (const [code, re] of WEAR_RULES) {
      if (re.test(cleanTitle)) {
        wear = code;
        cleanTitle = cleanTitle.replace(re, '').trim();
        break;
      }
    }

    const baseHash = hashName ? hashName.replace(/\s*\([^)]*\)\s*$/, '').trim() : '';
    const titleKey = foldTitleKey(cleanTitle);

    let priceWear = '';
    if (!priceText) {
      const cached = readCachedPrice([href, hashName, baseHash, bucketId, titleKey]);
      if (cached) {
        priceText = cached.price;
        priceWear = cached.wear;
      }
    }

    let prefix = '';
    let mainTitle = cleanTitle;
    const pipeIdx = cleanTitle.indexOf('|');
    if (pipeIdx > 0 && pipeIdx < cleanTitle.length - 1) {
      prefix = cleanTitle.slice(0, pipeIdx).trim();
      mainTitle = cleanTitle.slice(pipeIdx + 1).trim();
    }

    const isStatTrak = /StatTrak/i.test(fullTitle);
    const rarity = detectRarity(anchorEl, anchorEl, rarityLine, fullTitle);

    return {
      href,
      hashName,
      baseHash,
      bucketId,
      titleKey,
      imgSrc,
      imgAlt: fullTitle,
      fullTitle,
      prefix,
      mainTitle,
      subtitle,
      rarityLine,
      wear,
      isStatTrak,
      priceText,
      priceWear,
      rarity
    };
  }

  function applyRarityVars(el, hex) {
    const rgb = hexToRgb(hex);
    el.style.setProperty('--fd-rarity', hex);
    el.style.setProperty('--fd-rarity-border', rgbaStr(rgb, 0.34));
    el.style.setProperty('--fd-rarity-border-hover', rgbaStr(rgb, 0.78));
    el.style.setProperty('--fd-rarity-wash', rgbaStr(rgb, 0.14));
    el.style.setProperty('--fd-rarity-wash-hover', rgbaStr(rgb, 0.22));
  }

  function buildCard(item) {
    const a = document.createElement('a');
    a.className = 'fd-mc-card';
    a.href = item.href;
    a.title = item.fullTitle;
    a.dataset.fdRarityKey = item.rarity.key;
    if (item.hashName) a.dataset.fdMcHash = item.hashName.toLowerCase();
    if (item.baseHash) a.dataset.fdMcBaseHash = item.baseHash.toLowerCase();
    if (item.bucketId) a.dataset.fdMcBucket = item.bucketId.toLowerCase();
    if (item.titleKey) a.dataset.fdMcTitleKey = item.titleKey;
    applyRarityVars(a, item.rarity.color);

    const media = document.createElement('div');
    media.className = 'fd-mc-media';

    const img = document.createElement('img');
    img.className = 'fd-mc-img';
    img.src = item.imgSrc;
    img.alt = item.imgAlt;
    img.loading = 'lazy';
    img.decoding = 'async';
    media.appendChild(img);

    // Show top-right title wear badge ONLY when real price wear is unknown
    if (item.wear && !item.priceWear) {
      const badge = document.createElement('span');
      badge.className = 'fd-mc-badge fd-mc-badge-wear';
      badge.textContent = item.wear;
      media.appendChild(badge);
    }
    if (item.isStatTrak) {
      const st = document.createElement('span');
      st.className = 'fd-mc-badge fd-mc-badge-tag';
      st.textContent = 'ST';
      media.appendChild(st);
    }

    const body = document.createElement('div');
    body.className = 'fd-mc-body';

    if (item.prefix) {
      const pre = document.createElement('div');
      pre.className = 'fd-mc-prefix';
      pre.textContent = item.prefix;
      body.appendChild(pre);
    }

    const title = document.createElement('div');
    title.className = 'fd-mc-title';
    title.textContent = item.mainTitle;
    body.appendChild(title);

    if (item.subtitle) {
      const sub = document.createElement('div');
      sub.className = 'fd-mc-sub';
      const dot = document.createElement('span');
      dot.className = 'fd-mc-dot';
      const subTxt = document.createElement('span');
      subTxt.className = 'fd-mc-sub-text';
      subTxt.textContent = item.subtitle;
      sub.appendChild(dot);
      sub.appendChild(subTxt);
      body.appendChild(sub);
    }

    const footer = document.createElement('div');
    footer.className = 'fd-mc-footer';

    const lbl = document.createElement('span');
    lbl.className = 'fd-mc-price-label';
    if (item.priceText) {
      lbl.textContent = t('lowest');
      footer.appendChild(lbl);
      const wrap = document.createElement('span');
      wrap.className = 'fd-mc-price-wrap';
      const val = document.createElement('span');
      val.className = 'fd-mc-price';
      val.textContent = item.priceText;
      wrap.appendChild(val);
      if (item.priceWear) {
        const wEl = document.createElement('span');
        wEl.className = 'fd-mc-price-wear';
        wEl.textContent = item.priceWear;
        wrap.appendChild(wEl);
      }
      footer.appendChild(wrap);
    } else {
      lbl.textContent = t('pending');
      const val = document.createElement('span');
      val.className = 'fd-mc-link-hint';
      val.textContent = t('view');
      footer.appendChild(lbl);
      footer.appendChild(val);
    }

    a.appendChild(media);
    a.appendChild(body);
    a.appendChild(footer);
    return a;
  }

  function buildRareCard(rawTitle) {
    const cleanTitle = String(rawTitle || '').replace(/^(?:ya da|or an?)\s+/i, '').trim() || String(rawTitle || '').trim();
    const card = document.createElement('div');
    card.className = 'fd-mc-card fd-mc-card-rare';
    card.dataset.fdRarityKey = 'gold';
    card.dataset.fdRarityColor = '#ffd700';
    card.dataset.fdMcRareCard = '1';
    card.title = cleanTitle;
    applyRarityVars(card, '#ffd700');

    const media = document.createElement('div');
    media.className = 'fd-mc-media fd-mc-media-rare';
    media.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'fd-mc-rare-star');
    svg.setAttribute('viewBox', '0 0 64 64');
    svg.setAttribute('width', '56');
    svg.setAttribute('height', '56');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('fill', 'currentColor');
    p.setAttribute('d', 'M32 6l7.3 15.1 16.7 2.3-12.1 11.7 2.9 16.6L32 43.8 17.2 51.7l2.9-16.6L8 23.4l16.7-2.3z');
    svg.appendChild(p);
    media.appendChild(svg);

    const body = document.createElement('div');
    body.className = 'fd-mc-body';
    const title = document.createElement('div');
    title.className = 'fd-mc-title';
    title.textContent = cleanTitle;
    body.appendChild(title);

    const sub = document.createElement('div');
    sub.className = 'fd-mc-sub';
    const dot = document.createElement('span');
    dot.className = 'fd-mc-dot';
    const subTxt = document.createElement('span');
    subTxt.className = 'fd-mc-sub-text';
    subTxt.textContent = t('rareSub');
    sub.appendChild(dot);
    sub.appendChild(subTxt);
    body.appendChild(sub);

    const footer = document.createElement('div');
    footer.className = 'fd-mc-footer';
    const lbl = document.createElement('span');
    lbl.className = 'fd-mc-price-label';
    lbl.textContent = t('chance');
    const tag = document.createElement('span');
    tag.className = 'fd-mc-rare-tag';
    tag.textContent = t('veryRare');
    footer.appendChild(lbl);
    footer.appendChild(tag);

    card.appendChild(media);
    card.appendChild(body);
    card.appendChild(footer);
    return card;
  }

  function applyFilterOnRoot(root, activeKey) {
    const grid = root.querySelector('.fd-mc-grid');
    const countEl = root.querySelector('.fd-mc-count');
    if (!grid) return;
    const cards = [...grid.querySelectorAll('.fd-mc-card')];
    const total = cards.length;
    grid.dataset.fdCount = String(total);
    let key = activeKey || root.dataset.fdActiveFilter || 'all';
    const filterBtns = [...root.querySelectorAll('.fd-mc-chip')];
    if (key !== 'all' && !filterBtns.some((b) => b.dataset.fdKey === key)) key = 'all';
    root.dataset.fdActiveFilter = key;

    for (const btn of filterBtns) {
      btn.setAttribute('aria-pressed', btn.dataset.fdKey === key ? 'true' : 'false');
    }
    let visible = 0;
    for (const c of cards) {
      const show = key === 'all' || c.dataset.fdRarityKey === key;
      c.hidden = !show;
      if (show) visible++;
    }
    if (countEl) {
      countEl.textContent = key === 'all'
        ? `${total} ${t('items')}`
        : `${visible} / ${total} ${t('items')}`;
    }
  }

  function refreshToolbarAndFilters(root) {
    const toolbar = root.querySelector('.fd-mc-toolbar');
    const grid = root.querySelector('.fd-mc-grid');
    if (!toolbar || !grid) return;

    const rarityMap = new Map();
    for (const c of grid.querySelectorAll('.fd-mc-card')) {
      const key = c.dataset.fdRarityKey || 'neutral';
      const label = c.dataset.fdRarityLabel || (RARITY_LABEL_KEYS.has(key) ? t(key) : '');
      const color = c.dataset.fdRarityColor || c.style.getPropertyValue('--fd-rarity') || NEUTRAL_COLOR;
      if (key !== 'neutral' && label && !rarityMap.has(key)) {
        rarityMap.set(key, { key, color, label });
      }
    }

    const oldFilters = toolbar.querySelector('.fd-mc-filters');
    if (oldFilters) oldFilters.remove();

    if (rarityMap.size >= 2) {
      const filters = document.createElement('div');
      filters.className = 'fd-mc-filters';

      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'fd-mc-chip';
      allBtn.dataset.fdChipAll = '1';
      allBtn.dataset.fdKey = 'all';
      allBtn.setAttribute('aria-pressed', 'true');
      allBtn.textContent = t('all');
      allBtn.addEventListener('click', () => applyFilterOnRoot(root, 'all'));
      filters.appendChild(allBtn);

      const ordered = [...rarityMap.values()].sort((a, b) => {
        const ia = RARITY_ORDER.indexOf(a.key);
        const ib = RARITY_ORDER.indexOf(b.key);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });

      for (const rInfo of ordered) {
        const rgb = hexToRgb(rInfo.color);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fd-mc-chip';
        btn.dataset.fdKey = rInfo.key;
        btn.setAttribute('aria-pressed', 'false');
        btn.style.setProperty('--fd-chip-color', rInfo.color);
        btn.style.setProperty('--fd-chip-bg', rgbaStr(rgb, 0.14));
        btn.style.setProperty('--fd-chip-border', rgbaStr(rgb, 0.55));
        btn.textContent = rInfo.label;
        btn.addEventListener('click', () => applyFilterOnRoot(root, rInfo.key));
        filters.appendChild(btn);
      }
      toolbar.appendChild(filters);
    }

    applyFilterOnRoot(root, root.dataset.fdActiveFilter || 'all');
  }

  function detectRareTitleInDom() {
    const pre = document.querySelector('[data-faded-case-rare-card="1"] .faded-case-rare-title');
    if (pre && pre.textContent.trim()) return pre.textContent.trim();
    const els = document.querySelectorAll('div, span, p');
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.children.length > 0) continue;
      if (el.closest('[data-fd-mc-root]')) continue;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt && txt.length <= 100 && RARE_ITEM_RE.test(txt)) {
        return txt.replace(/^(?:ya da|or an?)\s+/i, '').trim() || txt;
      }
    }
    return '';
  }

  function upsertRareCardInRoot(root, rawTitle) {
    const title = String(rawTitle || '').replace(/^(?:ya da|or an?)\s+/i, '').trim();
    if (!title || !root) return;
    const grid = root.querySelector('.fd-mc-grid');
    if (!grid) return;
    const existing = grid.querySelector('[data-fd-mc-rare-card="1"]');
    if (existing) {
      const tEl = existing.querySelector('.fd-mc-title');
      if (tEl && tEl.textContent !== title) {
        tEl.textContent = title;
        existing.title = title;
      }
      return;
    }
    grid.appendChild(buildRareCard(title));
    refreshToolbarAndFilters(root);
  }

  function setRareCard(title) {
    const clean = String(title || '').replace(/^(?:ya da|or an?)\s+/i, '').trim();
    if (!clean) return;
    currentRareTitle = clean;
    for (const root of document.querySelectorAll('.fd-mc-root')) {
      upsertRareCardInRoot(root, clean);
    }
  }

  function isExcluded(el) {
    if (!el || el.closest('[data-fd-mc-root]')) return true;
    return Boolean(el.closest('table, nav, header, footer, #searchResultsRows, #tabContentsMyActiveMarketListingsRows, #tabContentsMyMarketHistoryRows, #market_buyorder_info, .market_listing_table_header'));
  }

  function findCandidateGrids() {
    const anchors = [...document.querySelectorAll('a[href*="/market/listings/"]')];
    const groups = new Map();

    for (const a of anchors) {
      if (isExcluded(a)) continue;
      if (a.closest('[data-fd-mc-native-hidden="1"]')) continue;
      const img = pickItemImage(a);
      if (!img) continue;
      if ((a.textContent || '').trim().length > 220) continue;

      let container = a.parentElement;
      if (container && container.children.length === 1 && container.parentElement) {
        container = container.parentElement;
      }
      if (!container || isExcluded(container)) continue;

      if (!groups.has(container)) groups.set(container, []);
      groups.get(container).push(a);
    }

    const result = [];
    for (const [container, links] of groups.entries()) {
      if (links.length < 3) continue;
      const cs = getComputedStyle(container);
      const isGridOrWrap = cs.display.includes('grid') || (cs.display.includes('flex') && cs.flexWrap !== 'nowrap');
      const r0 = links[0].getBoundingClientRect();
      const r1 = links[1].getBoundingClientRect();
      const multiCol = Math.abs(r0.top - r1.top) < 10 && r0.width >= 90;
      if (!isGridOrWrap && !multiCol) continue;
      if (container.dataset.fdMcNativeHidden === '1') continue;
      result.push({ container, links });
    }
    return result;
  }

  const mounted = new Map();

  function buildOrUpdateGrid(container, links) {
    const items = [];
    for (const a of links) {
      const data = extractItemData(a);
      if (data) items.push(data);
    }
    if (items.length < 3) return;

    const sig = items.map((i) => `${i.href}|${i.priceText}|${i.priceWear}|${i.rarity.key}`).join(';;');
    const prev = mounted.get(container);
    if (prev && prev.dataset.fdMcSig === sig && prev.isConnected) {
      if (currentRareTitle) upsertRareCardInRoot(prev, currentRareTitle);
      return;
    }

    const root = document.createElement('div');
    root.className = 'fd-mc-root';
    root.dataset.fdMcRoot = '1';
    root.dataset.fdMcSig = sig;
    root.dataset.fdActiveFilter = (prev && prev.dataset.fdActiveFilter) || 'all';

    const toolbar = document.createElement('div');
    toolbar.className = 'fd-mc-toolbar';
    const countEl = document.createElement('span');
    countEl.className = 'fd-mc-count';
    toolbar.appendChild(countEl);

    const grid = document.createElement('div');
    grid.className = 'fd-mc-grid';
    const cardEls = items.map((it) => {
      const c = buildCard(it);
      c.dataset.fdRarityLabel = it.rarity.label || '';
      c.dataset.fdRarityColor = it.rarity.color || '';
      return c;
    });
    for (const c of cardEls) grid.appendChild(c);

    root.appendChild(toolbar);
    root.appendChild(grid);

    if (prev && prev.isConnected) {
      prev.replaceWith(root);
    } else {
      container.parentNode.insertBefore(root, container);
    }
    container.dataset.fdMcNativeHidden = '1';
    mounted.set(container, root);

    const rareTitle = currentRareTitle || detectRareTitleInDom();
    if (rareTitle) {
      currentRareTitle = rareTitle;
      upsertRareCardInRoot(root, rareTitle);
    } else {
      refreshToolbarAndFilters(root);
    }
  }

  let rafId = 0;
  function unhideAll() {
    currentRareTitle = '';
    for (const [nativeEl, rootEl] of mounted.entries()) {
      if (rootEl && rootEl.isConnected) rootEl.remove();
      if (nativeEl) delete nativeEl.dataset.fdMcNativeHidden;
    }
    mounted.clear();
    // Safety cleanup for any stray mounted roots or hidden markers
    for (const el of document.querySelectorAll('[data-fd-mc-root]')) el.remove();
    for (const el of document.querySelectorAll('[data-fd-mc-native-hidden="1"]')) delete el.dataset.fdMcNativeHidden;
  }

  let lastPathname = location.pathname;
  const routeTimers = [];
  function clearRouteTimers() {
    while (routeTimers.length) clearTimeout(routeTimers.pop());
  }

  function scan() {
    rafId = 0;
    if (!isListingPage()) {
      if (mounted.size || document.querySelector('[data-fd-mc-root], [data-fd-mc-native-hidden="1"]')) {
        unhideAll();
      }
      return;
    }
    for (const [nativeEl, rootEl] of mounted.entries()) {
      if (!nativeEl.isConnected) {
        if (rootEl.isConnected) rootEl.remove();
        mounted.delete(nativeEl);
      }
    }
    for (const { container, links } of findCandidateGrids()) {
      buildOrUpdateGrid(container, links);
    }
    if (mounted.size) {
      const rareTitle = currentRareTitle || detectRareTitleInDom();
      if (rareTitle) setRareCard(rareTitle);
    }
  }

  function onRouteChange() {
    const nextPath = location.pathname;
    if (nextPath === lastPathname && isListingPage()) {
      scheduleScan();
      return;
    }
    lastPathname = nextPath;
    clearRouteTimers();
    if (!isListingPage()) {
      unhideAll();
      return;
    }
    unhideAll();
    scheduleScan();
    routeTimers.push(setTimeout(scheduleScan, 120));
    routeTimers.push(setTimeout(scheduleScan, 450));
    routeTimers.push(setTimeout(scheduleScan, 1000));
  }

  function scheduleScan() {
    if (rafId) return;
    rafId = requestAnimationFrame(scan);
  }

  function setPrice(hrefOrHash, priceText, wearText) {
    if (!hrefOrHash || !priceText) return;
    const raw = String(hrefOrHash).trim();
    const lower = raw.toLowerCase();
    const folded = foldTitleKey(raw);
    const price = String(priceText);
    const wear = String(wearText || '').trim();
    const rec = { price, wear };
    if (lower) livePrices.set(lower, rec);
    if (folded) livePrices.set(folded, rec);

    for (const card of document.querySelectorAll('.fd-mc-card')) {
      if (card.dataset.fdMcRareCard === '1') continue;
      const href = card.getAttribute('href') || '';
      let decoded = href;
      try { decoded = decodeURIComponent(href); } catch {}
      const dLower = decoded.toLowerCase();
      const match =
        href.toLowerCase() === lower ||
        dLower === lower ||
        (card.dataset.fdMcBucket && card.dataset.fdMcBucket === lower) ||
        (card.dataset.fdMcHash && card.dataset.fdMcHash === lower) ||
        (card.dataset.fdMcBaseHash && card.dataset.fdMcBaseHash === lower) ||
        (card.dataset.fdMcTitleKey && (card.dataset.fdMcTitleKey === lower || card.dataset.fdMcTitleKey === folded)) ||
        (lower.length >= 4 && dLower.endsWith(`/${lower}`));
      if (match) {
        const footer = card.querySelector('.fd-mc-footer');
        if (footer) {
          footer.textContent = '';
          const lbl = document.createElement('span');
          lbl.className = 'fd-mc-price-label';
          lbl.textContent = t('lowest');
          const wrap = document.createElement('span');
          wrap.className = 'fd-mc-price-wrap';
          const val = document.createElement('span');
          val.className = 'fd-mc-price';
          val.textContent = price;
          wrap.appendChild(val);
          if (wear) {
            const wEl = document.createElement('span');
            wEl.className = 'fd-mc-price-wear';
            wEl.textContent = wear;
            wrap.appendChild(wEl);
          }
          footer.appendChild(lbl);
          footer.appendChild(wrap);
        }
        if (wear) {
          const topBadge = card.querySelector('.fd-mc-badge-wear');
          if (topBadge) topBadge.remove();
        }
      }
    }
  }

  const origPushState = history.pushState;
  const origReplaceState = history.replaceState;
  const wrappedPushState = function (...args) {
    const ret = origPushState.apply(this, args);
    queueMicrotask(onRouteChange);
    return ret;
  };
  const wrappedReplaceState = function (...args) {
    const ret = origReplaceState.apply(this, args);
    queueMicrotask(onRouteChange);
    return ret;
  };

  const mo = new MutationObserver((mutations) => {
    if (location.pathname !== lastPathname) {
      onRouteChange();
      return;
    }
    if (!isListingPage()) return;
    for (const m of mutations) {
      const target = m.target;
      if (target && target.nodeType === 1 && target.closest('[data-fd-mc-root]')) continue;
      scheduleScan();
      break;
    }
  });

  function start() {
    history.pushState = wrappedPushState;
    history.replaceState = wrappedReplaceState;
    window.addEventListener('popstate', onRouteChange);
    if (isListingPage()) scan();
    if (document.body) {
      mo.observe(document.body, { childList: true, subtree: true });
    }
  }

  function destroy() {
    clearRouteTimers();
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    mo.disconnect();
    window.removeEventListener('popstate', onRouteChange);
    if (history.pushState === wrappedPushState) history.pushState = origPushState;
    if (history.replaceState === wrappedReplaceState) history.replaceState = origReplaceState;
    unhideAll();
    livePrices.clear();
    delete window.__fadedMarketContentsV2Loaded;
  }

  window.FadedMarketContentsV2 = { scan, setPrice, setRareCard, destroy };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();