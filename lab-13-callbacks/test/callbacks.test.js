'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const FileManager = require('../fileOperations');

/**
 * Promise wrapper around a callback-style method.
 * @param {FileManager} manager
 * @param {string} method
 * @param {...any} args
 * @returns {Promise<{ error: Error|null, value: any }>}
 */
function call(manager, method, ...args) {
  return new Promise((resolve) => {
    manager[method](...args, (error, value) => resolve({ error, value }));
  });
}

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab13-callbacks-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('callbacks: создание, чтение, статистика, список и удаление', async (t) => {
  const dir = tempDir(t);
  const manager = new FileManager(dir);

  const created = await call(manager, 'createFile', 'test1.txt', 'Привет, мир!');
  assert.equal(created.error, null);
  assert.equal(created.value, path.join(dir, 'test1.txt'));

  const read = await call(manager, 'readFile', 'test1.txt');
  assert.equal(read.error, null);
  assert.equal(read.value, 'Привет, мир!');

  const stats = await call(manager, 'getFileStats', 'test1.txt');
  assert.equal(stats.error, null);
  assert.equal(stats.value.size, Buffer.byteLength('Привет, мир!'));
  assert.equal(stats.value.isFile, true);
  assert.ok(stats.value.created instanceof Date);
  assert.ok(stats.value.modified instanceof Date);

  await call(manager, 'createFile', 'test2.txt', 'Второй файл');
  const list = await call(manager, 'listFiles');
  assert.equal(list.error, null);
  assert.deepEqual(list.value.sort(), ['test1.txt', 'test2.txt']);

  const deleted = await call(manager, 'deleteFile', 'test1.txt');
  assert.equal(deleted.error, null);
  const remaining = await call(manager, 'listFiles');
  assert.deepEqual(remaining.value, ['test2.txt']);
});

test('callbacks: отсутствующий файл возвращает ENOENT, а не исключение', async (t) => {
  const manager = new FileManager(tempDir(t));

  const read = await call(manager, 'readFile', 'missing.txt');
  assert.ok(read.error);
  assert.equal(read.error.code, 'ENOENT');
  assert.equal(read.value, null);

  const remove = await call(manager, 'deleteFile', 'missing.txt');
  assert.ok(remove.error);
  assert.equal(remove.error.code, 'ENOENT');
});

test('callbacks: недопустимые имена отклоняются с EINVAL', async (t) => {
  const manager = new FileManager(tempDir(t));

  for (const name of ['', '   ', '../escape.txt', 'nested/file.txt', '..']) {
    const result = await call(manager, 'createFile', name, 'данные');
    assert.ok(result.error, `ожидалась ошибка для имени ${JSON.stringify(name)}`);
    assert.equal(result.error.code, 'EINVAL');
    assert.equal(result.value, null);
  }
});

test('callbacks: колбэк вызывается асинхронно и ровно один раз', async (t) => {
  const manager = new FileManager(tempDir(t));
  let calls = 0;
  let synchronous = true;

  manager.createFile('async.txt', 'данные', (error) => {
    assert.equal(error, null);
    assert.equal(synchronous, false, 'колбэк не должен вызываться синхронно');
    calls += 1;
  });

  synchronous = false;
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(calls, 1);
});

test('callbacks: listFiles пропускает поддиректории', async (t) => {
  const dir = tempDir(t);
  const manager = new FileManager(dir);

  await call(manager, 'createFile', 'file.txt', 'текст');
  fs.mkdirSync(path.join(dir, 'subdir'));

  const list = await call(manager, 'listFiles');
  assert.equal(list.error, null);
  assert.deepEqual(list.value, ['file.txt']);
});

test('callbacks: конструктор создаёт вложенную базовую директорию', (t) => {
  const root = tempDir(t);
  const nested = path.join(root, 'a', 'b', 'c');
  assert.equal(fs.existsSync(nested), false);

  new FileManager(nested);
  assert.equal(fs.statSync(nested).isDirectory(), true);
});
