#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pipeline, finished } = require('node:stream/promises');

const config = require('./config');
const { parseArgs } = require('./lib/args');
const { formatBytes } = require('./lib/format');
const { UpperCaseTransform, ReverseTransform } = require('./lib/transforms');

const OUTPUT = path.join(config.workDir, 'pipe-output');
const PIPE_FILE = path.join(OUTPUT, 'output-pipe.txt');
const PIPE_ERROR_FILE = path.join(OUTPUT, 'output-pipe-error.txt');
const PIPELINE_FILE = path.join(OUTPUT, 'output-pipeline.txt');
const PIPELINE_ERROR_FILE = path.join(OUTPUT, 'output-pipeline-error.txt');
const CHAIN_FILE = path.join(OUTPUT, 'output-chain.txt');
const MISSING_FILE = path.join(OUTPUT, 'missing.txt');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Creates input.txt with deterministic content (~1 KB).
 * @returns {number} size in bytes
 */
function ensureInput() {
  fs.mkdirSync(OUTPUT, { recursive: true });
  const line = 'Потоки Node.js: группа 478, чтение и запись данных.\n';
  let text = '';
  while (Buffer.byteLength(text, 'utf8') < 1024) text += line;
  fs.writeFileSync(config.inputFile, text, 'utf8');
  return fs.statSync(config.inputFile).size;
}

async function demoPipe() {
  console.log('=== Демонстрация pipe() ===');
  console.log(`Чтение: ${path.basename(config.inputFile)}`);
  console.log(`Запись: ${path.basename(PIPE_FILE)}`);

  const source = fs.createReadStream(config.inputFile);
  const destination = fs.createWriteStream(PIPE_FILE);
  source.pipe(destination);
  await finished(destination);

  const size = fs.statSync(PIPE_FILE).size;
  console.log('[OK] Копирование завершено');
  console.log(`Размер: ${size} байт (${formatBytes(size)})`);
}

async function demoPipeError() {
  console.log('=== Демонстрация pipe() с ошибкой ===');
  console.log(`Чтение: ${path.basename(MISSING_FILE)}`);

  const source = fs.createReadStream(MISSING_FILE);
  const destination = fs.createWriteStream(PIPE_ERROR_FILE);
  destination.on('error', () => {});

  const error = await new Promise((resolve) => {
    source.on('error', resolve);
    source.pipe(destination);
  });

  console.log(`[FAIL] Ошибка: ${error.code}: ${error.message}`);
  await delay(200);
  console.log('[WARN] Внимание: pipe() не закрыл целевой поток!');
  console.log(`  destination.writableEnded = ${destination.writableEnded}`);
  console.log(`  destination.destroyed = ${destination.destroyed}`);
  console.log('[WARN] Возможна утечка памяти.');

  destination.destroy();
  await finished(destination).catch(() => {});
}

async function demoPipeline() {
  console.log('=== Демонстрация pipeline() ===');
  console.log(`Чтение: ${path.basename(config.inputFile)}`);
  console.log(`Запись: ${path.basename(PIPELINE_FILE)}`);

  await pipeline(
    fs.createReadStream(config.inputFile),
    fs.createWriteStream(PIPELINE_FILE),
  );

  const size = fs.statSync(PIPELINE_FILE).size;
  console.log('[OK] Копирование завершено');
  console.log(`Размер: ${size} байт (${formatBytes(size)})`);
}

async function demoPipelineError() {
  console.log('=== Демонстрация pipeline() с ошибкой ===');
  console.log(`Чтение: ${path.basename(MISSING_FILE)}`);

  const source = fs.createReadStream(MISSING_FILE);
  const destination = fs.createWriteStream(PIPELINE_ERROR_FILE);

  try {
    await pipeline(source, destination);
  } catch (error) {
    console.log(`[FAIL] Ошибка: ${error.code}: ${error.message}`);
    console.log('[OK] Все потоки автоматически закрыты');
    console.log(`  source.destroyed = ${source.destroyed}`);
    console.log(`  destination.destroyed = ${destination.destroyed}`);
    console.log('[OK] Утечек нет');
  }
}

async function demoChain() {
  console.log('=== Цепочка потоков ===');
  console.log('input.txt → uppercase → reverse → output-chain.txt');

  await pipeline(
    fs.createReadStream(config.inputFile),
    new UpperCaseTransform(),
    new ReverseTransform(),
    fs.createWriteStream(CHAIN_FILE),
  );

  const size = fs.statSync(CHAIN_FILE).size;
  console.log('[OK] Обработка завершена');
  console.log(`Размер: ${size} байт (${formatBytes(size)})`);
}

function showFiles() {
  console.log('=== Содержимое выходных файлов ===');
  const files = [PIPE_FILE, PIPELINE_FILE, CHAIN_FILE];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const preview = text.slice(0, 90).replace(/\s+/g, ' ');
    console.log(`${path.basename(file)}: ${preview}${text.length > 90 ? '…' : ''}`);
  }

  const equal = fs.readFileSync(PIPE_FILE).equals(fs.readFileSync(PIPELINE_FILE));
  console.log(`pipe() и pipeline() дали одинаковый файл: ${equal}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const section = args.section === undefined ? 'all' : String(args.section);
  const size = ensureInput();
  console.log(`Входной файл: ${path.basename(config.inputFile)} (${size} байт)`);

  if (section === 'all' || section === 'pipe') await demoPipe();
  if (section === 'all' || section === 'pipe-error') await demoPipeError();
  if (section === 'all' || section === 'pipeline') await demoPipeline();
  if (section === 'all' || section === 'pipeline-error') await demoPipelineError();
  if (section === 'all' || section === 'chain') await demoChain();
  if (section === 'all' || section === 'files') showFiles();
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exitCode = 1;
});
