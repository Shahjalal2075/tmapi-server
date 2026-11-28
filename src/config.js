require('dotenv').config();

const int = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};
const list = (v, d) =>
  v && v.trim() ? v.split(',').map((s) => s.trim()).filter(Boolean) : d;

const DEFAULT_SEEDS = [
  '女装', '男装', '童装', '鞋靴', '箱包', '饰品',
  '手机配件', '家居用品', '美妆个护', '玩具', '运动户外', '厨房用品',
];

module.exports = {
  port: int(process.env.PORT, 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  databaseUrl: process.env.DATABASE_URL,
  adminKey: process.env.ADMIN_KEY || '',
  timezone: process.env.APP_TIMEZONE || 'Asia/Dhaka',
  defaultLanguage: process.env.DEFAULT_LANGUAGE || 'en',
  corsOrigins: list(process.env.CORS_ORIGINS, []),
  rateLimitPerMin: int(process.env.RATE_LIMIT_PER_MIN, 120),
  tmapi: {
    baseUrl: process.env.TMAPI_BASE_URL || 'http://api.tmapi.top',
    apiKey: process.env.TMAPI_API_KEY || '',
    timeoutMs: int(process.env.TMAPI_TIMEOUT_MS, 20000),
  },
  ttl: {
    categories: int(process.env.TTL_CATEGORIES, 86400),
    search: int(process.env.TTL_SEARCH, 600),
    categoryProducts: int(process.env.TTL_CATEGORY_PRODUCTS, 900),
    detail: int(process.env.TTL_DETAIL, 21600),
    shipping: int(process.env.TTL_SHIPPING, 21600),
    imageSearch: int(process.env.TTL_IMAGE_SEARCH, 1800),
  },
  curated: {
    seeds: list(process.env.CURATED_SEEDS, DEFAULT_SEEDS),
    pagesPerSeed: int(process.env.CURATED_PAGES_PER_SEED, 2),
    minRating: parseFloat(process.env.CURATED_MIN_RATING || '4'),
    language: process.env.CURATED_LANGUAGE || process.env.DEFAULT_LANGUAGE || 'en',
    enableCron: process.env.ENABLE_CRON !== 'false',
  },
};
