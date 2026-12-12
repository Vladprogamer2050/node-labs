'use strict';

// The test database is selected before any module reads the config.
process.env.MONGO_DB = 'node_labs_478_test';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MongoClient } = require('mongodb');

const config = require('../config');
const { StudentDAO } = require('../dao/StudentDAO');
const { seedStudents } = require('../lib/seed');

let client;
let db;
let dao;

test.before(async () => {
  client = new MongoClient(config.mongo.uri);
  await client.connect();
  db = client.db(config.mongo.testDb);
  dao = new StudentDAO(db);
  await dao.collection.drop().catch(() => {});
  await dao.ensureIndexes();
  await seedStudents(dao.collection, { count: 30, reset: true });
});

test.after(async () => {
  if (db) await db.dropDatabase().catch(() => {});
  if (client) await client.close();
});

test('ensureIndexes creates group, compound, unique email and text indexes', async () => {
  const indexes = await dao.collection.indexes();
  const names = indexes.map((index) => index.name);
  assert.ok(names.includes('group_name_1'));
  assert.ok(names.includes('group_name_1_grade_-1'));
  assert.ok(names.includes('email_1'));
  assert.ok(names.includes('name_text'));

  const email = indexes.find((index) => index.name === 'email_1');
  assert.equal(email.unique, true);
});

test('create validates and fills grade, email and created_at', async () => {
  const created = await dao.create({ name: 'Тестов Алексей', group_name: '478', course: 2 });

  assert.ok(created._id);
  assert.equal(created.grade, null);
  assert.match(created.email, /@example\.com$/);
  assert.ok(!Number.isNaN(Date.parse(created.created_at)));
});

test('create rejects invalid data with field details', async () => {
  await assert.rejects(dao.create({ name: 'X', group_name: 'nope', course: 7 }), (error) => {
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.ok(error.details.name);
    assert.ok(error.details.group_name);
    assert.ok(error.details.course);
    return true;
  });
});

test('findById returns the document and null for malformed ids', async () => {
  const created = await dao.create({ name: 'Пётр Сидоров', group_name: '477', course: 1, grade: 4.1 });
  const found = await dao.findById(String(created._id));
  assert.equal(found.name, 'Пётр Сидоров');
  assert.equal(await dao.findById('broken-id'), null);
});

test('findAll paginates, filters and sorts by whitelisted fields', async () => {
  const page = await dao.findAll({ limit: 5, offset: 0, sort: 'name', order: 'asc' });
  assert.equal(page.data.length, 5);
  assert.equal(page.total, 32);
  assert.equal(page.pages, 7);

  const group = await dao.findAll({ group_name: '478', limit: 100 });
  assert.ok(group.data.every((student) => student.group_name === '478'));

  const grades = await dao.findAll({ grade_min: 4, limit: 100, sort: 'grade', order: 'desc' });
  assert.ok(grades.data.every((student) => student.grade >= 4));
  for (let index = 1; index < grades.data.length; index += 1) {
    assert.ok(grades.data[index - 1].grade >= grades.data[index].grade);
  }
});

test('findAll escapes regex metacharacters in search', async () => {
  const result = await dao.findAll({ search: '.*', limit: 10 });
  assert.equal(result.total, 0);
});

test('update applies a partial document and rejects empty updates', async () => {
  const created = await dao.create({ name: 'Анна Смирнова', group_name: '478', course: 2, grade: 3.5 });
  const updated = await dao.update(String(created._id), { grade: 4.8 });
  assert.equal(updated.grade, 4.8);
  assert.equal(updated.name, 'Анна Смирнова');

  await assert.rejects(dao.update(String(created._id), {}), /Некорректные данные/);
  assert.equal(await dao.update('broken-id', { grade: 4 }), null);
  await assert.rejects(dao.update(String(created._id), { grade: 9 }), /Некорректные данные/);
});

test('duplicate email maps to DUPLICATE_KEY', async () => {
  const email = 'duplicate@example.com';
  await dao.create({ name: 'Первый Студент', group_name: '478', course: 1, email });

  await assert.rejects(
    dao.create({ name: 'Второй Студент', group_name: '478', course: 1, email }),
    (error) => {
      assert.equal(error.code, 'DUPLICATE_KEY');
      return true;
    },
  );
});

test('delete removes a document and reports a boolean', async () => {
  const created = await dao.create({ name: 'Удаляемый Студент', group_name: '476', course: 4 });
  assert.equal(await dao.delete(String(created._id)), true);
  assert.equal(await dao.findById(String(created._id)), null);
  assert.equal(await dao.delete(String(created._id)), false);
});

test('search uses the text index and returns a score', async () => {
  await dao.create({ name: 'Иван Иванов', group_name: '478', course: 1, grade: 4 });
  const result = await dao.search('Иван', { limit: 5 });

  assert.ok(result.found >= 1);
  assert.ok(result.data[0].score > 0);
  assert.equal(typeof result.data[0].name, 'string');
});

test('getStats aggregates totals by group and course', async () => {
  const stats = await dao.getStats();
  assert.ok(stats.total > 0);
  assert.ok(stats.averageGrade > 0);
  assert.ok(Array.isArray(stats.byGroup));
  assert.ok(Array.isArray(stats.byCourse));
  assert.equal(
    stats.byGroup.reduce((sum, item) => sum + item.count, 0),
    stats.total,
  );
});

test('batchCreate runs inside a transaction and rolls back on duplicate', async () => {
  const session = client.startSession();
  try {
    session.startTransaction();
    const created = await dao.batchCreate(
      [
        { name: 'Пакет Первый', group_name: '478', course: 1, email: 'tx.first@example.com' },
        { name: 'Пакет Второй', group_name: '478', course: 1, email: 'tx.second@example.com' },
      ],
      { session },
    );
    assert.equal(created.inserted, 2);
    await session.commitTransaction();
  } finally {
    await session.endSession();
  }

  const duplicate = await dao.create({ name: 'Занятый Email', group_name: '478', course: 1 });
  await duplicate;

  const failing = client.startSession();
  try {
    failing.startTransaction();
    await dao.batchCreate(
      [
        { name: 'Откат Первый', group_name: '478', course: 1, email: 'rollback.check@example.com' },
        { name: 'Откат Второй', group_name: '478', course: 1, email: 'tx.first@example.com' },
      ],
      { session: failing },
    );
    await failing.commitTransaction();
    assert.fail('duplicate email must abort the transaction');
  } catch (error) {
    await failing.abortTransaction();
    assert.equal(error.code, 'DUPLICATE_KEY');
  } finally {
    await failing.endSession();
  }

  assert.equal(await dao.collection.findOne({ email: 'rollback.check@example.com' }), null);
});

test('batchCreate rejects empty batches and invalid items', async () => {
  await assert.rejects(dao.batchCreate([]), /Некорректные данные/);
  await assert.rejects(
    dao.batchCreate([{ name: 'X', group_name: '478', course: 1 }]),
    (error) => {
      assert.equal(error.code, 'VALIDATION_ERROR');
      assert.ok(error.details['[0].name']);
      return true;
    },
  );
});
