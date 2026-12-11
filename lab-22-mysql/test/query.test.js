'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseListQuery, parseId, queryKey } = require('../server/lib/query');

test('applies defaults for an empty query', () => {
  assert.deepEqual(parseListQuery({}), { limit: 10, offset: 0, sort: 'id', order: 'asc' });
});

test('accepts pagination, sorting and filters', () => {
  const query = parseListQuery({
    limit: '25',
    offset: '50',
    sort: 'grade',
    order: 'DESC',
    group_name: '478',
    course: '2',
    grade_min: '3.5',
    grade_max: '4.5',
    search: 'Иван',
  });

  assert.equal(query.limit, 25);
  assert.equal(query.offset, 50);
  assert.equal(query.sort, 'grade');
  assert.equal(query.order, 'desc');
  assert.equal(query.group_name, '478');
  assert.equal(query.course, 2);
  assert.equal(query.grade_min, 3.5);
  assert.equal(query.grade_max, 4.5);
  assert.equal(query.search, 'Иван');
});

test('rejects an unknown sort field (SQL injection guard)', () => {
  assert.throws(() => parseListQuery({ sort: 'id; DROP TABLE students' }), (error) => {
    assert.equal(error.status, 400);
    assert.ok(error.details.sort);
    return true;
  });
});

test('rejects a bad group, course and limit range', () => {
  assert.throws(() => parseListQuery({ group_name: '12' }), /Некорректные параметры/);
  assert.throws(() => parseListQuery({ course: '9' }), /Некорректные параметры/);
  assert.throws(() => parseListQuery({ limit: '500' }), /Некорректные параметры/);
});

test('rejects grade_min greater than grade_max', () => {
  assert.throws(() => parseListQuery({ grade_min: '5', grade_max: '3' }), (error) => {
    assert.ok(error.details.grade_min);
    return true;
  });
});

test('parseId accepts positive integers only', () => {
  assert.equal(parseId('7'), 7);
  assert.throws(() => parseId('0'), /Некорректные параметры/);
  assert.throws(() => parseId('abc'), /Некорректные параметры/);
});

test('queryKey is stable regardless of key order', () => {
  assert.equal(
    queryKey({ limit: 10, offset: 0, sort: 'id' }),
    queryKey({ sort: 'id', limit: 10, offset: 0 }),
  );
  assert.equal(queryKey({ limit: 10, offset: 0 }), 'limit=10&offset=0');
});
