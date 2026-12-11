'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  splitMigration,
  splitStatements,
  listMigrations,
} = require('../server/lib/migrate');

test('splitMigration separates up and down sections', () => {
  const { up, down } = splitMigration('CREATE TABLE a (id INT);\n-- +down\nDROP TABLE a;');
  assert.match(up, /CREATE TABLE/);
  assert.match(down, /DROP TABLE/);
});

test('a migration without a down section yields an empty down part', () => {
  const { up, down } = splitMigration('CREATE TABLE a (id INT);');
  assert.match(up, /CREATE TABLE/);
  assert.equal(down, '');
});

test('splitStatements ignores semicolons in strings and comments', () => {
  const sql = `
    INSERT INTO t VALUES ('a;b', 'it''s');
    -- a comment; with a semicolon
    SELECT 1;
  `;
  const statements = splitStatements(sql);
  assert.equal(statements.length, 2);
  assert.match(statements[0], /a;b/);
  assert.equal(statements[1], 'SELECT 1');
});

test('listMigrations returns the two lab migrations in order', () => {
  const migrations = listMigrations();
  assert.deepEqual(
    migrations.map((migration) => migration.id),
    ['001_create_students', '002_create_groups'],
  );
  assert.ok(migrations.every((migration) => migration.up.length > 0));
  assert.ok(migrations.every((migration) => migration.down.length > 0));
});
