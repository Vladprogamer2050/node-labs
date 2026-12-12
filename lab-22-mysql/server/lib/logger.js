'use strict';

const config = require('../../config');

const LEVELS = { info: 'INFO', warn: 'WARN', error: 'ERROR', sql: 'SQL' };

function timestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/**
 * Collapses whitespace and truncates SQL so one query fits on one console line.
 * @param {string} sql
 * @param {number} [width]
 * @returns {string}
 */
function compactSql(sql, width = 140) {
  const text = String(sql).replace(/\s+/g, ' ').trim();
  return text.length > width ? `${text.slice(0, width - 3)}...` : text;
}

/**
 * Small console logger with a stable, screenshot-friendly format.
 */
class Logger {
  /**
   * @param {{ quiet?: boolean, group?: string }} [options]
   */
  constructor(options = {}) {
    this.quiet = Boolean(options.quiet);
    this.group = options.group || config.group;
  }

  /**
   * @param {keyof LEVELS} level
   * @param {string} message
   */
  write(level, message) {
    if (this.quiet) return;
    console.log(`[${timestamp()}] [${LEVELS[level] || level.toUpperCase()}] ${message}`);
  }

  /**
   * @param {string} message
   */
  info(message) {
    this.write('info', message);
  }

  /**
   * @param {string} message
   */
  warn(message) {
    this.write('warn', message);
  }

  /**
   * @param {string} message
   * @param {unknown} [error]
   */
  error(message, error) {
    const suffix = error instanceof Error ? `: ${error.message}` : error ? `: ${error}` : '';
    this.write('error', `${message}${suffix}`);
  }

  /**
   * Logs one SQL statement with its duration.
   * @param {string} sql
   * @param {number} ms
   * @param {unknown} [error]
   */
  sql(sql, ms, error) {
    const status = error ? ' [FAILED]' : '';
    this.write('sql', `[${this.group}] ${compactSql(sql)} (${Number(ms).toFixed(1)}ms)${status}`);
  }
}

module.exports = { Logger, compactSql, timestamp };
