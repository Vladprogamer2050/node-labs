#!/usr/bin/env node
'use strict';

const config = require('../config');
const { createPool } = require('../db');
const { ensureStudents } = require('../lib/schema');
const { seedStudents } = require('../lib/seed');
const { parseArgs } = require('../lib/args');
const { printError } = require('../lib/errors');
const { formatNumber } = require('../lib/format');

const args = parseArgs(process.argv.slice(2));
const count = Number.parseInt(args.count, 10) || 100;
const seed = Number.parseInt(args.seed, 10) || config.variant;
const reset = args.reset !== false && args['no-reset'] !== true;

async function main() {
  const pool = createPool({}, (error) => printError('Пул', error));

  try {
    await ensureStudents(pool);
    console.log(`=== Наполнение таблицы students (${config.db.database}) ===`);
    console.log(`Группа: ${config.group}, студент: ${config.student.fullName}`);
    console.log(`Количество: ${formatNumber(count)}, seed: ${seed}, reset: ${reset}`);

    const result = await seedStudents(pool, {
      count,
      seed,
      reset,
      onProgress: (inserted, total) => {
        console.log(`[SEED] ${formatNumber(inserted)} / ${formatNumber(total)}`);
      },
    });

    const [[summary]] = await pool.query(
      `SELECT COUNT(*) AS total, MIN(id) AS minId, MAX(id) AS maxId,
              ROUND(AVG(grade), 2) AS avgGrade
       FROM students`,
    );
    console.log(
      `[OK] Добавлено строк: ${formatNumber(result.total)} ` +
        `(${result.batches} ${result.batches === 1 ? 'пакет' : 'пакета'})`,
    );
    console.log(
      `[OK] В таблице: ${formatNumber(summary.total)}, ` +
        `id ${summary.minId}..${summary.maxId}, средний балл: ${summary.avgGrade}`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  printError('Критическая ошибка', error);
  process.exitCode = 1;
});
