'use strict';

const FIRST_NAMES = [
  'Иван', 'Мария', 'Пётр', 'Анна', 'Олег', 'Елена',
  'Дмитрий', 'Ольга', 'Сергей', 'Татьяна', 'Алексей', 'Наталья',
  'Андрей', 'Ирина', 'Михаил', 'Светлана', 'Павел', 'Юлия',
  'Никита', 'Екатерина',
];

const LAST_NAMES = [
  'Иванов', 'Петров', 'Сидоров', 'Смирнов', 'Кузнецов',
  'Попов', 'Васильев', 'Новиков', 'Морозов', 'Волков',
  'Соколов', 'Михайлов', 'Фёдоров', 'Орлов', 'Киселёв',
  'Макаров', 'Андреев', 'Ковалёв', 'Ильин', 'Гусев',
];

const FEMALE_NAMES = new Set([
  'Мария', 'Анна', 'Елена', 'Ольга', 'Татьяна', 'Наталья',
  'Ирина', 'Светлана', 'Юлия', 'Екатерина',
]);

const DEFAULT_GROUPS = ['478', '477', '476'];

/**
 * Builds a deterministic list of students for the demo data set.
 *
 * The same arguments always produce the same rows, so screenshots and tests
 * are reproducible. Group 478 gets the largest share; names are unique for the
 * first 100 rows and respect the grammatical gender.
 *
 * @param {{ count?: number, seed?: number, groups?: string[] }} [options]
 * @returns {{ name: string, group_name: string, course: number, grade: number|null }[]}
 */
function generateStudents(options = {}) {
  const count = Number.isInteger(options.count) ? options.count : 100;
  const seed = Number.isInteger(options.seed) ? options.seed : 478;
  const groups = options.groups && options.groups.length ? options.groups : DEFAULT_GROUPS;

  const students = [];
  for (let index = 0; index < count; index += 1) {
    const firstName = FIRST_NAMES[(index * 7 + seed) % FIRST_NAMES.length];
    const lastName = LAST_NAMES[(index * 11 + Math.floor(index / FIRST_NAMES.length) * 3 + seed) % LAST_NAMES.length];
    const lastNameForGender = FEMALE_NAMES.has(firstName) ? `${lastName}а` : lastName;

    // 478 -> 3/8, 477 -> 3/8, 476 -> 2/8 of the rows.
    const bucket = index % 8;
    const groupIndex = bucket < 3 ? 0 : bucket < 6 ? 1 : 2;
    const group = groups[groupIndex % groups.length];

    // 2.5 .. 5.0, every 17th row has no grade.
    const grade = index % 17 === 16 ? null : Number((2.5 + ((index * 37 + seed) % 26) / 10).toFixed(1));

    students.push({
      name: `${lastNameForGender} ${firstName}`,
      group_name: group,
      course: (index % 4) + 1,
      grade,
    });
  }

  return students;
}

/**
 * Inserts generated students into the students table in batches.
 *
 * @param {import('mysql2/promise').Pool} pool
 * @param {{
 *   count?: number,
 *   seed?: number,
 *   groups?: string[],
 *   reset?: boolean,
 *   batchSize?: number,
 *   onProgress?: (inserted: number, total: number) => void,
 * }} [options]
 * @returns {Promise<{ total: number, batches: number }>}
 */
async function seedStudents(pool, options = {}) {
  const count = Number.isInteger(options.count) ? options.count : 100;
  const batchSize = Number.isInteger(options.batchSize) ? options.batchSize : 50;
  const reset = options.reset !== false;
  const students = generateStudents(options);

  if (reset) {
    // TRUNCATE also resets AUTO_INCREMENT, unlike DELETE.
    await pool.query('TRUNCATE TABLE students');
  }

  let inserted = 0;
  let batches = 0;
  for (let offset = 0; offset < students.length; offset += batchSize) {
    const chunk = students.slice(offset, offset + batchSize);
    const rows = chunk.map((student) => [
      student.name,
      student.group_name,
      student.course,
      student.grade,
    ]);
    await pool.query(
      'INSERT INTO students (name, group_name, course, grade) VALUES ?',
      [rows],
    );
    inserted += rows.length;
    batches += 1;
    if (typeof options.onProgress === 'function') options.onProgress(inserted, students.length);
  }

  return { total: inserted, batches };
}

module.exports = { FIRST_NAMES, LAST_NAMES, DEFAULT_GROUPS, generateStudents, seedStudents };
