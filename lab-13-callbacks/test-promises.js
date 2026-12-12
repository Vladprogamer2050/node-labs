'use strict';

const config = require('./config');
const FileManagerPromises = require('./fileOperationsPromises');
const { parseArgs } = require('./lib/args');
const { formatBytes, formatDuration, timestamp } = require('./lib/format');

const args = parseArgs(process.argv.slice(2));
const fileManager = new FileManagerPromises(config.promisesDir);

/**
 * Ошибки в промис-версии: любая ошибка отклоняет промис, поэтому достаточно
 * одного `try/catch` на всю последовательность операций.
 */
async function demoErrors() {
  console.log('=== ЗАДАНИЕ 2: ОБРАБОТКА ОШИБОК В ПРОМИСАХ ===');
  console.log(`Рабочая директория: ${config.promisesDir}\n`);

  try {
    await fileManager.readFile('missing.txt');
    console.log('[FAIL] Ожидалась ошибка ENOENT');
  } catch (error) {
    console.log(`[FAIL] readFile("missing.txt") -> ${error.code}: ${error.message}`);
    console.log('       поймано одним try/catch, без вложенных проверок');
  }

  try {
    await fileManager.createFile('', 'данные');
    console.log('[FAIL] Ожидалась ошибка EINVAL');
  } catch (error) {
    console.log(`[FAIL] createFile("") -> ${error.code}: ${error.message}`);
  }

  try {
    await fileManager.deleteFile('missing.txt');
    console.log('[FAIL] Ожидалась ошибка ENOENT');
  } catch (error) {
    console.log(`[FAIL] deleteFile("missing.txt") -> ${error.code}: ${error.message}`);
  }

  console.log('\n[OK] Все ошибки обработаны в одном месте');
}

async function testFileOperations() {
  const startedAt = process.hrtime.bigint();

  console.log('=== ТЕСТИРОВАНИЕ ПРОМИСОВ ===');
  console.log(`Группа: ${config.group}, студент: ${config.student.fullName}`);
  console.log(`Рабочая директория: ${config.promisesDir}\n`);

  try {
    // 1. Создание файла
    console.log('1. Создание файла...');
    const filePath = await fileManager.createFile('test1.txt', 'Привет из промисов!');
    console.log(`[OK] Файл создан: ${filePath}`);

    // 2. Чтение файла
    console.log('\n2. Чтение файла...');
    const content = await fileManager.readFile('test1.txt');
    console.log(`[OK] Содержимое: "${content}"`);

    // 3. Получение статистики
    console.log('\n3. Получение статистики...');
    const stats = await fileManager.getFileStats('test1.txt');
    console.log('[OK] Статистика:');
    console.log(`     Размер: ${stats.size} байт (${formatBytes(stats.size)})`);
    console.log(`     Создан: ${timestamp(stats.created)}`);
    console.log(`     Изменён: ${timestamp(stats.modified)}`);

    // 4. Создание нескольких файлов параллельно
    console.log('\n4. Создание нескольких файлов параллельно...');
    const files = [
      { filename: 'test2.txt', content: 'Второй файл' },
      { filename: 'test3.txt', content: 'Третий файл' },
      { filename: 'test4.txt', content: 'Четвёртый файл' },
    ];
    const paths = await fileManager.createMultipleFiles(files);
    console.log(`[OK] Создано файлов: ${paths.length}`);
    paths.forEach((item) => console.log(`     - ${item}`));

    // 5. Список всех файлов
    console.log('\n5. Список файлов...');
    const fileList = await fileManager.listFiles();
    console.log(`[OK] Найдено файлов: ${fileList.length}`);
    fileList.forEach((file) => console.log(`     - ${file}`));

    // 6. Чтение нескольких файлов параллельно
    console.log('\n6. Чтение нескольких файлов параллельно...');
    const contents = await fileManager.readMultipleFiles(fileList);
    console.log('[OK] Содержимое файлов:');
    Object.entries(contents).forEach(([filename, text]) => {
      console.log(`     - ${filename}: "${text}"`);
    });

    // 7. Очистка (удаление всех файлов)
    console.log('\n7. Очистка...');
    await fileManager.deleteMultipleFiles(fileList);
    fileList.forEach((file) => console.log(`[OK] ${file} удалён`));

    const elapsed = Number(process.hrtime.bigint() - startedAt) / 1e6;
    console.log(`\n[OK] Все операции завершены за ${formatDuration(elapsed)}!`);
    console.log('[OK] Код стал чище: 0 уровней вложенности и один try/catch');
  } catch (error) {
    console.error(`\n[FAIL] Ошибка: ${error.message}`);
    console.error('Stack:', error.stack);
    process.exitCode = 1;
  }
}

if (args.section === 'errors') {
  demoErrors();
} else {
  testFileOperations();
}
