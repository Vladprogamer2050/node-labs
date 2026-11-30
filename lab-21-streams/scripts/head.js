#!/usr/bin/env node
'use strict';

const fs = require('node:fs');

const [file, count = '5'] = process.argv.slice(2);

if (!file) {
  console.error('Usage: node scripts/head.js <file> [lines]');
  process.exit(1);
}

const limit = Math.max(1, Number.parseInt(count, 10) || 5);
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(0, limit);
console.log(lines.join('\n'));
