'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', '.git', '.work']);

/**
 * @param {string} directory
 * @param {string} [prefix]
 * @returns {string[]}
 */
function tree(directory, prefix = '') {
  const entries = fs
    .readdirSync(directory, { withFileTypes: true })
    .filter((entry) => !SKIP.has(entry.name) && !entry.name.endsWith('.log'))
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));

  const lines = [];
  entries.forEach((entry, index) => {
    const last = index === entries.length - 1;
    const branch = last ? '└── ' : '├── ';
    const suffix = entry.isDirectory() ? '/' : '';
    lines.push(`${prefix}${branch}${entry.name}${suffix}`);
    if (entry.isDirectory()) {
      lines.push(...tree(path.join(directory, entry.name), `${prefix}${last ? '    ' : '│   '}`));
    }
  });
  return lines;
}

/**
 * @param {string} directory
 * @returns {{ files: number, lines: number }}
 */
function measure(directory) {
  let files = 0;
  let lines = 0;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      const nested = measure(full);
      files += nested.files;
      lines += nested.lines;
    } else if (entry.name.endsWith('.js')) {
      files += 1;
      lines += fs.readFileSync(full, 'utf8').split(/\r?\n/).length;
    }
  }
  return { files, lines };
}

console.log('=== Лабораторная работа №24: структура проекта (MVC) ===');
console.log('lab-24-rest-api/');
for (const line of tree(ROOT)) console.log(line);

const stats = measure(ROOT);
console.log(`\nВсего JS-файлов: ${stats.files}, строк кода: ${stats.lines}`);
console.log('Слои: models/ -> services/ -> controllers/ -> routes/; middleware/ — db, error, logger, validation, auth, rate-limit.');
