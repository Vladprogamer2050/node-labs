'use strict';

const path = require('node:path');

const { loadEnv } = require('./lib/env');

loadEnv(path.join(__dirname, '.env'));

function toNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

module.exports = {
  lab: 24,
  group: process.env.GROUP || '478',
  student: {
    fullName: 'Евдокимов Владислав Евгеньевич',
    group: process.env.GROUP || '478',
  },
  mongo: {
    uri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/?directConnection=true',
    db: process.env.MONGO_DB || 'node_labs_478',
    testDb: process.env.MONGO_DB_TEST || 'node_labs_478_test',
    serverSelectionTimeoutMS: toNumber(process.env.MONGO_TIMEOUT, 5000),
  },
  server: {
    port: toNumber(process.env.PORT, 3000),
  },
  auth: {
    accessSecret: process.env.ACCESS_SECRET || 'lab24-access-secret-change-me',
    refreshSecret: process.env.REFRESH_SECRET || 'lab24-refresh-secret-change-me',
    accessTtl: process.env.ACCESS_TTL || '15m',
    refreshTtl: process.env.REFRESH_TTL || '7d',
    bcryptRounds: toNumber(process.env.BCRYPT_ROUNDS, 10),
  },
  security: {
    rateWindowMs: toNumber(process.env.RATE_LIMIT_WINDOW, 60_000),
    rateMax: toNumber(process.env.RATE_LIMIT_MAX, 100),
    corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  },
};
