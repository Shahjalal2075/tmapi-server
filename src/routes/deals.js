const router = require('express').Router();
const curated = require('../curated');
const { asyncHandler, ok, paginate } = require('./helpers');

// GET /api/deals/best-sellers  (daily curated, sales onujayi, 100 ta)
router.get(
  '/best-sellers',
  asyncHandler(async (req, res) => {
    const list = await curated.getList('best_sellers');
    const { items, meta } = paginate(list.items, req.query, 100);
    ok(res, items, { ...meta, date: list.dateKey, updatedAt: list.updatedAt });
  })
);

// GET /api/deals/today  (ajker top 20, prottidin change hoy)
router.get(
  '/today',
  asyncHandler(async (req, res) => {
    const list = await curated.getList('today');
    const { items, meta } = paginate(list.items, req.query, 20);
    ok(res, items, { ...meta, date: list.dateKey, updatedAt: list.updatedAt });
  })
);

module.exports = router;
