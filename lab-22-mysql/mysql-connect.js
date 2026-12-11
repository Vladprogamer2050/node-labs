#!/usr/bin/env node
'use strict';

const config = require('./config');
const { createConnection, createPool, describeServer } = require('./db');
const { parseArgs } = require('./lib/args');
const { printError } = require('./lib/errors');
const { formatDuration } = require('./lib/format');

function showConfig() {
  console.log('=== Параметры подключения (.env) ===');
  console.log(`  host:     ${config.db.host}`);
  console.log(`  port:     ${config.db.port}`);
  console.log(`  user:     ${config.db.user}`);
  console.log(`  password: ${config.db.password ? '***' : '(пусто)'}`);
  console.log(`  database: ${config.db.database}`);
  console.log(`  pool:     ${config.db.connectionLimit} соединений`);
}

async function demoConnection() {
  console.log('=== Одиночное соединение (createConnection) ===');
  const started = Date.now();
  const connection = await createConnection();

  try {
    const info = await describeServer(connection);
    console.log('[OK] Подключение установлено');
    console.log(`  MySQL:      ${info.version}`);
    console.log(`  База:       ${info.db}`);
    console.log(`  Пользователь: ${info.user}`);
    console.log(`  Поток:      ${info.connectionId}`);
    console.log(`  Время:      ${formatDuration(Date.now() - started)}`);
  } finally {
    await connection.end();
    console.log('[OK] Соединение закрыто');
  }
}

async function demoPool() {
  console.log('=== Пул соединений (createPool) ===');
  const pool = createPool({}, (error) => {
    console.log(`[POOL ERROR] ${error.code}: ${error.message}`);
  });

  try {
    const info = await describeServer(pool);
    console.log(`[OK] Пул создан (лимит: ${config.db.connectionLimit})`);
    console.log(`  MySQL: ${info.version}, база: ${info.db}`);

    const started = Date.now();
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) => pool.query(
        'SELECT CONNECTION_ID() AS id, ? AS task',
        [index + 1],
      )),
    );
    const ids = results.map(([rows]) => rows[0].id);
    const unique = [...new Set(ids)];

    console.log(`  Выполнено запросов: ${results.length}`);
    console.log(`  Уникальных соединений: ${unique.length} (${unique.join(', ')})`);
    console.log(`  Время: ${formatDuration(Date.now() - started)}`);
    console.log(`[OK] Пул переиспользует соединения, лишние запросы ждут в очереди`);
  } finally {
    await pool.end();
    console.log('[OK] Пул закрыт');
  }
}

async function demoErrors() {
  console.log('=== Обработка ошибок подключения ===');

  try {
    await createConnection({ port: 9999 });
    console.log('[FAIL] Ожидалась ошибка подключения');
  } catch (error) {
    printError('Неверный порт 9999', error);
  }

  try {
    await createConnection({ password: 'definitely-wrong-password' });
    console.log('[FAIL] Ожидалась ошибка доступа');
  } catch (error) {
    printError(`Неверный пароль для ${config.db.user}`, error);
  }

  console.log('[OK] Ошибки обработаны, процесс продолжает работу');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const section = args.section === undefined ? 'all' : String(args.section);

  console.log(`=== Лабораторная работа №${config.lab} (группа ${config.group}) ===`);
  console.log(`Студент: ${config.student.fullName}`);
  showConfig();

  if (section === 'all' || section === 'connect') await demoConnection();
  if (section === 'all' || section === 'pool') await demoPool();
  if (section === 'all' || section === 'errors') await demoErrors();
}

main().catch((error) => {
  printError('Критическая ошибка', error);
  process.exitCode = 1;
});
