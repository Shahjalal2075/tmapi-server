const crypto = require('crypto');
const { pool } = require('./db');

const inflight = new Map();

function makeKey(ns, params = {}) {
  const sorted = Object.keys(params)
    .sort()
    .reduce((acc, k) => {
      const v = params[k];
      if (v !== undefined && v !== null && v !== '') acc[k] = v;
      return acc;
    }, {});
  const hash = crypto.createHash('sha1').update(JSON.stringify(sorted)).digest('hex');
  return `${ns}:${hash}`;
}

/**
 * DB cache theke dao, na thakle fn() call kore save koro.
 * Same key te ek shathe onek request ashle upstream a shudhu 1 bar jabe.
 */
async function getOrSet(key, ttlSec, fn) {
  try {
    const hit = await pool.query(
      'SELECT value FROM api_cache WHERE key = $1 AND expires_at > now()',
      [key]
    );
    if (hit.rows[0]) return { value: hit.rows[0].value, cached: true };
  } catch (e) {
    console.error('[cache] read failed:', e.message);
  }

  if (inflight.has(key)) return inflight.get(key);

  const p = (async () => {
    try {
      const value = await fn();
      try {
        await pool.query(
          `INSERT INTO api_cache (key, value, expires_at)
           VALUES ($1, $2::jsonb, now() + ($3 || ' seconds')::interval)
           ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
          [key, JSON.stringify(value), String(ttlSec)]
        );
      } catch (e) {
        console.error('[cache] write failed:', e.message);
      }
      return { value, cached: false };
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, p);
  return p;
}

async function purgeExpired() {
  const r = await pool.query('DELETE FROM api_cache WHERE expires_at < now()');
  return r.rowCount;
}

module.exports = { makeKey, getOrSet, purgeExpired };
