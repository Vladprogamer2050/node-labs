'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const FileManagerPromises = require('../fileOperationsPromises');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab13-promises-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('promises: полный цикл create/read/stats/list/delete', async (t) => {
  const manager = new FileManagerPromises(tempDir(t));

  const filePath = await manager.createFile('test1.txt', 'Привет из промисов!');
  assert.equal(filePath, path.join(manager.baseDir, 'test1.txt'));

  assert.equal(await manager.readFile('test1.txt'), 'Привет из промисов!');

  const stats = await manager.getFileStats('test1.txt');
  assert.equal(stats.size, Buffer.byteLength('Привет из промисов!'));
  assert.equal(stats.isFile, true);
  assert.ok(stats.created instanceof Date);

  assert.deepEqual(await manager.listFiles(), ['test1.txt']);
  await manager.deleteFile('test1.txt');
  assert.deepEqual(await manager.listFiles(), []);
});

test('promises: createMultipleFiles и readMultipleFiles работают параллельно', async (t) => {
  const manager = new FileManagerPromises(tempDir(t));

  const paths = await manager.createMultipleFiles([
    { filename: 'a.txt', content: 'Первый' },
    { filename: 'b.txt', content: 'Второй' },
    { filename: 'c.txt', content: 'Третий' },
  ]);
  assert.equal(paths.length, 3);

  const contents = await manager.readMultipleFiles(['a.txt', 'b.txt', 'c.txt']);
  assert.deepEqual(contents, { 'a.txt': 'Первый', 'b.txt': 'Второй', 'c.txt': 'Третий' });

  await manager.deleteMultipleFiles(['a.txt', 'b.txt', 'c.txt']);
  assert.deepEqual(await manager.listFiles(), []);
});

test('promises: многократный readFile не уходит в рекурсию', async (t) => {
  // В исходном примере методички метод класса затенял promisify(fs.readFile).
  const manager = new FileManagerPromises(tempDir(t));
  await manager.createFile('repeat.txt', 'данные');

  for (let index = 0; index < 5; index += 1) {
    assert.equal(await manager.readFile('repeat.txt'), 'данные');
  }
});

test('promises: отсутствующий файл отклоняет промис с ENOENT', async (t) => {
  const manager = new FileManagerPromises(tempDir(t));
  await assert.rejects(manager.readFile('missing.txt'), (error) => error.code === 'ENOENT');
  await assert.rejects(manager.deleteFile('missing.txt'), (error) => error.code === 'ENOENT');
});

test('promises: listFiles пропускает директории', async (t) => {
  const manager = new FileManagerPromises(tempDir(t));
  await manager.createFile('file.txt', 'текст');
  fs.mkdirSync(path.join(manager.baseDir, 'subdir'));

  assert.deepEqual(await manager.listFiles(), ['file.txt']);
});

test('promises: недопустимые имена отклоняются с EINVAL', async (t) => {
  const manager = new FileManagerPromises(tempDir(t));

  for (const name of ['', '../escape.txt', 'nested/file.txt']) {
    await assert.rejects(manager.createFile(name, 'данные'), (error) => error.code === 'EINVAL');
  }
});

test('promises: ошибка в одном из параллельных файлов отклоняет весь пакет', async (t) => {
  const manager = new FileManagerPromises(tempDir(t));

  await assert.rejects(
    manager.readMultipleFiles(['missing-1.txt', 'missing-2.txt']),
    (error) => error.code === 'ENOENT',
  );
});
