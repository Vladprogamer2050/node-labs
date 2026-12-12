'use strict';

const fs = require('node:fs');

/**
 * Minimal .env reader. Lines look like KEY=value; blank lines and lines that
 * start with # are ignored. Existing process.env values win, which lets tests
 * override the database without editing the file.
 * @param {string} file
 * @returns {Record<string, string>}
 */
function loadEnv(file) {
  const result = {};

  if (!fs.existsSync(file)) return result;

  const text = fs.readFileSync(file, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator === -1) continue;

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    result[key] = value;
    if (process.env[key] === undefined) process.env[key] = value;
  }

  return result;
}

module.exports = { loadEnv };
