'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { validateStudent, isPositiveInteger, GROUP_PATTERN } = require('../lib/validation');

test('group format accepts exactly three digits (478)', () => {
  assert.equal(GROUP_PATTERN.test('478'), true);
  assert.equal(GROUP_PATTERN.test('477'), true);
  assert.equal(GROUP_PATTERN.test('12'), false);
  assert.equal(GROUP_PATTERN.test('4780'), false);
  assert.equal(GROUP_PATTERN.test('ББМО-01-23'), false);
});

test('valid student passes validation', () => {
  const result = validateStudent({ name: 'Иванов Иван', group_name: '478', course: 2, grade: 4.5 });
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, {});
});

test('grade is optional and may be null', () => {
  assert.equal(validateStudent({ name: 'Петров Пётр', group_name: '478', course: 1 }).valid, true);
  assert.equal(
    validateStudent({ name: 'Петров Пётр', group_name: '478', course: 1, grade: null }).valid,
    true,
  );
});

test('invalid student reports every field', () => {
  const result = validateStudent({ name: 'И', group_name: '12', course: 7, grade: 6 });
  assert.equal(result.valid, false);
  assert.deepEqual(Object.keys(result.errors).sort(), ['course', 'grade', 'group_name', 'name']);
});

test('name and group_name are trimmed before the length check', () => {
  assert.equal(
    validateStudent({ name: '  Иванов Иван  ', group_name: ' 478 ', course: 2, grade: 4 }).valid,
    true,
  );
});

test('partial validation checks only the provided fields', () => {
  const result = validateStudent({ grade: 4.9 }, { partial: true });
  assert.equal(result.valid, true);
});

test('partial validation still rejects a bad field', () => {
  const result = validateStudent({ course: 0 }, { partial: true });
  assert.equal(result.valid, false);
  assert.ok(result.errors.course);
});

test('isPositiveInteger accepts only positive integers', () => {
  assert.equal(isPositiveInteger(1), true);
  assert.equal(isPositiveInteger('1'), false);
  assert.equal(isPositiveInteger(0), false);
  assert.equal(isPositiveInteger(-3), false);
  assert.equal(isPositiveInteger(1.5), false);
});
