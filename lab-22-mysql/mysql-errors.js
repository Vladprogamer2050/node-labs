#!/usr/bin/env node
'use strict';

const config = require('./config');
const { createConnection, createPool } = require('./db');
const { parseArgs } = require('./lib/args');
const { ensureLabSchema } = require('./lib/schema');
const { printError } = require('./lib/errors');
const { formatBytes, formatDuration, formatNumber } = require('./lib/format');

function heap() {
  return process.memoryUsage().heapUsed;
}

async function demoErrors(pool) {
  console.log('=== Классификация ошибок MySQL ===');

  try {
    await createConnection({ port: 9999 });
  } catch (error) {
    printError('ECONNREFUSED — сервер недоступен', error);
  }

  try {
    await createConnection({ password: 'wrong-password' });
  } catch (error) {
    printError('ER_ACCESS_DENIED_ERROR — неверный пароль', error);
  }

  try {
    await pool.query('SELECT * FRM students');
  } catch (error) {
    printError('ER_PARSE_ERROR — синтаксис SQL', error);
  }

  await pool.query('DELETE FROM transaction_demo');
  await pool.execute('INSERT INTO transaction_demo (code, amount) VALUES (?, ?)', ['DUP', 100]);
  try {
    await pool.execute('INSERT INTO transaction_demo (code, amount) VALUES (?, ?)', ['DUP', 200]);
  } catch (error) {
    printError('ER_DUP_ENTRY — дубликат уникального поля', error);
  }

  try {
    await pool.query("INSERT INTO students (name, group_name, course, grade) VALUES (NULL, '478', 2, 4.0)");
  } catch (error) {
    printError('ER_BAD_NULL_ERROR — NULL в NOT NULL', error);
  }

  await pool.query('DELETE FROM group_members');
  try {
    await pool.execute('INSERT INTO group_members (group_id, name) VALUES (?, ?)', [99999, 'Тест']);
  } catch (error) {
    printError('ER_NO_REFERENCED_ROW_2 — нет родительской записи', error);
  }

  console.log('=== Обработка ошибки пула и восстановление ===');
  const broken = await pool.getConnection();
  const brokenId = broken.threadId;
  broken.destroy();
  try {
    await broken.query('SELECT 1');
  } catch (error) {
    printError(`Соединение ${brokenId} уничтожено`, error);
  }

  const [recovered] = await pool.query('SELECT CONNECTION_ID() AS id');
  console.log(`[OK] Пул восстановлен: новое соединение ${recovered[0].id}`);
}

const PAYLOAD_LENGTH = 500;

/**
 * Builds a 500-byte payload, so the "all rows in memory" demo has a visible
 * heap cost while the stream stays flat.
 * @param {number} index
 * @returns {string}
 */
function payloadFor(index) {
  const prefix = `payload-${index}-`;
  return prefix.padEnd(PAYLOAD_LENGTH, 'x');
}

async function ensureBigData(pool, rows) {
  await pool.query('ALTER TABLE big_data MODIFY payload VARCHAR(500) NOT NULL');
  const [[info]] = await pool.query(
    'SELECT COUNT(*) AS total, COALESCE(MAX(CHAR_LENGTH(payload)), 0) AS maxLen FROM big_data',
  );

  if (info.total >= rows && info.maxLen >= PAYLOAD_LENGTH) {
    console.log(`Таблица big_data уже содержит ${formatNumber(info.total)} строк (payload ${info.maxLen} Б)`);
    return;
  }

  if (info.total > 0) {
    console.log(`Таблица big_data содержит ${formatNumber(info.total)} строк, пересоздаю для payload ${PAYLOAD_LENGTH} Б`);
    await pool.query('TRUNCATE TABLE big_data');
  }

  console.log(`Таблица big_data: добавляю ${formatNumber(rows)} строк (payload ${PAYLOAD_LENGTH} Б)`);
  const started = Date.now();
  const batchSize = 1000;

  for (let offset = 0; offset < rows; offset += batchSize) {
    const batch = [];
    for (let index = offset; index < Math.min(offset + batchSize, rows); index += 1) {
      batch.push([index + 1, payloadFor(index + 1)]);
    }
    await pool.query('INSERT INTO big_data (n, payload) VALUES ?', [batch]);
    if ((offset + batchSize) % 20000 === 0 || offset + batchSize >= rows) {
      console.log(`  вставлено: ${formatNumber(Math.min(offset + batchSize, rows))}`);
    }
  }

  console.log(`[OK] Данные готовы за ${formatDuration(Date.now() - started)}`);
}

