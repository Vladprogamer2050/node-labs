'use strict';

const crypto = require('node:crypto');

const { mapError } = require('../lib/http-error');

/**
 * Adds a request id to every response and to the structured error body.
 */
async function requestId(ctx, next) {
  const id = ctx.get('X-Request-Id') || crypto.randomUUID();
  ctx.state.requestId = id;
  ctx.set('X-Request-Id', id);
  await next();
}

/**
 * Access log: method, path, status and duration.
 * @param {import('../lib/logger').Logger} logger
 */
function accessLog(logger) {
  return async (ctx, next) => {
    const started = process.hrtime.bigint();
    await next();
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const line = `${ctx.method} ${ctx.path} -> ${ctx.status} (${ms.toFixed(1)}ms)`;
    if (ctx.status >= 500) logger.error(line);
    else logger.info(line);
  };
}

/**
 * Centralized error handler: maps Mongo errors to HTTP statuses and always
 * returns structured JSON.
 */
async function errorHandler(ctx, next) {
  try {
    await next();
  } catch (error) {
    const mapped = mapError(error);
    ctx.status = mapped.status;
    ctx.body = {
      error: {
        code: mapped.code,
        message: mapped.message,
        ...(mapped.details ? { details: mapped.details } : {}),
      },
      requestId: ctx.state.requestId,
      ...(error.transaction ? { transaction: error.transaction } : {}),
    };

    if (ctx.state.logger) {
      if (mapped.status >= 500) ctx.state.logger.error(`${ctx.method} ${ctx.path}`, error);
      else ctx.state.logger.warn(`${ctx.method} ${ctx.path} -> ${mapped.status} ${mapped.code}`);
    }
  }
}

/**
 * Small set of security headers for a JSON API.
 */
async function securityHeaders(ctx, next) {
  await next();
  ctx.set('X-Content-Type-Options', 'nosniff');
  ctx.set('X-Frame-Options', 'DENY');
  ctx.set('Referrer-Policy', 'no-referrer');
  if (ctx.path.startsWith('/api/')) ctx.set('Cache-Control', 'no-store');
}

/**
 * Injects the database, cache, metrics and services into the Koa context.
 * @param {{ db: object, cache: object, metrics: object, services: object, logger: object }} deps
 */
function context(deps) {
  return async (ctx, next) => {
    ctx.db = deps.db;
    ctx.client = deps.client;
    ctx.cache = deps.cache;
    ctx.metrics = deps.metrics;
    ctx.services = deps.services;
    ctx.changeFeed = deps.changeFeed;
    ctx.state.logger = deps.logger;
    await next();
  };
}

/**
 * JSON 404 for unknown routes.
 */
async function notFound(ctx) {
  ctx.status = 404;
  ctx.body = {
    error: { code: 'NOT_FOUND', message: `Маршрут не найден: ${ctx.method} ${ctx.path}` },
    requestId: ctx.state.requestId,
  };
}

module.exports = { requestId, accessLog, errorHandler, securityHeaders, context, notFound };
