'use strict';

const mysql = require('mysql2/promise');

const config = require('./config');

/**
 * Builds mysql2 connection options from .env with optional overrides.
 * @param {object} [overrides]
 * @returns {object}
 */
function connectionOptions(overrides = {}) {
  return {
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    charset: 'utf8mb4',
    // Local MySQL 8.4 uses caching_sha2_password; over a local non-TLS
    // connection mysql2 needs the server public key for the first handshake.
    allowPublicKeyRetrieval: true,
    // DECIMAL -> number and TIMESTAMP -> string keep the console output stable.
    decimalNumbers: true,
    dateStrings: true,
    ...overrides,
  };
}

/**
 * Creates a single TCP connection (task 1).
 * @param {object} [overrides]
 * @returns {Promise<import('mysql2/promise').Connection>}
 */
async function createConnection(overrides = {}) {
  return mysql.createConnection(connectionOptions(overrides));
}

/**
 * Creates a connection pool (task 1 and everything above it).
 * @param {object} [overrides]
 * @param {(error: Error) => void} [onError]
 * @returns {import('mysql2/promise').Pool}
 */
function createPool(overrides = {}, onError) {
  const pool = mysql.createPool({
    ...connectionOptions(overrides),
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
  });

  if (onError) pool.on('error', onError);
  return pool;
}

/**
 * Reads the server version, current database and user in one round trip.
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} db
 */
async function describeServer(db) {
  const [rows] = await db.query(
    'SELECT VERSION() AS version, DATABASE() AS db, USER() AS user, CONNECTION_ID() AS connectionId',
  );
  return rows[0];
}

module.exports = { connectionOptions, createConnection, createPool, describeServer };