async function demoStream(pool, rows) {
  console.log('=== Потоковая обработка (Streaming) ===');
  await ensureBigData(pool, rows);

  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM big_data');
  console.log(`Строк в таблице: ${formatNumber(total)}`);

  // The stream is measured first: it leaves almost no garbage behind, so the
  // following full SELECT gets a clean baseline.
  console.log('--- SELECT через .stream() ---');
  const connection = await pool.getConnection();
  let streamBase = heap();
  let streamPeak = 0;
  let started = Date.now();
  let streamed = 0;
  let lastReport = 0;

  try {
    await new Promise((resolve, reject) => {
      // mysql2/promise wraps the core connection; .stream() exists only on the
      // core Query object, so the underlying connection is used here.
      const stream = connection.connection.query('SELECT * FROM big_data').stream();
      stream.on('data', () => {
        streamed += 1;
        if (streamed % 1000 === 0) {
          streamPeak = Math.max(streamPeak, heap() - streamBase);
        }
        if (streamed - lastReport >= 10000) {
          lastReport = streamed;
          const percent = Math.round((streamed / total) * 100);
          console.log(`[STREAM] обработано: ${formatNumber(streamed)} (${percent}%)`);
        }
      });
      stream.on('end', resolve);
      stream.on('error', reject);
    });
  } finally {
    connection.release();
  }

  const streamTime = Date.now() - started;
  const streamDelta = Math.max(0, streamPeak);
  console.log(`[OK] Обработано строк: ${formatNumber(streamed)} за ${formatDuration(streamTime)}`);
  console.log(`  Пиковый прирост heap: ${formatBytes(streamDelta)} (строка живёт до следующего data)`);

  console.log('--- SELECT целиком (все строки в память) ---');
  const fullBase = heap();
  started = Date.now();
  const [allRows] = await pool.query('SELECT * FROM big_data');
  const fullTime = Date.now() - started;
  const fullDelta = Math.max(0, heap() - fullBase);
  console.log(`[OK] Получено строк: ${formatNumber(allRows.length)} за ${formatDuration(fullTime)}`);
  console.log(`  Прирост heap: ${formatBytes(fullDelta)} (все строки удерживаются в массиве)`);
  console.log(`  Пример: id=${allRows[0].id}, n=${allRows[0].n}, payload=${allRows[0].payload.slice(0, 24)}…`);
  allRows.length = 0;

  console.log('--- Сравнение ---');
  console.log(`  .stream():      ${formatDuration(streamTime)}, heap +${formatBytes(streamDelta)}`);
  console.log(`  SELECT целиком: ${formatDuration(fullTime)}, heap +${formatBytes(fullDelta)}`);
  console.log('  Поток читает результат порциями, поэтому память не растёт вместе с таблицей.');
}

async function demoTransactions(pool) {
  console.log('=== Транзакции ===');
  await pool.query('DELETE FROM transaction_demo');

  const success = await pool.getConnection();
  try {
    await success.beginTransaction();
    console.log('[TX] BEGIN');
    await success.execute('INSERT INTO transaction_demo (code, amount) VALUES (?, ?)', ['T1', 100]);
    console.log('[TX] INSERT 1 выполнен');
    await success.execute('INSERT INTO transaction_demo (code, amount) VALUES (?, ?)', ['T2', 200]);
    console.log('[TX] INSERT 2 выполнен');
    await success.commit();
    console.log('[TX] COMMIT');
  } catch (error) {
    await success.rollback();
    console.log('[TX] ROLLBACK');
    printError('Транзакция', error);
  } finally {
    success.release();
  }

  const [[afterCommit]] = await pool.query('SELECT COUNT(*) AS total FROM transaction_demo');
  console.log(`[OK] После commit строк: ${afterCommit.total}`);

  const failing = await pool.getConnection();
  try {
    await failing.beginTransaction();
    console.log('[TX] BEGIN');
    await failing.execute('INSERT INTO transaction_demo (code, amount) VALUES (?, ?)', ['T3', 300]);
    console.log('[TX] INSERT 3 выполнен');
    await failing.execute('INSERT INTO transaction_demo (code, amount) VALUES (?, ?)', ['T1', 999]);
    console.log('[TX] INSERT 4 выполнен');
    await failing.commit();
  } catch (error) {
    printError('Транзакция прервана', error);
    await failing.rollback();
    console.log('[TX] ROLLBACK — изменения отменены');
  } finally {
    failing.release();
  }

  const [[afterRollback]] = await pool.query('SELECT COUNT(*) AS total FROM transaction_demo');
  console.log(`[OK] После rollback строк: ${afterRollback.total} (INSERT 3 отменён)`);
  const [codes] = await pool.query('SELECT code, amount FROM transaction_demo ORDER BY id');
  console.log(`[OK] Остались только подтверждённые записи: ${codes.map((row) => row.code).join(', ')}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const section = args.section === undefined ? 'all' : String(args.section);
  const rows = args.rows === undefined ? 100000 : Number(args.rows);

  if (!Number.isInteger(rows) || rows < 1) {
    console.error('Флаг --rows принимает целое число больше 0.');
    process.exit(1);
  }

  console.log(`=== Лабораторная работа №${config.lab}, задание 3 (группа ${config.group}) ===`);
  const pool = createPool({}, (error) => printError('Пул', error));

  try {
    await ensureLabSchema(pool);
    if (section === 'all' || section === 'errors') await demoErrors(pool);
    if (section === 'all' || section === 'stream') await demoStream(pool, rows);
    if (section === 'all' || section === 'transactions') await demoTransactions(pool);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  printError('Критическая ошибка', error);
  process.exitCode = 1;
});
