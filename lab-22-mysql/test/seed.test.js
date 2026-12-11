'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { generateStudents, DEFAULT_GROUPS } = require('../lib/seed');

test('generates the requested number of deterministic rows', () => {
  const first = generateStudents({ count: 50 });
  const second = generateStudents({ count: 50 });
  assert.equal(first.length, 50);
  assert.deepEqual(first, second);
});

test('different seeds produce different data', () => {
  const a = generateStudents({ count: 20, seed: 7 });
  const b = generateStudents({ count: 20, seed: 8 });
  assert.notDeepEqual(a, b);
});

test('group 478 gets the largest share of the rows', () => {
  const students = generateStudents({ count: 100 });
  const counts = new Map(DEFAULT_GROUPS.map((group) => [group, 0]));
  for (const student of students) counts.set(student.group_name, counts.get(student.group_name) + 1);
  assert.equal(counts.get('478'), 39);
  assert.ok(counts.get('478') > counts.get('477'));
  assert.ok(counts.get('478') > counts.get('476'));
});

test('courses stay in 1..4 and grades in 2.5..5.0 or null', () => {
  for (const student of generateStudents({ count: 100 })) {
    assert.ok(student.course >= 1 && student.course <= 4);
    if (student.grade !== null) {
      assert.ok(student.grade >= 2.5 && student.grade <= 5);
    }
  }
});

test('every 17th row has no grade', () => {
  const students = generateStudents({ count: 34 });
  assert.equal(students[16].grade, null);
  assert.equal(students[33].grade, null);
});

test('the first 100 names are unique', () => {
  const students = generateStudents({ count: 100 });
  assert.equal(new Set(students.map((student) => student.name)).size, 100);
});

test('names respect grammatical gender', () => {
  const students = generateStudents({ count: 100 });
  const female = students.find((student) => student.name.endsWith('а') && student.name.includes('Елена'));
  assert.ok(female, 'expected at least one female student');
});
