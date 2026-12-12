'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const FileManagerHybrid = require('../fileOperationsHybrid');
const { FileOperationError } = require('../fileOperationsHybrid');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab13-hybrid-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}

function call(manager, method, ...args) {
  return new Promise((resolve) => {
    manager[method](...args, (error, value) => resolve({ error, value }));
  });
}

test('hybrid: промис-режим возвращает Promise и результат', async (t) => {
  const manager = new FileManagerHybrid(tempDir(t));

  const pending = manager.createFile('promise.txt', 'данные');
  assert.ok(pending instanceof Promise);

  const filePath = await pending;
  assert.equal(filePath, path.join(manager.baseDir, 'promise.txt'));
  assert.equal(await manager.readFile('promise.txt'), 'данные');
  assert.equal(await manager.deleteFile('promise.txt'), true);
});

test('hybrid: колбэк-режим возвращает undefined и вызывает колбэк асинхронно', async (t) => {
  const manager = new FileManagerHybrid(tempDir(t));
  let synchronous = true;
  let calls = 0;

  const result = manager.createFile('callback.txt', 'данные', (error, filePath) => {
    calls += 1;
    assert.equal(error, null);
    assert.equal(synchronous, false);
    assert.equal(filePath, path.join(manager.baseDir, 'callback.txt'));
  });

  assert.equal(result, undefined);
  synchronous = false;

  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(calls, 1);
  assert.equal(await manager.readFile('callback.txt'), 'данные');
});

test('hybrid: оба стиля дают одинаковый результат', async (t) => {
  const manager = new FileManagerHybrid(tempDir(t));

  const promisedPath = await manager.createFile('same.txt', 'одинаково');
  const callbacked = await call(manager, 'readFile', 'same.txt');
  assert.equal(callbacked.error, null);
  assert.equal(callbacked.value, 'одинаково');

  const promisedContent = await manager.readFile('same.txt');
  assert.equal(promisedContent, 'одинаково');
  assert.equal(promisedPath, path.join(manager.baseDir, 'same.txt'));
});

test('hybrid: ошибка ENOENT обогащается operation, filename и cause', async (t) => {
  const manager = new FileManagerHybrid(tempDir(t));

  await assert.rejects(manager.readFile('missing.txt'), (error) => {
    assert.ok(error instanceof FileOperationError);
    assert.ok(error instanceof Error);
    assert.equal(error.name, 'FileOperationError');
    assert.equal(error.code, 'ENOENT');
    assert.equal(error.operation, 'readFile');
    assert.equal(error.filename, 'missing.txt');
    assert.ok(error.cause instanceof Error);
    return true;
  });
});

test('hybrid: ошибка в колбэк-режиме приходит первым аргументом', async (t) => {
  const manager = new FileManagerHybrid(tempDir(t));
  const { error, value } = await call(manager, 'readFile', 'missing.txt');

  assert.ok(error instanceof FileOperationError);
  assert.equal(error.code, 'ENOENT');
  assert.equal(error.operation, 'readFile');
  assert.equal(value, undefined);
});

test('hybrid: недопустимое имя отклоняется с EINVAL в обоих стилях', async (t) => {
  const manager = new FileManagerHybrid(tempDir(t));

  await assert.rejects(manager.createFile('../escape.txt', 'данные'), (error) => {
    assert.ok(error instanceof FileOperationError);
    assert.equal(error.code, 'EINVAL');
    assert.equal(error.operation, 'createFile');
    assert.equal(error.filename, '../escape.txt');
    return true;
  });

  const viaCallback = await call(manager, 'createFile', '', 'данные');
  assert.ok(viaCallback.error instanceof FileOperationError);
  assert.equal(viaCallback.error.code, 'EINVAL');
});

test('hybrid: пакетные операции работают в промис-режиме', async (t) => {
  const manager = new FileManagerHybrid(tempDir(t));

  await manager.createMultipleFiles([
    { filename: 'a.txt', content: 'A' },
    { filename: 'b.txt', content: 'B' },
  ]);

  assert.deepEqual(await manager.listFiles(), ['a.txt', 'b.txt']);
  assert.deepEqual(await manager.readMultipleFiles(['a.txt', 'b.txt']), { 'a.txt': 'A', 'b.txt': 'B' });
  assert.deepEqual(await manager.deleteMultipleFiles(['a.txt', 'b.txt']), ['a.txt', 'b.txt']);
  assert.deepEqual(await manager.listFiles(), []);
});

test('hybrid: ошибка внутри пакета содержит имя проблемного файла', async (t) => {
  const manager = new FileManagerHybrid(tempDir(t));
  await manager.createFile('exists.txt', 'данные');

  await assert.rejects(manager.readMultipleFiles(['exists.txt', 'missing.txt']), (error) => {
    assert.ok(error instanceof FileOperationError);
    assert.equal(error.code, 'ENOENT');
    assert.equal(error.filename, 'missing.txt');
    return true;
  });
});

test('hybrid: директория вместо файла даёт файловую ошибку', async (t) => {
  const manager = new FileManagerHybrid(tempDir(t));
  fs.mkdirSync(path.join(manager.baseDir, 'nested'));

  await assert.rejects(manager.readFile('nested'), (error) => {
    assert.ok(error instanceof FileOperationError);
    assert.ok(['EISDIR', 'EACCES', 'EPERM'].includes(error.code), `неожиданный код: ${error.code}`);
    return true;
  });
});
