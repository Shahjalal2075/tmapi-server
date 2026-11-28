const cron = require('node-cron');
const cfg = require('./config');
const app = require('./app');
const { pool, migrate } = require('./db');
const curated = require('./curated');
const { purgeExpired } = require('./cache');

async function main() {
  if (!cfg.databaseUrl) throw new Error('DATABASE_URL is not set');
  if (!cfg.tmapi.apiKey) console.warn('[warn] TMAPI_API_KEY is not set - API calls will fail');
  if (!cfg.adminKey) console.warn('[warn] ADMIN_KEY is not set - /api/admin is disabled');

  await migrate();

  const server = app.listen(cfg.port, () => {
    console.log(`[server] listening on :${cfg.port} (${cfg.nodeEnv})`);
  });

  // Boot er por background e aj er curated list ready rakhi (na thakle)
  curated.ensureFresh().catch((e) => console.error('[curated] startup refresh failed:', e.message));

  if (cfg.curated.enableCron) {
    // Prottidin raat 00:05 (APP_TIMEZONE) e refresh
    cron.schedule(
      '5 0 * * *',
      () => curated.refreshAll().catch((e) => console.error('[cron] refresh failed:', e.message)),
      { timezone: cfg.timezone }
    );
    // Prottoke ghontay expired cache cleanup
    cron.schedule('17 * * * *', () => purgeExpired().catch(() => {}), { timezone: cfg.timezone });
  }

  const shutdown = (sig) => {
    console.log(`[server] ${sig} received, shutting down`);
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((e) => {
  console.error('[fatal]', e);
  process.exit(1);
});
