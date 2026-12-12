'use strict';

// The test database is selected before any module reads the config.
process.env.DB_NAME = 'node_labs_478_test';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createPool } = require('../db');
const { runUp } = require('../server/lib/migrate');
const { TTLCache } = require('../server/lib/cache');
const { DbMetrics } = require('../server/lib/metrics');
const { Logger } = require('../server/lib/logger');
const { createApp } = require('../server/app');
const { StudentDAO } = require('../dao/StudentDAO');
const { StudentService } = require('../server/services/students');
const { instrumentPool } = require('../server/lib/db');
const { seedStudents } = require('../lib/seed');

let pool;
let server;
let baseUrl;
let dao;
let cache;
let metrics;
let service;

/**
 * Minimal JSON request helper for the Koa app.
 * @param {string} method
 * @param {string} path
 * @param {object} [body]
 */
async function request(method, path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: text ? JSON.parse(text) : null,
  };
}

test.before(async () => {
  pool = createPool();
  await runUp(pool);
  await seedStudents(pool, { count: 30, reset: true });

  dao = new StudentDAO(pool);
  cache = new TTLCache({ ttl: 60 });
  metrics = new DbMetrics();
  const logger = new Logger({ quiet: true });
  instrumentPool(pool, { metrics, logger });
  service = new StudentService({ pool, dao, cache, metrics, logger });

  const app = createApp({ pool, cache, metrics, logger });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
});

test('DAO creates a student and finds it by id', async () => {
  const created = await dao.create({
    name: 'Тестов Алексей',
    group_name: '478',
    course: 2,
    grade: 4.25,
  });

  assert.ok(created.id > 0);
  assert.equal(created.name, 'Тестов Алексей');
  assert.equal(created.group_name, '478');
  assert.equal(Number(created.grade), 4.25);

  const found = await dao.findById(created.id);
  assert.equal(found.id, created.id);

  await dao.delete(created.id);
});

test('DAO rejects invalid data and duplicate (name, group)', async () => {
  await assert.rejects(
    () => dao.create({ name: 'И', group_name: '478', course: 2 }),
    (error) => error.code === 'VALIDATION_ERROR',
  );

  await assert.rejects(
    () => dao.create({ name: 'Ильин Никита', group_name: '478', course: 1, grade: 4 }),
    (error) => error.code === 'ER_DUP_ENTRY',
  );
});

test('DAO pagination, filters and sorting', async () => {
  const page = await dao.findAll({ limit: 5, offset: 0, sort: 'id', order: 'asc' });
  assert.equal(page.limit, 5);
  assert.equal(page.offset, 0);
  assert.equal(page.total, 30);
  assert.equal(page.pages, 6);
  assert.equal(page.data.length, 5);

  const group = await dao.findAll({ group_name: '478', limit: 100 });
  assert.ok(group.total > 0);
  assert.ok(group.data.every((row) => row.group_name === '478'));

  const grades = await dao.findAll({ grade_min: 4, grade_max: 5, limit: 100, sort: 'grade', order: 'desc' });
  assert.ok(grades.data.every((row) => Number(row.grade) >= 4 && Number(row.grade) <= 5));
  for (let index = 1; index < grades.data.length; index += 1) {
    assert.ok(Number(grades.data[index - 1].grade) >= Number(grades.data[index].grade));
  }
});

test('DAO update and delete report missing rows', async () => {
  const created = await dao.create({ name: 'Апдейтов Пётр', group_name: '478', course: 1, grade: 3 });

  const updated = await dao.update(created.id, { grade: 5, course: 3 });
  assert.equal(updated.course, 3);
  assert.equal(Number(updated.grade), 5);

  assert.equal(await dao.delete(created.id), true);
  assert.equal(await dao.delete(created.id), false);
  assert.equal(await dao.update(999999, { grade: 4 }), null);
});

test('DAO stats aggregate the whole table', async () => {
  const stats = await dao.getStats();
  assert.equal(stats.total, 30);
  assert.ok(stats.avgGrade > 0);
  assert.equal(stats.byGroup.reduce((sum, row) => sum + row.count, 0), 30);
  assert.equal(stats.byCourse.reduce((sum, row) => sum + row.count, 0), 30);
});

test('batch insert commits all rows in one transaction', async () => {
  const before = (await dao.getStats()).total;
  const ids = await service.batch([
    { name: 'Пакетов Иван', group_name: '478', course: 1, grade: 4 },
    { name: 'Пакетова Мария', group_name: '478', course: 1, grade: 4.5 },
  ]);

  assert.equal(ids.length, 2);
  assert.equal((await dao.getStats()).total, before + 2);
});

