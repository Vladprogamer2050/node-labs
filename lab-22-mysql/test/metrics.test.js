'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { DbMetrics, sqlType } = require('../server/lib/metrics');

test('sqlType detects the leading verb', () => {
  assert.equal(sqlType('SELECT * FROM students'), 'select');
  assert.equal(sqlType('  insert into x values (1)'), 'insert');
  assert.equal(sqlType('UPDATE x SET a = 1'), 'update');
  assert.equal(sqlType('DELETE FROM x'), 'delete');
  assert.equal(sqlType('CREATE TABLE x (id INT)'), 'other');
});

test('record accumulates queries, errors and per-type counters', () => {
  const metrics = new DbMetrics();
  metrics.record('SELECT 1', 10);
  metrics.record('SELECT 2', 30);
  metrics.record('INSERT INTO x VALUES (1)', 20, new Error('boom'));

  const snapshot = metrics.snapshot();
  assert.equal(snapshot.queries, 3);
  assert.equal(snapshot.errors, 1);
  assert.equal(snapshot.avgTime, 20);
  assert.equal(snapshot.maxTime, 30);
  assert.equal(snapshot.byType.select, 2);
  assert.equal(snapshot.byType.insert, 1);
});

test('slowest keeps only the five slowest normalized queries', () => {
  const metrics = new DbMetrics();
  for (let index = 1; index <= 7; index += 1) {
    metrics.record(`SELECT   ${index}\n FROM x`, index * 10);
  }

  const { slowest } = metrics.snapshot();
  assert.equal(slowest.length, 5);
  assert.equal(slowest[0].ms, 70);
  assert.equal(slowest[0].sql, 'SELECT 7 FROM x');
});

test('snapshot exposes cache hit rate when provided', () => {
  const metrics = new DbMetrics();
  const snapshot = metrics.snapshot({ hitRate: 0.75 });
  assert.equal(snapshot.cacheHitRate, 0.75);
  assert.equal(snapshot.queriesPerSecond, 0);
});

test('reset clears counters', () => {
  const metrics = new DbMetrics();
  metrics.record('SELECT 1', 5);
  metrics.reset();
  const snapshot = metrics.snapshot();
  assert.equal(snapshot.queries, 0);
  assert.equal(snapshot.maxTime, 0);
});
