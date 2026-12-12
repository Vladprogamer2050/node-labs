'use strict';

process.env.MONGO_DB = 'node_labs_478_test';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MongoClient } = require('mongodb');

const config = require('../config');
const { StudentDAO } = require('../dao/StudentDAO');
const { TTLCache } = require('../server/lib/cache');
const { DbMetrics } = require('../server/lib/metrics');
const { Logger } = require('../server/lib/logger');
const { ChangeFeed } = require('../server/streams/ChangeFeed');
const { createApp } = require('../server/app');
const { seedStudents } = require('../lib/seed');

let client;
let db;
let server;
let baseUrl;
let changeFeed;

/**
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
  client = new MongoClient(config.mongo.uri);
  await client.connect();
  db = client.db(config.mongo.testDb);
  const dao = new StudentDAO(db);
  await db.dropDatabase().catch(() => {});
  await dao.ensureIndexes();
  await seedStudents(dao.collection, { count: 30, reset: true });
  await db.collection('groups').insertOne({ name: '478', curator: 'Евдокимов В.В.' });

  changeFeed = new ChangeFeed(db.collection('students'));
  await changeFeed.start();

  const app = createApp({
    client,
    db,
    cache: new TTLCache({ ttl: 60 }),
    metrics: new DbMetrics(),
    logger: new Logger({ quiet: true }),
    changeFeed,
  });

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (changeFeed) await changeFeed.stop();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (db) await db.dropDatabase().catch(() => {});
  if (client) await client.close();
});

test('GET /api/health reports Mongo, replica set and collections', async () => {
  const response = await request('GET', '/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
  assert.equal(response.body.group, '478');
  assert.equal(response.body.mongo.setName, 'rs0');
  assert.ok(response.body.collections.students >= 30);
  assert.equal(response.body.ping.ok, true);
  assert.ok(response.headers.get('x-request-id'));
});

test('GET /api/students paginates and caches the second call', async () => {
  const first = await request('GET', '/api/students?limit=5');
  assert.equal(first.status, 200);
  assert.equal(first.body.data.length, 5);
  assert.equal(first.body.pagination.total, 30);
  assert.equal(first.headers.get('x-cache'), 'MISS');

  const second = await request('GET', '/api/students?limit=5');
  assert.equal(second.headers.get('x-cache'), 'HIT');
  assert.deepEqual(second.body, first.body);
});

test('GET /api/students validates query parameters', async () => {
  const limit = await request('GET', '/api/students?limit=500');
  assert.equal(limit.status, 400);
  assert.equal(limit.body.error.code, 'VALIDATION_ERROR');
  assert.ok(limit.body.error.details.limit);

  const sort = await request('GET', '/api/students?sort=hack');
  assert.equal(sort.status, 400);
  assert.ok(sort.body.error.details.sort);
});

test('POST /api/students creates, updates and deletes a student', async () => {
  const created = await request('POST', '/api/students', {
    name: 'API Студент', group_name: '478', course: 2, grade: 4.1,
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.ok(created.headers.get('location').startsWith('/api/students/'));
  const id = created.body.data._id;

  const found = await request('GET', `/api/students/${id}`);
  assert.equal(found.status, 200);
  assert.equal(found.body.data.name, 'API Студент');

  const updated = await request('PUT', `/api/students/${id}`, { grade: 4.9 });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.grade, 4.9);

  const removed = await request('DELETE', `/api/students/${id}`);
  assert.equal(removed.status, 204);

  const missing = await request('GET', `/api/students/${id}`);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'STUDENT_NOT_FOUND');
});

test('GET /api/students/:id rejects a malformed ObjectId', async () => {
  const response = await request('GET', '/api/students/not-an-object-id');
  assert.equal(response.status, 400);
  assert.ok(response.body.error.details.id);
});

test('POST /api/students returns 400 with field details', async () => {
  const response = await request('POST', '/api/students', {
    name: 'X', group_name: 'ББМО', course: 9,
  });
  assert.equal(response.status, 400);
  assert.ok(response.body.error.details.name);
  assert.ok(response.body.error.details.group_name);
  assert.ok(response.body.error.details.course);
});

test('duplicate email returns 409', async () => {
  const email = 'api.duplicate@example.com';
  await request('POST', '/api/students', { name: 'Первый API', group_name: '478', course: 1, email });
  const response = await request('POST', '/api/students', {
    name: 'Второй API', group_name: '478', course: 1, email,
  });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'DUPLICATE_KEY');
});

test('POST /api/students/batch commits all documents', async () => {
  const response = await request('POST', '/api/students/batch', {
    students: [
      { name: 'Пакет API 1', group_name: '478', course: 1, email: 'api.batch.1@example.com' },
      { name: 'Пакет API 2', group_name: '477', course: 2, email: 'api.batch.2@example.com' },
    ],
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.created, 2);
  assert.equal(response.body.transaction, 'committed');
  assert.equal(response.body.ids.length, 2);
});

test('POST /api/students/batch rolls the whole batch back', async () => {
  const email = 'api.rollback.existing@example.com';
  await request('POST', '/api/students', { name: 'Существующий', group_name: '478', course: 1, email });
  const before = await db.collection('students').countDocuments();

  const response = await request('POST', '/api/students/batch', {
    students: [
      { name: 'Откат API 1', group_name: '478', course: 1, email: 'api.rollback.1@example.com' },
      { name: 'Откат API 2', group_name: '478', course: 1, email },
    ],
  });

  assert.equal(response.status, 409);
  assert.equal(response.body.transaction, 'rolled-back');
  assert.equal(await db.collection('students').countDocuments(), before);
  assert.equal(await db.collection('students').findOne({ email: 'api.rollback.1@example.com' }), null);
});

test('GET /api/students/stats aggregates and caches', async () => {
  const first = await request('GET', '/api/students/stats');
  assert.equal(first.status, 200);
  assert.ok(first.body.data.total > 0);
  assert.ok(first.body.data.byGroup.length >= 1);

  const second = await request('GET', '/api/students/stats');
  assert.equal(second.headers.get('x-cache'), 'HIT');
});

test('GET /api/students/search finds documents by text', async () => {
  const response = await request('GET', '/api/students/search?q=Иван&limit=5');
  assert.equal(response.status, 200);
  assert.ok(response.body.found >= 0);
  assert.ok(Array.isArray(response.body.data));
});

test('search requires at least two characters', async () => {
  const response = await request('GET', '/api/students/search?q=И');
  assert.equal(response.status, 400);
});

test('GET /api/groups returns group aggregates with curators', async () => {
  const response = await request('GET', '/api/groups');
  assert.equal(response.status, 200);
  assert.ok(response.body.data.length >= 1);
  const group478 = response.body.data.find((group) => group.group_name === '478');
  assert.ok(group478);
  assert.equal(group478.curator, 'Евдокимов В.В.');
});

test('GET /api/groups/478/students paginates and 999 returns 404', async () => {
  const page = await request('GET', '/api/groups/478/students?limit=3');
  assert.equal(page.status, 200);
  assert.equal(page.body.data.length, 3);
  assert.equal(page.body.pagination.limit, 3);

  const missing = await request('GET', '/api/groups/999/students');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'GROUP_NOT_FOUND');
});

test('POST /api/groups stores curator metadata', async () => {
  const response = await request('POST', '/api/groups', {
    name: '477', curator: 'Петрова М.И.',
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.data.curator, 'Петрова М.И.');
});

test('GET /api/metrics and /api/cache/stats expose counters', async () => {
  const metrics = await request('GET', '/api/metrics');
  assert.equal(metrics.status, 200);
  assert.ok(metrics.body.data.operations > 0);
  assert.ok(metrics.body.data.byType.find > 0);

  const cache = await request('GET', '/api/cache/stats');
  assert.equal(cache.status, 200);
  assert.ok(cache.body.data.hits >= 1);
});

test('GET /api/changes receives an insert through the change stream', async () => {
  const email = `changes.${Date.now()}@example.com`;
  await db.collection('students').insertOne({
    name: 'Стрим Тест',
    group_name: '478',
    course: 1,
    grade: 4,
    email,
  });

  let events = [];
  let last = null;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const response = await request('GET', '/api/changes');
    assert.equal(response.status, 200);
    last = response.body;
    events = response.body.data.filter((event) => event.name === 'Стрим Тест');
    if (events.length > 0) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  assert.ok(events.length > 0, `change stream event must appear: ${JSON.stringify(last)}`);
  assert.equal(events[0].operation, 'insert');
});

test('unknown routes return structured 404', async () => {
  const response = await request('GET', '/api/unknown');
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});
