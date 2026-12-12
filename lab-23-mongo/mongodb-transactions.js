#!/usr/bin/env node
'use strict';

const { setTimeout: delay } = require('node:timers/promises');
const { ReadPreference } = require('mongodb');

const config = require('./config');
const { connectDb } = require('./db');
const { parseArgs } = require('./lib/args');
const { formatDuration } = require('./lib/format');

const args = parseArgs(process.argv.slice(2));
const part = ['tx', 'streams', 'read'].includes(args.part) ? args.part : 'all';
const show = (name) => part === 'all' || part === name;

const COLLECTION = 'students_tx';

async function replicaSetInfo(client) {
  console.log('=== Реплика-сет ===');
  const status = await client.db('admin').command({ replSetGetStatus: 1 });
  const primary = status.members.find((member) => member.stateStr === 'PRIMARY');
  console.log(`[OK] Реплика-сет: ${status.set}`);
  console.log(`[OK] Primary: ${primary ? primary.name : 'нет'}`);
  console.log(`[OK] Вторичные: ${status.members.filter((m) => m.stateStr === 'SECONDARY').length} (один узел)`);
  console.log('[INFO] Транзакции MongoDB 4+ работают только в реплика-сете или шарде');
}

/**
 * @param {import('mongodb').Collection} collection
 */
async function prepare(collection) {
  await collection.deleteMany({});
  await collection.createIndex({ email: 1 }, { name: 'email_1', unique: true });
  await collection.insertMany([
    { name: 'Существующий Студент', group_name: '478', course: 1, grade: 4.0, email: 'existing@example.com' },
  ]);
}

/**
 * @param {import('mongodb').Collection} collection
 * @param {import('mongodb').MongoClient} client
 */
async function successTransaction(collection, client) {
  console.log('\n=== Транзакция (успех) ===');
  const session = client.startSession();
  try {
    session.startTransaction({
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    });
    console.log('[BEGIN] Транзакция начата');

    await collection.insertOne(
      { name: 'Транзакция Иван', group_name: '478', course: 2, grade: 4.5, email: 'tx.ivan@example.com' },
      { session },
    );
    console.log('[INSERT] Студент 1: Транзакция Иван');

    await collection.insertOne(
      { name: 'Транзакция Мария', group_name: '478', course: 2, grade: 4.2, email: 'tx.maria@example.com' },
      { session },
    );
    console.log('[INSERT] Студент 2: Транзакция Мария');

    await collection.updateOne(
      { email: 'tx.ivan@example.com' },
      { $set: { grade: 4.8 } },
      { session },
    );
    console.log('[UPDATE] Студент 1: grade=4.8');

    await session.commitTransaction();
    console.log('[COMMIT] Транзакция зафиксирована');
    console.log(`[OK] Данные сохранены: ${await collection.countDocuments()}`);
  } catch (error) {
    await session.abortTransaction();
    console.log(`[FAIL] ${error.message}`);
  } finally {
    await session.endSession();
  }
}

/**
 * @param {import('mongodb').Collection} collection
 * @param {import('mongodb').MongoClient} client
 */
async function failedTransaction(collection, client) {
  console.log('\n=== Транзакция (откат) ===');
  const before = await collection.countDocuments();
  const session = client.startSession();

  try {
    session.startTransaction();
    console.log('[BEGIN] Транзакция начата');

    await collection.insertOne(
      { name: 'Откат Петров', group_name: '478', course: 3, grade: 3.9, email: 'tx.petr@example.com' },
      { session },
    );
    console.log('[INSERT] Студент 3: Откат Петров');

    // Duplicate email inside the same transaction -> write conflict / E11000.
    await collection.insertOne(
      { name: 'Дубликат Петров', group_name: '478', course: 3, grade: 4.0, email: 'existing@example.com' },
      { session },
    );
    console.log('[INSERT] Дубликат: ожидалась ошибка');
    await session.commitTransaction();
  } catch (error) {
    await session.abortTransaction();
    if (error.code === 11000) {
      console.log('[INSERT] Дубликат: [FAIL] E11000 duplicate key (email)');
    } else {
      console.log(`[INSERT] Дубликат: [FAIL] ${error.message}`);
    }
    console.log('[ABORT] Транзакция отменена');
  } finally {
    await session.endSession();
  }

  const after = await collection.countDocuments();
  console.log(`[OK] Данные не сохранены: было ${before}, стало ${after}`);
  const found = await collection.findOne({ email: 'tx.petr@example.com' });
  console.log(`[OK] Проверка: Петров ${found ? 'найден (ОШИБКА)' : 'не добавлен'}`);
}

/**
 * @param {import('mongodb').Collection} collection
 */
async function changeStreamDemo(collection) {
  console.log('\n=== Change Streams ===');
  const stream = collection.watch([], { fullDocument: 'updateLookup' });
  console.log('[WATCH] Отслеживание коллекции students_tx');

  // The driver opens the server cursor lazily on the first read; without this
  // call the events produced by the writes below would be missed.
  await stream.tryNext();
  console.log('[WATCH] Курсор открыт, начинаю запись');

  const inserted = await collection.insertOne({
    name: 'Анна Стрим',
    group_name: '478',
    course: 1,
    grade: 4.4,
    email: 'stream.anna@example.com',
  });
  await collection.updateOne({ _id: inserted.insertedId }, { $set: { grade: 5.0 } });
  await collection.deleteOne({ _id: inserted.insertedId });

  const expected = 3;
  const names = new Map();
  for (let index = 0; index < expected; index += 1) {
    let change = null;
    for (let attempt = 0; attempt < 20 && !change; attempt += 1) {
      change = await stream.tryNext();
      if (!change) await delay(200);
    }
    if (!change) {
      console.log('[FAIL] Таймаут ожидания события');
      break;
    }
    const doc = change.fullDocument || {};
    const id = change.documentKey ? String(change.documentKey._id) : '';
    if (doc.name) names.set(id, doc.name);
    const label = doc.name || names.get(id) || id;
    console.log(`[CHANGE] ${change.operationType}: ${label}`);
  }

  await stream.close();
  console.log('[WATCH] Stream закрыт');
}

/**
 * @param {import('mongodb').Db} db
 */
async function readPreferenceDemo(db) {
  console.log('\n=== Read Preference ===');
  const collection = db.collection(COLLECTION);
  const modes = [
    ['primary', ReadPreference.PRIMARY],
    ['primaryPreferred', ReadPreference.PRIMARY_PREFERRED],
    ['secondaryPreferred', ReadPreference.SECONDARY_PREFERRED],
    ['nearest', ReadPreference.NEAREST],
  ];

  for (const [name, mode] of modes) {
    const started = process.hrtime.bigint();
    const count = await collection.countDocuments({}, { readPreference: mode });
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    console.log(`${name.padEnd(18)} ${formatDuration(ms)} (документов: ${count})`);
  }
  console.log('[INFO] В одноузловом реплика-сете все режимы читают с primary');
}

async function main() {
  const { client, db } = await connectDb();
  const collection = db.collection(COLLECTION);

  try {
    console.log(`=== Лабораторная работа №23, задание 4 (группа ${config.group}) ===`);
    await replicaSetInfo(client);
    await prepare(collection);

    if (show('tx')) {
      await successTransaction(collection, client);
      await failedTransaction(collection, client);
    }
    if (show('streams')) await changeStreamDemo(collection);
    if (show('read')) await readPreferenceDemo(db);

    console.log(`\n[OK] Итоговое количество документов: ${await collection.countDocuments()}`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exitCode = 1;
});
