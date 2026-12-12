'use strict';

const { usersRouter } = require('./users');
const { authRouter } = require('./auth');
const { adminRouter } = require('./admin');

/**
 * Builds the Koa middleware for every API router.
 * @param {{ authService: object }} options
 * @returns {import('koa').Middleware[]}
 */
function apiRoutes(options) {
  const routers = [
    authRouter(options),
    usersRouter(options),
    adminRouter(options),
  ];
  return routers.flatMap((router) => [router.routes(), router.allowedMethods()]);
}

module.exports = { apiRoutes };
