'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { DbMetrics } = require('../server/lib/metrics');

test('metrics count operations and durations', () => {
  const metrics = new DbMetrics();
  metrics.record('find', 10);
  metrics.record('insert', 30);

  const snapshot = metrics.snapshot();
  assert.equal(snapshot.operations, 2);
  assert.equal(snapshot.byType.find, 1);
  assert.equal(snapshot.byType.insert, 1);
  assert.equal(snapshot.avgTime, 20);
  assert.equal(snapshot.maxTime, 30);
});

test('errors are counted separately', () => {
  const metrics = new DbMetrics();
  metrics.record('find', 5, new Error('boom'));

  const snapshot = metrics.snapshot();
  assert.equal(snapshot.operations, 1);
  assert.equal(snapshot.errors, 1);
});

test('unknown operation types fall back to other', () => {
  const metrics = new DbMetrics();
  metrics.record('replace', 1);
  assert.equal(metrics.snapshot().byType.other, 1);
});

test('slowest list keeps the five slowest entries sorted', () => {
  const metrics = new DbMetrics();
  for (const ms of [5, 50, 20, 100, 1, 70]) metrics.record('find', ms);

  const slowest = metrics.snapshot().slowest;
  assert.equal(slowest.length, 5);
  assert.deepEqual(slowest.map((item) => item.ms), [100, 70, 50, 20, 5]);
});

test('measure records success and failure', async () => {
  const metrics = new DbMetrics();
  const value = await metrics.measure('aggregate', async () => 42);
  assert.equal(value, 42);

  await assert.rejects(
    metrics.measure('aggregate', async () => {
      throw new Error('fail');
    }),
    /fail/,
  );

  const snapshot = metrics.snapshot();
  assert.equal(snapshot.byType.aggregate, 2);
  assert.equal(snapshot.errors, 1);
});

test('snapshot merges cache hit rate', () => {
  const metrics = new DbMetrics();
  assert.equal(metrics.snapshot({ hitRate: 0.75 }).cacheHitRate, 0.75);
});
