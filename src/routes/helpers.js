const cfg = require('../config');
const { HttpError, clampInt, toNum, parseBool } = require('../utils');

const SORTS = ['default', 'sales', 'price_up', 'price_down'];
const LANGS = ['en', 'zh', 'ru', 'vi', 'ja', 'ko'];
const DETAIL_LANGS = ['en', 'zh', 'ru', 'th', 'pt', 'es', 'tr', 'vi', 'ja', 'ko'];
const FILTER_NUM = ['price_start', 'price_end'];
const FILTER_BOOL = [
  'new_arrival', 'support_dropshipping', 'free_shipping',
  'is_super_factory', 'is_factory', 'verified_supplier',
];

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function ok(res, data, meta = {}) {
  res.json({ success: true, data, meta });
}

function parseLanguage(q, allowed = LANGS) {
  if (q.language === undefined || q.language === '') return cfg.defaultLanguage;
  if (!allowed.includes(q.language)) {
    throw new HttpError(400, `language must be one of: ${allowed.join(', ')}`);
  }
  return q.language;
}

function parseFilters(q) {
  const f = {};
  for (const k of FILTER_NUM) {
    const n = toNum(q[k]);
    if (n !== null && n >= 0) f[k] = String(n);
  }
  for (const k of FILTER_BOOL) {
    const b = parseBool(q[k]);
    if (b !== undefined) f[k] = b;
  }
  return f;
}

function parseList(q) {
  if (q.sort && !SORTS.includes(q.sort)) {
    throw new HttpError(400, `sort must be one of: ${SORTS.join(', ')}`);
  }
  return {
    page: clampInt(q.page, 1, 1, 500),
    pageSize: clampInt(q.limit ?? q.page_size, 20, 1, 20),
    sort: q.sort || 'default',
    language: parseLanguage(q),
    ...parseFilters(q),
  };
}

function parseId(v, name) {
  if (v === undefined || v === '') return undefined;
  if (!/^\d{1,20}$/.test(String(v))) throw new HttpError(400, `${name} must be numeric`);
  return String(v);
}

/** TMAPI list response -> { items, pagination } */
function shapeList(data, normalize, page, pageSize) {
  const items = (data.items || []).map((i) => normalize(i));
  const total = data.total_count ?? null;
  const hasNext =
    data.has_next_page ??
    (total !== null ? page * pageSize < total : items.length >= pageSize);
  return {
    items,
    pagination: { page: data.page ?? page, pageSize: data.page_size ?? pageSize, total, hasNext },
  };
}

/** Curated (DB) list ke page kore deya */
function paginate(list, query, defLimit) {
  const page = clampInt(query.page, 1, 1, 1000);
  const limit = clampInt(query.limit, defLimit, 1, 200);
  const start = (page - 1) * limit;
  return {
    items: list.slice(start, start + limit),
    meta: { page, limit, total: list.length, hasNext: start + limit < list.length },
  };
}

module.exports = {
  asyncHandler, ok, parseList, parseFilters, parseLanguage, parseId,
  shapeList, paginate, LANGS, DETAIL_LANGS, SORTS,
};
