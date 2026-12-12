'use strict';

/**
 * Chooses the Russian plural form for a number.
 * @param {number} value
 * @param {string} one
 * @param {string} few
 * @param {string} many
 * @returns {string}
 */
function plural(value, one, few, many) {
  const absolute = Math.abs(Math.trunc(value));
  const mod10 = absolute % 10;
  const mod100 = absolute % 100;

  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

/**
 * Formats a date as "YYYY-MM-DD HH:mm:ss" in local time.
 * @param {Date} [date]
 * @returns {string}
 */
function timestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/**
 * Formats a byte count as "512 Б", "1.5 КБ", "2.3 МБ".
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} Б`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} КБ`;
  return `${(value / (1024 * 1024)).toFixed(2)} МБ`;
}

/**
 * Formats a duration in milliseconds as "12 мс" or "1.2 с".
 * @param {number} ms
 * @returns {string}
 */
function formatDuration(ms) {
  const value = Number(ms) || 0;
  if (value < 1) return `${value.toFixed(3)} мс`;
  return value < 1000 ? `${value.toFixed(2)} мс` : `${(value / 1000).toFixed(3)} с`;
}

/**
 * Formats an integer with non-breaking spaces as thousands separators.
 * @param {number} value
 * @returns {string}
 */
function formatNumber(value) {
  return String(Math.trunc(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/**
 * Right-pads a value to a fixed width, so console tables stay aligned.
 * @param {string|number} value
 * @param {number} width
 * @returns {string}
 */
function padEnd(value, width) {
  const text = String(value);
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

/**
 * Left-pads a value to a fixed width.
 * @param {string|number} value
 * @param {number} width
 * @returns {string}
 */
function padStart(value, width) {
  const text = String(value);
  return text.length >= width ? text : ' '.repeat(width - text.length) + text;
}

module.exports = {
  plural,
  timestamp,
  formatBytes,
  formatDuration,
  formatNumber,
  padEnd,
  padStart,
};
