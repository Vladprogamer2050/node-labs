'use strict';

const fs = require('node:fs');
const path = require('node:path');
const fsp = require('node:fs/promises');

const { validateFilename } = require('./lib/filename');

/**
 * Ошибка файловой операции с машиночитаемым кодом и контекстом.
 */
class FileOperationError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string, operation?: string, filename?: string|null, cause?: Error }} [options]
   */
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'FileOperationError';
    this.code = options.code || 'EUNKNOWN';
    this.operation = options.operation || 'unknown';
    this.filename = options.filename === undefined ? null : options.filename;
  }
}

const MESSAGES = {
  ENOENT: (filename) => `Файл не найден: ${filename}`,
  EACCES: (filename) => `Нет доступа к файлу: ${filename}`,
  EPERM: (filename) => `Операция запрещена: ${filename}`,
  EISDIR: (filename) => `Ожидался файл, а получена директория: ${filename}`,
  ENOTDIR: (filename) => `Ожидалась директория: ${filename}`,
  EEXIST: (filename) => `Файл уже существует: ${filename}`,
  EINVAL: (filename) => `Некорректные аргументы для "${filename}"`,
};

/**
 * Приводит любую ошибку fs к FileOperationError.
 * @param {unknown} error
 * @param {string} operation
 * @param {string|null} filename
 * @returns {FileOperationError}
 */
function toFileOperationError(error, operation, filename) {
  if (error instanceof FileOperationError) return error;

  const code = typeof error === 'object' && error && error.code ? String(error.code) : 'EUNKNOWN';
  const factory = MESSAGES[code];
  const message =
    code === 'EINVAL' && error instanceof Error
      ? error.message
      : factory
        ? factory(filename ?? '—')
        : `${operation}: ${error instanceof Error ? error.message : String(error)}`;

  return new FileOperationError(message, {
    code,
    operation,
    filename,
    cause: error instanceof Error ? error : undefined,
  });
}

/**
 * Гибридный менеджер файлов: каждый метод поддерживает оба стиля вызова.
 *
 * - `await manager.readFile('a.txt')` — промис;
 * - `manager.readFile('a.txt', (err, data) => {})` — колбэк.
 *
 * Колбэк всегда вызывается асинхронно (после возврата из метода), поэтому
 * нет «zalgo» — непредсказуемого чередования синхронных и асинхронных вызовов.
 */
