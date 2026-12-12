'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const { boot, seedUsers, config } = require('./helpers');
const { AuthService } = require('../services/authService');
const { Logger } = require('../lib/logger');

let runtime;
let auth;

test.before(async () => {
  runtime = await boot();
  await seedUsers(runtime.db, 6);
  auth = new AuthService({ db: runtime.db, logger: new Logger({ quiet: true }) });
  await auth.ensureIndexes();
});

test.after(async () => {
  await runtime.close();
});

test('register hashes the password and assigns the user role', async () => {
  const result = await auth.register({
    name: 'Новый Пользователь',
    email: 'auth-register@example.com',
    password: 'secret12345',
    group_name: '478',
  });
  assert.equal(result.user.role, 'user');
  assert.equal(result.user.password_hash, undefined);
  assert.equal(result.expiresIn, 900);
  assert.ok(result.accessToken.split('.').length === 3);
  const stored = await runtime.db.collection('users').findOne({ email: 'auth-register@example.com' });
  assert.match(stored.password_hash, /^\$2[aby]\$10\$/);
});

test('register rejects a duplicate email', async () => {
  await assert.rejects(
    () => auth.register({
      name: 'Дубль',
      email: 'ivanov@example.com',
      password: 'secret12345',
      group_name: '478',
    }),
    (error) => error.status === 409,
  );
});

test('login returns a JWT with userId, email and role', async () => {
  const result = await auth.login('ivanov@example.com', 'password123');
  const payload = jwt.verify(result.accessToken, config.auth.accessSecret);
  assert.equal(payload.email, 'ivanov@example.com');
  assert.equal(payload.role, 'user');
  assert.ok(payload.userId);
  assert.ok(payload.jti);
  assert.equal(result.tokenType, 'Bearer');
});

test('login rejects a wrong password without details', async () => {
  await assert.rejects(
    () => auth.login('ivanov@example.com', 'nope'),
    (error) => error.status === 401 && error.code === 'INVALID_CREDENTIALS',
  );
});

test('login rejects an unknown email the same way', async () => {
  await assert.rejects(
    () => auth.login('ghost@example.com', 'password123'),
    (error) => error.status === 401 && error.code === 'INVALID_CREDENTIALS',
  );
});

test('refresh rotates the session and old token stops working', async () => {
  const tokens = await auth.login('student2@example.com', 'password123');
  const refreshed = await auth.refresh(tokens.refreshToken);
  assert.ok(refreshed.accessToken);
  assert.notEqual(refreshed.refreshToken, tokens.refreshToken);
  await assert.rejects(
    () => auth.refresh(tokens.refreshToken),
    (error) => error.status === 401,
  );
});

test('refresh rejects an access token', async () => {
  const tokens = await auth.login('student2@example.com', 'password123');
  await assert.rejects(() => auth.refresh(tokens.accessToken), (error) => error.status === 401);
});

test('logout deletes the refresh session and revokes the access token', async () => {
  const tokens = await auth.login('student2@example.com', 'password123');
  const payload = jwt.verify(tokens.accessToken, config.auth.accessSecret);
  await auth.logout(tokens.refreshToken, payload.jti);
  assert.equal(auth.isAccessRevoked(payload.jti), true);
  await assert.rejects(() => auth.refresh(tokens.refreshToken), (error) => error.status === 401);
});

test('revokeUser removes all refresh sessions of a user', async () => {
  const tokens = await auth.login('student2@example.com', 'password123');
  const payload = jwt.verify(tokens.accessToken, config.auth.accessSecret);
  const deleted = await auth.revokeUser(payload.userId);
  assert.ok(deleted >= 1);
});

test('the refresh collection stores an expiry date for the TTL index', async () => {
  await auth.login('student2@example.com', 'password123');
  const session = await runtime.db.collection('refresh_tokens').findOne({});
  assert.ok(session);
  assert.ok(session.expires_at instanceof Date);
  assert.ok(session.expires_at.getTime() > Date.now());
});
