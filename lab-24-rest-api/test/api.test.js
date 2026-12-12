'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { boot, request, seedUsers, login } = require('./helpers');
const { rateLimit } = require('../middleware/rate-limit');

let runtime;

test.before(async () => {
  runtime = await boot();
  await seedUsers(runtime.db, 12);
});

test.after(async () => {
  await runtime.close();
});

test('GET /api/users returns data, pagination and X-Group', async () => {
  const res = await request(runtime.base, 'GET', '/api/users?limit=5');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-group'), '478');
  assert.equal(res.body.data.length, 5);
  assert.equal(res.body.pagination.total, 12);
  assert.equal(res.body.pagination.page, 1);
  assert.equal(res.body.pagination.limit, 5);
  assert.equal(res.body.pagination.pages, 3);
  assert.equal(res.body.data[0].password_hash, undefined);
});

test('GET /api/users paginates', async () => {
  const page1 = await request(runtime.base, 'GET', '/api/users?page=1&limit=5&sort=name');
  const page3 = await request(runtime.base, 'GET', '/api/users?page=3&limit=5&sort=name');
  assert.equal(page1.status, 200);
  assert.equal(page3.body.data.length, 2);
  assert.notEqual(page1.body.data[0].email, page3.body.data[0].email);
});

test('GET /api/users filters by group, course and age', async () => {
  const res = await request(runtime.base, 'GET', '/api/users?group_name=478&course=1');
  assert.equal(res.status, 200);
  assert.equal(res.body.pagination.total, 1);
  const age = await request(runtime.base, 'GET', '/api/users?age_min=20&age_max=22');
  assert.equal(age.status, 200);
  assert.ok(age.body.data.every((user) => user.age >= 20 && user.age <= 22));
});

test('GET /api/users sorts ascending and descending', async () => {
  const asc = await request(runtime.base, 'GET', '/api/users?sort=name&limit=12');
  const desc = await request(runtime.base, 'GET', '/api/users?sort=-name&limit=12');
  assert.equal(asc.status, 200);
  assert.equal(desc.status, 200);
  assert.notEqual(asc.body.data[0].name, desc.body.data[0].name);
  assert.equal(asc.body.data.map((u) => u.email).sort()[0], desc.body.data.map((u) => u.email).sort()[0]);
});

test('GET /api/users/search uses the text index', async () => {
  const res = await request(runtime.base, 'GET', '/api/users/search?q=Иванов');
  assert.equal(res.status, 200);
  assert.ok(res.body.found >= 1);
  assert.match(res.body.data[0].name, /Иванов/);
  assert.equal(typeof res.body.data[0].score, 'number');
});

test('GET /api/users?search= filters by name', async () => {
  const res = await request(runtime.base, 'GET', '/api/users?search=Студент%201&limit=20');
  assert.equal(res.status, 200);
  assert.ok(res.body.pagination.total >= 1);
  assert.ok(res.body.data.every((user) => /Студент/.test(user.name)));
});

test('GET /api/users/stats aggregates by group and course', async () => {
  const res = await request(runtime.base, 'GET', '/api/users/stats');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.total, 12);
  assert.ok(res.body.data.averageAge > 0);
  assert.equal(Object.values(res.body.data.byGroup).reduce((sum, n) => sum + n, 0), 12);
  assert.equal(Object.values(res.body.data.byCourse).reduce((sum, n) => sum + n, 0), 12);
});

test('GET /api/users/export returns CSV', async () => {
  const res = await request(runtime.base, 'GET', '/api/users/export?group_name=478&sort=name');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.match(res.headers.get('content-disposition'), /attachment/);
  const rows = String(res.body).trim().split('\n');
  assert.equal(rows.length, 5);
  assert.match(rows[0], /^id,name,email/);
});

test('GET /api/users/999 returns 404', async () => {
  const res = await request(runtime.base, 'GET', '/api/users/999');
  assert.equal(res.status, 404);
  assert.equal(res.body.status, 404);
  assert.equal(res.body.error, 'User not found');
});

test('POST /api/users without a token returns 401', async () => {
  const res = await request(runtime.base, 'POST', '/api/users', {
    body: { name: 'Без Токена', email: 'noauth@example.com', group_name: '478' },
  });
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'UNAUTHORIZED');
});

