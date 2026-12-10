'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { runBenchmark, median } = require('../lib/benchmark');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab13-bench-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('benchmark: median считает чётные и нечётные наборы', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([7]), 7);
});

test('benchmark: сравнивает три подхода и проверяет объём данных', async (t) => {
  const dir = tempDir(t);
  const rounds = [];

  const { config, summaries } = await runBenchmark({
    baseDir: dir,
    files: 6,
    fileSize: 128,
    repeat: 2,
    onRound: (info) => rounds.push(info),
  });

  assert.equal(config.files, 6);
  assert.equal(config.expectedBytes, 768);
  assert.equal(config.ops, 24);
  assert.equal(summaries.length, 3);
  assert.deepEqual(summaries.map((item) => item.style), ['sync', 'callbacks', 'promises']);
  assert.equal(rounds.length, 6);

  for (const summary of summaries) {
    assert.equal(summary.bytes, 768);
    assert.equal(summary.ops, 24);
    assert.equal(summary.runs, 2);
    assert.ok(summary.medianMs > 0);
    assert.ok(summary.opsPerSecond > 0);
    assert.ok(summary.minMs <= summary.medianMs);
    assert.ok(summary.medianMs <= summary.maxMs);
  }
});

test('benchmark: после каждого раунда файлы удалены', async (t) => {
  const dir = tempDir(t);
  await runBenchmark({ baseDir: dir, files: 4, fileSize: 64, repeat: 1 });

  for (const style of ['sync', 'callbacks', 'promises']) {
    const entries = fs.readdirSync(path.join(dir, style));
    assert.deepEqual(entries, [], `в каталоге ${style} остались файлы`);
  }
});

test('benchmark: можно выбрать подмножество подходов', async (t) => {
  const { summaries } = await runBenchmark({
    baseDir: tempDir(t),
    files: 3,
    fileSize: 32,
    repeat: 1,
    styles: ['sync', 'promises'],
  });

  assert.deepEqual(summaries.map((item) => item.style), ['sync', 'promises']);
});

test('benchmark: некорректные параметры отклоняются', async (t) => {
  const dir = tempDir(t);

  await assert.rejects(runBenchmark({ baseDir: dir, files: 0, fileSize: 10 }), /Количество файлов/);
  await assert.rejects(runBenchmark({ baseDir: dir, files: 1, fileSize: 0 }), /Размер файла/);
  await assert.rejects(
    runBenchmark({ baseDir: dir, files: 1, fileSize: 10, repeat: 0 }),
    /Количество повторов/,
  );
  await assert.rejects(
    runBenchmark({ baseDir: dir, files: 1, fileSize: 10, repeat: 1, styles: ['bogus'] }),
    /Неизвестный подход/,
  );
});
