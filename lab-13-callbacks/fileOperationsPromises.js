'use strict';

const fs = require('node:fs');
const path = require('node:path');
const util = require('node:util');

const { validateFilename } = require('./lib/filename');

// Преобразуем методы fs в промисы. Имена с суффиксом Fs не конфликтуют с
// методами класса — в исходном примере из методички метод `readFile`
// затенял промис-версию `fs.readFile` и вызывал бесконечную рекурсию.
const writeFile = util.promisify(fs.writeFile);
const readFile = util.promisify(fs.readFile);
const unlink = util.promisify(fs.unlink);
const readdir = util.promisify(fs.readdir);
const stat = util.promisify(fs.stat);

/**
 * Класс для работы с файлами на промисах.
 *
 * Каждый метод возвращает `Promise`, поэтому ошибки ловятся обычным
 * `try/catch` внутри `async`-функции, а не проверяются на каждом уровне.
 */
class FileManagerPromises {
  /**
   * @param {string} baseDir - базовая директория для операций
   */
  constructor(baseDir = './data-promises') {
    this.baseDir = baseDir;
    this.initDir();
  }

  /**
   * Инициализация директории (синхронно для простоты).
   */
  initDir() {
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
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
   * Проверяет имя файла и выбрасывает EINVAL.
   * @param {string} filename
   */
  assertName(filename) {
    const invalid = validateFilename(filename);
    if (invalid) throw invalid;
  }

  /**
   * Создание файла (промис).
   * @param {string} filename - имя файла
   * @param {string|Buffer} content - содержимое
   * @returns {Promise<string>} - путь к созданному файлу
   */
  async createFile(filename, content) {
    this.assertName(filename);
    const filePath = this.resolve(filename);
    await writeFile(filePath, content, 'utf8');
    return filePath;
  }

  /**
   * Чтение файла (промис).
   * @param {string} filename - имя файла
   * @returns {Promise<string>} - содержимое файла
   */
  async readFile(filename) {
    this.assertName(filename);
    return readFile(this.resolve(filename), 'utf8');
  }

  /**
   * Получение информации о файле (промис).
   * @param {string} filename - имя файла
   * @returns {Promise<{size: number, created: Date, modified: Date, isFile: boolean}>}
   */
  async getFileStats(filename) {
    this.assertName(filename);
    const stats = await stat(this.resolve(filename));
    return {
      size: stats.size,
      created: stats.birthtime,
      modified: stats.mtime,
      isFile: stats.isFile(),
    };
  }

  /**
   * Удаление файла (промис).
   * @param {string} filename - имя файла
   * @returns {Promise<void>}
   */
  async deleteFile(filename) {
    this.assertName(filename);
    await unlink(this.resolve(filename));
  }

  /**
   * Список файлов (промис).
   * @returns {Promise<string[]>} - массив имён файлов
   */
  async listFiles() {
    const files = await readdir(this.baseDir);
    const fileStats = await Promise.all(
      files.map(async (file) => {
        const stats = await stat(this.resolve(file));
        return { name: file, isFile: stats.isFile() };
      }),
    );

    return fileStats.filter((entry) => entry.isFile).map((entry) => entry.name);
  }

  /**
   * Создание нескольких файлов параллельно.
   * @param {Array<{filename: string, content: string}>} files
   * @returns {Promise<string[]>} - массив путей
   */
  async createMultipleFiles(files) {
    const promises = files.map(({ filename, content }) => this.createFile(filename, content));
    return Promise.all(promises);
  }

  /**
   * Чтение нескольких файлов параллельно.
   * @param {string[]} filenames
   * @returns {Promise<Object>} - объект { filename: content }
   */
  async readMultipleFiles(filenames) {
    const promises = filenames.map(async (filename) => {
      const content = await this.readFile(filename);
      return { [filename]: content };
    });

    const results = await Promise.all(promises);
    return Object.assign({}, ...results);
  }

  /**
   * Удаление нескольких файлов параллельно.
   * @param {string[]} filenames
   * @returns {Promise<void>}
   */
  async deleteMultipleFiles(filenames) {
    await Promise.all(filenames.map((filename) => this.deleteFile(filename)));
  }
}

module.exports = FileManagerPromises;
