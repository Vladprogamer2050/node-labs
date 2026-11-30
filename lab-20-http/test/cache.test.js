'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { TtlCache } = require('../lib/cache');
const { Metrics } = require('../lib/metrics');

test('cache stores and returns an entry within the TTL', () => {
  const cache = new TtlCache(60000);
  const value = { body: Buffer.from('ok'), headers: {} };

  cache.set('GET /api/items', value);
  const hit = cache.get('GET /api/items');

  assert.ok(hit);
  assert.equal(hit.value.body.toString(), 'ok');
  assert.ok(hit.expiresIn > 0);
});

test('cache reports a miss for an unknown key and counts it', () => {
  const cache = new TtlCache(60000);
  assert.equal(cache.get('GET /api/nothing'), null);
  assert.equal(cache.stats().misses, 1);
});

test('cache expires entries older than the TTL', () => {
  const cache = new TtlCache(1000);
  cache.set('GET /api/time', { body: Buffer.from('x'), headers: {} });
  cache.entries.get('GET /api/time').createdAt = Date.now() - 5000;

  assert.equal(cache.get('GET /api/time'), null);
  assert.equal(cache.stats().size, 0);
});

test('cache invalidation drops every entry and returns the count', () => {
  const cache = new TtlCache(60000);
  cache.set('a', { body: Buffer.from('1'), headers: {} });
  cache.set('b', { body: Buffer.from('2'), headers: {} });

  assert.equal(cache.invalidate(), 2);
  assert.equal(cache.stats().size, 0);
});

test('metrics count total, methods and statuses', () => {
  const metrics = new Metrics('478');
  metrics.record('GET', 200);
  metrics.record('GET', 304);
  metrics.record('POST', 201);

  const snapshot = metrics.snapshot();
  assert.equal(snapshot.group, '478');
  assert.equal(snapshot.total, 3);
  assert.equal(snapshot.byMethod.GET, 2);
  assert.equal(snapshot.byMethod.POST, 1);
  assert.equal(snapshot.byStatus['200'], 1);
  assert.equal(snapshot.byStatus['304'], 1);
  assert.equal(snapshot.byStatus['201'], 1);
  assert.ok(snapshot.startedAt);
});
