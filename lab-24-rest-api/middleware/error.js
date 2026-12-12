'use strict';

const { mapError } = require('../lib/errors');

/**
 * Centralised error middleware. Every thrown error becomes
 * `{ error, status, code, details? }`; internal errors never leak a stack.
 * @param {{ logger: import('../lib/logger').Logger }} options
 */
function errorMiddleware(options) {
  return async function handleErrors(ctx, next) {
    try {
      await next();
      if (ctx.status === 404 && ctx.body === undefined) {
        ctx.status = 404;
        ctx.body = { error: 'Not found', status: 404, code: 'NOT_FOUND' };
      }
    } catch (error) {
      const mapped = mapError(error);
      if (mapped.status >= 500) {
        options.logger.error(`${ctx.method} ${ctx.path} -> ${mapped.status}: ${error.stack || error.message}`);
      } else {
        options.logger.warn(`${ctx.method} ${ctx.path} -> ${mapped.status} ${mapped.code}`);
      }

      ctx.status = mapped.status;
      ctx.body = {
        error: mapped.message,
        status: mapped.status,
        code: mapped.code,
        ...(mapped.details ? { details: mapped.details } : {}),
      };
    }
  };
}

module.exports = { errorMiddleware };
