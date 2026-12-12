#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');

const config = require('./config');
const { parseArgs } = require('./lib/args');
const { formatBytes, formatDuration, formatNumber } = require('./lib/format');
const { generateStudents, StudentSource } = require('./lib/students');
const {
  ValidateTransform,
  EnrichTransform,
  FilterTransform,
  FormatTransform,
  CsvWritable,
  validateStudent,
} = require('./lib/transforms');

function createStats() {
  return { generated: 0, validated: 0, enriched: 0, filtered: 0, written: 0, errors: 0 };
}

/**
 * Number of records that pass validation and the grade > 3 filter. It is used
 * only as the denominator of the progress bar, so the bar reaches 100 %.
 * @param {number} count
 * @returns {number}
 */
function countExpected(count) {
  return generateStudents(count)
    .filter((student) => validateStudent(student) === null && student.grade > 3)
    .length;
}

async function runMain(count) {
  fs.mkdirSync(config.outputDir, { recursive: true });
  const stats = createStats();
  stats.generated = count;
  const expected = countExpected(count);
  const errors = fs.createWriteStream(config.errorsLog, { flags: 'w' });
  const started = Date.now();

  console.log(`=== Конвейер обработки данных (группа ${config.group}) ===`);
  console.log(`Источник: ${formatNumber(count)} студентов`);
  console.log('Фильтр: оценка > 3');

  const source = new StudentSource({ count });
  const validate = new ValidateTransform({ stats, logStream: errors, group: config.group });
  const enrich = new EnrichTransform({ stats });
  const filter = new FilterTransform((student) => student.grade > 3);
  const format = new FormatTransform();
  const csv = new CsvWritable({
    file: config.csvFile,
    total: expected,
    stats,
    header: 'id,name,group,course,grade,averageGrade',
  });

  try {
    await pipeline(source, validate, enrich, filter, format, csv);
  } finally {
    errors.end();
  }

  stats.filtered = filter.received - filter.kept;
  const elapsed = Math.max(1, Date.now() - started);
  const size = fs.existsSync(config.csvFile) ? fs.statSync(config.csvFile).size : 0;

  console.log('=== Результаты ===');
  console.log(`Всего сгенерировано: ${formatNumber(stats.generated)}`);
  console.log(`Прошло валидацию: ${formatNumber(stats.validated)}`);
  console.log(`Обогащено: ${formatNumber(stats.enriched)}`);
  console.log(`Отфильтровано: ${formatNumber(stats.filtered)}`);
  console.log(`Записано в CSV: ${formatNumber(stats.written)}`);
  console.log(`Ошибок: ${formatNumber(stats.errors)}`);
  console.log(`Время выполнения: ${formatDuration(elapsed)}`);
  console.log(`Средняя скорость: ${formatNumber(Math.round((stats.written / elapsed) * 1000))} записей/сек`);
  console.log(`Файл: ${path.relative(process.cwd(), config.csvFile)} (${formatBytes(size)})`);
  console.log(`Журнал ошибок: ${path.relative(process.cwd(), config.errorsLog)}`);
}

async function runTimeout(timeoutMs) {
  fs.mkdirSync(config.outputDir, { recursive: true });
  const stats = createStats();
  const errors = fs.createWriteStream(config.errorsLog, { flags: 'a' });
  const file = path.join(config.outputDir, 'timeout.csv');

  console.log('=== Отмена по таймауту ===');
  console.log(`Запуск с таймаутом ${timeoutMs} мс...`);

  const source = new StudentSource({ count: 10000, delayMs: 5 });
  const validate = new ValidateTransform({ stats, logStream: errors, group: config.group });
  const enrich = new EnrichTransform({ stats });
  const filter = new FilterTransform((student) => student.grade > 3);
  const format = new FormatTransform();
  const csv = new CsvWritable({ file, total: 10000, stats, header: 'id,name,group,course,grade,averageGrade' });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('TIMEOUT')), timeoutMs);

  try {
    await pipeline(source, validate, enrich, filter, format, csv, { signal: controller.signal });
    console.log('[OK] Конвейер завершился до таймаута');
  } catch (error) {
    if (error.name === 'AbortError' || error.code === 'ABORT_ERR') {
      console.log('[FAIL] Таймаут! Обработка отменена');
      console.log(`[OK] Все потоки корректно закрыты (source.destroyed=${source.destroyed}, csv.destroyed=${csv.destroyed})`);
      console.log('[OK] Ресурсы освобождены');
    } else {
      throw error;
    }
  } finally {
    clearTimeout(timer);
    errors.end();
  }
}

async function runAsyncIterator(count) {
  console.log('=== Сравнение с async iterator ===');
  const started = Date.now();
  let processed = 0;
  let written = 0;
  let errors = 0;

  const source = new StudentSource({ count });
  for await (const student of source) {
    processed += 1;
    if (validateStudent(student) !== null) {
      errors += 1;
      continue;
    }
    if (student.grade > 3) written += 1;
  }

  const elapsed = Math.max(1, Date.now() - started);
  console.log(`[ASYNC] Обработано: ${formatNumber(written)} записей за ${formatDuration(elapsed)}`);
  console.log(`Скорость: ${formatNumber(Math.round((written / elapsed) * 1000))} записей/сек`);
  console.log(`Проверено записей: ${formatNumber(processed)}, ошибок: ${formatNumber(errors)}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const section = args.section === undefined ? 'main' : String(args.section);
  const count = args.count === undefined ? config.studentCount : Number(args.count);
  const timeout = args.timeout === undefined ? 200 : Number(args.timeout);

  if (!Number.isInteger(count) || count < 1) {
    console.error('Флаг --count принимает целое число больше 0.');
    process.exit(1);
  }

  if (section === 'main' || section === 'all') await runMain(count);
  if (section === 'timeout' || section === 'all') await runTimeout(timeout);
  if (section === 'async' || section === 'all') await runAsyncIterator(count);
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exitCode = 1;
});
