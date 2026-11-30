'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { Router, compilePattern } = require('../lib/router');

test('compilePattern matches a static path with an optional trailing slash', () => {
  const pattern = compilePattern('/about');
  assert.equal(pattern.test('/about'), true);
  assert.equal(pattern.test('/about/'), true);
  assert.equal(pattern.test('/about/x'), false);
});

test('compilePattern extracts named parameters', () => {
  const pattern = compilePattern('/users/:userId/posts/:postId');
  const match = pattern.exec('/users/7/posts/42');
  assert.equal(match.groups.userId, '7');
  assert.equal(match.groups.postId, '42');
});

test('compilePattern escapes regular expression characters in literals', () => {
  const pattern = compilePattern('/files/a.b');
  assert.equal(pattern.test('/files/a.b'), true);
  assert.equal(pattern.test('/files/axb'), false);
});

test('router returns params for the matching method', () => {
  const router = new Router();
  router.get('/users/:id', () => {});

  const found = router.find('GET', '/users/15');
  assert.equal(found.params.id, '15');
  assert.equal(found.methodNotAllowed, undefined);
});

test('router decodes URL-encoded parameter values', () => {
  const router = new Router();
  router.get('/search/:query', () => {});

  const found = router.find('GET', '/search/%D0%BD%D0%BE%D0%B4%D0%B0');
  assert.equal(found.params.query, 'нода');
});

test('router reports 405 with the allowed methods for a known path', () => {
  const router = new Router();
  router.get('/api/students', () => {});
  router.post('/api/students', () => {});

  const found = router.find('PATCH', '/api/students');
  assert.equal(found.methodNotAllowed, true);
  assert.deepEqual(found.allowed.sort(), ['GET', 'POST']);
});

test('router returns null for an unknown path', () => {
  const router = new Router();
  router.get('/known', () => {});
  assert.equal(router.find('GET', '/unknown'), null);
});

test('HEAD requests are served by GET routes', () => {
  const router = new Router();
  router.get('/page', () => {});

  const found = router.find('HEAD', '/page');
  assert.ok(found.route);
  assert.equal(found.methodNotAllowed, undefined);
});

test('describe lists routes in registration order', () => {
  const router = new Router();
  router.get('/', () => {});
  router.post('/api/items', () => {});

  assert.deepEqual(router.describe(), ['GET /', 'POST /api/items']);
});
