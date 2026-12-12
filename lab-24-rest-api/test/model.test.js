'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { boot, seedUsers } = require('./helpers');
const { User } = require('../models/user');
const { UserService } = require('../services/userService');
const { Logger } = require('../lib/logger');

let runtime;
let service;

test.before(async () => {
  runtime = await boot();
  await seedUsers(runtime.db, 12);
  service = new UserService({ logger: new Logger({ quiet: true }), bcryptRounds: 4 });
});

test.after(async () => {
  await runtime.close();
});

test('findAll returns pagination metadata and hides password_hash', async () => {
  const result = await User.findAll({ page: 2, limit: 5, sort: 'name' });
  assert.equal(result.total, 12);
  assert.equal(result.page, 2);
  assert.equal(result.limit, 5);
  assert.equal(result.pages, 3);
  assert.equal(result.data.length, 5);
  assert.equal(result.data[0].password_hash, undefined);
});

test('findAll filters by group, course and age range', async () => {
  const byGroup = await User.findAll({ group_name: '478', limit: 20 });
  assert.equal(byGroup.total, 4);
  const byAge = await User.findAll({ age_min: 20, age_max: 22, limit: 20 });
  assert.ok(byAge.data.every((user) => user.age >= 20 && user.age <= 22));
  const byCourse = await User.findAll({ course: 2, limit: 20 });
  assert.ok(byCourse.data.every((user) => user.course === 2));
});

test('findAll escapes regex characters in search', async () => {
  const result = await User.findAll({ search: '.*', limit: 20 });
  assert.equal(result.total, 0);
});

test('findById returns null for malformed and missing ids', async () => {
  assert.equal(await User.findById('999'), null);
  assert.equal(await User.findById('000000000000000000000000'), null);
});

test('findByEmail is case-insensitive and hides the password', async () => {
  const user = await User.findByEmail('IVANOV@EXAMPLE.COM');
  assert.equal(user.name, 'Иванов Иван');
  assert.equal(user.password_hash, undefined);
  const withPassword = await User.findByEmail('ivanov@example.com', { withPassword: true });
  assert.match(withPassword.password_hash, /^\$2[aby]\$/);
});

test('create applies defaults and refuses missing required fields', async () => {
  const created = await User.create({
    name: 'Модель Тест',
    email: 'model-create@example.com',
    group_name: '478',
  });
  assert.equal(created.role, 'user');
  assert.equal(created.age, 18);
  assert.equal(created.course, 1);
  assert.equal(created.email_notifications, true);

  await assert.rejects(
    () => User.create({ name: 'Без Email' }),
    (error) => error.code === 'MODEL_VALIDATION',
  );
  await User.delete(created._id);
});

test('the unique index rejects a duplicate email', async () => {
  await assert.rejects(
    () => User.create({ name: 'Дубль', email: 'ivanov@example.com', group_name: '478' }),
    (error) => error.code === 11000,
  );
});

test('update changes only the supplied fields', async () => {
  const user = await User.findByEmail('student3@example.com');
  const updated = await User.update(user._id, { age: 33 });
  assert.equal(updated.age, 33);
  assert.equal(updated.name, user.name);
  assert.equal(updated.course, user.course);
  assert.notEqual(updated.updated_at, user.updated_at);
});

test('delete removes a document and reports a boolean', async () => {
  const created = await User.create({ name: 'Удалить', email: 'model-delete@example.com', group_name: '478' });
  assert.equal(await User.delete(created._id), true);
  assert.equal(await User.findById(created._id), null);
  assert.equal(await User.delete(created._id), false);
});

test('search uses the text index and returns a score', async () => {
  const result = await User.search('Иванов');
  assert.ok(result.found >= 1);
  assert.equal(typeof result.data[0].score, 'number');
});

test('stats aggregates totals, average and groups', async () => {
  const stats = await User.stats();
  assert.equal(stats.total, 12);
  assert.ok(stats.averageAge >= 18);
  assert.deepEqual(Object.keys(stats.byGroup).sort(), ['476', '477', '478']);
});

test('forExport returns full documents filtered by group', async () => {
  const users = await User.forExport({ group_name: '478' });
  assert.equal(users.length, 4);
  assert.ok(users.every((user) => user.group_name === '478'));
});

test('UserService.create checks uniqueness and sends a notification', async () => {
  const created = await service.create({
    name: 'Сервис Тест',
    email: 'service-create@example.com',
    group_name: '478',
  });
  assert.equal(created.email, 'service-create@example.com');
  assert.equal(service.notifications.length, 1);
  assert.match(service.notifications[0].subject, /Добро пожаловать/);

  await assert.rejects(
    () => service.create({ name: 'Дубль', email: 'ivanov@example.com', group_name: '478' }),
    (error) => error.status === 409 && error.code === 'EMAIL_EXISTS',
  );
});

test('UserService.get throws 404 for a missing user', async () => {
  await assert.rejects(
    () => service.get('000000000000000000000000'),
    (error) => error.status === 404 && error.code === 'USER_NOT_FOUND',
  );
});

test('UserService.update checks email uniqueness', async () => {
  const created = await service.create({
    name: 'Смена Email',
    email: 'service-update@example.com',
    group_name: '478',
  });
  const updated = await service.update(created._id, { email: 'service-updated@example.com' });
  assert.equal(updated.email, 'service-updated@example.com');
  await assert.rejects(
    () => service.update(created._id, { email: 'ivanov@example.com' }),
    (error) => error.status === 409,
  );
  await service.remove(created._id);
});

test('UserService.exportCsv returns CSV text and a count', async () => {
  const result = await service.exportCsv({ group_name: '478' });
  assert.equal(result.count, 5);
  assert.match(result.csv, /^id,name,email/m);
});
