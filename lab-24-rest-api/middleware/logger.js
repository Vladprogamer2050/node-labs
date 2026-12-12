'use strict';

/**
 * Logs method, path, status and duration for every request.
 * @param {{ logger: import('../lib/logger').Logger }} options
 */
function loggerMiddleware(options) {
  return async function logRequest(ctx, next) {
    const started = process.hrtime.bigint();
    await next();
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    ctx.set('X-Response-Time', `${ms.toFixed(1)}ms`);
    options.logger.request(ctx.method, ctx.path, ctx.status, ms);
  };
}

module.exports = { loggerMiddleware };
