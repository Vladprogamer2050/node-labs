#!/usr/bin/env node
'use strict';

const { setTimeout: delay } = require('node:timers/promises');
const { BSON } = require('mongodb');

const config = require('./config');
const { connectDb } = require('./db');
const { StudentDAO } = require('./dao/StudentDAO');
const { seedStudents, FIRST_NAMES, LAST_NAMES } = require('./lib/seed');
const { parseArgs } = require('./lib/args');
const { printTable, formatNumber, formatDuration, formatBytes } = require('./lib/format');

const args = parseArgs(process.argv.slice(2));
const part = ['cursors', 'aggregate', 'lookup', 'index', 'text'].includes(args.part) ? args.part : 'all';
const show = (name) => part === 'all' || part === name;

// The lab PDF uses 1 000 000 documents. The portable machine can handle that,
// but 100 000 keeps a repeated demo fast; pass `--docs 1000000` for the full run.
const DOCS = Math.max(10_000, Number.parseInt(args.docs, 10) || 100_000);
const BIG = 'students_big';
const ITERATE_LIMIT = Math.min(DOCS, 200_000);
const ARRAY_LIMIT = Math.min(DOCS, 100_000);

/**
 * Inserts `count` documents into students_big in batches.
 * @param {import('mongodb').Db} db
 * @param {number} count
 */
async function ensureBigData(db, count) {
  const collection = db.collection(BIG);
  const existing = await collection.estimatedDocumentCount();
  if (existing === count) {
    console.log(`[OK] Коллекция ${BIG}: уже ${formatNumber(existing)} документов`);
    return collection;
  }

  await collection.drop().catch(() => {});
  const batchSize = 10_000;
  const started = process.hrtime.bigint();

  for (let offset = 0; offset < count; offset += batchSize) {
    const size = Math.min(batchSize, count - offset);
    const docs = new Array(size);
    for (let index = 0; index < size; index += 1) {
      const global = offset + index;
      const firstName = FIRST_NAMES[global % FIRST_NAMES.length];
      const lastName = LAST_NAMES[(global * 7 + Math.floor(global / 20)) % LAST_NAMES.length];
      docs[index] = {
        name: `${lastName} ${firstName}`,
        group_name: ['478', '477', '476', '475'][global % 4],
        course: (global % 4) + 1,
        grade: 2.5 + ((global * 37) % 26) / 10,
        email: `big${global}@example.com`,
        created_at: new Date(Date.UTC(2026, 0, 1) + global * 60_000).toISOString(),
      };
    }
    await collection.insertMany(docs, { ordered: false });
    const done = offset + size;
    if (done % 100_000 === 0 || done === count) {
      console.log(`[SEED] ${formatNumber(done)} / ${formatNumber(count)}`);
    }
  }

  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  console.log(
    `[OK] Сгенерировано ${formatNumber(count)} документов за ${formatDuration(ms)} ` +
      `(${formatNumber(Math.round(count / (ms / 1000)))} док/с)`,
  );
  return collection;
}

/**
 * @param {number} ms
 * @param {number} bytes
 */
function heapLine(ms, bytes) {
  return `время: ${formatDuration(ms)}, прирост heap: ${formatBytes(bytes)}`;
}

