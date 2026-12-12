'use strict';

const config = require('../../config');

const LEVELS = { info: 'INFO', warn: 'WARN', error: 'ERROR', op: 'OP' };

function timestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/**
 * Console logger with a stable format: time, level and message.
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

  info(message) {
    this.write('info', message);
  }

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
   * @param {string} operation
   * @param {number} ms
   * @param {unknown} [error]
   */
  op(operation, ms, error) {
    const status = error ? ' [FAILED]' : '';
    this.write('op', `[${this.group}] ${operation} (${Number(ms).toFixed(1)}ms)${status}`);
  }
}

module.exports = { Logger, timestamp };
