#!/usr/bin/env node
'use strict';

const config = require('../config');
const { TTLCache } = require('./lib/cache');
const { DbMetrics } = require('./lib/metrics');
const { Logger } = require('./lib/logger');
const { createManagedPool } = require('./lib/db');
const { runUp } = require('./lib/migrate');
const { createApp } = require('./app');

async function start() {
  const logger = new Logger();
  const metrics = new DbMetrics();
  const { pool } = createManagedPool({ logger, metrics });

  logger.info(`Пул MySQL создан (лимит: ${config.db.connectionLimit})`);

  if (process.env.AUTO_MIGRATE !== '0') {
    const migration = await runUp(pool);
    logger.info(`Миграции применены: ${migration.applied.length}`);
    migration.applied.forEach((id) => logger.info(`  + ${id}`));
  }

  const cache = new TTLCache({ ttl: config.server.cacheTtl });
  const app = createApp({ pool, cache, metrics, logger });

  const server = app.listen(config.server.port, () => {
    logger.info(`Koa-сервер запущен на порту ${config.server.port}`);
    logger.info(`Группа: ${config.group}`);
    logger.info(`База данных: ${config.db.database}`);
  });

  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    logger.warn(`${signal}: остановка сервера`);
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    logger.info('Сервер и пул закрыты');
  };

  process.on('SIGINT', () => {
    shutdown('SIGINT').then(() => process.exit(0));
  });
  process.on('SIGTERM', () => {
    shutdown('SIGTERM').then(() => process.exit(0));
  });

  return { server, pool, app, logger };
}

if (require.main === module) {
  start().catch((error) => {
    console.error(`[FAIL] ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { start };
