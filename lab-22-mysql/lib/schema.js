'use strict';

const STUDENTS_TABLE = `
CREATE TABLE IF NOT EXISTS students (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  group_name VARCHAR(20) NOT NULL,
  course INT NOT NULL,
  grade DECIMAL(3,2) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_name_group (name, group_name),
  KEY idx_students_group (group_name),
  KEY idx_students_course (course),
  KEY idx_students_grade (grade)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const GROUPS_TABLE = `
CREATE TABLE IF NOT EXISTS groups_list (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(20) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_groups_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const MEMBERS_TABLE = `
CREATE TABLE IF NOT EXISTS group_members (
  id INT NOT NULL AUTO_INCREMENT,
  group_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_members_group (group_id),
  CONSTRAINT fk_members_group FOREIGN KEY (group_id)
    REFERENCES groups_list (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const TRANSACTION_TABLE = `
CREATE TABLE IF NOT EXISTS transaction_demo (
  id INT NOT NULL AUTO_INCREMENT,
  code VARCHAR(20) NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_transaction_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const BIG_DATA_TABLE = `
CREATE TABLE IF NOT EXISTS big_data (
  id INT NOT NULL AUTO_INCREMENT,
  n INT NOT NULL,
  payload VARCHAR(500) NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

/**
 * Creates the task 2 table.
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} db
 */
async function ensureStudents(db) {
  await db.query(STUDENTS_TABLE);
}

/**
 * Creates the groups table and inserts the default groups (idempotent).
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} db
 */
async function ensureGroups(db) {
  await db.query(GROUPS_TABLE);
  await db.query(
    `INSERT IGNORE INTO groups_list (name, description) VALUES
       ('478', 'Основная группа (вариант 7)'),
       ('477', 'Соседняя группа, курс 1-4'),
       ('476', 'Соседняя группа, курс 1-4')`,
  );
}

/**
 * Creates every table used by tasks 3-5.
 * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} db
 */
async function ensureLabSchema(db) {
  await ensureStudents(db);
  await ensureGroups(db);
  await db.query(MEMBERS_TABLE);
  await db.query(TRANSACTION_TABLE);
  await db.query(BIG_DATA_TABLE);
}

module.exports = {
  STUDENTS_TABLE,
  GROUPS_TABLE,
  MEMBERS_TABLE,
  TRANSACTION_TABLE,
  BIG_DATA_TABLE,
  ensureStudents,
  ensureGroups,
  ensureLabSchema,
};
