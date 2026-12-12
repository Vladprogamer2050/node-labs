'use strict';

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
  return value < 1000 ? `${Math.round(value)} мс` : `${(value / 1000).toFixed(2)} с`;
}

/**
 * Formats an integer with spaces as thousands separators.
 * @param {number} value
 * @returns {string}
 */
function formatNumber(value) {
  return String(Math.trunc(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/**
 * Truncates a cell so the table stays readable.
 * @param {unknown} value
 * @param {number} width
 * @returns {string}
 */
function cell(value, width) {
  const text = value === null || value === undefined ? 'NULL' : String(value);
  return text.length > width ? `${text.slice(0, Math.max(0, width - 1))}…` : text;
}

/**
 * Prints a simple ASCII table.
 * @param {{ key: string, label: string, width?: number, align?: 'left'|'right' }[]} columns
 * @param {Record<string, unknown>[]} rows
 */
function printTable(columns, rows) {
  const widths = columns.map((column) => (
    column.width || Math.max(
      column.label.length,
      ...rows.map((row) => String(row[column.key] ?? 'NULL').length),
    )
  ));

  const line = (left, middle, right) => (
    left + widths.map((width) => '-'.repeat(width + 2)).join(middle) + right
  );

  const renderRow = (values, header = false) => (
    '|' + columns.map((column, index) => {
      const text = header ? column.label : cell(values[index], widths[index]);
      const padded = column.align === 'right' && !header
        ? text.padStart(widths[index])
        : text.padEnd(widths[index]);
      return ` ${padded} `;
    }).join('|') + '|'
  );

  console.log(line('+', '+', '+'));
  console.log(renderRow(columns.map((column) => column.label), true));
  console.log(line('+', '+', '+'));
  for (const row of rows) {
    console.log(renderRow(columns.map((column) => row[column.key])));
  }
  console.log(line('+', '+', '+'));
  console.log(`Строк: ${rows.length}`);
}

module.exports = {
  timestamp,
  formatBytes,
  formatDuration,
  formatNumber,
  printTable,
};
