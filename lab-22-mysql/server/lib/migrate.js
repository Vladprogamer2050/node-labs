'use strict';

const fs = require('node:fs');
const path = require('node:path');

const config = require('../../config');
const { createPool } = require('../../db');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');
const MIGRATION_TABLE = `
CREATE TABLE IF NOT EXISTS migrations (
  id VARCHAR(100) NOT NULL,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

/**
 * Splits a migration file into the up and down parts.
 * @param {string} content
 * @returns {{ up: string, down: string }}
 */
function splitMigration(content) {
  const marker = /^\s*--\s*\+down\s*$/im;
  const match = marker.exec(content);
  if (!match) return { up: content, down: '' };
  return {
    up: content.slice(0, match.index),
    down: content.slice(match.index + match[0].length),
  };
}

/**
 * Splits SQL text into separate statements, ignoring semicolons inside
 * quotes, backticks and comments.
 * @param {string} sql
 * @returns {string[]}
 */
function splitStatements(sql) {
  const statements = [];
  let current = '';
  let quote = null;

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index];
    const next = sql[index + 1];

    if (quote) {
      current += char;
      if (char === '\\' && quote !== '`') {
        current += next || '';
        index += 1;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      current += char;
      continue;
    }

    if (char === '-' && next === '-') {
      while (index < sql.length && sql[index] !== '\n') index += 1;
      current += '\n';
      continue;
    }

    if (char === '/' && next === '*') {
      index += 2;
      while (index < sql.length && !(sql[index] === '*' && sql[index + 1] === '/')) index += 1;
      index += 1;
      continue;
    }

    if (char === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
      continue;
    }

    current += char;
  }

  if (current.trim()) statements.push(current.trim());
  return statements;
}

/**
 * Reads and parses every migration file in lexical order.
 * @param {string} [dir]
 * @returns {{ id: string, file: string, up: string[], down: string[] }[]}
 */
function listMigrations(dir = MIGRATIONS_DIR) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((file) => {
      const content = fs.readFileSync(path.join(dir, file), 'utf8');
      const parts = splitMigration(content);
      return {
        id: file.replace(/\.sql$/, ''),
        file,
        up: splitStatements(parts.up),
        down: splitStatements(parts.down),
      };
    });
}

/**
 * @param {import('mysql2/promise').Pool} db
 */
async function ensureMigrationsTable(db) {
  await db.query(MIGRATION_TABLE);
}

/**
 * @param {import('mysql2/promise').Pool} db
 * @returns {Promise<string[]>}
 */
async function appliedIds(db) {
  const [rows] = await db.query('SELECT id FROM migrations ORDER BY id');
  return rows.map((row) => row.id);
}

/**
 * Applies every pending migration in lexical order.
 * @param {import('mysql2/promise').Pool} db
 * @param {{ dir?: string }} [options]
 * @returns {Promise<{ applied: string[], total: number }>}
 */
async function runUp(db, options = {}) {
  const migrations = listMigrations(options.dir);
  await ensureMigrationsTable(db);
  const applied = new Set(await appliedIds(db));
  const pending = migrations.filter((migration) => !applied.has(migration.id));
  const done = [];

  for (const migration of pending) {
    const connection = await db.getConnection();
    try {
      for (const statement of migration.up) {
        await connection.query(statement);
      }
      await connection.query('INSERT INTO migrations (id) VALUES (?)', [migration.id]);
      done.push(migration.id);
    } finally {
      connection.release();
    }
  }

  return { applied: done, total: migrations.length };
}

/**
 * Rolls back the most recently applied migration.
 * @param {import('mysql2/promise').Pool} db
 * @param {{ dir?: string }} [options]
 * @returns {Promise<{ rolledBack: string|null }>}
 */
async function runDown(db, options = {}) {
  const migrations = listMigrations(options.dir);
  await ensureMigrationsTable(db);
  const [[last]] = await db.query(
    'SELECT id FROM migrations ORDER BY applied_at DESC, id DESC LIMIT 1',
  );
  if (!last) return { rolledBack: null };

  const migration = migrations.find((item) => item.id === last.id);
  if (!migration) {
    throw new Error(`Файл миграции не найден: ${last.id}`);
  }
  if (migration.down.length === 0) {
    throw new Error(`У миграции ${migration.id} нет секции -- +down`);
  }

  const connection = await db.getConnection();
  try {
    for (const statement of migration.down) {
      await connection.query(statement);
    }
    await connection.query('DELETE FROM migrations WHERE id = ?', [migration.id]);
  } finally {
    connection.release();
  }

  return { rolledBack: migration.id };
}

async function main() {
  const action = process.argv[2] || 'up';
  const pool = createPool();

  try {
    if (action === 'up') {
      const result = await runUp(pool);
      console.log(`[OK] Миграции применены: ${result.applied.length} из ${result.total}`);
      result.applied.forEach((id) => console.log(`  + ${id}`));
    } else if (action === 'down') {
      const result = await runDown(pool);
      console.log(result.rolledBack ? `[OK] Откат выполнен: ${result.rolledBack}` : '[OK] Нечего откатывать');
    } else {
      console.error('Использование: node server/lib/migrate.js [up|down]');
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[FAIL] ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  MIGRATIONS_DIR,
  MIGRATION_TABLE,
  splitMigration,
  splitStatements,
  listMigrations,
  ensureMigrationsTable,
  appliedIds,
  runUp,
  runDown,
};
