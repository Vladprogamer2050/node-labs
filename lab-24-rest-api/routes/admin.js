'use strict';

const Router = require('@koa/router');

const admin = require('../controllers/admin');
const { authenticate, requireRole } = require('../middleware/auth');
const { validateQuery } = require('../middleware/validation');
const { schemas } = require('../lib/validation');

/**
 * Admin-only routes. The role check happens after JWT verification.
 * @param {{ authService: object }} options
 * @returns {import('@koa/router')}
 */
function adminRouter(options) {
  const router = new Router({ prefix: '/api/admin' });

  router.get(
    '/users',
    authenticate({ authService: options.authService }),
    requireRole('admin'),
    validateQuery(schemas.listQuery),
    admin.list,
  );

  return router;
}

module.exports = { adminRouter };