test('POST /api/users validates the body', async () => {
  const token = (await login(runtime.base)).accessToken;
  const res = await request(runtime.base, 'POST', '/api/users', {
    token,
    body: { name: 'П', email: 'invalid', group_name: 'ББМО', age: 5 },
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.error, 'Validation failed');
  assert.ok(res.body.details.length >= 3);
});

test('POST /api/users creates a user with 201 and Location', async () => {
  const token = (await login(runtime.base)).accessToken;
  const res = await request(runtime.base, 'POST', '/api/users', {
    token,
    body: { name: 'Новый Студент', email: 'new@example.com', group_name: '478', age: 20, course: 2 },
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.email, 'new@example.com');
  assert.equal(res.headers.get('location'), `/api/users/${res.body.data._id}`);
  assert.equal(res.body.data.password_hash, undefined);
});

test('POST /api/users rejects a duplicate email with 409', async () => {
  const token = (await login(runtime.base)).accessToken;
  const res = await request(runtime.base, 'POST', '/api/users', {
    token,
    body: { name: 'Дубль', email: 'ivanov@example.com', group_name: '478' },
  });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'EMAIL_EXISTS');
});

test('PUT /api/users/:id updates partially', async () => {
  const token = (await login(runtime.base, 'admin@example.com')).accessToken;
  const list = await request(runtime.base, 'GET', '/api/users?search=Новый');
  const id = list.body.data[0]._id;
  const res = await request(runtime.base, 'PUT', `/api/users/${id}`, {
    token,
    body: { course: 4, age: 23 },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.course, 4);
  assert.equal(res.body.data.age, 23);
  assert.equal(res.body.data.name, 'Новый Студент');
});

test('PUT /api/users/:id rejects a non-owner', async () => {
  const token = (await login(runtime.base, 'student2@example.com')).accessToken;
  const list = await request(runtime.base, 'GET', '/api/users?search=Новый');
  const id = list.body.data[0]._id;
  const res = await request(runtime.base, 'PUT', `/api/users/${id}`, { token, body: { age: 30 } });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'FORBIDDEN');
});

test('DELETE /api/users/:id lets the owner delete the account', async () => {
  const registered = await request(runtime.base, 'POST', '/api/auth/register', {
    body: { name: 'Удаляемый', email: 'delete-me@example.com', password: 'secret12345', group_name: '478' },
  });
  assert.equal(registered.status, 201);
  const res = await request(runtime.base, 'DELETE', `/api/users/${registered.body.data._id}`, {
    token: registered.body.accessToken,
  });
  assert.equal(res.status, 204);
  assert.equal(res.body, null);
  const check = await request(runtime.base, 'GET', `/api/users/${registered.body.data._id}`);
  assert.equal(check.status, 404);
});

test('GET /api/admin/users returns 403 for a user', async () => {
  const token = (await login(runtime.base)).accessToken;
  const res = await request(runtime.base, 'GET', '/api/admin/users', { token });
  assert.equal(res.status, 403);
  assert.match(res.body.error, /admin/);
});

test('GET /api/admin/users returns 200 for an admin', async () => {
  const token = (await login(runtime.base, 'admin@example.com')).accessToken;
  const res = await request(runtime.base, 'GET', '/api/admin/users?limit=3', { token });
  assert.equal(res.status, 200);
  assert.equal(res.body.scope, 'admin');
  assert.equal(res.body.data.length, 3);
});

test('auth register hashes the password and never returns it', async () => {
  const res = await request(runtime.base, 'POST', '/api/auth/register', {
    body: { name: 'Хэш Тест', email: 'hash@example.com', password: 'secret12345', group_name: '478' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.password_hash, undefined);
  const stored = await runtime.db.collection('users').findOne({ email: 'hash@example.com' });
  assert.match(stored.password_hash, /^\$2[aby]\$10\$/);
  assert.notEqual(stored.password_hash, 'secret12345');
});

test('login rejects a wrong password with 401', async () => {
  const res = await request(runtime.base, 'POST', '/api/auth/login', {
    body: { email: 'ivanov@example.com', password: 'wrong' },
  });
  assert.equal(res.status, 401);
  assert.equal(res.body.error, 'Invalid credentials');
});

test('refresh rotates the token and invalidates the old one', async () => {
  const tokens = await login(runtime.base);
  const first = await request(runtime.base, 'POST', '/api/auth/refresh', {
    body: { refreshToken: tokens.refreshToken },
  });
  assert.equal(first.status, 200);
  assert.ok(first.body.accessToken);
  const second = await request(runtime.base, 'POST', '/api/auth/refresh', {
    body: { refreshToken: tokens.refreshToken },
  });
  assert.equal(second.status, 401);
});

test('logout revokes the refresh token and the access token', async () => {
  const tokens = await login(runtime.base);
  const out = await request(runtime.base, 'POST', '/api/auth/logout', {
    token: tokens.accessToken,
    body: { refreshToken: tokens.refreshToken },
  });
  assert.equal(out.status, 200);
  const refresh = await request(runtime.base, 'POST', '/api/auth/refresh', {
    body: { refreshToken: tokens.refreshToken },
  });
  assert.equal(refresh.status, 401);
  const access = await request(runtime.base, 'GET', '/api/admin/users', { token: tokens.accessToken });
  assert.equal(access.status, 401);
  assert.equal(access.body.code, 'TOKEN_REVOKED');
});

test('expired access token returns 401 with TOKEN_EXPIRED', async () => {
  const jwt = require('jsonwebtoken');
  const { config } = require('./helpers');
  const token = jwt.sign(
    { userId: '000000000000000000000000', email: 'expired@example.com', role: 'user' },
    config.auth.accessSecret,
    { expiresIn: '-1s' },
  );
  const res = await request(runtime.base, 'GET', '/api/admin/users', { token });
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'TOKEN_EXPIRED');
});

test('unknown route returns 404 JSON', async () => {
  const res = await request(runtime.base, 'GET', '/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'NOT_FOUND');
});

test('rate limit middleware returns 429 after the limit', async () => {
  const middleware = rateLimit({ windowMs: 60_000, max: 2 });
  const headers = new Map();
  const makeCtx = () => ({
    ip: '10.0.0.1',
    status: 200,
    body: null,
    set(key, value) {
      headers.set(key, value);
    },
  });

  await middleware(makeCtx(), async () => {});
  await middleware(makeCtx(), async () => {});
  const third = makeCtx();
  await middleware(third, async () => {});
  assert.equal(third.status, 429);
  assert.equal(third.body.code, 'RATE_LIMITED');
  assert.equal(headers.get('X-RateLimit-Remaining'), '0');
});

test('X-RateLimit headers are present on normal responses', async () => {
  const res = await request(runtime.base, 'GET', '/api/users?limit=1');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-ratelimit-limit'), '100000');
  assert.ok(Number(res.headers.get('x-ratelimit-remaining')) >= 0);
});
