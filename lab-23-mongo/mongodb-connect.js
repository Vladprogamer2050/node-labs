#!/usr/bin/env node
'use strict';

const { setTimeout: delay } = require('node:timers/promises');

const config = require('./config');
const { createClient, describeServer } = require('./db');
const { formatDuration } = require('./lib/format');

/**
 * Masks the password in a MongoDB URI for safe console output.
 * @param {string} uri
 * @returns {string}
 */
function maskUri(uri) {
  return uri.replace(/\/\/([^:/@]+):([^@]+)@/, '//$1:***@');
}

async function main() {
  console.log(`=== Лабораторная работа №23 (группа ${config.group}) ===`);
  console.log(`Студент: ${config.student.fullName}\n`);

  console.log('=== Параметры подключения (.env) ===');
  console.log(`URI:      ${maskUri(config.mongo.uri)}`);
  console.log(`База:     ${config.mongo.db}`);
  console.log('MongoClient ленив: соединение открывает только connect()\n');

  console.log('=== Одиночное подключение (MongoClient) ===');
  const client = createClient(config.mongo.uri, {
    heartbeatFrequencyMS: 1000,
    serverSelectionTimeoutMS: 3000,
  });

  const heartbeats = { ok: 0, failed: 0 };
  client.on('serverHeartbeatSucceeded', (event) => {
    heartbeats.ok += 1;
    console.log(`[HEARTBEAT] Успешно: ${new Date().toISOString()} (${formatDuration(event.duration)}). Всего: ${heartbeats.ok}`);
  });
  client.on('serverHeartbeatFailed', (event) => {
    heartbeats.failed += 1;
    console.log(`[HEARTBEAT] Ошибка: ${event.failure && event.failure.message}`);
  });

  const started = process.hrtime.bigint();
  await client.connect();
  const connectMs = Number(process.hrtime.bigint() - started) / 1e6;
  console.log(`[OK] Подключение установлено за ${formatDuration(connectMs)}`);

  const db = client.db(config.mongo.db);
  const ping = await db.command({ ping: 1 });
  console.log(
    `[OK] ping: ok=${ping.ok}, operationTime получено: ${Boolean(ping.operationTime)}, ` +
      `clusterTime получено: ${Boolean(ping.$clusterTime)}`,
  );

  console.log('\n=== Информация о сервере ===');
  const server = await describeServer(client);
  console.log(`Версия MongoDB: ${server.version}`);
  console.log(`Реплика-сет:    ${server.setName || 'нет (standalone)'}`);
  console.log(`Primary:        ${server.primary || 'нет'}`);

  const { databases } = await client.db('admin').command({ listDatabases: 1, nameOnly: true });
  console.log(`Список БД (${databases.length}): ${databases.map((item) => item.name).join(', ')}`);

  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  console.log(
    `Коллекции в ${config.mongo.db}: ` +
      (collections.length ? collections.map((item) => item.name).join(', ') : '(пусто — БД создаётся лениво)'),
  );

  console.log('\n=== Heartbeat ===');
  await delay(2500);
  console.log(`[OK] Heartbeat-событий: ${heartbeats.ok}, ошибок: ${heartbeats.failed}`);
  console.log('[OK] Автоматическое переподключение выполняет драйвер');

  await client.close();
  console.log('[OK] Соединение закрыто\n');

  console.log('=== Обработка ошибки подключения ===');
  const badClient = createClient('mongodb://127.0.0.1:1/?directConnection=true', {
    serverSelectionTimeoutMS: 1500,
    connectTimeoutMS: 1500,
  });
  try {
    await badClient.connect();
    console.log('[FAIL] Ожидалась ошибка подключения');
  } catch (error) {
    console.log(`[OK] Ошибка перехвачена: ${error.name}: ${error.message.split('\n')[0]}`);
    console.log('[OK] Неверный URI не роняет процесс — ошибка обрабатывается приложением');
  } finally {
    await badClient.close().catch(() => {});
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exitCode = 1;
});
