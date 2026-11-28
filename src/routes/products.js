const router = require('express').Router();
const cfg = require('../config');
const tmapi = require('../tmapi');
const curated = require('../curated');
const { makeKey, getOrSet } = require('../cache');
const { HttpError, normalizeItem } = require('../utils');
const {
  asyncHandler, ok, parseList, parseLanguage, parseId, shapeList, paginate, DETAIL_LANGS,
} = require('./helpers');

const norm = (r) => normalizeItem(r);

// GET /api/products/search?q=bag&page=1&limit=20&sort=sales&language=en
router.get(
  '/search',
  asyncHandler(async (req, res) => {
    const keyword = String(req.query.q ?? req.query.keyword ?? '').trim();
    if (!keyword) throw new HttpError(400, 'q (search keyword) is required');
    if (keyword.length > 100) throw new HttpError(400, 'q is too long (max 100 chars)');

    const p = { ...parseList(req.query), keyword, cat_id: parseId(req.query.cat_id, 'cat_id') };
    const { value, cached } = await getOrSet(makeKey('search', p), cfg.ttl.search, () =>
      tmapi.searchKeyword(p)
    );
    const { items, pagination } = shapeList(value, norm, p.page, p.pageSize);
    ok(res, items, { ...pagination, query: keyword, cached });
  })
);

// GET /api/products/category?cat_id=1031922&page=1
router.get(
  '/category',
  asyncHandler(async (req, res) => {
    const catId = parseId(req.query.cat_id, 'cat_id');
    if (!catId) throw new HttpError(400, 'cat_id is required');

    const p = { ...parseList(req.query), cat_id: catId };
    const { value, cached } = await getOrSet(
      makeKey('catitems', p),
      cfg.ttl.categoryProducts,
      () => tmapi.categoryItems(p)
    );
    const { items, pagination } = shapeList(value, norm, p.page, p.pageSize);
    ok(res, items, { ...pagination, catId, cached });
  })
);

// GET /api/products/super  (daily curated: best rating + trending, 100 ta)
router.get(
  '/super',
  asyncHandler(async (req, res) => {
    const list = await curated.getList('super');
    const { items, meta } = paginate(list.items, req.query, 100);
    ok(res, items, { ...meta, date: list.dateKey, updatedAt: list.updatedAt });
  })
);

// GET /api/products/top?page=1&limit=20  (home page feed)
router.get(
  '/top',
  asyncHandler(async (req, res) => {
    const list = await curated.getList('top');
    const { items, meta } = paginate(list.items, req.query, 20);
    ok(res, items, { ...meta, date: list.dateKey, updatedAt: list.updatedAt });
  })
);

// ---------- Image search ----------
const ALI_HOST = /(^|\.)(alicdn\.com|1688\.com|alibaba\.com|taobao\.com|tmall\.com|aliexpress\.com)$/i;
const MAX_B64_CHARS = 140000; // ~100KB JPEG

async function resolveImage(src) {
  if (src.img_base64) {
    const b64 = String(src.img_base64).replace(/^data:image\/\w+;base64,/, '');
    if (b64.length > MAX_B64_CHARS) {
      throw new HttpError(413, 'Image too large. JPEG max ~100KB (compress in frontend first)');
    }
    const r = await tmapi.convertImage({ img_base64: b64 });
    return r.image_url;
  }
  if (src.img_url) {
    let u;
    try { u = new URL(String(src.img_url)); } catch { throw new HttpError(400, 'img_url is not a valid URL'); }
    if (!['http:', 'https:'].includes(u.protocol)) throw new HttpError(400, 'img_url must be http(s)');
    if (ALI_HOST.test(u.hostname)) return u.toString();
    const { value } = await getOrSet(makeKey('imgconv', { url: u.toString() }), 3600, () =>
      tmapi.convertImage({ url: u.toString() })
    );
    return value.image_url;
  }
  throw new HttpError(400, 'img_url or img_base64 is required');
}

const imgSearch = asyncHandler(async (req, res) => {
  const src = req.method === 'POST' ? { ...req.query, ...req.body } : req.query;
  const p = parseList(src);
  p.img_url = await resolveImage(src);

  const { value, cached } = await getOrSet(makeKey('imgsearch', p), cfg.ttl.imageSearch, () =>
    tmapi.searchImage(p)
  );
  const { items, pagination } = shapeList(value, norm, p.page, p.pageSize);
  ok(res, items, { ...pagination, cached });
});

router.get('/img-search', imgSearch);   // ?img_url=https://...
router.post('/img-search', imgSearch);  // JSON { img_url } ba { img_base64 }

// GET /api/products/:productId/shipping?province=广东&quantity=1&weight=2
router.get(
  '/:productId/shipping',
  asyncHandler(async (req, res) => {
    const itemId = parseId(req.params.productId, 'productId');
    const province = String(req.query.province || '').trim();
    if (!province) throw new HttpError(400, 'province is required (e.g. 广东 / Guangdong)');
    const qty = req.query.quantity ? parseInt(req.query.quantity, 10) : undefined;
    const weight = req.query.weight ? parseFloat(req.query.weight) : undefined;

    const params = { item_id: itemId, province, total_quantity: qty, total_weight: weight };
    const { value, cached } = await getOrSet(makeKey('shipping', params), cfg.ttl.shipping, () =>
      tmapi.shippingFee(params)
    );
    ok(res, value, { cached });
  })
);

// GET /api/products/:productId?language=en   (ETA SOBAR SHESHE thakbe)
router.get(
  '/:productId',
  asyncHandler(async (req, res) => {
    const itemId = parseId(req.params.productId, 'productId');
    const language = parseLanguage(req.query, DETAIL_LANGS);
    const { value, cached } = await getOrSet(
      makeKey('detail', { itemId, language }),
      cfg.ttl.detail,
      () => tmapi.itemDetail({ item_id: itemId, language })
    );
    ok(res, value, { cached });
  })
);

module.exports = router;
