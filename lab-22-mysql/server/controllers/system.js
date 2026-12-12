'use strict';

const { HttpError } = require('../lib/http-error');

async function health(ctx) {
  try {
    await ctx.db.query('SELECT 1 AS ok');
  } catch (error) {
    throw new HttpError(503, 'DB_UNAVAILABLE', 'База данных недоступна');
  }
  ctx.body = {
    status: 'ok',
    database: 'up',
    group: '478',
    uptime: Math.round(process.uptime()),
  };
}

async function cacheStats(ctx) {
  ctx.body = { data: ctx.cache.stats() };
}

async function metrics(ctx) {
  ctx.body = { data: ctx.metrics.snapshot(ctx.cache.stats()) };
}

module.exports = { health, cacheStats, metrics };
