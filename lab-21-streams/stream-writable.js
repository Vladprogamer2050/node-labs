#!/usr/bin/env node
'use strict';

const { Writable } = require('node:stream');
const { once } = require('node:events');

const config = require('./config');

/**
 * Task 2: a Writable with a deliberately tiny buffer. Each chunk is handled
 * asynchronously, so write() can really return false and the demo has to wait
 * for the "drain" event.
 */
class SlowWritable extends Writable {
  constructor(highWaterMark) {
    super({ highWaterMark, decodeStrings: false });
    this.written = 0;
  }

  _write(chunk, encoding, callback) {
    console.log(`[WRITE] ${chunk}`);
    setTimeout(() => {
      this.written += 1;
      callback();
    }, 80);
  }
}

const CHUNKS = [
  `Группа: ${config.group}`,
  `Студент: ${config.student.fullName}`,
  `Лабораторная работа: №${config.lab}`,
  'Тема: Потоки в Node.js',
];

async function main() {
  console.log('=== Демонстрация Writable- потока ===');
  console.log(`highWaterMark: ${config.highWaterMark} Б`);

  const writable = new SlowWritable(config.highWaterMark);

  writable.on('drain', () => {
    console.log('[DRAIN] Буфер освобождён, продолжаем запись');
  });

  writable.on('finish', () => {
    console.log('[FINISH] Все данные записаны');
    console.log(`Всего записано: ${writable.written} чанка`);
  });

  writable.on('error', (error) => {
    console.error(`[ERROR] ${error.message}`);
    process.exitCode = 1;
  });

  for (const chunk of CHUNKS) {
    const accepted = writable.write(chunk);
    console.log(`write() вернул: ${accepted}${accepted ? '' : ' ← буфер переполнен!'}`);
    console.log(`  буфер: ${writable.writableLength} Б из ${writable.writableHighWaterMark} Б`);

    if (!accepted) {
      await once(writable, 'drain');
    }
  }

  writable.end();
  await once(writable, 'finish');
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exitCode = 1;
});
