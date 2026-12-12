'use strict';

const Router = require('@koa/router');

const auth = require('../controllers/auth');
const { authenticate } = require('../middleware/auth');
const { validateBody } = require('../middleware/validation');
const { schemas } = require('../lib/validation');

/**
 * Public auth endpoints plus a protected logout.
 * @param {{ authService: object }} options
 * @returns {import('@koa/router')}
 */
function authRouter(options) {
  const router = new Router({ prefix: '/api/auth' });

  router.post('/register', validateBody(schemas.register), auth.register);
  router.post('/login', validateBody(schemas.login), auth.login);
  router.post('/refresh', validateBody(schemas.refresh), auth.refresh);
  router.post(
    '/logout',
    authenticate({ authService: options.authService }),
    validateBody(schemas.refresh),
    auth.logout,
  );

  return router;
}

module.exports = { authRouter };
