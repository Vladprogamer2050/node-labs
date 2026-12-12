'use strict';

const path = require('node:path');

const { loadEnv } = require('./lib/env');

loadEnv(path.join(__dirname, '.env'));

function toNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

module.exports = {
  lab: 23,
  group: '478',
  variant: 7,
  student: {
    fullName: 'Евдокимов Владислав Евгеньевич',
    shortName: 'Евдокимов',
    group: '478',
    variant: 7,
  },
  mongo: {
    uri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/?directConnection=true',
    db: process.env.MONGO_DB || 'node_labs_478',
    testDb: process.env.MONGO_DB_TEST || 'node_labs_478_test',
    serverSelectionTimeoutMS: toNumber(process.env.MONGO_TIMEOUT, 5000),
  },
  server: {
    port: toNumber(process.env.PORT, 3000),
    wsPort: toNumber(process.env.WS_PORT, 3001),
    cacheTtl: toNumber(process.env.CACHE_TTL, 60),
  },
};
