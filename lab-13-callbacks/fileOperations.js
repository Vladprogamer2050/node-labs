'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { validateFilename } = require('./lib/filename');

/**
 * Класс для работы с файлами с использованием колбэков.
 *
 * Это «классический» асинхронный стиль Node.js: последний аргумент каждого
 * метода — функция `callback(err, result)`, которая вызывается ровно один раз.
 */
class FileManager {
  /**
   * @param {string} baseDir - базовая директория для операций
   */
  constructor(baseDir = './data') {
    this.baseDir = baseDir;

    // Создаём директорию, если её нет (синхронно для простоты).
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
    }
  }

  /**
   * Полный путь к файлу внутри базовой директории.
   * @param {string} filename
   * @returns {string}
   */
  resolve(filename) {
    return path.join(this.baseDir, filename);
  }

  /**
   * Создание файла с содержимым (колбэк).
   * @param {string} filename - имя файла
   * @param {string|Buffer} content - содержимое
   * @param {(err: Error|null, filePath?: string|null) => void} callback
   */
  createFile(filename, content, callback) {
    const invalid = validateFilename(filename);
    if (invalid) {
      process.nextTick(() => callback(invalid, null));
      return;
    }

    const filePath = this.resolve(filename);
    fs.writeFile(filePath, content, 'utf8', (err) => {
      if (err) {
        callback(err, null);
        return;
      }
      callback(null, filePath);
    });
  }

  /**
   * Чтение файла (колбэк).
   * @param {string} filename - имя файла
   * @param {(err: Error|null, content?: string|null) => void} callback
   */
  readFile(filename, callback) {
    const invalid = validateFilename(filename);
    if (invalid) {
      process.nextTick(() => callback(invalid, null));
      return;
    }

    fs.readFile(this.resolve(filename), 'utf8', (err, data) => {
      if (err) {
        callback(err, null);
        return;
      }
      callback(null, data);
    });
  }

  /**
   * Получение информации о файле (колбэк).
   * @param {string} filename - имя файла
   * @param {(err: Error|null, stats?: object|null) => void} callback
   */
  getFileStats(filename, callback) {
    const invalid = validateFilename(filename);
    if (invalid) {
      process.nextTick(() => callback(invalid, null));
      return;
    }

    fs.stat(this.resolve(filename), (err, stats) => {
      if (err) {
        callback(err, null);
        return;
      }
      callback(null, {
        size: stats.size,
        created: stats.birthtime,
        modified: stats.mtime,
        isFile: stats.isFile(),
      });
    });
  }

  /**
   * Удаление файла (колбэк).
   * @param {string} filename - имя файла
   * @param {(err: Error|null) => void} callback
   */
  deleteFile(filename, callback) {
    const invalid = validateFilename(filename);
    if (invalid) {
      process.nextTick(() => callback(invalid));
      return;
    }

    fs.unlink(this.resolve(filename), (err) => {
      if (err) {
        callback(err);
        return;
      }
      callback(null);
    });
  }

  /**
   * Список файлов в директории (колбэк).
   *
   * Внутри используется `Promise.all`, потому что `fs.stat` для каждого файла
   * удобнее собрать параллельно. Это наглядно показывает, как колбэки и
   * промисы смешиваются в одном модуле.
   * @param {(err: Error|null, files?: string[]|null) => void} callback
   */
  listFiles(callback) {
    fs.readdir(this.baseDir, (err, files) => {
      if (err) {
        callback(err, null);
        return;
      }

      // Фильтруем только файлы (не директории).
      const checks = files.map(
        (file) =>
          new Promise((resolve) => {
            fs.stat(this.resolve(file), (statError, stats) => {
              resolve({ name: file, isFile: !statError && stats.isFile() });
            });
          }),
      );

      Promise.all(checks)
        .then((results) => {
          const onlyFiles = results.filter((entry) => entry.isFile).map((entry) => entry.name);
          callback(null, onlyFiles);
        })
        .catch((statError) => callback(statError, null));
    });
  }
}

module.exports = FileManager;
module.exports.validateFilename = validateFilename;
