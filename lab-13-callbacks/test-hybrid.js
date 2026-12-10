'use strict';

const fs = require('node:fs');
const path = require('node:path');

const config = require('./config');
const FileManagerHybrid = require('./fileOperationsHybrid');
const { parseArgs } = require('./lib/args');

const args = parseArgs(process.argv.slice(2));
const manager = new FileManagerHybrid(config.hybridDir);

/**
 * Одна и та же операция через `await`.
 */
async function demoPromises() {
  console.log('--- Стиль 1: ПРОМИСЫ (await) ---');

  const filePath = await manager.createFile('promise.txt', 'Гибридный модуль: стиль промисов');
  console.log(`[PROMISE] createFile -> ${filePath}`);

  const content = await manager.readFile('promise.txt');
  console.log(`[PROMISE] readFile -> "${content}"`);

  const stats = await manager.getFileStats('promise.txt');
  console.log(`[PROMISE] getFileStats -> ${stats.size} байт, файл: ${stats.isFile}`);

  const files = await manager.listFiles();
  console.log(`[PROMISE] listFiles -> ${files.length}: ${files.join(', ')}`);

  const deleted = await manager.deleteFile('promise.txt');
  console.log(`[PROMISE] deleteFile -> ${deleted}`);

  const created = await manager.createMultipleFiles([
    { filename: 'parallel-1.txt', content: 'Первый' },
    { filename: 'parallel-2.txt', content: 'Второй' },
    { filename: 'parallel-3.txt', content: 'Третий' },
  ]);
  console.log(`[PROMISE] createMultipleFiles -> ${created.length} файла`);

  const contents = await manager.readMultipleFiles(['parallel-1.txt', 'parallel-2.txt', 'parallel-3.txt']);
  console.log(`[PROMISE] readMultipleFiles -> ${JSON.stringify(contents)}`);

  const removed = await manager.deleteMultipleFiles(Object.keys(contents));
  console.log(`[PROMISE] deleteMultipleFiles -> ${removed.length}`);
}

/**
 * Те же операции через колбэки. Результат передаётся в `callback`, а метод
 * возвращает `undefined`. Промис нужен только демо-скрипту, чтобы дождаться
 * конца асинхронной цепочки перед следующим разделом.
 * @returns {Promise<void>}
 */
function demoCallbacks() {
  console.log('--- Стиль 2: КОЛБЭКИ (callback) ---');

  return new Promise((resolve) => {
    let returned = false;

    manager.createFile('callback.txt', 'Гибридный модуль: стиль колбэков', (createError, filePath) => {
      if (createError) {
        console.log(`[CALLBACK] createFile -> ${createError.code}: ${createError.message}`);
        resolve();
        return;
      }
      console.log(`[CALLBACK] createFile -> ${filePath}`);
      console.log(`[CALLBACK] управление вернулось раньше колбэка: ${returned}`);

      manager.readFile('callback.txt', (readError, content) => {
        if (readError) {
          console.log(`[CALLBACK] readFile -> ${readError.code}: ${readError.message}`);
          resolve();
          return;
        }
        console.log(`[CALLBACK] readFile -> "${content}"`);

        manager.getFileStats('callback.txt', (statsError, stats) => {
          if (statsError) {
            console.log(`[CALLBACK] getFileStats -> ${statsError.code}: ${statsError.message}`);
            resolve();
            return;
          }
          console.log(`[CALLBACK] getFileStats -> ${stats.size} байт, файл: ${stats.isFile}`);

          manager.listFiles((listError, files) => {
            if (listError) {
              console.log(`[CALLBACK] listFiles -> ${listError.code}: ${listError.message}`);
              resolve();
              return;
            }
            console.log(`[CALLBACK] listFiles -> ${files.length}: ${files.join(', ')}`);

            manager.deleteFile('callback.txt', (deleteError, deleted) => {
              if (deleteError) {
                console.log(`[CALLBACK] deleteFile -> ${deleteError.code}: ${deleteError.message}`);
                resolve();
                return;
              }
              console.log(`[CALLBACK] deleteFile -> ${deleted}`);
              console.log('[OK] Колбэк вызван асинхронно, эффекта zalgo нет');
              resolve();
            });
          });
        });
      });
    });

    returned = true;
  });
}

/**
 * Обработка ошибок: коды fs, валидация имени, директория вместо файла,
 * ошибка в колбэк-режиме. Все ошибки одного типа — FileOperationError.
 */
async function demoErrors() {
  console.log('--- Обработка ошибок ---');

  const nested = path.join(config.hybridDir, 'nested');
  fs.mkdirSync(nested, { recursive: true });

  const scenarios = [
    ['readFile("missing.txt")', () => manager.readFile('missing.txt')],
    ['createFile("../escape.txt")', () => manager.createFile('../escape.txt', 'данные')],
    ['createFile("")', () => manager.createFile('', 'данные')],
    ['readFile("nested")', () => manager.readFile('nested')],
  ];

  for (const [label, run] of scenarios) {
    try {
      await run();
      console.log(`[FAIL] ${label} -> ошибки не было`);
    } catch (error) {
      console.log(`[ERROR] ${label} -> ${error.name}/${error.code}: ${error.message}`);
      console.log(`        operation=${error.operation}, filename=${JSON.stringify(error.filename)}`);
    }
  }

  await new Promise((resolve) => {
    manager.deleteFile('missing.txt', (error) => {
      console.log(`[CALLBACK] deleteFile("missing.txt") -> ${error.code}: ${error.message}`);
      resolve();
    });
  });

  fs.rmSync(nested, { recursive: true, force: true });
  console.log('[OK] Все ошибки содержат code, operation и filename');
}

async function main() {
  console.log('=== ЗАДАНИЕ 3: ГИБРИДНЫЙ МОДУЛЬ ===');
  console.log(`Группа: ${config.group}, студент: ${config.student.fullName}`);
  console.log(`Рабочая директория: ${config.hybridDir}\n`);

  const section = args.section;

  if (!section || section === 'promise') {
    await demoPromises();
    console.log('');
  }

  if (!section || section === 'callback') {
    await demoCallbacks();
    console.log('');
  }

  if (!section || section === 'errors') {
    await demoErrors();
    console.log('');
  }

  if (!section) {
    console.log('[OK] Один класс — два стиля вызова, единая обработка ошибок');
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.stack || error.message}`);
  process.exitCode = 1;
});
