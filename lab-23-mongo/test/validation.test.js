'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { validateStudent, GROUP_PATTERN, studentSchema } = require('../lib/validation');

test('group pattern accepts exactly three digits', () => {
  assert.equal(GROUP_PATTERN.test('478'), true);
  assert.equal(GROUP_PATTERN.test('47'), false);
  assert.equal(GROUP_PATTERN.test('4780'), false);
  assert.equal(GROUP_PATTERN.test('ББМО'), false);
});

test('a valid student passes and is trimmed', () => {
  const result = validateStudent({
    name: '  Иванов Иван  ',
    group_name: ' 478 ',
    course: 2,
    grade: 4.5,
    email: '  IVANOV@Example.COM ',
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, {});
  assert.equal(result.value.name, 'Иванов Иван');
  assert.equal(result.value.group_name, '478');
  assert.equal(result.value.email, 'ivanov@example.com');
});

test('required fields and ranges are enforced', () => {
  const result = validateStudent({ name: 'X', group_name: 'ББМО', course: 9, grade: 6 });
  assert.equal(result.valid, false);
  assert.ok(result.errors.name);
  assert.ok(result.errors.group_name);
  assert.ok(result.errors.course);
  assert.ok(result.errors.grade);
});

test('grade null is allowed and extra properties are dropped', () => {
  const result = validateStudent({
    name: 'Петров Пётр',
    group_name: '477',
    course: 1,
    grade: null,
    password: 'secret',
  });

  assert.equal(result.valid, true);
  assert.equal(result.value.grade, null);
  assert.equal('password' in result.value, false);
});

test('partial validation does not require name, group or course', () => {
  const ok = validateStudent({ grade: 4.9 }, { partial: true });
  assert.equal(ok.valid, true);

  const bad = validateStudent({ grade: 9 }, { partial: true });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.grade);
});

test('schema declares the unique demo email field as optional', () => {
  assert.deepEqual(studentSchema.required, ['name', 'group_name', 'course']);
});
