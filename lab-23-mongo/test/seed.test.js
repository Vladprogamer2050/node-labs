'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { generateStudents, seedStudents } = require('../lib/seed');

test('generateStudents is deterministic', () => {
  const first = generateStudents({ count: 5, seed: 478 });
  const second = generateStudents({ count: 5, seed: 478 });
  assert.deepEqual(first, second);
  assert.equal(first.length, 5);
});

test('generated students have valid shape', () => {
  const students = generateStudents({ count: 20 });
  for (const student of students) {
    assert.match(student.name, /\S+ \S+/);
    assert.match(student.group_name, /^\d{3}$/);
    assert.ok(student.course >= 1 && student.course <= 4);
    assert.ok(student.grade === null || (student.grade >= 0 && student.grade <= 5));
    assert.match(student.email, /@example\.com$/);
    assert.ok(!Number.isNaN(Date.parse(student.created_at)));
  }
});

test('every seventeenth document has a null grade', () => {
  const students = generateStudents({ count: 35 });
  const nulls = students.filter((student) => student.grade === null);
  assert.equal(nulls.length, 2);
});

test('custom groups are used in rotation', () => {
  const students = generateStudents({ count: 6, groups: ['101', '102'] });
  const groups = new Set(students.map((student) => student.group_name));
  assert.deepEqual([...groups].sort(), ['101', '102']);
});

test('seedStudents inserts in batches and resets the collection', async () => {
  const inserted = [];
  let deleted = 0;
  const collection = {
    deleteMany: async () => {
      deleted += 1;
      inserted.length = 0;
      return { deletedCount: 0 };
    },
    insertMany: async (docs) => {
      inserted.push(...docs);
      return { insertedCount: docs.length };
    },
  };

  const result = await seedStudents(collection, { count: 7, batchSize: 3 });
  assert.equal(result.batches, 3);
  assert.equal(result.inserted, 7);
  assert.equal(deleted, 1);
  assert.equal(inserted.length, 7);
});
