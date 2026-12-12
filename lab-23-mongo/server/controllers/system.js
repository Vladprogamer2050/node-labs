'use strict';

const config = require('../../config');
const { describeServer } = require('../../db');

/**
 * GET /api/health — server version, replica set name and collection counts.
 */
async function health(ctx) {
  const started = process.hrtime.bigint();
  const ping = await ctx.db.command({ ping: 1 });
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  const server = await describeServer(ctx.client);
  const [students, groups] = await Promise.all([
    ctx.db.collection('students').estimatedDocumentCount(),
    ctx.db.collection('groups').estimatedDocumentCount(),
  ]);

  ctx.body = {
    status: 'ok',
    lab: config.lab,
    group: config.group,
    database: ctx.db.databaseName,
    mongo: { version: server.version, setName: server.setName, primary: server.primary },
    ping: { ok: ping.ok === 1, ms: Number(ms.toFixed(2)) },
    collections: { students, groups },
  };
}

/**
 * GET /api/metrics — in-memory operation counters.
 */
async function metrics(ctx) {
  ctx.body = {
    data: ctx.metrics.snapshot(ctx.cache.stats()),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
  };
}

/**
 * GET /api/cache/stats — TTL cache counters.
 */
async function cacheStats(ctx) {
  ctx.body = { data: ctx.cache.stats() };
}

/**
 * GET /api/changes — last change stream events seen by the server.
 */
async function changes(ctx) {
  const feed = ctx.changeFeed;
  ctx.body = {
    watching: Boolean(feed),
    data: feed ? feed.recent() : [],
  };
}

module.exports = { health, metrics, cacheStats, changes };