class FileManagerHybrid {
  /**
   * @param {string} baseDir - базовая директория для операций
   */
  constructor(baseDir = './data-hybrid') {
    this.baseDir = baseDir;
    fs.mkdirSync(this.baseDir, { recursive: true });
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
   * Единая точка входа: выполняет задачу и либо возвращает промис, либо
   * передаёт результат в колбэк.
   * @template T
   * @param {string} operation
   * @param {string|null} filename
   * @param {() => Promise<T>} task
   * @param {(err: Error|null, result?: T) => void} [callback]
   * @returns {Promise<T>|undefined}
   */
  _execute(operation, filename, task, callback) {
    const promise = (async () => {
      if (filename !== null) {
        const invalid = validateFilename(filename);
        if (invalid) throw toFileOperationError(invalid, operation, filename);
      }

      try {
        return await task();
      } catch (error) {
        throw toFileOperationError(error, operation, filename);
      }
    })();

    if (typeof callback === 'function') {
      promise.then(
        (result) => queueMicrotask(() => callback(null, result)),
        (error) => queueMicrotask(() => callback(error, undefined)),
      );
      return undefined;
    }

    return promise;
  }

  /**
   * Создание файла.
   * @param {string} filename
   * @param {string|Buffer} content
   * @param {(err: Error|null, filePath?: string) => void} [callback]
   * @returns {Promise<string>|undefined}
   */
  createFile(filename, content, callback) {
    return this._execute(
      'createFile',
      filename,
      async () => {
        const filePath = this.resolve(filename);
        await fsp.writeFile(filePath, content, 'utf8');
        return filePath;
      },
      callback,
    );
  }

  /**
   * Чтение файла.
   * @param {string} filename
   * @param {(err: Error|null, content?: string) => void} [callback]
   * @returns {Promise<string>|undefined}
   */
  readFile(filename, callback) {
    return this._execute(
      'readFile',
      filename,
      () => fsp.readFile(this.resolve(filename), 'utf8'),
      callback,
    );
  }

  /**
   * Статистика файла.
   * @param {string} filename
   * @param {(err: Error|null, stats?: object) => void} [callback]
   * @returns {Promise<object>|undefined}
   */
  getFileStats(filename, callback) {
    return this._execute(
      'getFileStats',
      filename,
      async () => {
        const stats = await fsp.stat(this.resolve(filename));
        return {
          size: stats.size,
          created: stats.birthtime,
          modified: stats.mtime,
          isFile: stats.isFile(),
        };
      },
      callback,
    );
  }

  /**
   * Удаление файла.
   * @param {string} filename
   * @param {(err: Error|null, deleted?: boolean) => void} [callback]
   * @returns {Promise<boolean>|undefined}
   */
  deleteFile(filename, callback) {
    return this._execute(
      'deleteFile',
      filename,
      async () => {
        await fsp.unlink(this.resolve(filename));
        return true;
      },
      callback,
    );
  }

  /**
   * Список файлов (без директорий).
   * @param {(err: Error|null, files?: string[]) => void} [callback]
   * @returns {Promise<string[]>|undefined}
   */
  listFiles(callback) {
    return this._execute(
      'listFiles',
      null,
      async () => {
        const entries = await fsp.readdir(this.baseDir);
        const checked = await Promise.all(
          entries.map(async (name) => {
            const stats = await fsp.stat(this.resolve(name));
            return { name, isFile: stats.isFile() };
          }),
        );
        return checked.filter((entry) => entry.isFile).map((entry) => entry.name);
      },
      callback,
    );
  }

  /**
   * Создание нескольких файлов параллельно.
   * @param {Array<{filename: string, content: string}>} files
   * @param {(err: Error|null, paths?: string[]) => void} [callback]
   * @returns {Promise<string[]>|undefined}
   */
  createMultipleFiles(files, callback) {
    return this._execute(
      'createMultipleFiles',
      null,
      async () => {
        if (!Array.isArray(files)) {
          throw new FileOperationError('Ожидался массив файлов', {
            code: 'EINVAL',
            operation: 'createMultipleFiles',
          });
        }

        return Promise.all(
          files.map(({ filename, content }) =>
            this._execute('createFile', filename, async () => {
              const filePath = this.resolve(filename);
              await fsp.writeFile(filePath, content, 'utf8');
              return filePath;
            }),
          ),
        );
      },
      callback,
    );
  }

  /**
   * Чтение нескольких файлов параллельно.
   * @param {string[]} filenames
   * @param {(err: Error|null, contents?: Object) => void} [callback]
   * @returns {Promise<Object>|undefined}
   */
  readMultipleFiles(filenames, callback) {
    return this._execute(
      'readMultipleFiles',
      null,
      async () => {
        if (!Array.isArray(filenames)) {
          throw new FileOperationError('Ожидался массив имён файлов', {
            code: 'EINVAL',
            operation: 'readMultipleFiles',
          });
        }

        const pairs = await Promise.all(
          filenames.map(async (filename) => {
            const content = await this.readFile(filename);
            return [filename, content];
          }),
        );

        return Object.fromEntries(pairs);
      },
      callback,
    );
  }

  /**
   * Удаление нескольких файлов параллельно.
   * @param {string[]} filenames
   * @param {(err: Error|null, deleted?: string[]) => void} [callback]
   * @returns {Promise<string[]>|undefined}
   */
  deleteMultipleFiles(filenames, callback) {
    return this._execute(
      'deleteMultipleFiles',
      null,
      async () => {
        if (!Array.isArray(filenames)) {
          throw new FileOperationError('Ожидался массив имён файлов', {
            code: 'EINVAL',
            operation: 'deleteMultipleFiles',
          });
        }

        await Promise.all(filenames.map((filename) => this.deleteFile(filename)));
        return filenames;
      },
      callback,
    );
  }
}

module.exports = FileManagerHybrid;
module.exports.FileOperationError = FileOperationError;
module.exports.toFileOperationError = toFileOperationError;
