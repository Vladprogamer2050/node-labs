'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { resolveStaticPath, etagOf } = require('../lib/static');

const root = path.resolve('public');

test('resolveStaticPath maps a normal path inside public/', () => {
  const result = resolveStaticPath(root, '/static/index.html');
  assert.equal(result.skip, undefined);
  assert.equal(result.file, path.join(root, 'index.html'));
});

test('resolveStaticPath skips paths outside /static', () => {
  assert.equal(resolveStaticPath(root, '/api/items').skip, true);
  assert.equal(resolveStaticPath(root, '/').skip, true);
});

test('resolveStaticPath blocks the classic ../ traversal', () => {
  const result = resolveStaticPath(root, '/static/../secret.txt');
  assert.equal(result.status, 403);
});

test('resolveStaticPath blocks backslash traversal (Windows)', () => {
  const result = resolveStaticPath(root, '/static/..\\secret.txt');
  assert.equal(result.status, 403);
});

test('resolveStaticPath blocks nested traversal', () => {
  assert.equal(resolveStaticPath(root, '/static/css/../../secret.txt').status, 403);
});

test('resolveStaticPath blocks an absolute Windows path', () => {
  assert.equal(resolveStaticPath(root, '/static/C:/Windows/win.ini').status, 403);
});

test('resolveStaticPath blocks a NUL byte', () => {
  assert.equal(resolveStaticPath(root, '/static/index.html\u0000.png').status, 400);
});

test('resolveStaticPath allows a subdirectory file', () => {
  const result = resolveStaticPath(root, '/static/nested/file.txt');
  assert.equal(result.file, path.join(root, 'nested', 'file.txt'));
});

test('etag changes when the file changes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab20-'));
  const file = path.join(dir, 'a.txt');

  fs.writeFileSync(file, 'one');
  const first = etagOf(fs.statSync(file));

  fs.writeFileSync(file, 'two-two');
  const second = etagOf(fs.statSync(file));

  assert.notEqual(first, second);
  assert.match(first, /^".+"$/);
  fs.rmSync(dir, { recursive: true, force: true });
});