test('batch insert rolls back when one row fails', async () => {
  const before = (await dao.getStats()).total;

  await assert.rejects(
    () => service.batch([
      { name: 'Роллбек Один', group_name: '478', course: 2, grade: 4 },
      { name: 'Роллбек Один', group_name: '478', course: 2, grade: 4.1 },
    ]),
    (error) => {
      assert.equal(error.code, 'ER_DUP_ENTRY');
      assert.equal(error.transaction, 'rolled-back');
      return true;
    },
  );

  assert.equal((await dao.getStats()).total, before);
});

test('GET /api/health reports the database as up', async () => {
  const response = await request('GET', '/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
  assert.equal(response.body.database, 'up');
  assert.equal(response.body.group, '478');
});

test('GET /api/students caches the second identical request', async () => {
  const first = await request('GET', '/api/students?limit=3');
  const second = await request('GET', '/api/students?limit=3');

  assert.equal(first.status, 200);
  assert.equal(first.headers.get('x-cache'), 'MISS');
  assert.equal(second.headers.get('x-cache'), 'HIT');
  assert.ok(first.body.pagination.total >= 30);
  assert.equal(first.body.data.length, 3);
});

test('POST /api/students validates input and invalidates the cache', async () => {
  await request('GET', '/api/students?limit=3');

  const invalid = await request('POST', '/api/students', { name: 'И', group_name: '12', course: 9 });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
  assert.ok(invalid.body.error.details.name);
  assert.ok(invalid.body.error.details.group_name);

  const created = await request('POST', '/api/students', {
    name: 'Эйпиай Студент',
    group_name: '478',
    course: 2,
    grade: 4.8,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.name, 'Эйпиай Студент');
  assert.equal(created.headers.get('location'), `/api/students/${created.body.data.id}`);

  const fresh = await request('GET', '/api/students?limit=3');
  assert.equal(fresh.headers.get('x-cache'), 'MISS');

  const removed = await request('DELETE', `/api/students/${created.body.data.id}`);
  assert.equal(removed.status, 204);
  assert.equal((await request('GET', `/api/students/${created.body.data.id}`)).status, 404);
});

test('POST /api/students/batch rolls back on a duplicate', async () => {
  const before = (await dao.getStats()).total;

  const response = await request('POST', '/api/students/batch', {
    students: [
      { name: 'Пакет API Один', group_name: '478', course: 2, grade: 4 },
      { name: 'Пакет API Один', group_name: '478', course: 2, grade: 4.2 },
    ],
  });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'ER_DUP_ENTRY');
  assert.equal(response.body.transaction, 'rolled-back');
  assert.equal((await dao.getStats()).total, before);
});

test('unknown routes and bad ids return structured 404/400', async () => {
  const missing = await request('GET', '/api/unknown');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');

  const badId = await request('GET', '/api/students/0');
  assert.equal(badId.status, 400);

  // A non-numeric id does not match the route at all.
  assert.equal((await request('GET', '/api/students/abc')).status, 404);

  const missingStudent = await request('GET', '/api/students/999999');
  assert.equal(missingStudent.status, 404);
  assert.equal(missingStudent.body.error.code, 'STUDENT_NOT_FOUND');
});

test('GET /api/groups and /api/groups/:id/students return data', async () => {
  const groups = await request('GET', '/api/groups');
  assert.equal(groups.status, 200);
  const main = groups.body.data.find((group) => group.name === '478');
  assert.ok(main);
  assert.ok(main.students > 0);

  const members = await request('GET', `/api/groups/${main.id}/students?limit=5`);
  assert.equal(members.status, 200);
  assert.equal(members.body.group.name, '478');
  assert.equal(members.body.data.length, 5);
  assert.ok(members.body.data.every((row) => row.group_name === '478'));
});

test('GET /api/metrics and /api/cache/stats expose counters', async () => {
  const metricsResponse = await request('GET', '/api/metrics');
  assert.equal(metricsResponse.status, 200);
  assert.ok(metricsResponse.body.data.queries > 0);
  assert.ok(metricsResponse.body.data.byType.select > 0);

  const cacheResponse = await request('GET', '/api/cache/stats');
  assert.equal(cacheResponse.status, 200);
  assert.ok(cacheResponse.body.data.hits > 0);
});
