'use strict';

const bcrypt = require('bcryptjs');

const config = require('../config');
const { createApp } = require('../app');
const { connectDb } = require('../db');
const { Logger } = require('../lib/logger');
const { User } = require('../models/user');

/**
 * Starts an isolated app against the test database on a random port.
 * @param {{ rateLimitMax?: number }} [options]
 */
async function boot(options = {}) {
  const { client, db } = await connectDb({ dbName: config.mongo.testDb });
  await db.dropDatabase();

  User.init(db);
  await User.ensureIndexes();

  const { app, services } = createApp({
    db,
    logger: new Logger({ quiet: true }),
    rateLimitMax: options.rateLimitMax || 100_000,
  });
  await services.auth.ensureIndexes();

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });

  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    client,
    db,
    services,
    server,
    base,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await client.close();
    },
  };
}

/**
 * @param {string} base
 * @param {string} method
 * @param {string} path
 * @param {{ body?: object, token?: string, headers?: object }} [options]
 */
async function request(base, method, path, options = {}) {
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
    // CSV is returned as text.
  }
  return { status: response.status, headers: response.headers, body };
}

/**
 * Inserts a deterministic set of users directly into the collection.
 * @param {import('mongodb').Db} db
 * @param {number} [count]
 */
async function seedUsers(db, count = 12) {
  const hash = await bcrypt.hash('password123', 4);
  const groups = ['478', '477', '476'];
  const users = [];
  for (let index = 0; index < count; index += 1) {
    const email = index === 0
      ? 'ivanov@example.com'
      : index === 1
        ? 'admin@example.com'
        : `student${index}@example.com`;
    users.push({
      name: index === 0 ? 'Иванов Иван' : index === 1 ? 'Администратор' : `Студент ${index}`,
      email,
      group_name: groups[index % groups.length],
      age: 18 + (index % 8),
      course: 1 + (index % 4),
      role: index === 1 ? 'admin' : 'user',
      email_notifications: true,
      password_hash: hash,
      created_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
      updated_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    });
  }
  await db.collection('users').insertMany(users);
  return users;
}

/**
 * @param {string} base
 * @param {string} email
 * @param {string} password
 */
async function login(base, email = 'ivanov@example.com', password = 'password123') {
  const response = await request(base, 'POST', '/api/auth/login', { body: { email, password } });
  if (response.status !== 200) {
    throw new Error(`login failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body;
}

module.exports = { boot, request, seedUsers, login, config };
