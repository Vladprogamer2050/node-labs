'use strict';

const bcrypt = require('bcryptjs');

const config = require('../config');
const { start } = require('../app');
const { parseArgs } = require('../lib/args');
const { Logger } = require('../lib/logger');

const args = parseArgs(process.argv.slice(2));
const section = typeof args.section === 'string' ? args.section : 'auth';

/**
 * @param {string} value
 * @param {number} [limit]
 */
function short(value, limit = 100) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/**
 * @param {string} base
 * @param {string} method
 * @param {string} path
 * @param {{ body?: object, token?: string }} [options]
 */
async function request(base, method, path, options = {}) {
  const headers = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.token) headers.authorization = `Bearer ${options.token}`;

  const started = Date.now();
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
    // ignore non-JSON
  }
  return { status: response.status, ms: Date.now() - started, headers: response.headers, body };
}

/**
 * @param {string} method
 * @param {string} path
 * @param {object} res
 */
function line(method, path, res) {
  console.log(`${method.padEnd(6)} ${path.padEnd(30)} -> ${res.status}  ${String(res.ms).padStart(4)} мс`);
}

/**
 * @param {string} base
 * @param {string} email
 * @param {string} password
 */
async function login(base, email, password) {
  const res = await request(base, 'POST', '/api/auth/login', { body: { email, password } });
  return res;
}

async function authSection(base, runtime) {
  const email = `student_${Date.now()}@example.com`;
  const password = 'secret12345';

  console.log('--- Регистрация: POST /api/auth/register ---');
  const registered = await request(base, 'POST', '/api/auth/register', {
    body: { name: 'Студент Новиков', email, group_name: config.group, age: 20, course: 2, password },
  });
  line('POST', '/api/auth/register', registered);
  console.log(`       role=${registered.body.data.role}, userId=${registered.body.data._id}`);
  console.log(`       accessToken: ${short(registered.body.accessToken, 70)}`);
  console.log(`       refreshToken: ${short(registered.body.refreshToken, 70)}`);
  console.log(`       expiresIn=${registered.body.expiresIn} c, tokenType=${registered.body.tokenType}`);

  console.log('\n--- Вход: POST /api/auth/login ---');
  const logged = await login(base, email, password);
  line('POST', '/api/auth/login', logged);
  console.log(`       data: ${short({ email: logged.body.data.email, role: logged.body.data.role })}`);
  console.log(`       accessToken: ${short(logged.body.accessToken, 70)}`);

  console.log('\n--- Пароль в БД: bcrypt ---');
  const stored = await runtime.db.collection('users').findOne({ email });
  console.log(`       password_hash: ${stored.password_hash}`);
  console.log(`       длина хэша: ${stored.password_hash.length}, префикс: ${stored.password_hash.slice(0, 7)} (bcrypt, 10 раундов)`);
  console.log(`       bcrypt.compare('${password}', hash) = ${await bcrypt.compare(password, stored.password_hash)}`);
  console.log(`       открытого пароля в документе нет: ${stored.password === undefined}`);

  console.log('\n--- Неверный пароль: POST /api/auth/login ---');
  const wrong = await login(base, email, 'wrong-password');
  line('POST', '/api/auth/login (неверный пароль)', wrong);
  console.log(`       ответ: ${short({ error: wrong.body.error, status: wrong.body.status })}`);
}

