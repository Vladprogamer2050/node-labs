#!/usr/bin/env node
'use strict';

const config = require('../config');
const { connectDb } = require('../db');
const { StudentDAO } = require('../dao/StudentDAO');
const { seedStudents } = require('../lib/seed');
const { parseArgs } = require('../lib/args');
const { formatNumber } = require('../lib/format');

const args = parseArgs(process.argv.slice(2));
const COUNT = Math.max(1, Number.parseInt(args.count, 10) || 100);

const GROUPS = [
  { name: '478', curator: 'Евдокимов В.В.', faculty: 'ИБ' },
  { name: '477', curator: 'Петрова М.И.', faculty: 'ИБ' },
  { name: '476', curator: 'Сидоров П.А.', faculty: 'ИБ' },
];

async function main() {
  const { client, db } = await connectDb();
  try {
    const dao = new StudentDAO(db);
    await dao.ensureIndexes();
    console.log('=== Подготовка данных лабораторной №23 ===');
    console.log(`База: ${db.databaseName}, группа: ${config.group}`);

    const { inserted, batches } = await seedStudents(dao.collection, {
      count: COUNT,
      reset: true,
      batchSize: 500,
    });
    console.log(`[OK] Студенты: вставлено ${formatNumber(inserted)} за ${batches} пакет(ов)`);

    await db.collection('groups').deleteMany({});
    await db.collection('groups').insertMany(
      GROUPS.map((group) => ({ ...group, created_at: new Date().toISOString() })),
    );
    console.log(`[OK] Группы: ${GROUPS.map((group) => group.name).join(', ')}`);

    const [students, groups, indexes] = await Promise.all([
      dao.collection.countDocuments(),
      db.collection('groups').countDocuments(),
      dao.collection.indexes(),
    ]);
    console.log(`[OK] Итог: students=${students}, groups=${groups}, indexes=${indexes.length}`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exitCode = 1;
});
