'use strict';

const COLUMNS = [
  { key: '_id', label: 'id' },
  { key: 'name', label: 'name' },
  { key: 'email', label: 'email' },
  { key: 'group_name', label: 'group' },
  { key: 'course', label: 'course' },
  { key: 'age', label: 'age' },
  { key: 'role', label: 'role' },
  { key: 'created_at', label: 'created_at' },
];

/**
 * @param {unknown} value
 * @returns {string}
 */
function escapeCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r;]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Renders an array of users as CSV (header + rows).
 * @param {object[]} users
 * @returns {string}
 */
function toCsv(users) {
  const lines = [COLUMNS.map((column) => column.label).join(',')];
  for (const user of users) {
    lines.push(COLUMNS.map((column) => escapeCell(user[column.key])).join(','));
  }
  return `${lines.join('\n')}\n`;
}

module.exports = { COLUMNS, toCsv, escapeCell };
