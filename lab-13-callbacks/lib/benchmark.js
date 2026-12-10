'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const FileManager = require('../fileOperations');
const FileManagerPromises = require('../fileOperationsPromises');

/**
 * Removes and recreates a directory, so every round starts from a clean state.
 * @param {string} dir
 * @returns {Promise<void>}
 */
async function resetDir(dir) {
  await fsp.rm(dir, { recursive: true, force: true });
  await fsp.mkdir(dir, { recursive: true });
}

/**
 * Runs callback-style operations in parallel and waits until all finish.
 * @param {Array<(cb: (err: Error|null, value?: any) => void) => void>} jobs
 * @returns {Promise<any[]>}
 */
function runCallbacks(jobs) {
  return new Promise((resolve, reject) => {
    const results = new Array(jobs.length);
    let pending = jobs.length;
    let failed = false;

    if (pending === 0) {
      resolve(results);
      return;
    }

    jobs.forEach((job, index) => {
      job((error, value) => {
        if (failed) return;
        if (error) {
          failed = true;
          reject(error);
          return;
        }
        results[index] = value;
        pending -= 1;
        if (pending === 0) resolve(results);
      });
    });
  });
}

/**
 * Synchronous phase: write, read, stat and delete every file sequentially.
 * @param {{ dir: string, names: string[], content: Buffer }} context
 * @returns {{ ms: number, bytes: number }}
 */
function runSync(context) {
  const { dir, names, content } = context;
  let bytes = 0;
  const startedAt = process.hrtime.bigint();

  for (const name of names) fs.writeFileSync(path.join(dir, name), content);
  for (const name of names) bytes += fs.readFileSync(path.join(dir, name)).length;
  for (const name of names) fs.statSync(path.join(dir, name));
  for (const name of names) fs.unlinkSync(path.join(dir, name));

  return { ms: Number(process.hrtime.bigint() - startedAt) / 1e6, bytes };
}

/**
 * Callback phase: the same operations through FileManager (task 1), all in
 * parallel. Completion is tracked manually, exactly as in callback-style code.
 * @param {{ dir: string, names: string[], content: Buffer }} context
 * @returns {Promise<{ ms: number, bytes: number }>}
 */
async function runCallbacksPhase(context) {
  const { dir, names, content } = context;
  const manager = new FileManager(dir);
  const startedAt = process.hrtime.bigint();

  await runCallbacks(names.map((name) => (callback) => manager.createFile(name, content, callback)));
  const contents = await runCallbacks(names.map((name) => (callback) => manager.readFile(name, callback)));
  const stats = await runCallbacks(names.map((name) => (callback) => manager.getFileStats(name, callback)));
  await runCallbacks(names.map((name) => (callback) => manager.deleteFile(name, callback)));

  return {
    ms: Number(process.hrtime.bigint() - startedAt) / 1e6,
    bytes: contents.reduce((sum, item) => sum + item.length, 0),
    stats: stats.length,
  };
}

/**
 * Promise phase: the same operations through FileManagerPromises (task 2).
 * @param {{ dir: string, names: string[], content: Buffer }} context
 * @returns {Promise<{ ms: number, bytes: number }>}
 */
async function runPromisesPhase(context) {
  const { dir, names, content } = context;
  const manager = new FileManagerPromises(dir);
  const startedAt = process.hrtime.bigint();

  await Promise.all(names.map((name) => manager.createFile(name, content)));
  const contents = await Promise.all(names.map((name) => manager.readFile(name)));
  await Promise.all(names.map((name) => manager.getFileStats(name)));
  await Promise.all(names.map((name) => manager.deleteFile(name)));

  return {
    ms: Number(process.hrtime.bigint() - startedAt) / 1e6,
    bytes: contents.reduce((sum, item) => sum + item.length, 0),
  };
}

/**
 * Returns the median of a numeric array.
 * @param {number[]} values
 * @returns {number}
 */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

const STYLES = ['sync', 'callbacks', 'promises'];

/**
 * Compares synchronous, callback and promise file operations.
 *
 * Each round writes `files` files of `fileSize` bytes, reads them, requests
 * stats and deletes them. The sync phase runs sequentially, while callback and
 * promise phases run in parallel — that is exactly how these styles are used.
 *
 * @param {{
 *   baseDir: string,
 *   files: number,
 *   fileSize: number,
 *   repeat?: number,
 *   styles?: string[],
 *   onRound?: (info: { round: number, style: string, ms: number, bytes: number }) => void,
 * }} options
 * @returns {Promise<{ config: object, summaries: object[] }>}
 */
async function runBenchmark(options) {
  const {
    baseDir,
    files = 200,
    fileSize = 1024,
    repeat = 3,
    styles = STYLES,
    onRound,
  } = options;

  if (!Number.isInteger(files) || files < 1 || files > 5000) {
    throw new Error('Количество файлов должно быть целым числом от 1 до 5000');
  }
  if (!Number.isInteger(fileSize) || fileSize < 1 || fileSize > 1024 * 1024) {
    throw new Error('Размер файла должен быть целым числом от 1 до 1048576 байт');
  }
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 20) {
    throw new Error('Количество повторов должно быть целым числом от 1 до 20');
  }

  const names = Array.from(
    { length: files },
    (_, index) => `file-${String(index + 1).padStart(4, '0')}.bin`,
  );
  const content = Buffer.alloc(fileSize, 0x78);
  const rounds = Object.fromEntries(styles.map((style) => [style, []]));

  for (let round = 1; round <= repeat; round += 1) {
    for (const style of styles) {
      const dir = path.join(baseDir, style);
      await resetDir(dir);
      const context = { dir, names, content };

      let result;
      if (style === 'sync') {
        result = runSync(context);
      } else if (style === 'callbacks') {
        result = await runCallbacksPhase(context);
      } else if (style === 'promises') {
        result = await runPromisesPhase(context);
      } else {
        throw new Error(`Неизвестный подход: ${style}`);
      }

      rounds[style].push(result);
      if (typeof onRound === 'function') {
        onRound({ round, style, ...result });
      }
    }
  }

  const expectedBytes = files * fileSize;
  const summaries = styles.map((style) => {
    const results = rounds[style];
    const times = results.map((item) => item.ms);
    const medianMs = median(times);
    const bytes = results[0].bytes;
    const ops = files * 4;

    if (bytes !== expectedBytes) {
      throw new Error(
        `Проверка данных не прошла для "${style}": прочитано ${bytes} из ${expectedBytes} байт`,
      );
    }

    return {
      style,
      runs: times.length,
      times,
      minMs: Math.min(...times),
      maxMs: Math.max(...times),
      medianMs,
      bytes,
      ops,
      opsPerSecond: (ops / medianMs) * 1000,
    };
  });

  return {
    config: { files, fileSize, repeat, styles, expectedBytes, ops: files * 4 },
    summaries,
  };
}

module.exports = {
  STYLES,
  runBenchmark,
  runSync,
  runCallbacksPhase,
  runPromisesPhase,
  median,
  resetDir,
};
