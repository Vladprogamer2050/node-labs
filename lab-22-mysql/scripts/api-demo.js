#!/usr/bin/env node
'use strict';

const { Logger } = require('../server/lib/logger');
const { DbMetrics } = require('../server/lib/metrics');
const { TTLCache } = require('../server/lib/cache');
const { createManagedPool } = require('../server/lib/db');
const { runUp } = require('../server/lib/migrate');
const { createApp } = require('../server/app');
const { seedStudents } = require('../lib/seed');
const { formatDuration } = require('../lib/format');
const { parseArgs } = require('../lib/args');

const args = parseArgs(process.argv.slice(2));
const only = typeof args.section === 'string' ? args.section : 'all';

/**
 * Starts the REST API on a free port, calls real endpoints and prints the
 * request/response pairs. `--section core|students|batch|groups` keeps each
 * console screenshot short; the default runs everything.
 */
async function main() {
  const logger = new Logger({ quiet: true });
  const metrics = new DbMetrics();
  const { pool } = createManagedPool({ logger, metrics });

  await runUp(pool);
  await seedStudents(pool, { count: 40, reset: true });

  const cache = new TTLCache({ ttl: 60 });
  const app = createApp({ pool, cache, metrics, logger });

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  /**
   * @param {string} method
   * @param {string} path
   * @param {object} [payload]
   */
  async function call(method, path, payload) {
    const started = process.hrtime.bigint();
    const response = await fetch(`${base}${path}`, {
      method,
      headers: payload ? { 'Content-Type': 'application/json' } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    return { status: response.status, headers: response.headers, body, ms };
  }

  /**
   * @param {string} title
   * @param {{ status: number, ms: number, headers: Headers, body: any }} result
   * @param {(body: any) => any} [pick]
   * @param {boolean} [pretty]
   */
  function print(title, result, pick, pretty) {
    console.log(`\n=== ${title} ===`);
    console.log(`${result.status} ${formatDuration(result.ms)}`);
    if (result.headers.get('x-cache')) console.log(`X-Cache: ${result.headers.get('x-cache')}`);
    if (result.headers.get('location')) console.log(`Location: ${result.headers.get('location')}`);
    const body = pick ? pick(result.body) : result.body;
    console.log(JSON.stringify(body, null, pretty ? 2 : undefined));
  }

  function wanted(section) {
    return only === 'all' || only === section;
  }

  console.log('=== Лабораторная работа 22, задание 5: REST API ===');
  console.log('Группа: 478, вариант 7');
  console.log(`Сервер: ${base}`);

  if (wanted('core')) {
    print('GET /api/health', await call('GET', '/api/health'));
    print('GET /api/students?limit=3 (первый запрос)', await call('GET', '/api/students?limit=3'), (body) => ({
      data: body.data.map((row) => `${row.id}: ${row.name} (${row.group_name})`),
      pagination: body.pagination,
    }));
    print('GET /api/students?limit=3 (повтор, кэш)', await call('GET', '/api/students?limit=3'), (body) => ({
      data: body.data.length,
      pagination: body.pagination,
    }));
    print('GET /api/students/stats', await call('GET', '/api/students/stats'), (body) => ({
      total: body.data.total,
      avgGrade: body.data.avgGrade,
      minGrade: body.data.minGrade,
      maxGrade: body.data.maxGrade,
      byGroup: body.data.byGroup.map((row) => `${row.group_name}:${row.count}`).join(' '),
      byCourse: body.data.byCourse.map((row) => `${row.course}:${row.count}`).join(' '),
    }));
  }

  if (wanted('students')) {
    const created = await call('POST', '/api/students', {
      name: 'Демонов Артём',
      group_name: '478',
      course: 2,
      grade: 4.6,
    });
    print('POST /api/students (корректные данные)', created);

    print(
      'POST /api/students (некорректные данные)',
      await call('POST', '/api/students', { name: 'И', group_name: '12', course: 9, grade: 6 }),
      (body) => body.error,
      true,
    );

    print(
      `PUT /api/students/${created.body.data.id} (частичное обновление)`,
      await call('PUT', `/api/students/${created.body.data.id}`, { course: 3, grade: 5.0 }),
    );

    print(
      `DELETE /api/students/${created.body.data.id}`,
      await call('DELETE', `/api/students/${created.body.data.id}`),
    );
    print(
      `GET /api/students/${created.body.data.id} (после удаления)`,
      await call('GET', `/api/students/${created.body.data.id}`),
    );
  }

  if (wanted('batch')) {
    print(
      'POST /api/students/batch (2 студента, одна транзакция)',
      await call('POST', '/api/students/batch', {
        students: [
          { name: 'Пакетов Пётр', group_name: '478', course: 1, grade: 4.1 },
          { name: 'Пакетова Анна', group_name: '478', course: 1, grade: 4.7 },
        ],
      }),
    );

    const before = (await call('GET', '/api/students/stats')).body.data.total;
    print(
      'POST /api/students/batch (дубликат -> rollback)',
      await call('POST', '/api/students/batch', {
        students: [
          { name: 'Дубликатов Иван', group_name: '478', course: 2, grade: 3.9 },
          { name: 'Дубликатов Иван', group_name: '478', course: 2, grade: 4.0 },
        ],
      }),
    );
    const after = (await call('GET', '/api/students/stats')).body.data.total;
    console.log(`\n[OK] Всего до/после неудачного пакета: ${before} / ${after}`);

    print('GET /api/metrics', await call('GET', '/api/metrics'), (body) => ({
      queries: body.data.queries,
      errors: body.data.errors,
      avgTime: body.data.avgTime,
      maxTime: body.data.maxTime,
      byType: body.data.byType,
      cacheHitRate: body.data.cacheHitRate,
    }));
  }

  if (wanted('groups')) {
    const groups = await call('GET', '/api/groups');
    print('GET /api/groups', groups, (body) =>
      body.data.map((group) => `${group.id}: ${group.name} (${group.students} студентов)`));

    const main478 = groups.body.data.find((group) => group.name === '478');
    print(
      `GET /api/groups/${main478.id}/students?limit=4`,
      await call('GET', `/api/groups/${main478.id}/students?limit=4`),
      (body) => ({
        group: { id: body.group.id, name: body.group.name },
        data: body.data.map((row) => `${row.id}: ${row.name}`),
        pagination: { total: body.pagination.total, pages: body.pagination.pages },
      }),
    );

    print('GET /api/cache/stats', await call('GET', '/api/cache/stats'));
    print('GET /api/unknown (404)', await call('GET', '/api/unknown'));
  }

  await new Promise((resolve) => server.close(resolve));
  await pool.end();
  console.log('\n[OK] Демонстрация завершена, сервер и пул закрыты');
}

main().catch((error) => {
  console.error(`[FAIL] ${error.message}`);
  process.exitCode = 1;
});
