#!/usr/bin/env node
'use strict';

const config = require('./config');
const { createPool } = require('./db');
const { ensureStudents } = require('./lib/schema');
const { seedStudents } = require('./lib/seed');
const { printError } = require('./lib/errors');
const { printTable } = require('./lib/format');
const { parseArgs } = require('./lib/args');
const { StudentDAO } = require('./dao/StudentDAO');

const limit = 5;
const args = parseArgs(process.argv.slice(2));
// `--part read` / `--part write` split the demo into two console screens.
const part = args.part === 'read' || args.part === 'write' ? args.part : 'all';
const showRead = part === 'all' || part === 'read';
const showWrite = part === 'all' || part === 'write';

/**
 * @param {object[]} rows
 */
function printStudents(rows) {
  printTable(
    [
      { key: 'id', label: 'id', width: 4, align: 'right' },
      { key: 'name', label: 'name', width: 20 },
      { key: 'group_name', label: 'group', width: 6 },
      { key: 'course', label: 'course', width: 6, align: 'right' },
      { key: 'grade', label: 'grade', width: 5, align: 'right' },
    ],
    rows.map((row) => ({
      ...row,
      grade: row.grade === null ? 'NULL' : Number(row.grade).toFixed(2),
    })),
  );
}

/**
 * @param {Error & { details?: Record<string, string> }} error
 */
function printValidationError(error) {
  const details = Object.entries(error.details || {})
    .map(([field, message]) => `${field}: ${message}`)
    .join('; ');
  console.log(`[FAIL] ${error.message}: ${details}`);
}

async function main() {
  const pool = createPool({}, (error) => printError('Пул', error));

  try {
    await ensureStudents(pool);
    const dao = new StudentDAO(pool);

    console.log(`=== Задание 4: StudentDAO (группа ${config.group}) ===`);
    console.log(`База данных: ${config.db.database}`);
    console.log(`Студент: ${config.student.fullName}\n`);

    console.log('--- Подготовка данных ---');
    const seeded = await seedStudents(pool, { count: 99, reset: true });
    console.log(`[OK] Таблица очищена и заполнена: ${seeded.total} студентов\n`);

    const created = await dao.create({
      name: 'Евдокимов Владислав',
      group_name: config.group,
      course: 2,
      grade: 4.7,
    });

    if (showRead) {
      console.log('--- Создание с валидацией ---');
      console.log(
        `[OK] Создан: id=${created.id}, name=${created.name}, ` +
          `group=${created.group_name}, grade=${Number(created.grade).toFixed(2)}`,
      );

      for (const invalid of [
        { name: 'И', group_name: config.group, course: 2, grade: 4.5 },
        { name: 'Петров Пётр', group_name: '12', course: 2, grade: 4.5 },
        { name: 'Сидоров Олег', group_name: config.group, course: 7, grade: 4.5 },
        { name: 'Смирнов Анна', group_name: config.group, course: 2, grade: 6 },
      ]) {
        try {
          await dao.create(invalid);
          console.log('[FAIL] Некорректные данные были приняты');
        } catch (error) {
          printValidationError(error);
        }
      }

      console.log('\n--- Пагинация ---');
      for (const offset of [0]) {
        const page = await dao.findAll({ limit, offset, sort: 'id', order: 'asc' });
        console.log(
          `findAll({ limit: ${limit}, offset: ${offset} }): всего ${page.total}, ` +
            `страница ${offset / limit + 1}/${page.pages}`,
        );
        printStudents(page.data);
      }

      console.log('--- Фильтры ---');
      const byGroupCourse = await dao.findAll({
        group_name: config.group,
        course: 2,
        limit,
        sort: 'grade',
        order: 'desc',
      });
      console.log(`group_name="${config.group}", course=2: найдено ${byGroupCourse.total}`);
      printStudents(byGroupCourse.data);

      const byGrade = await dao.findAll({
        grade_min: 4.0,
        grade_max: 5.0,
        limit,
        sort: 'grade',
        order: 'desc',
      });
      console.log(`grade_min=4.0, grade_max=5.0: найдено ${byGrade.total}`);
      printStudents(byGrade.data);
    }

    if (showWrite) {
      console.log('\n--- Сортировка ---');
      const byNameDesc = await dao.findAll({ limit: 3, sort: 'name', order: 'desc' });
      console.log('Сортировка по имени (Z-A):');
      printStudents(byNameDesc.data);

      const byGradeDesc = await dao.findAll({ limit: 3, sort: 'grade', order: 'desc' });
      console.log('Сортировка по оценке (по убыванию):');
      printStudents(byGradeDesc.data);

      console.log('--- Поиск ---');
      const found = await dao.search('Иван', 5);
      console.log(`search("Иван"): найдено ${found.length}`);
      printStudents(found);

      console.log('--- Обновление ---');
      const updated = await dao.update(created.id, { grade: 5.0, course: 3 });
      console.log(
        `[OK] Обновлён id=${updated.id}: course=${updated.course}, ` +
          `grade=${Number(updated.grade).toFixed(2)}`,
      );
      const missing = await dao.update(999999, { grade: 4.0 });
      console.log(`[OK] Обновление несуществующего id=999999: ${missing === null ? 'null' : 'строка'}`);

      console.log('--- Статистика ---');
      const stats = await dao.getStats();
      console.log(`Всего студентов: ${stats.total}`);
      console.log(`Средний балл: ${stats.avgGrade}`);
      console.log(`Минимальная оценка: ${stats.minGrade}`);
      console.log(`Максимальная оценка: ${stats.maxGrade}`);
      console.log(
        'По группам: ' + stats.byGroup.map((row) => `${row.group_name}: ${row.count}`).join(', '),
      );
      console.log(
        'По курсам: ' + stats.byCourse.map((row) => `${row.course}: ${row.count}`).join(', '),
      );

      console.log('--- Удаление ---');
      console.log(`[OK] Удаление id=${created.id}: ${await dao.delete(created.id)}`);
      console.log(`[OK] Повторное удаление id=${created.id}: ${await dao.delete(created.id)}`);

      const [[final]] = await pool.query('SELECT COUNT(*) AS total FROM students');
      console.log(`\n[OK] В таблице осталось ${final.total} студентов для задания 5`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  printError('Критическая ошибка', error);
  process.exitCode = 1;
});