async function guardSection(base) {
  const stamp = Date.now();
  const ownerEmail = `owner_${stamp}@example.com`;
  const owner = await request(base, 'POST', '/api/auth/register', {
    body: {
      name: 'Владелец Аккаунта',
      email: ownerEmail,
      password: 'secret12345',
      group_name: config.group,
      age: 20,
    },
  });
  const user = await login(base, 'ivanov@example.com', 'password123');
  const admin = await login(base, 'admin@example.com', 'admin12345');

  console.log('--- Защищённый запрос с JWT: POST /api/users ---');
  const created = await request(base, 'POST', '/api/users', {
    token: user.body.accessToken,
    body: { name: 'Пётр Защищённый', email: `guard_${stamp}@example.com`, group_name: config.group, age: 20 },
  });
  line('POST', '/api/users (Bearer user)', created);
  console.log(`       создан: ${short({ name: created.body.data.name, email: created.body.data.email }, 90)}`);
  console.log(`       X-Group: ${created.headers.get('x-group')}`);

  console.log('\n--- 401 без токена ---');
  const noToken = await request(base, 'POST', '/api/users', {
    body: { name: 'Без Токена', email: `noauth_${stamp}@example.com`, group_name: config.group },
  });
  line('POST', '/api/users (без Authorization)', noToken);
  console.log(`       ответ: ${short({ error: noToken.body.error, status: noToken.body.status })}`);

  console.log('\n--- 403: пользователь не админ ---');
  const forbidden = await request(base, 'GET', '/api/admin/users', { token: user.body.accessToken });
  line('GET', '/api/admin/users (user)', forbidden);
  console.log(`       ответ: ${short({ error: forbidden.body.error, status: forbidden.body.status })}`);

  console.log('\n--- 200: тот же маршрут с токеном админа ---');
  const allowed = await request(base, 'GET', '/api/admin/users?limit=2', { token: admin.body.accessToken });
  line('GET', '/api/admin/users (admin)', allowed);
  console.log(`       role=${allowed.body.data[0].role}, scope=${allowed.body.scope}, total=${allowed.body.pagination.total}`);

  console.log('\n--- 204: владелец удаляет свой документ ---');
  const deleted = await request(base, 'DELETE', `/api/users/${owner.body.data._id}`, {
    token: owner.body.accessToken,
  });
  line('DELETE', '/api/users/:id (owner)', deleted);
  console.log(`       статус ${deleted.status}: ${ownerEmail} удалён владельцем`);
}

async function tokensSection(base) {
  const logged = await login(base, 'ivanov@example.com', 'password123');
  const accessToken = logged.body.accessToken;
  const refreshToken = logged.body.refreshToken;

  console.log('--- Обновление: POST /api/auth/refresh ---');
  const refreshed = await request(base, 'POST', '/api/auth/refresh', { body: { refreshToken } });
  line('POST', '/api/auth/refresh', refreshed);
  console.log(`       expiresIn=${refreshed.body.expiresIn}, новый токен: ${short(refreshed.body.accessToken, 60)}`);

  console.log('\n--- Повторное использование старого refresh-токена ---');
  const reused = await request(base, 'POST', '/api/auth/refresh', { body: { refreshToken } });
  line('POST', '/api/auth/refresh (старый токен)', reused);
  console.log(`       ответ: ${short({ error: reused.body.error, status: reused.body.status })} (rotation)`);

  console.log('\n--- Выход: POST /api/auth/logout ---');
  const loggedOut = await request(base, 'POST', '/api/auth/logout', {
    token: accessToken,
    body: { refreshToken: refreshed.body.refreshToken },
  });
  line('POST', '/api/auth/logout', loggedOut);
  console.log(`       ответ: ${short(loggedOut.body.data)}`);

  console.log('\n--- Отозванный access-токен ---');
  const revoked = await request(base, 'GET', '/api/admin/users', { token: accessToken });
  line('GET', '/api/admin/users (старый access)', revoked);
  console.log(`       ответ: ${short({ error: revoked.body.error, status: revoked.body.status })}`);

  console.log('\n--- Refresh после выхода ---');
  const after = await request(base, 'POST', '/api/auth/refresh', { body: { refreshToken: refreshed.body.refreshToken } });
  line('POST', '/api/auth/refresh (после logout)', after);
  console.log(`       ответ: ${short({ error: after.body.error, status: after.body.status })}`);

  console.log('\n--- Истёкший токен (подпись с TTL 1 мс) ---');
  const jwt = require('jsonwebtoken');
  const expired = jwt.sign(
    { userId: '000000000000000000000000', email: 'expired@example.com', role: 'user' },
    config.auth.accessSecret,
    { expiresIn: '1ms' },
  );
  const expiredRes = await request(base, 'GET', '/api/admin/users', { token: expired });
  line('GET', '/api/admin/users (истёкший)', expiredRes);
  console.log(`       ответ: ${short({ error: expiredRes.body.error, status: expiredRes.body.status })}`);
}

async function main() {
  const logger = new Logger({ quiet: false });
  const runtime = await start({ port: 0, logger, rateLimitMax: 10_000 });
  const base = `http://127.0.0.1:${runtime.server.address().port}`;

  console.log('=== Лабораторная работа №24, задание 4: аутентификация и безопасность ===');
  console.log(`Группа: ${config.group}, база: ${config.mongo.db}, раздел: ${section}\n`);

  try {
    if (section === 'auth') await authSection(base, runtime);
    else if (section === 'guard') await guardSection(base);
    else if (section === 'tokens') await tokensSection(base);
    else throw new Error(`Неизвестный раздел: ${section}`);
  } finally {
    await runtime.shutdown('demo');
  }
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exit(1);
});
