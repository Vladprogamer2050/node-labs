'use strict';

const config = require('../config');
const { start } = require('../app');
const { Logger } = require('../lib/logger');
const { User } = require('../models/user');

const stamp = Date.now();

async function main() {
  const logger = new Logger({ quiet: true });
  const runtime = await start({ port: 0, logger, rateLimitMax: 10_000 });
  const { db, services } = runtime;
  const base = `http://127.0.0.1:${runtime.server.address().port}`;

  console.log('=== Лабораторная работа №24, задание 2: слои MVC ===');
  console.log(`Группа: ${config.group}, база: ${config.mongo.db}\n`);

  try {
    console.log('--- Модель models/user.js ---');
    const list = await User.findAll({ limit: 2, sort: 'name' });
    console.log(`  User.findAll({limit:2}) -> total=${list.total}`);
    for (const user of list.data) console.log(`  - ${user.name} <${user.email}>, группа ${user.group_name}`);
    const found = await User.findByEmail('ivanov@example.com');
    console.log(`  User.findByEmail('ivanov@example.com') -> ${found.name}, роль ${found.role}`);
    const modelEmail = `model_${stamp}@example.com`;
    const modelUser = await User.create({
      name: 'Модель Пользователь',
      email: modelEmail,
      group_name: config.group,
      age: 20,
      course: 1,
    });
    console.log(`  User.create -> _id=${modelUser._id}, email=${modelUser.email}`);
    console.log(`  User.findById -> ${(await User.findById(modelUser._id)).name}`);
    console.log(`  User.delete -> ${await User.delete(modelUser._id)}`);
    try {
      await User.create({ name: 'Без Email' });
    } catch (error) {
      console.log(`  User.create без обязательных полей -> ${error.code}: ${error.message}`);
    }

    console.log('\n--- Сервис services/userService.js ---');
    const created = await services.users.create({
      name: 'Сервис Пользователь',
      email: `service_${stamp}@example.com`,
      group_name: config.group,
      age: 21,
      course: 2,
    });
    console.log(`  create -> ${created.name}, уведомлений: ${services.users.notifications.length}`);
    console.log(`  последнее уведомление: ${services.users.notifications.at(-1).subject}`);
    try {
      await services.users.create({ name: 'Дубль', email: created.email, group_name: config.group });
    } catch (error) {
      console.log(`  повторный email -> ${error.status} ${error.code}: ${error.message}`);
    }
    const stats = await services.users.stats();
    console.log(`  stats -> total=${stats.total}, averageAge=${stats.averageAge}`);
    console.log(`  update -> курс ${(await services.users.update(created._id, { course: 3 })).course}`);
    await services.users.remove(created._id);
    console.log('  remove -> пользователь удалён');

    console.log('\n--- Контроллеры + middleware (HTTP) ---');
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'admin12345' }),
    }).then((response) => response.json());

    let response = await fetch(`${base}/api/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${login.accessToken}` },
      body: JSON.stringify({ name: 'П', email: 'bad', group_name: '478', age: 10 }),
    });
    let payload = await response.json();
    console.log(`  validationMiddleware + errorMiddleware -> ${response.status} ${payload.code}`);
    for (const detail of payload.details) console.log(`    - ${detail.field}: ${detail.message}`);

    response = await fetch(`${base}/api/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Без Токена', email: `x_${stamp}@example.com`, group_name: '478' }),
    });
    payload = await response.json();
    console.log(`  authMiddleware -> ${response.status} ${payload.code}`);

    response = await fetch(`${base}/api/users/999`);
    payload = await response.json();
    console.log(`  404 через errorMiddleware -> ${response.status} ${payload.error}`);

    response = await fetch(`${base}/api/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${login.accessToken}` },
      body: JSON.stringify({
        name: 'Контроллер Пользователь',
        email: `controller_${stamp}@example.com`,
        group_name: config.group,
        age: 22,
        course: 3,
      }),
    });
    payload = await response.json();
    console.log(`  usersController.create -> ${response.status} Location=${response.headers.get('location')}`);
    console.log(`  X-Group=${response.headers.get('x-group')}, X-RateLimit-Limit=${response.headers.get('x-ratelimit-limit')}`);
    console.log(`  dbMiddleware: ctx.db -> ${db.databaseName}`);

    await db.collection('users').deleteOne({ email: `controller_${stamp}@example.com` });
  } finally {
    await runtime.shutdown('demo');
  }
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exit(1);
});
