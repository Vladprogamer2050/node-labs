'use strict';

/**
 * Minimal command line parser for "--flag value" and "--flag=value" forms.
 * @param {string[]} argv process.argv.slice(2)
 * @returns {{ _: string[], [key: string]: string|boolean|string[] }}
 */
function parseArgs(argv) {
  const result = { _: [] };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];

    if (!token.startsWith('--')) {
      result._.push(token);
      continue;
    }

    const body = token.slice(2);
    const separator = body.indexOf('=');

    if (separator !== -1) {
      result[body.slice(0, separator)] = body.slice(separator + 1);
      continue;
    }

    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith('--')) {
      result[body] = next;
      index += 1;
    } else {
      result[body] = true;
    }
  }

  return result;
}

/**
 * Reads an integer option and falls back to the default value.
 * @param {unknown} value
 * @param {number} fallback
 * @param {{ min?: number, max?: number }} [range]
 * @returns {number}
 */
function intOption(value, fallback, range = {}) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  if (range.min !== undefined && parsed < range.min) return fallback;
  if (range.max !== undefined && parsed > range.max) return fallback;
  return parsed;
}

module.exports = { parseArgs, intOption };
