'use strict';

const Router = require('@koa/router');

const users = require('../controllers/users');
const { authenticate } = require('../middleware/auth');
const { validateBody, validateQuery } = require('../middleware/validation');
const { schemas } = require('../lib/validation');

/**
 * Route table for /api/users. Static paths are declared before `/:id` so
 * `/search`, `/stats` and `/export` are never treated as ids.
 * @param {{ authService: object }} options
 * @returns {import('@koa/router')}
 */
function usersRouter(options) {
  const router = new Router({ prefix: '/api/users' });
  const auth = authenticate({ authService: options.authService });

  router.get('/', validateQuery(schemas.listQuery), users.list);
  router.get('/search', validateQuery(schemas.searchQuery), users.search);
  router.get('/stats', users.stats);
  router.get('/export', validateQuery(schemas.exportQuery), users.exportCsv);
  router.get('/:id', users.get);

  router.post('/', auth, validateBody(schemas.createUser), users.create);
  router.put('/:id', auth, validateBody(schemas.updateUser), users.update);
  router.delete('/:id', auth, users.remove);

  return router;
}

module.exports = { usersRouter };
