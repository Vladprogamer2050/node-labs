'use strict';

/**
 * Simple fixed-window rate limiter: 100 requests per minute per IP by default.
 * The window and limit are configurable so the demo can lower them.
 * @param {{ windowMs: number, max: number, logger?: object }} options
 */
function rateLimit(options) {
  const windowMs = Math.max(Number(options.windowMs) || 60_000, 1000);
  const max = Number(options.max) || 100;
  const hits = new Map();

  return async function rateLimitMiddleware(ctx, next) {
    const now = Date.now();
    const key = ctx.ip || 'unknown';
    let entry = hits.get(key);

    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const remaining = Math.max(max - entry.count, 0);
    ctx.set('X-RateLimit-Limit', String(max));
    ctx.set('X-RateLimit-Remaining', String(remaining));
    ctx.set('X-RateLimit-Reset', String(Math.ceil(entry.reset / 1000)));

    if (entry.count > max) {
      ctx.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      ctx.status = 429;
      ctx.body = {
        error: 'Too many requests',
        status: 429,
        code: 'RATE_LIMITED',
        retryAfter: Math.ceil((entry.reset - now) / 1000),
      };
      if (options.logger) {
        options.logger.warn(`Rate limit: ${key} превысил ${max} запросов за ${windowMs} мс`);
      }
      return;
    }

    await next();
  };
}

module.exports = { rateLimit };
