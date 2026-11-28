const router = require('express').Router();
const cfg = require('../config');
const tmapi = require('../tmapi');
const { makeKey, getOrSet } = require('../cache');
const { asyncHandler, ok, parseId } = require('./helpers');

// GET /api/categories            -> sob first-level category
// GET /api/categories?cat_id=123 -> oi category er info, children, path
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const catId = parseId(req.query.cat_id ?? req.query.id, 'cat_id');
    const { value, cached } = await getOrSet(
      makeKey('categories', { catId }),
      cfg.ttl.categories,
      () => tmapi.categoryInfo({ cat_id: catId })
    );
    ok(res, value, { cached });
  })
);

module.exports = router;
