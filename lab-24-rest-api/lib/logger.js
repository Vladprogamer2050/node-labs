'use strict';

const config = require('../config');

const LEVELS = { info: 'INFO', warn: 'WARN', error: 'ERROR' };

function timestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/**
 * Console logger with the format used in the lab report:
 * `[2026-...] [SERVICE] message`.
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
   * @param {string} tag
   * @param {string} message
   */
  write(tag, message) {
    if (this.quiet) return;
    console.log(`[${timestamp()}] [${tag}] ${message}`);
  }

  info(message) {
    this.write('INFO', message);
  }

  warn(message) {
    this.write(LEVELS.warn, message);
  }

  error(message) {
    this.write(LEVELS.error, message);
  }

  /**
   * @param {string} tag
   * @param {string} message
   */
  tagged(tag, message) {
    this.write(tag, message);
  }

  /**
   * @param {string} method
   * @param {string} path
   * @param {number} status
   * @param {number} ms
   */
  request(method, path, status, ms) {
    this.write('HTTP', `${method} ${path} -> ${status} (${Number(ms).toFixed(1)}ms)`);
  }
}

module.exports = { Logger, timestamp };
