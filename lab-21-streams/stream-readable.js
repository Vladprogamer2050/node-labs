#!/usr/bin/env node
'use strict';

const config = require('./config');
const { parseArgs } = require('./lib/args');
const { InfoReadable } = require('./lib/transforms');

const CHUNKS = [
  `Группа: ${config.group}`,
  `Студент: ${config.student.fullName}`,
  `Лабораторная работа: №${config.lab}`,
  'Тема: Потоки в Node.js',
];

function main() {
  const args = parseArgs(process.argv.slice(2));
  const fail = Boolean(args.fail);

  console.log('=== Демонстрация Readable- потока ===');

  const stream = new InfoReadable(CHUNKS, fail ? { failAfter: 2 } : {});
  let chunks = 0;
  let bytes = 0;

  stream.on('data', (chunk) => {
    chunks += 1;
    bytes += Buffer.byteLength(String(chunk), 'utf8');
    console.log(`[CHUNK ${chunks}] ${chunk}`);
  });

  stream.on('error', (error) => {
    console.error(`[ERROR] ${error.message}`);
    console.error(`Получено до ошибки: ${chunks} чанков, ${bytes} байт`);
    process.exitCode = 1;
  });

  stream.on('end', () => {
    console.log('[END] Поток завершён');
    console.log(`Всего получено чанков: ${chunks}`);
    console.log(`Общий размер данных: ${bytes} байт`);
  });
}

main();
