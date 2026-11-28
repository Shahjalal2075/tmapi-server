const crypto = require('crypto');
const router = require('express').Router();
const cfg = require('../config');
const curated = require('../curated');
const { purgeExpired } = require('../cache');
const { HttpError } = require('../utils');
const { asyncHandler, ok } = require('./helpers');

function requireAdmin(req, _res, next) {
  const given = String(req.get('x-admin-key') || '');
  const expected = cfg.adminKey;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return next(new HttpError(401, 'Unauthorized'));
  }
  next();
}

router.use(requireAdmin);

// POST /api/admin/refresh  -> curated lists abar build kore (background e cholbe)
router.post(
  '/refresh',
  asyncHandler(async (_req, res) => {
    curated.refreshAll().catch((e) => console.error('[admin] refresh failed:', e.message));
    res.status(202).json({ success: true, data: { message: 'Refresh started' }, meta: {} });
  })
);

// GET /api/admin/status
router.get(
  '/status',
  asyncHandler(async (_req, res) => ok(res, await curated.status()))
);

// POST /api/admin/purge-cache -> expired cache delete
router.post(
  '/purge-cache',
  asyncHandler(async (_req, res) => ok(res, { deleted: await purgeExpired() }))
);

module.exports = router;
