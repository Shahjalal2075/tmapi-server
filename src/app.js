const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const cfg = require('./config');
const { pool } = require('./db');
const { HttpError } = require('./utils');

const app = express();
app.set('trust proxy', 1); // Render proxy er pichone real IP pawar jonno

app.use(helmet());
app.use(compression());
app.use(
  cors({
    origin: cfg.corsOrigins.length ? cfg.corsOrigins : true,
    methods: ['GET', 'POST', 'OPTIONS'],
  })
);
app.use(express.json({ limit: '300kb' }));
app.use(morgan(cfg.isProd ? 'combined' : 'dev'));

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: true, time: new Date().toISOString() });
  } catch {
    res.status(503).json({ ok: false, db: false });
  }
});

app.use(
  '/api',
  rateLimit({
    windowMs: 60 * 1000,
    limit: cfg.rateLimitPerMin,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } },
  })
);

app.use('/api/categories', require('./routes/categories'));
app.use('/api/products', require('./routes/products'));
app.use('/api/deals', require('./routes/deals'));
app.use('/api/admin', require('./routes/admin'));

app.use((_req, _res, next) => next(new HttpError(404, 'Route not found')));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: { code: 'TOO_LARGE', message: 'Payload too large' } });
  }
  if (err instanceof HttpError) {
    return res
      .status(err.status)
      .json({ success: false, error: { code: `HTTP_${err.status}`, message: err.message, details: err.details } });
  }
  if (err.upstream) {
    console.error('[tmapi]', err.upstreamStatus, err.upstreamCode, err.message);
    return res.status(502).json({
      success: false,
      error: {
        code: 'UPSTREAM_ERROR',
        message: 'Product provider returned an error',
        details: { status: err.upstreamStatus ?? null, code: err.upstreamCode ?? null, msg: err.message },
      },
    });
  }
  console.error('[error]', err);
  res.status(500).json({
    success: false,
    error: { code: 'INTERNAL', message: cfg.isProd ? 'Internal server error' : err.message },
  });
});

module.exports = app;
