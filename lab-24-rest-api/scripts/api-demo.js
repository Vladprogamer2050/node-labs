'use strict';

const config = require('../config');
const { start } = require('../app');
const { parseArgs } = require('../lib/args');
const { Logger } = require('../lib/logger');

const args = parseArgs(process.argv.slice(2));
const section = typeof args.section === 'string' ? args.section : 'crud';

/**
 * @param {string} value
 * @param {number} [limit]
 * @returns {string}
 */
function short(value, limit = 110) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/**
 * @param {string} base
 * @param {string} method
 * @param {string} path
 * @param {{ body?: object, token?: string, headers?: object }} [options]
 */
async function request(base, method, path, options = {}) {
  const started = Date.now();
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.token) headers.authorization = `Bearer ${options.token}`;

  const response = await fetch(base + path, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let body = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // CSV and other non-JSON responses stay as text.
  }

  return {
    status: response.status,
    ms: Date.now() - started,
    headers: response.headers,
    body,
  };
}

/**
 * @param {string} method
 * @param {string} path
 * @param {object} res
 */
function line(method, path, res) {
  console.log(
    `${method.padEnd(6)} ${path.padEnd(36)} -> ${res.status}  ${String(res.ms).padStart(4)} мс  ` +
      `X-Group=${res.headers.get('x-group') || '-'}`,
  );
}

/**
 * @param {string} label
 * @param {object} res
 * @param {number} [limit]
 */
function show(label, value, limit = 110) {
  console.log(`       ${label}: ${short(value, limit)}`);
}

