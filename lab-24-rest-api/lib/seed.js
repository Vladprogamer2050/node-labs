'use strict';

const FIRST_NAMES = [
  'Иван', 'Мария', 'Пётр', 'Анна', 'Сергей', 'Елена', 'Дмитрий', 'Ольга', 'Алексей', 'Наталья',
  'Никита', 'Екатерина', 'Павел', 'Татьяна', 'Андрей', 'Ирина', 'Михаил', 'Светлана', 'Артём', 'Юлия',
];

const LAST_NAMES = [
  'Иванов', 'Смирнова', 'Петров', 'Кузнецова', 'Сидоров', 'Волкова', 'Морозов', 'Новикова', 'Фёдоров', 'Соколова',
  'Попов', 'Лебедева', 'Козлов', 'Павлова', 'Семёнов', 'Голубева', 'Виноградов', 'Богданова', 'Воробьёв', 'Орлова',
];

const GROUPS = ['478', '477', '476', '475'];

/**
 * @param {number} index
 * @returns {string}
 */
function fullName(index) {
  const first = FIRST_NAMES[(index * 7 + Math.floor(index / FIRST_NAMES.length)) % FIRST_NAMES.length];
  return `${LAST_NAMES[index % LAST_NAMES.length]} ${first}`;
}

/**
 * Builds a deterministic set of users. The first three accounts are stable so
 * the demos and screenshots always log in with the same credentials.
 * @param {number} count
 * @param {{ user: string, admin: string, moderator: string }} hashes
 * @returns {object[]}
 */
function generateUsers(count, hashes) {
  const total = Math.max(Number(count) || 100, 3);
  const base = Date.UTC(2026, 0, 1, 9, 0, 0);
  const users = [];

  for (let index = 0; index < total; index += 1) {
    let email = `user478_${String(index).padStart(2, '0')}@example.com`;
    let role = 'user';
    let password_hash = hashes.user;

    if (index === 0) {
      email = 'admin@example.com';
      role = 'admin';
      password_hash = hashes.admin;
    } else if (index === 1) {
      email = 'moderator@example.com';
      role = 'moderator';
      password_hash = hashes.moderator;
    } else if (index === 2) {
      email = 'ivanov@example.com';
    }

    users.push({
      name: index === 0 ? 'Администратор Системы' : fullName(index),
      email,
      group_name: GROUPS[index % GROUPS.length],
      age: 17 + (index % 12),
      course: 1 + (Math.floor(index / GROUPS.length) % 4),
      role,
      email_notifications: index % 3 !== 0,
      password_hash,
      created_at: new Date(base + index * 86_400_000).toISOString(),
      updated_at: new Date(base + index * 86_400_000).toISOString(),
    });
  }

  return users;
}

module.exports = { generateUsers, fullName, GROUPS, FIRST_NAMES, LAST_NAMES };
