#!/usr/bin/env node
'use strict';

const { Readable } = require('node:stream');

const config = require('./config');
const { parseArgs } = require('./lib/args');
const {
  UpperCaseTransform,
  JsonParserTransform,
  FilterTransform,
  ObjectCollector,
} = require('./lib/transforms');

/**
 * Collects every chunk of a readable into an array.
 * @param {AsyncIterable<any>} readable
 * @returns {Promise<any[]>}
 */
async function collect(readable) {
  const values = [];
  for await (const value of readable) values.push(value);
  return values;
}

const STUDENTS = [
  { id: 1, name: 'Иван', group: '478' },
  { id: 2, name: 'Мария', group: '477' },
  { id: 3, name: 'Пётр', group: '478' },
  { id: 4, name: 'Анна', group: '479' },
  { id: 5, name: 'Ольга', group: '478' },
];

async function demoUpperCase() {
  console.log('=== Демонстрация UpperCaseTransform ===');

  const inputs = ['группа 478', 'студент владислав'];
  for (const line of inputs) {
    // A fresh transform per line keeps the "one input -> one output" mapping
    // visible: with setEncoding() the readable side may merge buffered chunks.
    const transform = new UpperCaseTransform({ prefix: `[${config.group}] ` });
    transform.end(line);
    const [output] = await collect(transform);
    console.log(`Вход: "${line}"`);
    console.log(`Выход: "${output}"`);
  }
}

async function demoJsonParser() {
  console.log('=== Демонстрация JsonParserTransform ===');

  const parser = new JsonParserTransform();
  const lines = [
    JSON.stringify({ id: 1, name: 'Иван', group: '478', grade: 4.5 }),
    JSON.stringify({ id: 2, name: 'Мария', group: '477', grade: 3.8 }),
    JSON.stringify({ id: 3, name: 'Пётр', group: '478', grade: 4.2 }),
  ];

  // The second record is split in the middle to show that partial lines are
  // buffered until the newline arrives.
  parser.write(`${lines[0]}\n${lines[1].slice(0, 18)}`);
  parser.write(`${lines[1].slice(18)}\n${lines[2]}\n`);
  parser.end();

  const objects = await collect(parser);
  for (const object of objects) console.log(`[JSON] ${JSON.stringify(object)}`);
}

async function demoFilter() {
  console.log('=== Демонстрация FilterTransform ===');

  const filter = new FilterTransform((student) => student.group === config.group);
  Readable.from(STUDENTS).pipe(filter);
  const kept = await collect(filter);

  console.log(`До фильтрации: ${STUDENTS.length}`);
  console.log(`После фильтрации (только группа ${config.group}): ${kept.length}`);
  for (const student of kept) console.log(`[FILTER] ${JSON.stringify(student)}`);
}

async function demoObjectMode() {
  console.log('=== Демонстрация Object Mode ===');

  const filter = new FilterTransform((student) => student.group === config.group);
  const collector = new ObjectCollector((student) => {
    console.log(`[OBJECT] ${JSON.stringify(student)}`);
  });

  await new Promise((resolve, reject) => {
    Readable.from(STUDENTS)
      .pipe(filter)
      .pipe(collector)
      .on('finish', resolve)
      .on('error', reject);
  });
}

async function demoAsyncIterator() {
  console.log('=== Демонстрация async iterator ===');

  const source = Readable.from(['Данные 1', 'Данные 2', 'Данные 3']);
  let index = 0;
  for await (const chunk of source) {
    index += 1;
    console.log(`[ASYNC] Получен чанк ${index}: "${chunk}"`);
  }
  console.log('[ASYNC] Поток завершён');
}

async function demoChain() {
  console.log('=== Цепочка Transform ===');
  console.log('Читаем → UpperCase → Filter → Записываем');

  const lines = Array.from({ length: 10 }, (_, index) => (
    index < 7 ? `Строка ${index + 1}: группа ${config.group}` : `Строка ${index + 1}: группа 477`
  ));

  const upper = new UpperCaseTransform();
  const filter = new FilterTransform((line) => line.includes(config.group));
  Readable.from(lines).pipe(upper).pipe(filter);

  const kept = await collect(filter);
  console.log(`Обработано строк: ${lines.length}`);
  console.log(`Отфильтровано: ${lines.length - kept.length}`);
  console.log(`Осталось: ${kept.length}`);
  for (const line of kept) console.log(`[CHAIN] ${line}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const section = args.section === undefined ? 'all' : String(args.section);
  console.log(`=== Transform- потоки (группа ${config.group}) ===`);

  if (section === 'all' || section === 'upper') await demoUpperCase();
  if (section === 'all' || section === 'json') await demoJsonParser();
  if (section === 'all' || section === 'filter') await demoFilter();
  if (section === 'all' || section === 'object') await demoObjectMode();
  if (section === 'all' || section === 'async') await demoAsyncIterator();
  if (section === 'all' || section === 'chain') await demoChain();
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exitCode = 1;
});
