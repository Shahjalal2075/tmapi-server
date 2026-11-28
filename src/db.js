const { Pool } = require('pg');
const cfg = require('./config');

function sslOption(url) {
  if (process.env.DATABASE_SSL === 'true') return { rejectUnauthorized: false };
  if (process.env.DATABASE_SSL === 'false') return false;
  try {
    const host = new URL(url).hostname;
    // localhost ba Render internal host (dot nai) => SSL lagbe na
    if (host === 'localhost' || host === '127.0.0.1' || !host.includes('.')) return false;
    return { rejectUnauthorized: false };
  } catch {
    return false;
  }
}

const pool = new Pool({
  connectionString: cfg.databaseUrl,
  ssl: cfg.databaseUrl ? sslOption(cfg.databaseUrl) : false,
  max: 10,
  idleTimeoutMillis: 30000,
});

pool.on('error', (err) => console.error('[db] idle client error:', err.message));

async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS api_cache (
      key         TEXT PRIMARY KEY,
      value       JSONB NOT NULL,
      expires_at  TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_api_cache_expires ON api_cache (expires_at);

    CREATE TABLE IF NOT EXISTS curated_lists (
      list_key    TEXT PRIMARY KEY,
      date_key    TEXT NOT NULL,
      items       JSONB NOT NULL,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

module.exports = { pool, migrate };