async function cursorDemo(db) {
  const collection = db.collection(BIG);
  console.log('\n=== Курсоры ===');
  console.log(`Чтение ${formatNumber(ITERATE_LIMIT)} документов, batchSize=1000`);

  const before = process.memoryUsage().heapUsed;
  let peak = before;
  let count = 0;
  let gradeSum = 0;
  const started = process.hrtime.bigint();

  const cursor = collection.find({}, { projection: { name: 1, grade: 1 } }).batchSize(1000);
  for await (const doc of cursor) {
    count += 1;
    if (typeof doc.grade === 'number') gradeSum += doc.grade;
    if (count % 5000 === 0) peak = Math.max(peak, process.memoryUsage().heapUsed);
  }
  const iterateMs = Number(process.hrtime.bigint() - started) / 1e6;
  console.log(`[OK] for await: ${formatNumber(count)} документов за ${formatDuration(iterateMs)}`);
  console.log(`[OK] Средний балл: ${(gradeSum / count).toFixed(2)}`);
  console.log(`[OK] ${heapLine(iterateMs, peak - before)}`);

  const beforeArray = process.memoryUsage().heapUsed;
  const arrayStarted = process.hrtime.bigint();
  const array = await collection
    .find({}, { projection: { name: 1, grade: 1 } })
    .limit(ARRAY_LIMIT)
    .toArray();
  const arrayMs = Number(process.hrtime.bigint() - arrayStarted) / 1e6;
  const arrayBytes = process.memoryUsage().heapUsed - beforeArray;
  const sample = array.slice(0, 100);
  const avgBytes = sample.reduce((sum, doc) => sum + BSON.calculateObjectSize(doc), 0) / sample.length;
  const heapPerDoc = Math.max(arrayBytes, 0) / Math.max(array.length, 1);
  const estimate = heapPerDoc * DOCS;
  console.log(
    `\n[WARN] toArray() на ${formatNumber(ARRAY_LIMIT)} документов: ` +
      `${heapLine(arrayMs, Math.max(arrayBytes, 0))} (массив: ${formatNumber(array.length)} элементов)`,
  );
  console.log(
    `[WARN] Полезный размер документа ~${Math.round(avgBytes)} Б; массив на ${formatNumber(DOCS)} ` +
      `документов занял бы ~${formatBytes(estimate)} heap — поэтому большие выборки читают курсором`,
  );
  array.length = 0;

  console.log('\n=== cursor.next() и закрытие ===');
  const manual = collection.find({}, { projection: { name: 1 } }).batchSize(2);
  const first = await manual.next();
  const second = await manual.next();
  console.log(`next(): ${first.name} / ${second.name}`);
  await manual.close();
  console.log('[OK] Курсор закрыт');
}

async function aggregateDemo(db) {
  const collection = db.collection(BIG);
  console.log('\n=== Агрегации ===');

  const byGroup = await collection
    .aggregate([
      { $group: { _id: '$group_name', count: { $sum: 1 }, avgGrade: { $avg: '$grade' } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, group: '$_id', count: 1, avgGrade: { $round: ['$avgGrade', 2] } } },
    ])
    .toArray();
  console.log('Средний балл и количество по группам:');
  printTable(
    [
      { key: 'group', label: 'group', width: 6 },
      { key: 'count', label: 'students', width: 9, align: 'right' },
      { key: 'avgGrade', label: 'avgGrade', width: 8, align: 'right' },
    ],
    byGroup,
  );

  const byCourse = await collection
    .aggregate([
      { $group: { _id: '$course', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, course: '$_id', count: 1 } },
    ])
    .toArray();
  console.log('Количество студентов по курсам:');
  printTable(
    [
      { key: 'course', label: 'course', width: 6, align: 'right' },
      { key: 'count', label: 'students', width: 9, align: 'right' },
    ],
    byCourse,
  );

  const top = await collection
    .aggregate([
      { $match: { grade: { $ne: null } } },
      { $sort: { grade: -1 } },
      { $limit: 5 },
      { $project: { _id: 0, name: 1, group_name: 1, grade: 1 } },
    ])
    .toArray();
  console.log('Топ-5 студентов по оценке:');
  printTable(
    [
      { key: 'name', label: 'name', width: 20 },
      { key: 'group_name', label: 'group', width: 6 },
      { key: 'grade', label: 'grade', width: 5, align: 'right' },
    ],
    top,
  );
}

async function lookupDemo(db) {
  console.log('\n=== $lookup (JOIN с groups) ===');
  console.log('Студенты + куратор из коллекции groups:');
  const groups = db.collection('groups');
  await groups.deleteMany({});
  await groups.insertMany([
    { name: '478', curator: 'Евдокимов В.В.', faculty: 'ИБ' },
    { name: '477', curator: 'Петрова М.И.', faculty: 'ИБ' },
    { name: '476', curator: 'Сидоров П.А.', faculty: 'ИБ' },
  ]);

  const rows = await db
    .collection('students')
    .aggregate([
      { $group: { _id: '$group_name', students: { $sum: 1 }, avgGrade: { $avg: '$grade' } } },
      {
        $lookup: {
          from: 'groups',
          localField: '_id',
          foreignField: 'name',
          as: 'group',
        },
      },
      { $unwind: '$group' },
      {
        $project: {
          _id: 0,
          group_name: '$_id',
          students: 1,
          avgGrade: { $round: ['$avgGrade', 2] },
          curator: '$group.curator',
        },
      },
      { $sort: { group_name: 1 } },
    ])
    .toArray();

  printTable(
    [
      { key: 'group_name', label: 'group', width: 6 },
      { key: 'students', label: 'students', width: 9, align: 'right' },
      { key: 'avgGrade', label: 'avgGrade', width: 8, align: 'right' },
      { key: 'curator', label: 'curator', width: 22 },
    ],
    rows,
  );
}

