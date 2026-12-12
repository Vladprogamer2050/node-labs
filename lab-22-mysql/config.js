'use strict';

const path = require('node:path');

const { loadEnv } = require('./lib/env');

loadEnv(path.join(__dirname, '.env'));

function toNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

module.exports = {
  lab: 22,
  group: '478',
  variant: 7,
  student: {
    fullName: 'Евдокимов Владислав Евгеньевич',
    shortName: 'Владислав',
    group: '478',
    variant: 7,
  },
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: toNumber(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'student',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'node_labs_478',
    connectionLimit: toNumber(process.env.DB_POOL_SIZE, 10),
  },
  server: {
    port: toNumber(process.env.PORT, 3000),
    cacheTtl: toNumber(process.env.CACHE_TTL, 60),
  },
};
