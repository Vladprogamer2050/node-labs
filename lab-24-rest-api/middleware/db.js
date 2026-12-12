'use strict';

/**
 * Injects the shared database handle into every request: `ctx.db`.
 * The client itself is created once in app.js.
 * @param {import('mongodb').Db} db
 */
function dbMiddleware(db) {
  return async function attachDb(ctx, next) {
    ctx.db = db;
    await next();
  };
}

module.exports = { dbMiddleware };