async function login(base, email, password) {
  const res = await request(base, 'POST', '/api/auth/login', { body: { email, password } });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${short(res.body)}`);
  return res.body;
}

async function crud(base) {
  console.log('--- GET /api/users: пагинация и заголовок X-Group ---');
  const list = await request(base, 'GET', '/api/users?limit=3&sort=name');
  line('GET', '/api/users?limit=3&sort=name', list);
  console.log(`       X-Group: ${list.headers.get('x-group')}, X-RateLimit-Remaining: ${list.headers.get('x-ratelimit-remaining')}`);
  console.log(`       total=${list.body.pagination.total}, page=${list.body.pagination.page}, pages=${list.body.pagination.pages}`);
  for (const user of list.body.data) {
    console.log(`       - ${user.name} <${user.email}> группа ${user.group_name}, курс ${user.course}`);
  }

  console.log('\n--- POST /api/users: создание (нужен JWT) ---');
  const tokens = await login(base, 'admin@example.com', 'admin12345');
  const email = `demo_${Date.now()}@example.com`;
  const created = await request(base, 'POST', '/api/users', {
    token: tokens.accessToken,
    body: { name: 'Пётр Демонов', email, group_name: config.group, age: 21, course: 2 },
  });
  line('POST', '/api/users', created);
  show('data', {
    name: created.body.data.name,
    email: created.body.data.email,
    group_name: created.body.data.group_name,
    course: created.body.data.course,
    age: created.body.data.age,
  }, 110);
  console.log(`       Location: ${created.headers.get('location')}`);

  console.log('\n--- PUT /api/users/:id: частичное обновление ---');
  const id = created.body.data._id;
  const updated = await request(base, 'PUT', `/api/users/${id}`, {
    token: tokens.accessToken,
    body: { course: 3, age: 22 },
  });
  line('PUT', `/api/users/${id.slice(0, 8)}…`, updated);
  show('data', { name: updated.body.data.name, course: updated.body.data.course, age: updated.body.data.age }, 100);

  console.log('\n--- GET /api/users/:id и DELETE ---');
  const one = await request(base, 'GET', `/api/users/${id}`);
  line('GET', `/api/users/${id.slice(0, 8)}…`, one);
  show('name', one.body.data.name);
  const deleted = await request(base, 'DELETE', `/api/users/${id}`, { token: tokens.accessToken });
  line('DELETE', `/api/users/${id.slice(0, 8)}…`, deleted);
  console.log(`       тело ответа: ${deleted.body === null ? 'пустое' : short(deleted.body)} (204 No Content)`);
}

async function query(base) {
  console.log('--- Пагинация: page=2, limit=3 ---');
  let res = await request(base, 'GET', '/api/users?page=2&limit=3&sort=-age');
  line('GET', '/api/users?page=2&limit=3&sort=-age', res);
  console.log(`       pagination: ${short(res.body.pagination)}`);
  console.log(`       ${res.body.data.map((u) => `${u.name} (${u.age})`).join('; ')}`);

  console.log('\n--- Фильтр: group_name=478, course=2 ---');
  res = await request(base, 'GET', '/api/users?group_name=478&course=2&limit=5');
  line('GET', '/api/users?group_name=478&course=2&limit=5', res);
  console.log(`       total=${res.body.pagination.total}`);
  for (const user of res.body.data) console.log(`       - ${user.name}, группа ${user.group_name}, курс ${user.course}`);

  console.log('\n--- Фильтр по возрасту: age_min=25&age_max=28 ---');
  res = await request(base, 'GET', '/api/users?age_min=25&age_max=28&limit=4&sort=-age');
  line('GET', '/api/users?age_min=25&age_max=28', res);
  console.log(`       ${res.body.data.map((u) => `${u.name} — ${u.age}`).join('; ')}`);

  console.log('\n--- Сортировка: sort=-created_at ---');
  res = await request(base, 'GET', '/api/users?sort=-created_at&limit=3');
  line('GET', '/api/users?sort=-created_at&limit=3', res);
  console.log(`       ${res.body.data.map((u) => `${u.name}: ${u.created_at.slice(0, 10)}`).join('; ')}`);
}

async function search(base) {
  console.log('--- Поиск: GET /api/users/search?q=Иван ---');
  let res = await request(base, 'GET', '/api/users/search?q=Иван&limit=4');
  line('GET', '/api/users/search?q=Иван&limit=4', res);
  console.log(`       found=${res.body.found}, limit=4`);
  for (const user of res.body.data) console.log(`       - ${user.name} <${user.email}> score=${user.score}`);

  console.log('\n--- Полнотекстовый search в списке: ?search=Петров ---');
  res = await request(base, 'GET', '/api/users?search=Петров&limit=3');
  line('GET', '/api/users?search=Петров&limit=3', res);
  console.log(`       total=${res.body.pagination.total}: ${res.body.data.map((u) => u.name).join('; ')}`);

  console.log('\n--- Статистика: GET /api/users/stats ---');
  res = await request(base, 'GET', '/api/users/stats');
  line('GET', '/api/users/stats', res);
  console.log(`       total=${res.body.data.total}, averageAge=${res.body.data.averageAge}`);
  console.log(`       byGroup=${short(res.body.data.byGroup, 100)}`);
  console.log(`       byCourse=${short(res.body.data.byCourse, 100)}`);
}

async function exportCsv(base) {
  console.log('--- Экспорт: GET /api/users/export?group_name=478 ---');
  const res = await request(base, 'GET', '/api/users/export?group_name=478&sort=name');
  line('GET', '/api/users/export?group_name=478', res);
  console.log(`       Content-Type: ${res.headers.get('content-type')}`);
  console.log(`       Content-Disposition: ${res.headers.get('content-disposition')}`);
  console.log(`       X-Export-Count: ${res.headers.get('x-export-count')}`);
  const rows = String(res.body).trim().split('\n');
  console.log(`       строк в CSV: ${rows.length} (заголовок + ${rows.length - 1} записей)`);
  for (const row of rows.slice(0, 4)) console.log(`       ${short(row, 100)}`);
}

async function errors(base) {
  console.log('--- 401: защищённый маршрут без токена ---');
  let res = await request(base, 'POST', '/api/users', {
    body: { name: 'Пётр', email: `noauth_${Date.now()}@example.com`, group_name: config.group },
  });
  line('POST', '/api/users (без Authorization)', res);
  show('ответ', { error: res.body.error, status: res.body.status }, 80);

  console.log('\n--- 400: ошибки валидации Joi ---');
  const tokens = await login(base, 'admin@example.com', 'admin12345');
  res = await request(base, 'POST', '/api/users', {
    token: tokens.accessToken,
    body: { name: 'П', email: 'invalid', group_name: 'ББМО-01-23', age: 15 },
  });
  line('POST', '/api/users (неверные поля)', res);
  console.log(`       error=${res.body.error}, code=${res.body.code}`);
  for (const detail of res.body.details || []) console.log(`       - ${detail.field}: ${detail.message}`);

  console.log('\n--- 404: пользователь не найден ---');
  res = await request(base, 'GET', '/api/users/999');
  line('GET', '/api/users/999', res);
  show('ответ', { error: res.body.error, status: res.body.status }, 80);

  console.log('\n--- 409: дубликат email ---');
  res = await request(base, 'POST', '/api/users', {
    token: tokens.accessToken,
    body: { name: 'Иван Иванов', email: 'ivanov@example.com', group_name: config.group },
  });
  line('POST', '/api/users (email занят)', res);
  show('ответ', { error: res.body.error, status: res.body.status }, 80);

  console.log('\n--- 400: неверный query (page=0, sort=hack) ---');
  res = await request(base, 'GET', '/api/users?page=0&sort=hack');
  line('GET', '/api/users?page=0&sort=hack', res);
  for (const detail of res.body.details || []) console.log(`       - ${detail.field}: ${detail.message}`);
}

async function main() {
  const logger = new Logger({ quiet: true });
  const runtime = await start({ port: 0, logger, rateLimitMax: 10_000 });
  const base = `http://127.0.0.1:${runtime.server.address().port}`;

  console.log('=== Лабораторная работа №24: REST API на Koa.js и MongoDB ===');
  console.log(`Группа: ${config.group}, база: ${config.mongo.db}, порт: ${runtime.server.address().port}`);
  console.log(`Раздел демонстрации: ${section}\n`);

  try {
    if (section === 'crud') await crud(base);
    else if (section === 'query') await query(base);
    else if (section === 'search') await search(base);
    else if (section === 'export') await exportCsv(base);
    else if (section === 'errors') await errors(base);
    else throw new Error(`Неизвестный раздел: ${section}`);
  } finally {
    await runtime.shutdown('demo');
  }
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exit(1);
});
