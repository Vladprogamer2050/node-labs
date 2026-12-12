'use strict';

const { createPool: createRawPool } = require('../../db');
const { Logger } = require('./logger');
const { DbMetrics } = require('./metrics');

const INSTRUMENTED = Symbol('lab22.instrumented');

/**
 * Wraps a function and records its duration in metrics and the SQL log.
 * @template T
 * @param {string} sql
 * @param {() => Promise<T>} action
 * @param {{ metrics?: DbMetrics, logger?: Logger }} hooks
 * @returns {Promise<T>}
 */
async function timed(sql, action, hooks) {
  const started = process.hrtime.bigint();
  try {
    const result = await action();
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    if (hooks.metrics) hooks.metrics.record(sql, ms);
    if (hooks.logger) hooks.logger.sql(sql, ms);
    return result;
  } catch (error) {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    if (hooks.metrics) hooks.metrics.record(sql, ms, error);
    if (hooks.logger) hooks.logger.sql(sql, ms, error);
    throw error;
  }
}

/**
 * Patches pool.query / pool.execute so every statement is measured and logged.
 * @param {import('mysql2/promise').Pool} pool
 * @param {{ metrics?: DbMetrics, logger?: Logger }} [hooks]
 * @returns {import('mysql2/promise').Pool}
 */
function instrumentPool(pool, hooks = {}) {
  if (pool[INSTRUMENTED]) return pool;
  Object.defineProperty(pool, INSTRUMENTED, { value: true });

  for (const method of ['query', 'execute']) {
    const original = pool[method].bind(pool);
    pool[method] = (sql, params) => timed(sql, () => original(sql, params), hooks);
  }

  return pool;
}

/**
 * Builds a connection facade for a transaction. The real connection is returned
 * to the pool in finally, so it must not stay patched.
 * @param {import('mysql2/promise').PoolConnection} connection
 * @param {{ metrics?: DbMetrics, logger?: Logger }} hooks
 */
function wrapConnection(connection, hooks) {
  return {
    execute: (sql, params) => timed(sql, () => connection.execute(sql, params), hooks),
    query: (sql, params) => timed(sql, () => connection.query(sql, params), hooks),
    beginTransaction: () => {
      if (hooks.logger) hooks.logger.sql('BEGIN TRANSACTION', 0);
      return connection.beginTransaction();
    },
    commit: () => {
      if (hooks.logger) hooks.logger.sql('COMMIT', 0);
      return connection.commit();
    },
    rollback: () => {
      if (hooks.logger) hooks.logger.sql('ROLLBACK', 0);
      return connection.rollback();
    },
  };
}

/**
 * Runs a callback inside a transaction and always releases the connection.
 * @template T
 * @param {import('mysql2/promise').Pool} pool
 * @param {(connection: ReturnType<typeof wrapConnection>) => Promise<T>} callback
 * @param {{ metrics?: DbMetrics, logger?: Logger }} [hooks]
 * @returns {Promise<T>}
 */
async function withTransaction(pool, callback, hooks = {}) {
  const raw = await pool.getConnection();
  const connection = wrapConnection(raw, hooks);
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      if (hooks.logger) hooks.logger.error('Не удалось выполнить rollback', rollbackError);
    }
    throw error;
  } finally {
    raw.release();
  }
}

/**
 * Creates the application pool with instrumentation.
 * @param {{
 *   overrides?: object,
 *   logger?: Logger,
 *   metrics?: DbMetrics,
 * }} [options]
 */
function createManagedPool(options = {}) {
  const metrics = options.metrics || new DbMetrics();
  const logger = options.logger || new Logger();
  const pool = createRawPool(options.overrides || {});
  instrumentPool(pool, { metrics, logger });
  return { pool, metrics, logger };
}

module.exports = { instrumentPool, withTransaction, createManagedPool, timed };
