'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { schemas, validate } = require('../lib/validation');
const { escapeCell, toCsv } = require('../lib/csv');
const { ttlToSeconds } = require('../lib/tokens');

test('createUser accepts a valid payload', () => {
  const result = validate(schemas.createUser, {
    name: 'Иван Иванов',
    email: 'IVAN@Example.com',
    group_name: '478',
    age: 20,
    course: 2,
  });
  assert.equal(result.valid, true);
  assert.equal(result.value.email, 'ivan@example.com');
});

test('createUser requires name, email and group_name', () => {
  const result = validate(schemas.createUser, {});
  assert.equal(result.valid, false);
  const fields = result.details.map((detail) => detail.field);
  assert.deepEqual(fields.sort(), ['email', 'group_name', 'name']);
});

test('createUser rejects a bad email', () => {
  const result = validate(schemas.createUser, {
    name: 'Иван',
    email: 'invalid',
    group_name: '478',
  });
  assert.equal(result.valid, false);
  assert.equal(result.details[0].field, 'email');
  assert.match(result.details[0].message, /email/i);
});

test('createUser rejects a group that is not three digits', () => {
  const result = validate(schemas.createUser, {
    name: 'Иван',
    email: 'ivan@example.com',
    group_name: 'ББМО-01-23',
  });
  assert.equal(result.valid, false);
  assert.equal(result.details[0].field, 'group_name');
});

test('age must be an integer between 16 and 100', () => {
  for (const age of [15, 101, 20.5]) {
    const result = validate(schemas.createUser, {
      name: 'Иван',
      email: 'ivan@example.com',
      group_name: '478',
      age,
    });
    assert.equal(result.valid, false, `age ${age} must be rejected`);
  }
});

test('course must be between 1 and 4', () => {
  const result = validate(schemas.createUser, {
    name: 'Иван',
    email: 'ivan@example.com',
    group_name: '478',
    course: 5,
  });
  assert.equal(result.valid, false);
  assert.equal(result.details[0].field, 'course');
});

test('unknown fields are rejected', () => {
  const result = validate(schemas.createUser, {
    name: 'Иван',
    email: 'ivan@example.com',
    group_name: '478',
    is_admin: true,
  });
  assert.equal(result.valid, false);
  assert.equal(result.details[0].field, 'is_admin');
});

test('updateUser allows a single field', () => {
  assert.equal(validate(schemas.updateUser, { course: 3 }).valid, true);
  assert.equal(validate(schemas.updateUser, { age: 21 }).valid, true);
});

test('updateUser rejects an empty object', () => {
  const result = validate(schemas.updateUser, {});
  assert.equal(result.valid, false);
  assert.match(result.details[0].message, /хотя бы одно поле/);
});

test('listQuery applies defaults', () => {
  const result = validate(schemas.listQuery, {});
  assert.equal(result.valid, true);
  assert.equal(result.value.page, 1);
  assert.equal(result.value.limit, 10);
  assert.equal(result.value.sort, 'created_at');
});

test('listQuery rejects page 0 and limit above 100', () => {
  assert.equal(validate(schemas.listQuery, { page: 0 }).valid, false);
  assert.equal(validate(schemas.listQuery, { limit: 101 }).valid, false);
});

test('listQuery converts numeric strings', () => {
  const result = validate(schemas.listQuery, { page: '2', limit: '5', course: '3', age_min: '20' });
  assert.equal(result.valid, true);
  assert.equal(result.value.page, 2);
  assert.equal(result.value.limit, 5);
  assert.equal(result.value.course, 3);
  assert.equal(result.value.age_min, 20);
});

test('listQuery only accepts whitelisted sort fields', () => {
  assert.equal(validate(schemas.listQuery, { sort: '-name' }).valid, true);
  assert.equal(validate(schemas.listQuery, { sort: '-created_at' }).valid, true);
  assert.equal(validate(schemas.listQuery, { sort: 'password_hash' }).valid, false);
});

test('searchQuery requires a non-empty q', () => {
  assert.equal(validate(schemas.searchQuery, { q: 'Иван' }).valid, true);
  const result = validate(schemas.searchQuery, { q: '' });
  assert.equal(result.valid, false);
  assert.equal(result.details[0].field, 'q');
});

test('register requires a password of at least 8 characters', () => {
  const result = validate(schemas.register, {
    name: 'Иван',
    email: 'ivan@example.com',
    group_name: '478',
    password: 'short',
  });
  assert.equal(result.valid, false);
  assert.equal(result.details[0].field, 'password');
});

test('login accepts any non-empty password and validates email', () => {
  assert.equal(validate(schemas.login, { email: 'ivan@example.com', password: 'x' }).valid, true);
  assert.equal(validate(schemas.login, { email: 'nope', password: 'x' }).valid, false);
});

test('Russian validation messages are used', () => {
  const result = validate(schemas.createUser, { name: 'И', email: 'bad', group_name: '478' });
  const messages = result.details.map((detail) => detail.message).join(' ');
  assert.match(messages, /минимум 2 символа/);
  assert.match(messages, /неверный формат email/);
});

test('toCsv writes a header and escapes commas and quotes', () => {
  const csv = toCsv([
    { _id: '1', name: 'Иванов, Иван', email: 'a@b.c', group_name: '478' },
    { _id: '2', name: 'Say "hi"', email: 'c@d.e', group_name: '478' },
  ]);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^id,name,email,group/);
  assert.match(lines[1], /"Иванов, Иван"/);
  assert.match(lines[2], /"Say ""hi"""/);
});

test('escapeCell leaves simple values untouched', () => {
  assert.equal(escapeCell('478'), '478');
  assert.equal(escapeCell(null), '');
});

test('ttlToSeconds understands s, m, h and d', () => {
  assert.equal(ttlToSeconds('15m'), 900);
  assert.equal(ttlToSeconds('7d'), 604800);
  assert.equal(ttlToSeconds('2h'), 7200);
  assert.equal(ttlToSeconds('30s'), 30);
});
