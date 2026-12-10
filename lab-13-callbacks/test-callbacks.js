'use strict';

const config = require('./config');
const FileManager = require('./fileOperations');
const { parseArgs } = require('./lib/args');
const { formatBytes, timestamp } = require('./lib/format');

const args = parseArgs(process.argv.slice(2));
const fileManager = new FileManager(config.callbacksDir);

/**
 * Ошибки в стиле колбэков: они не выбрасываются, а передаются первым
 * аргументом callback. Проверяем и реальные ошибки fs, и валидацию имени.
 */
function demoErrors() {
  console.log('=== ЗАДАНИЕ 1: ОБРАБОТКА ОШИБОК В КОЛБЭКАХ ===');
  console.log(`Рабочая директория: ${config.callbacksDir}\n`);

  fileManager.readFile('missing.txt', (err, content) => {
    if (err) {
      console.log(`[FAIL] readFile("missing.txt") -> ${err.code}: ${err.message}`);
      console.log(`       содержимое не получено: ${content === null ? 'null' : 'есть'}`);
    }

    fileManager.deleteFile('missing.txt', (deleteError) => {
      if (deleteError) {
        console.log(`[FAIL] deleteFile("missing.txt") -> ${deleteError.code}: ${deleteError.message}`);
      }

      fileManager.createFile('', 'данные', (emptyError) => {
        if (emptyError) {
          console.log(`[FAIL] createFile("") -> ${emptyError.code}: ${emptyError.message}`);
        }

        fileManager.createFile('../escape.txt', 'данные', (traversalError) => {
          if (traversalError) {
            console.log(`[FAIL] createFile("../escape.txt") -> ${traversalError.code}: ${traversalError.message}`);
          }

          console.log('\n[OK] Все ошибки переданы через callback и обработаны');
          console.log('[WARN] При таком подходе обработка ошибок повторяется на каждом уровне');
        });
      });
    });
  });
}

function demoHappyPath() {
  console.log('=== ТЕСТИРОВАНИЕ КОЛБЭКОВ ===');
  console.log(`Группа: ${config.group}, студент: ${config.student.fullName}`);
  console.log(`Рабочая директория: ${config.callbacksDir}\n`);

  // 1. Создание файла
  console.log('1. Создание файла...');
  fileManager.createFile('test1.txt', 'Привет, мир!', (err, filePath) => {
    if (err) {
      console.error('[FAIL] Ошибка создания:', err.message);
      return;
    }
    console.log(`[OK] Файл создан: ${filePath}`);

    // 2. Чтение файла (вложенный колбэк)
    console.log('\n2. Чтение файла...');
    fileManager.readFile('test1.txt', (readError, content) => {
      if (readError) {
        console.error('[FAIL] Ошибка чтения:', readError.message);
        return;
      }
      console.log(`[OK] Содержимое: "${content}"`);

      // 3. Получение статистики (ещё глубже)
      console.log('\n3. Получение статистики...');
      fileManager.getFileStats('test1.txt', (statsError, stats) => {
        if (statsError) {
          console.error('[FAIL] Ошибка статистики:', statsError.message);
          return;
        }
        console.log('[OK] Статистика:');
        console.log(`     Размер: ${stats.size} байт (${formatBytes(stats.size)})`);
        console.log(`     Создан: ${timestamp(stats.created)}`);
        console.log(`     Изменён: ${timestamp(stats.modified)}`);
        console.log(`     Это файл: ${stats.isFile}`);

        // 4. Создание второго файла
        console.log('\n4. Создание второго файла...');
        fileManager.createFile('test2.txt', 'Второй файл для демонстрации', (createError, filePath2) => {
          if (createError) {
            console.error('[FAIL] Ошибка создания второго файла:', createError.message);
            return;
          }
          console.log(`[OK] Второй файл создан: ${filePath2}`);

          // 5. Список файлов
          console.log('\n5. Список файлов...');
          fileManager.listFiles((listError, files) => {
            if (listError) {
              console.error('[FAIL] Ошибка получения списка:', listError.message);
              return;
            }
            console.log(`[OK] Файлы в директории (${files.length}):`);
            files.forEach((file) => console.log(`     - ${file}`));

            // 6. Удаление файлов (самый глубокий уровень)
            console.log('\n6. Очистка...');
            fileManager.deleteFile('test1.txt', (deleteError) => {
              if (deleteError) {
                console.error('[FAIL] Ошибка удаления test1.txt:', deleteError.message);
                return;
              }
              console.log('[OK] test1.txt удалён');

              fileManager.deleteFile('test2.txt', (deleteError2) => {
                if (deleteError2) {
                  console.error('[FAIL] Ошибка удаления test2.txt:', deleteError2.message);
                  return;
                }
                console.log('[OK] test2.txt удалён');

                console.log('\n[OK] Все операции завершены!');
                console.log('[WARN] Обратите внимание на глубину вложенности колбэков: 6 уровней!');
                console.log('[HINT] Задание 2 покажет, как промисы убирают эту вложенность.');
              });
            });
          });
        });
      });
    });
  });
}

if (args.section === 'errors') {
  demoErrors();
} else {
  demoHappyPath();
}
