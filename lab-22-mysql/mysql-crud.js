#!/usr/bin/env node
'use strict';

const config = require('./config');
const { createPool } = require('./db');
const { ensureStudents } = require('./lib/schema');
const { printError } = require('./lib/errors');
const { printTable } = require('./lib/format');

const DEMO_STUDENTS = [
  { name: 'Иванов Иван', group_name: config.group, course: 2, grade: 4.5 },
  { name: 'Петрова Мария', group_name: config.group, course: 2, grade: 3.8 },
  { name: 'Сидоров Пётр', group_name: config.group, course: 1, grade: 4.2 },
  { name: 'Смирнова Анна', group_name: '477', course: 3, grade: 5.0 },
];

async function resetStudents(pool) {
  await pool.query('DELETE FROM students');
  console.log('Таблица students очищена (AUTO_INCREMENT сохраняется)');
}

async function demoInsert(pool) {
  console.log('=== INSERT (Create) ===');

  const first = DEMO_STUDENTS[0];
  const [single] = await pool.execute(
    'INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)',
    [first.name, first.group_name, first.course, first.grade],
  );
  console.log(`[OK] Одиночная вставка: insertId=${single.insertId}, affectedRows=${single.affectedRows}`);

  const rest = DEMO_STUDENTS.slice(1).map((student) => [
    student.name,
    student.group_name,
    student.course,
    student.grade,
  ]);
  const [many] = await pool.query(
    'INSERT INTO students (name, group_name, course, grade) VALUES ?',
    [rest],
  );
  console.log(`[OK] Множественная вставка: insertId=${many.insertId}, affectedRows=${many.affectedRows}`);
  console.log(`[OK] Всего добавлено: ${single.affectedRows + many.affectedRows} студента`);
}

async function demoSelect(pool) {
  console.log('=== SELECT (Read) ===');

  const [all] = await pool.query(
    'SELECT id, name, group_name, course, grade FROM students ORDER BY id',
  );
  console.log('Все студенты:');
  printTable([
    { key: 'id', label: 'id', width: 3, align: 'right' },
    { key: 'name', label: 'name', width: 16 },
    { key: 'group_name', label: 'group', width: 6 },
    { key: 'course', label: 'course', width: 6, align: 'right' },
    { key: 'grade', label: 'grade', width: 5, align: 'right' },
  ], all.map((row) => ({ ...row, grade: Number(row.grade).toFixed(2) })));

  const [group] = await pool.execute(
    'SELECT id, name, grade FROM students WHERE group_name = ? ORDER BY grade DESC',
    [config.group],
  );
  console.log(`Студенты группы ${config.group} (сортировка по grade):`);
  printTable([
    { key: 'id', label: 'id', width: 3, align: 'right' },
    { key: 'name', label: 'name', width: 16 },
    { key: 'grade', label: 'grade', width: 5, align: 'right' },
  ], group.map((row) => ({ ...row, grade: Number(row.grade).toFixed(2) })));

  const [page] = await pool.query(
    'SELECT id, name FROM students ORDER BY id LIMIT ? OFFSET ?',
    [2, 1],
  );
  console.log('Пагинация LIMIT 2 OFFSET 1:');
  printTable([
    { key: 'id', label: 'id', width: 3, align: 'right' },
    { key: 'name', label: 'name', width: 16 },
  ], page);
}

async function demoUpdate(pool) {
  console.log('=== UPDATE ===');

  const [first] = await pool.execute(
    'UPDATE students SET grade = ? WHERE id = ?',
    [4.8, 1],
  );
  console.log(`[OK] Изменение оценки id=1: affectedRows=${first.affectedRows}, changedRows=${first.changedRows}`);

  const [again] = await pool.execute(
    'UPDATE students SET grade = ? WHERE id = ?',
    [4.8, 1],
  );
  console.log(`[OK] Повторное изменение: affectedRows=${again.affectedRows}, changedRows=${again.changedRows}`);
  console.log('  affectedRows=1, changedRows=0 — строка найдена, но значение не изменилось');
}

async function demoDelete(pool) {
  console.log('=== DELETE ===');

  const [result] = await pool.execute('DELETE FROM students WHERE id = ?', [2]);
  console.log(`[OK] Удаление id=2: affectedRows=${result.affectedRows}`);

  const [missing] = await pool.execute('DELETE FROM students WHERE id = ?', [9999]);
  console.log(`[OK] Удаление несуществующего id=9999: affectedRows=${missing.affectedRows}`);
}

async function demoInjection(pool) {
  console.log('=== SQL-инъекция и подготовленные выражения ===');
  const attack = "' OR '1'='1";
  console.log(`Ввод: ${attack}`);

  const unsafeSql = `SELECT id, name FROM students WHERE name = '${attack}'`;
  console.log(`Уязвимый запрос: ${unsafeSql}`);
  const [unsafe] = await pool.query(unsafeSql);
  console.log(`[WARN] Конкатенация вернула строк: ${unsafe.length} — инъекция сработала`);

  const [safe] = await pool.execute(
    'SELECT id, name FROM students WHERE name = ?',
    [attack],
  );
  console.log(`[OK] Подготовленное выражение вернуло строк: ${safe.length} — ввод стал литералом`);

  const drop = "'; DROP TABLE students; --";
  const [dropRows] = await pool.execute(
    'SELECT COUNT(*) AS total FROM students WHERE name = ?',
    [drop],
  );
  const [table] = await pool.query("SHOW TABLES LIKE 'students'");
  console.log(`[OK] Строка ${JSON.stringify(drop)} обработана как литерал, совпадений: ${dropRows[0].total}`);
  console.log(`[OK] Таблица students существует: ${table.length === 1}`);
}

async function main() {
  console.log(`=== Лабораторная работа №${config.lab}, задание 2 (группа ${config.group}) ===`);
  const pool = createPool({}, (error) => printError('Пул', error));

  try {
    await ensureStudents(pool);
    console.log(`[OK] Таблица students готова (${config.db.database})`);
    await resetStudents(pool);
    await demoInsert(pool);
    await demoSelect(pool);
    await demoUpdate(pool);
    await demoDelete(pool);
    await demoInjection(pool);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  printError('Критическая ошибка', error);
  process.exitCode = 1;
});
