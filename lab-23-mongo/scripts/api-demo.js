#!/usr/bin/env node
'use strict';

/**
 * Starts the API on a free port, sends real HTTP requests and prints status,
 * selected headers and a compact JSON body. Used for the lab screenshots.
 *
 * Usage: node scripts/api-demo.js --section core|students|batch|groups|changes
 */

const { startServer } = require('../server');

const sectionArg = process.argv.find((arg) => arg.startsWith('--section'));
const sectionValue = sectionArg
  ? sectionArg.includes('=') ? sectionArg.split('=')[1] : process.argv[process.argv.indexOf(sectionArg) + 1]
  : null;
const section = process.env.SECTION || sectionValue || 'all';

function short(value, limit = 110) {
  const text = JSON.stringify(value);
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

/**
 * @param {string} base
 * @param {string} method
 * @param {string} path
 * @param {{ body?: object, headers?: object }} [options]
 */
async function request(base, method, path, options = {}) {
  const started = process.hrtime.bigint();
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  const text = await response.text();
  let body = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  const cache = response.headers.get('x-cache');
  console.log(
    `${method.padEnd(6)} ${path} -> ${response.status} ${ms.toFixed(0)}ms` +
      (cache ? ` X-Cache=${cache}` : ''),
  );
  if (body !== null) console.log(`       ${short(body)}`);
  return { status: response.status, body, headers: response.headers };
}

const show = (name) => section === 'all' || section === name;

async function main() {
  const instance = await startServer({ port: 0, wsPort: 0, quiet: true });
  const base = `http://127.0.0.1:${instance.port}/api`;
  const { db } = instance;

  try {
    console.log(`=== Лабораторная работа №23, задание 5: REST API ===`);
    console.log(`Сервер: ${base} (временный порт), база: ${db.databaseName}\n`);

    const students = db.collection('students');
    const created = [];

    if (show('core')) {
      console.log('--- health, metrics, cache ---');
      await request(base, 'GET', '/health');
      await request(base, 'GET', '/students?limit=2');
      await request(base, 'GET', '/students?limit=2');
      await request(base, 'GET', '/students/stats');
      await request(base, 'GET', '/cache/stats');
    }

    if (show('students')) {
      console.log('\n--- создание, чтение, обновление, удаление ---');
      const create = await request(base, 'POST', '/students', {
        body: { name: 'Демо Студент', group_name: '478', course: 2, grade: 4.2 },
      });
      if (create.body && create.body.data) created.push(create.body.data._id);
      const id = created[0];

      await request(base, 'GET', `/students/${id}`);
      await request(base, 'GET', `/students/${id}`);
      await request(base, 'PUT', `/students/${id}`, { body: { grade: 4.9 } });

      console.log('\n--- валидация и ошибки ---');
      await request(base, 'POST', '/students', { body: { name: 'X', group_name: 'ББМО', course: 9 } });
      await request(base, 'GET', '/students/000000000000000000000000');
      await request(base, 'GET', '/students/not-an-object-id');

      await request(base, 'DELETE', `/students/${id}`);
      await request(base, 'GET', `/students/${id}`);
    }

    if (show('groups')) {
      console.log('\n--- группы и поиск ---');
      await request(base, 'GET', '/groups');
      await request(base, 'GET', '/groups/478/students?limit=3');
      await request(base, 'GET', '/groups/999/students');
      await request(base, 'GET', '/students/search?q=Иван&limit=3');
      await request(base, 'GET', '/students?group_name=478&grade_min=4.5&sort=grade&order=desc&limit=3');
    }

    if (show('batch')) {
      console.log('\n--- пакетная вставка в транзакции ---');
      const batch = await request(base, 'POST', '/students/batch', {
        body: {
          students: [
            { name: 'Пакет Один', group_name: '478', course: 1, grade: 4.0, email: 'batch.one@example.com' },
            { name: 'Пакет Два', group_name: '477', course: 2, grade: 3.9, email: 'batch.two@example.com' },
            { name: 'Пакет Три', group_name: '476', course: 3, grade: 4.6, email: 'batch.three@example.com' },
          ],
        },
      });
      created.push(...((batch.body && batch.body.ids) || []));

      console.log('\n--- откат пакета при дубликате email ---');
      const duplicateEmail = 'existing.rollback@example.com';
      await students.deleteMany({ email: duplicateEmail });
      await students.insertOne({
        name: 'Существующий Студент',
        group_name: '478',
        course: 1,
        grade: 4,
        email: duplicateEmail,
      });
      const before = await students.countDocuments();
      const rollback = await request(base, 'POST', '/students/batch', {
        body: {
          students: [
            { name: 'Откат Один', group_name: '478', course: 1, email: 'rollback.one@example.com' },
            { name: 'Откат Два', group_name: '478', course: 1, email: duplicateEmail },
          ],
        },
      });
      const after = await students.countDocuments();
      console.log(`       документов было ${before}, стало ${after} (ответ ${rollback.status})`);
      console.log(`       первый документ не сохранён: ${!(await students.findOne({ email: 'rollback.one@example.com' }))}`);
      await students.deleteMany({ email: duplicateEmail });

      console.log('\n--- метрики после серии запросов ---');
      await request(base, 'GET', '/metrics');
    }

    if (show('changes')) {
      console.log('\n--- change stream через REST ---');
      await students.insertOne({
        name: 'Стрим Событие',
        group_name: '478',
        course: 4,
        grade: 5,
        email: `stream.${Date.now()}@example.com`,
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      await request(base, 'GET', '/changes');

      console.log('\n--- метрики и кэш ---');
      await request(base, 'GET', '/students?limit=1');
      await request(base, 'GET', '/metrics');
      await request(base, 'GET', '/cache/stats');
    }

    if (created.length > 0) {
      await students.deleteMany({ _id: { $in: created } });
    }
  } finally {
    await db.collection('students').deleteMany({ name: /^Пакет|^Откат|^Стрим|^Демо/ });
    await db.collection('students').deleteMany({ email: 'existing.rollback@example.com' });
    await instance.stop();
    console.log('\n[OK] Сервер остановлен, соединения закрыты');
  }
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exitCode = 1;
});
