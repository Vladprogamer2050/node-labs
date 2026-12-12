#!/usr/bin/env node
'use strict';

const config = require('./config');
const { connectDb } = require('./db');
const { parseArgs } = require('./lib/args');
const { printTable } = require('./lib/format');
const { StudentDAO } = require('./dao/StudentDAO');
const { seedStudents } = require('./lib/seed');

const args = parseArgs(process.argv.slice(2));
const part = args.part === 'read' || args.part === 'write' ? args.part : 'all';
const showRead = part === 'all' || part === 'read';
const showWrite = part === 'all' || part === 'write';

/**
 * Short console representation of a student document.
 * @param {object} doc
 */
function short(doc) {
  return {
    id: String(doc._id).slice(-6),
    name: doc.name,
    group: doc.group_name,
    course: doc.course,
    grade: doc.grade === null ? 'NULL' : Number(doc.grade).toFixed(2),
    ...(doc.email ? { email: doc.email } : {}),
  };
}

/**
 * @param {object[]} docs
 */
function printDocs(docs) {
  printTable(
    [
      { key: 'id', label: 'id…', width: 6 },
      { key: 'name', label: 'name', width: 20 },
      { key: 'group', label: 'group', width: 6 },
      { key: 'course', label: 'course', width: 6, align: 'right' },
      { key: 'grade', label: 'grade', width: 5, align: 'right' },
      ...(docs.some((doc) => doc.email) ? [{ key: 'email', label: 'email', width: 26 }] : []),
    ],
    docs.map(short),
  );
}

async function main() {
  const { client, db } = await connectDb();
  const dao = new StudentDAO(db);

  try {
    await dao.ensureIndexes();
    await seedStudents(dao.collection, { count: 8, reset: true });
    console.log(`=== Задание 2: CRUD в MongoDB (группа ${config.group}) ===`);
    console.log(`База: ${db.databaseName}, коллекция: students`);
    console.log(`Документов после подготовки: ${await dao.collection.countDocuments()}\n`);

    if (showRead) {
      console.log('--- INSERT ---');
      const one = await dao.collection.insertOne({
        name: 'Иванов Иван',
        group_name: config.group,
        course: 2,
        grade: 4.5,
        email: `ivanov.ivan.${config.group}@example.com`,
        created_at: new Date().toISOString(),
      });
      console.log(`[OK] insertOne: insertedId=${one.insertedId}`);

      const many = await dao.collection.insertMany([
        { name: 'Мария Петрова', group_name: config.group, course: 2, grade: 3.8, email: 'maria@example.com' },
        { name: 'Пётр Сидоров', group_name: config.group, course: 3, grade: 4.2, email: 'petr@example.com' },
        { name: 'Анна Смирнова', group_name: '477', course: 1, grade: 5.0, email: 'anna@example.com' },
      ]);
      console.log(`[OK] insertMany: insertedCount=3, ids=${Object.values(many.insertedIds).map(String).join(', ')}`);

      console.log('\n--- SELECT: find({}) ---');
      printDocs(await dao.collection.find({}).limit(3).toArray());

      console.log('--- SELECT: фильтр по группе ---');
      const byGroup = await dao.collection.find({ group_name: config.group }).limit(4).toArray();
      console.log(`find({ group_name: "${config.group}" }): всего ${await dao.collection.countDocuments({ group_name: config.group })} (показаны 4)`);
      printDocs(byGroup);

      console.log('--- SELECT: сортировка по grade (убывание) ---');
      printDocs(await dao.collection.find({}).sort({ grade: -1 }).limit(3).toArray());

      console.log('--- SELECT: пагинация limit(2).skip(2) ---');
      printDocs(await dao.collection.find({}).sort({ grade: -1 }).limit(2).skip(2).toArray());

      console.log('--- SELECT: findOne по _id ---');
      const found = await dao.collection.findOne({ _id: one.insertedId });
      console.log(`findOne: ${found.name}, группа ${found.group_name}, оценка ${found.grade}`);

      console.log('\n--- Проекция (name, grade, _id: 0) ---');
      const projection = { name: 1, grade: 1, _id: 0 };
      const projected = await dao.collection.find({}, { projection }).limit(4).toArray();
      const full = await dao.collection.find({}).limit(4).toArray();
      printTable(
        [
          { key: 'name', label: 'name', width: 20 },
          { key: 'grade', label: 'grade', width: 5, align: 'right' },
        ],
        projected.map((doc) => ({ name: doc.name, grade: doc.grade === null ? 'NULL' : doc.grade })),
      );
      const projectedBytes = Buffer.byteLength(JSON.stringify(projected));
      const fullBytes = Buffer.byteLength(JSON.stringify(full));
      console.log(
        `Размер 4 документов: полная выборка ${fullBytes} Б, проекция ${projectedBytes} Б ` +
          `(-${Math.round((1 - projectedBytes / fullBytes) * 100)}%)`,
      );
    }

    if (showWrite) {
      console.log('--- UPDATE: операторы ---');
      const target = await dao.collection.findOneAndUpdate(
        { name: 'Иванов Иван' },
        {
          $setOnInsert: {
            name: 'Иванов Иван',
            group_name: config.group,
            course: 2,
            grade: 4.5,
            email: `ivanov.ivan.${config.group}@example.com`,
            achievements: [],
            temp: 'удалить меня',
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
      const setResult = await dao.collection.updateOne(
        { _id: target._id },
        { $set: { grade: 4.8 }, $inc: { course: 1 }, $push: { achievements: 'отличник' }, $unset: { temp: '' } },
      );
      console.log(
        `[OK] updateOne $set/$inc/$push/$unset: matchedCount=${setResult.matchedCount}, ` +
          `modifiedCount=${setResult.modifiedCount}`,
      );

      const incResult = await dao.collection.updateMany(
        { group_name: '477' },
        { $inc: { course: 1 } },
      );
      console.log(
        `[OK] updateMany group=477 $inc course+1: matchedCount=${incResult.matchedCount}, ` +
          `modifiedCount=${incResult.modifiedCount}`,
      );

      const updated = await dao.collection.findOne({ _id: target._id });
      console.log(
        `[OK] Проверка: course=${updated.course}, grade=${updated.grade}, ` +
          `achievements=${JSON.stringify(updated.achievements)}`,
      );

      console.log('\n--- DELETE ---');
      await dao.collection.findOneAndUpdate(
        { name: 'Анна Смирнова' },
        {
          $setOnInsert: {
            name: 'Анна Смирнова',
            group_name: '477',
            course: 1,
            grade: 5.0,
            email: 'anna@example.com',
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
      const oneDelete = await dao.collection.deleteOne({ name: 'Анна Смирнова' });
      console.log(`[OK] deleteOne(name="Анна Смирнова"): deletedCount=${oneDelete.deletedCount}`);

      const manyDelete = await dao.collection.deleteMany({ grade: { $lt: 3 } });
      console.log(`[OK] deleteMany(grade < 3): deletedCount=${manyDelete.deletedCount}`);
      console.log(`[OK] Осталось документов: ${await dao.collection.countDocuments()}`);
    }
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exitCode = 1;
});
