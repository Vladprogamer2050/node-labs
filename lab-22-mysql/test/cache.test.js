'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { TTLCache } = require('../server/lib/cache');

test('returns a cached value and counts hit/miss', () => {
  const cache = new TTLCache({ ttl: 60 });
  assert.equal(cache.get('a'), undefined);

  cache.set('a', 42);
  assert.equal(cache.get('a'), 42);

  const stats = cache.stats();
  assert.equal(stats.hits, 1);
  assert.equal(stats.misses, 1);
  assert.equal(stats.hitRate, 0.5);
});

test('entry expires after the ttl', () => {
  let now = 0;
  const cache = new TTLCache({ ttl: 10, now: () => now });
  cache.set('a', 1);
  now = 9000;
  assert.equal(cache.get('a'), 1);
  now = 10001;
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.stats().misses, 1);
});

test('deletePrefix removes only matching keys', () => {
  const cache = new TTLCache();
  cache.set('students:list:1', 1);
  cache.set('students:item:1', 2);
  cache.set('groups:list', 3);

  assert.equal(cache.deletePrefix('students:'), 2);
  assert.equal(cache.get('students:list:1'), undefined);
  assert.equal(cache.get('groups:list'), 3);
});

test('evicts the oldest entry when the limit is reached', () => {
  const cache = new TTLCache({ max: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.get('a');
  cache.set('c', 3);

  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);
  assert.equal(cache.stats().evictions, 1);
});

test('stats report size and ttl in seconds', () => {
  const cache = new TTLCache({ ttl: 30 });
  cache.set('a', 1);
  const stats = cache.stats();
  assert.equal(stats.size, 1);
  assert.equal(stats.ttl, 30);
});
