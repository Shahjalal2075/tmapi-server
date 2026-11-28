/**
 * Daily curated lists: super, best_sellers, today, top (home feed).
 *
 * Ekta refresh e seed keyword gulo theke (sort=sales) product tane,
 * dedupe kore, score diye 4 ta list banay ar DB te rakhe.
 * Tarpor request e shudhu DB theke pora hoy => TMAPI call lage na.
 */
const { pool } = require('./db');
const tmapi = require('./tmapi');
const cfg = require('./config');
const { normalizeItem, qualityScore, dateKey, seededShuffle } = require('./utils');

const LIST_KEYS = ['super', 'best_sellers', 'today', 'top'];
let running = null;
let lastFailedAt = 0;
const RETRY_COOLDOWN_MS = 10 * 60 * 1000;

async function mapLimit(arr, limit, fn) {
  const results = new Array(arr.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, arr.length) }, async () => {
    while (i < arr.length) {
      const idx = i++;
      try {
        results[idx] = { ok: true, value: await fn(arr[idx]) };
      } catch (error) {
        results[idx] = { ok: false, error, input: arr[idx] };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

async function fetchSeed(seed) {
  const out = [];
  for (let page = 1; page <= cfg.curated.pagesPerSeed; page++) {
    const data = await tmapi.searchKeyword({
      keyword: seed,
      language: cfg.curated.language,
      page,
      pageSize: 20,
      sort: 'sales',
    });
    const items = (data.items || []).map((i) => normalizeItem(i, seed));
    out.push(...items);
    if (!items.length || data.has_next_page === false) break;
  }
  return out;
}

const withRank = (list) => list.map((it, i) => ({ ...it, rank: i + 1 }));

function capPerTag(list, cap, size) {
  const counts = {};
  const picked = [];
  const rest = [];
  for (const it of list) {
    counts[it.tag] = (counts[it.tag] || 0) + 1;
    (counts[it.tag] <= cap ? picked : rest).push(it);
  }
  return [...picked, ...rest].slice(0, size);
}

function buildLists(rawItems, day) {
  const byId = new Map();
  for (const it of rawItems) if (!byId.has(it.id)) byId.set(it.id, it);

  const all = [...byId.values()]
    .filter((i) => i.image && i.price !== null)
    .map((i) => ({ ...i, score: Number(qualityScore(i).toFixed(4)) }));

  const byScore = [...all].sort((a, b) => b.score - a.score);

  // SUPER: rating bhalo + sales + repurchase. Seed per cap diye variety.
  const goodRated = byScore.filter(
    (i) => i.rating === null || i.rating >= cfg.curated.minRating
  );
  const pool = goodRated.length >= 100 ? goodRated : byScore;
  const cap = Math.ceil((100 / Math.max(cfg.curated.seeds.length, 1)) * 1.6);
  const superList = capPerTag(pool, cap, 100);

  // BEST SELLERS: sales onujayi
  const bestSellers = [...all]
    .sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0) || b.score - a.score)
    .slice(0, 100);

  // TODAY: super er top 40 theke date-seeded shuffle kore 20 ta (prottidin alada)
  const today = seededShuffle(superList.slice(0, 40), day).slice(0, 20);

  // TOP (home feed): seed wise round-robin, tai home page e sob category er mix thake
  const groups = new Map();
  for (const it of byScore) {
    if (!groups.has(it.tag)) groups.set(it.tag, []);
    groups.get(it.tag).push(it);
  }
  const order = seededShuffle([...groups.keys()], day);
  const top = [];
  let added = true;
  for (let round = 0; added && top.length < 200; round++) {
    added = false;
    for (const tag of order) {
      const it = groups.get(tag)[round];
      if (it) { top.push(it); added = true; }
    }
  }

  return {
    super: withRank(superList),
    best_sellers: withRank(bestSellers),
    today: withRank(today),
    top: withRank(top.slice(0, 200)),
  };
}

async function refreshAll() {
  if (running) return running;
  running = (async () => {
    const started = Date.now();
    try {
      const day = dateKey(cfg.timezone);
      const results = await mapLimit(cfg.curated.seeds, 3, fetchSeed);

      const failed = results.filter((r) => !r.ok);
      failed.forEach((f) =>
        console.error(`[curated] seed "${f.input}" failed: ${f.error.message}`)
      );
      const items = results.filter((r) => r.ok).flatMap((r) => r.value);
      if (!items.length) throw new Error('No products fetched from TMAPI (check API key / credits)');

      const lists = buildLists(items, day);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const key of LIST_KEYS) {
          await client.query(
            `INSERT INTO curated_lists (list_key, date_key, items, updated_at)
             VALUES ($1, $2, $3::jsonb, now())
             ON CONFLICT (list_key) DO UPDATE
             SET date_key = EXCLUDED.date_key, items = EXCLUDED.items, updated_at = now()`,
            [key, day, JSON.stringify(lists[key])]
          );
        }
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }

      const summary = {
        date: day,
        seeds: cfg.curated.seeds.length,
        seedsFailed: failed.length,
        fetched: items.length,
        lists: Object.fromEntries(LIST_KEYS.map((k) => [k, lists[k].length])),
        tookMs: Date.now() - started,
      };
      console.log('[curated] refreshed', JSON.stringify(summary));
      return summary;
    } catch (e) {
      lastFailedAt = Date.now();
      throw e;
    } finally {
      running = null;
    }
  })();
  return running;
}

async function readList(key) {
  const r = await pool.query(
    'SELECT date_key, items, updated_at FROM curated_lists WHERE list_key = $1',
    [key]
  );
  return r.rows[0] || null;
}

/** List dao. Aj er data na thakle purono ta dekhiye background e refresh kore. */
async function getList(key) {
  let row = await readList(key);
  const today = dateKey(cfg.timezone);

  if (!row) {
    await refreshAll();
    row = await readList(key);
  } else if (row.date_key !== today && Date.now() - lastFailedAt > RETRY_COOLDOWN_MS) {
    refreshAll().catch((e) => console.error('[curated] background refresh failed:', e.message));
  }
  if (!row) throw new Error('Curated list is not available yet');
  return { items: row.items, dateKey: row.date_key, updatedAt: row.updated_at };
}

async function ensureFresh() {
  const row = await readList('super');
  if (!row || row.date_key !== dateKey(cfg.timezone)) return refreshAll();
  return null;
}

async function status() {
  const r = await pool.query(
    `SELECT list_key, date_key, jsonb_array_length(items) AS count, updated_at
     FROM curated_lists ORDER BY list_key`
  );
  return { today: dateKey(cfg.timezone), refreshing: !!running, lists: r.rows };
}

module.exports = { getList, refreshAll, ensureFresh, status };
