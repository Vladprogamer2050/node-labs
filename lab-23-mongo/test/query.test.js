'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseListQuery, parseObjectId, queryKey } = require('../server/lib/query');

test('defaults are applied to an empty query', () => {
  const query = parseListQuery({});
  assert.equal(query.limit, 10);
  assert.equal(query.offset, 0);
  assert.equal(query.sort, 'created_at');
  assert.equal(query.order, 'asc');
});

test('limit and offset are parsed as integers', () => {
  const query = parseListQuery({ limit: '25', offset: '50' });
  assert.equal(query.limit, 25);
  assert.equal(query.offset, 50);
});

test('limit out of range is rejected', () => {
  assert.throws(() => parseListQuery({ limit: '500' }), (error) => {
    assert.equal(error.status, 400);
    assert.ok(error.details.limit);
    return true;
  });
  assert.throws(() => parseListQuery({ offset: '-1' }), /Некорректные параметры/);
});

test('sort and order are validated against whitelists', () => {
  assert.throws(() => parseListQuery({ sort: 'password' }), /Некорректные параметры/);
  assert.throws(() => parseListQuery({ order: 'sideways' }), /Некорректные параметры/);
  assert.equal(parseListQuery({ sort: 'grade', order: 'DESC' }).order, 'desc');
});

test('filters are normalized', () => {
  const query = parseListQuery({
    group_name: ' 478 ',
    course: '2',
    grade_min: '3',
    grade_max: '5',
    search: ' Иванов ',
  });

  assert.equal(query.group_name, '478');
  assert.equal(query.course, 2);
  assert.equal(query.grade_min, 3);
  assert.equal(query.grade_max, 5);
  assert.equal(query.search, 'Иванов');
});

test('invalid group, course and grade range are rejected together', () => {
  assert.throws(
    () => parseListQuery({ group_name: 'ББМО', course: '9', grade_min: '5', grade_max: '3' }),
    (error) => {
      assert.equal(error.status, 400);
      assert.deepEqual(Object.keys(error.details).sort(), ['course', 'grade_min', 'group_name']);
      return true;
    },
  );
});

test('ObjectId parsing accepts 24 hex characters only', () => {
  assert.equal(parseObjectId('6b1b79b0defdd0cbf31e00ad'), '6b1b79b0defdd0cbf31e00ad');
  assert.throws(() => parseObjectId('not-an-id'), /Некорректные параметры/);
  assert.throws(() => parseObjectId('6b1b79b0defdd0cbf31e00a'), /Некорректные параметры/);
});

test('query keys are stable', () => {
  assert.equal(queryKey({ b: 2, a: 1 }), 'a=1&b=2');
});
