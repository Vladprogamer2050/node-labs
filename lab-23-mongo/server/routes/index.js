'use strict';

const Router = require('@koa/router');

const students = require('../controllers/students');
const groups = require('../controllers/groups');
const system = require('../controllers/system');

const ID = ':id';
const GROUP = ':group(\\d{3})';

/**
 * Builds the API router.
 * @returns {import('@koa/router')}
 */
function createRouter() {
  const router = new Router({ prefix: '/api' });

  router.get('/health', system.health);
  router.get('/metrics', system.metrics);
  router.get('/cache/stats', system.cacheStats);
  router.get('/changes', system.changes);

  router.get('/students/stats', students.stats);
  router.get('/students/search', students.search);
  router.get('/students', students.list);
  router.post('/students/batch', students.batch);
  router.post('/students', students.create);
  router.get(`/students/${ID}`, students.get);
  router.put(`/students/${ID}`, students.update);
  router.delete(`/students/${ID}`, students.remove);

  router.get('/groups', groups.list);
  router.post('/groups', groups.create);
  router.get(`/groups/${GROUP}/students`, groups.students);

  return router;
}

module.exports = { createRouter };
