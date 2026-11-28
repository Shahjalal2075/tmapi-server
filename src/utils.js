class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const clamp = (n, min, max) => Math.min(Math.max(n, min), max);

function clampInt(v, def, min, max) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return clamp(n, min, max);
}

function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// "100000+" -> 100000, "已售300+件" -> 300, "1.2万" -> 12000
function parseCount(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/,/g, '');
  const m = s.match(/\d+(\.\d+)?/);
  if (!m) return null;
  let n = parseFloat(m[0]);
  if (s.includes('万')) n *= 10000;
  return Math.round(n);
}

function firstNum(...vals) {
  for (const v of vals) {
    const n = toNum(v);
    if (n !== null) return n;
  }
  return null;
}

function parseBool(v) {
  if (v === undefined || v === null || v === '') return undefined;
  const s = String(v).toLowerCase();
  if (s === 'true' || s === '1') return true;
  if (s === 'false' || s === '0') return false;
  return undefined;
}

/** TMAPI er alada alada response ke ekta common shape e ane */
function normalizeItem(r, tag = null) {
  const shop = r.shop_info || {};
  const score = shop.score_info || {};
  const sale = r.sale_info || {};
  const delivery = r.delivery_info || {};
  const pi = r.price_info || {};

  const price = firstNum(r.price, pi.price, pi.sale_price, pi.price_min);
  return {
    id: String(r.item_id),
    url: r.product_url || null,
    title: r.title || '',
    titleOriginal: r.title_origin || null,
    image: r.img || null,
    price,
    priceMin: firstNum(pi.price_min, price),
    priceMax: firstNum(pi.price_max, price),
    originPrice: firstNum(pi.origin_price),
    currency: r.currency || 'CNY',
    moq: firstNum(r.moq, r.quantity_begin),
    quantityPrices: r.quantity_prices || null,
    salesCount: firstNum(
      sale.sale_quantity_int,
      parseCount(sale.sale_quantity_90days),
      parseCount(sale.sale_quantity),
      sale.orders_count,
      parseCount(r.sale_count)
    ),
    salesText: sale.sale_quantity || null,
    rating: firstNum(r.rating_star, score.composite_score),
    repurchaseRate: parseCount(r.item_repurchase_rate),
    shop: {
      name: shop.company_name || shop.login_id || shop.shop_name || null,
      url: shop.shop_url || null,
      isFactory: !!shop.is_factory,
      isSuperFactory: !!shop.is_super_factory,
      isPowerfulSeller: !!shop.is_powerful_seller,
      years: firstNum(shop.shop_years),
      score: firstNum(score.composite_score),
    },
    areaFrom: delivery.area_from || [],
    freeShipping: !!(delivery.free_shipping ?? r.free_shipping),
    shipIn48h: !!(r.ship_in_48h ?? delivery.ship_in_48h),
    categoryPath: r.category_path || [],
    tag,
  };
}

/** 0..1 quality score: rating + sales + repurchase + shop quality + shipping */
function qualityScore(it) {
  const rating = it.rating !== null ? clamp(it.rating / 5, 0, 1) : 0.6;
  const sales = it.salesCount ? clamp(Math.log10(it.salesCount + 1) / 5, 0, 1) : 0;
  const rep = it.repurchaseRate !== null ? clamp(it.repurchaseRate / 50, 0, 1) : 0.4;
  const s = it.shop || {};
  const shop =
    (s.isSuperFactory ? 0.4 : 0) +
    (s.isPowerfulSeller ? 0.3 : 0) +
    (s.isFactory ? 0.1 : 0) +
    clamp((s.years || 0) / 10, 0, 1) * 0.2;
  const ship = (it.shipIn48h ? 0.5 : 0) + (it.freeShipping ? 0.5 : 0);
  return 0.3 * rating + 0.3 * sales + 0.2 * rep + 0.12 * shop + 0.08 * ship;
}

/** "2026-11-26" (given timezone e) */
function dateKey(tz) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function seededShuffle(arr, seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = (h = Math.imul(h ^ (h >>> 16), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0;
  const rand = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

module.exports = {
  HttpError, clamp, clampInt, toNum, parseCount, firstNum, parseBool,
  normalizeItem, qualityScore, dateKey, seededShuffle,
};
