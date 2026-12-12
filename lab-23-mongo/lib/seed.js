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
const BASE_DATE = Date.UTC(2026, 0, 1, 0, 0, 0);

/**
 * Builds a deterministic list of student documents. The same options always
 * produce the same rows, which keeps screenshots and tests reproducible.
 * @param {{ count?: number, seed?: number, groups?: string[] }} [options]
 * @returns {{ name: string, group_name: string, course: number, grade: number|null, email: string, created_at: string }[]}
 */
function generateStudents(options = {}) {
  const count = Number.isInteger(options.count) ? options.count : 100;
  const seed = Number.isInteger(options.seed) ? options.seed : 478;
  const groups = options.groups && options.groups.length ? options.groups : DEFAULT_GROUPS;

  const students = [];
  for (let index = 0; index < count; index += 1) {
    const firstName = FIRST_NAMES[(index * 7 + seed) % FIRST_NAMES.length];
    const lastName = LAST_NAMES[(index * 11 + Math.floor(index / FIRST_NAMES.length) * 3 + seed) % LAST_NAMES.length];
    const surname = FEMALE_NAMES.has(firstName) ? `${lastName}а` : lastName;

    const bucket = index % 8;
    const groupIndex = bucket < 3 ? 0 : bucket < 6 ? 1 : 2;
    const grade = index % 17 === 16 ? null : Number((2.5 + ((index * 37 + seed) % 26) / 10).toFixed(1));

    students.push({
      name: `${surname} ${firstName}`,
      group_name: groups[groupIndex % groups.length],
      course: (index % 4) + 1,
      grade,
      email: `student${seed}_${index}@example.com`,
      created_at: new Date(BASE_DATE + index * 60_000).toISOString(),
    });
  }

  return students;
}

/**
 * Inserts documents in batches. `reset` drops the collection first so the demo
 * always starts from a known state.
 * @param {import('mongodb').Collection} collection
 * @param {{ count?: number, seed?: number, groups?: string[], reset?: boolean, batchSize?: number, onProgress?: (done: number, total: number) => void }} [options]
 * @returns {Promise<{ inserted: number, batches: number }>}
 */
async function seedStudents(collection, options = {}) {
  const count = Number.isInteger(options.count) ? options.count : 100;
  const batchSize = Number.isInteger(options.batchSize) ? options.batchSize : 1000;
  const reset = options.reset !== false;
  const students = generateStudents({ ...options, count });

  if (reset) {
    await collection.deleteMany({});
  }

  let inserted = 0;
  let batches = 0;
  for (let offset = 0; offset < students.length; offset += batchSize) {
    const chunk = students.slice(offset, offset + batchSize);
    const result = await collection.insertMany(chunk, { ordered: true });
    inserted += result.insertedCount;
    batches += 1;
    if (typeof options.onProgress === 'function') options.onProgress(inserted, students.length);
  }

  return { inserted, batches };
}

module.exports = { FIRST_NAMES, LAST_NAMES, DEFAULT_GROUPS, generateStudents, seedStudents };
