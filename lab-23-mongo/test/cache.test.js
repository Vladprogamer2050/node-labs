'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { TTLCache } = require('../server/lib/cache');

test('cache returns stored values and counts a hit', () => {
  const cache = new TTLCache({ ttl: 60 });
  cache.set('students:list', { total: 1 });

  assert.deepEqual(cache.get('students:list'), { total: 1 });
  const stats = cache.stats();
  assert.equal(stats.hits, 1);
  assert.equal(stats.misses, 0);
  assert.equal(stats.size, 1);
});

test('missing keys count as misses', () => {
  const cache = new TTLCache();
  assert.equal(cache.get('absent'), undefined);
  assert.equal(cache.stats().misses, 1);
});

test('expired entries are removed', () => {
  let now = 1000;
  const cache = new TTLCache({ ttl: 1, now: () => now });
  cache.set('key', 'value');
  now += 1001;

  assert.equal(cache.get('key'), undefined);
  assert.equal(cache.stats().size, 0);
  assert.equal(cache.stats().misses, 1);
});

test('deletePrefix removes only matching keys', () => {
  const cache = new TTLCache();
  cache.set('students:list:1', 'a');
  cache.set('students:item:2', 'b');
  cache.set('groups:list', 'c');

  assert.equal(cache.deletePrefix('students:'), 2);
  assert.equal(cache.get('groups:list'), 'c');
  assert.equal(cache.stats().size, 1);
});

test('max size evicts the oldest entry', () => {
  const cache = new TTLCache({ max: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);

  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('c'), 3);
  assert.equal(cache.stats().evictions, 1);
});

test('hit rate is rounded to two digits', () => {
  const cache = new TTLCache();
  cache.set('a', 1);
  cache.get('a');
  cache.get('a');
  cache.get('missing');

  assert.equal(cache.stats().hitRate, 0.67);
});