/**
 * @param {import('mongodb').Collection} collection
 * @param {string} label
 */
async function explainScan(collection, label) {
  const filter = { group_name: '478', grade: { $gte: 4.9 } };
  const stats = await collection
    .find(filter)
    .hint({ $natural: 1 })
    .explain('executionStats');
  const exec = stats.executionStats;
  console.log(
    `${label}: executionTimeMillis=${exec.executionTimeMillis}, ` +
      `totalDocsExamined=${formatNumber(exec.totalDocsExamined)}, nReturned=${formatNumber(exec.nReturned)}`,
  );
  return exec;
}

async function indexDemo(db) {
  const collection = db.collection(BIG);
  console.log('\n=== Индексы ===');

  const names = [
    await collection.createIndex({ group_name: 1 }, { name: 'group_name_1' }),
    await collection.createIndex({ group_name: 1, grade: -1 }, { name: 'group_name_1_grade_-1' }),
    await collection.createIndex({ email: 1 }, { name: 'email_1', unique: true }),
    await collection.createIndex({ name: 'text' }, { name: 'name_text' }),
  ];
  console.log(`[OK] Индексы: ${[...new Set(names)].join(', ')}`);
  console.log('Запрос: { group_name: "478", grade: { $gte: 4.9 } }');

  const before = await explainScan(collection, 'COLLSCAN (hint $natural)');
  const stats = await collection
    .find({ group_name: '478', grade: { $gte: 4.9 } })
    .hint('group_name_1_grade_-1')
    .explain('executionStats');
  const after = stats.executionStats;
  console.log(
    `IXSCAN (hint group_name_1_grade_-1): executionTimeMillis=${after.executionTimeMillis}, ` +
      `totalDocsExamined=${formatNumber(after.totalDocsExamined)}, nReturned=${formatNumber(after.nReturned)}`,
  );
  const speedup = after.executionTimeMillis === 0
    ? '∞'
    : (before.executionTimeMillis / Math.max(after.executionTimeMillis, 1)).toFixed(1);
  console.log(`[OK] Ускорение по времени: ~${speedup}x`);
  console.log(
    `[OK] Просмотрено документов меньше в ` +
      `${(before.totalDocsExamined / Math.max(after.totalDocsExamined, 1)).toFixed(1)}x`,
  );

  const indexes = await collection.indexes();
  console.log(`[OK] Всего индексов в ${BIG}: ${indexes.length}`);
}

async function textDemo(db) {
  console.log('\n=== Текстовый поиск ===');
  const dao = new StudentDAO(db);
  await dao.ensureIndexes();
  const { found, data } = await dao.search('Иван', { limit: 100 });
  console.log(`find({ $text: { $search: "Иван" } }): найдено ${found}`);

  printTable(
    [
      { key: 'name', label: 'name', width: 20 },
      { key: 'group_name', label: 'group', width: 6 },
      { key: 'score', label: 'score', width: 6, align: 'right' },
    ],
    data.slice(0, 5).map((doc) => ({
      name: doc.name,
      group_name: doc.group_name,
      score: Number(doc.score).toFixed(2),
    })),
  );
  if (data[0]) console.log(`Топ-1: score=${Number(data[0].score).toFixed(2)}, name="${data[0].name}"`);
}

async function main() {
  const { client, db } = await connectDb();
  try {
    console.log(`=== Лабораторная работа №23, задание 3 (группа ${config.group}) ===`);
    console.log(`База: ${db.databaseName}, большая коллекция: ${BIG}`);
    if ((await db.collection('students').estimatedDocumentCount()) === 0) {
      await seedStudents(db.collection('students'), { count: 100, reset: true });
    }

    if (show('cursors') || show('index')) {
      console.log(`\n=== Подготовка ${formatNumber(DOCS)} документов ===`);
      await ensureBigData(db, DOCS);
    } else if (show('aggregate') && (await db.collection(BIG).estimatedDocumentCount()) === 0) {
      console.log('[WARN] Коллекция students_big пуста — запускаю подготовку');
      await ensureBigData(db, DOCS);
    }

    if (show('cursors')) await cursorDemo(db);
    if (show('aggregate')) await aggregateDemo(db);
    if (show('lookup')) await lookupDemo(db);
    if (show('index')) await indexDemo(db);
    if (show('text')) await textDemo(db);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exitCode = 1;
});
