'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');

const {
  parseUrl, contentTypeOf, mimeType, readBody, parseBody,
} = require('../lib/http-utils');
const { formatBytes, timestamp, plural } = require('../lib/format');

test('parseUrl splits the path and decodes query parameters', () => {
  const parsed = parseUrl({ url: '/search?q=node%20js&limit=5' });
  assert.equal(parsed.pathname, '/search');
  assert.equal(parsed.query.q, 'node js');
  assert.equal(parsed.query.limit, '5');
});

test('parseUrl keeps repeated query parameters as an array', () => {
  const parsed = parseUrl({ url: '/api/students?group=478&group=477' });
  assert.deepEqual(parsed.query.group, ['478', '477']);
});

test('parseUrl decodes the path itself', () => {
  const parsed = parseUrl({ url: '/files/%D1%84%D0%B0%D0%B9%D0%BB.txt' });
  assert.equal(parsed.pathname, '/files/файл.txt');
});

test('parseUrl keeps traversal segments so the static guard can reject them', () => {
  const parsed = parseUrl({ url: '/static/../secret.txt' });
  assert.equal(parsed.pathname, '/static/../secret.txt');
  assert.equal(parsed.search, '');
});

test('parseUrl survives malformed percent-encoding', () => {
  const parsed = parseUrl({ url: '/files/%E0%A4%A' });
  assert.equal(parsed.pathname, '/files/%E0%A4%A');
});

test('contentTypeOf strips parameters and lowercases', () => {
  assert.equal(contentTypeOf('Application/JSON; charset=utf-8'), 'application/json');
  assert.equal(contentTypeOf(undefined), '');
});

test('mimeType maps known extensions and falls back to octet-stream', () => {
  assert.equal(mimeType('index.html'), 'text/html; charset=utf-8');
  assert.equal(mimeType('style.CSS'), 'text/css; charset=utf-8');
  assert.equal(mimeType('archive.unknown'), 'application/octet-stream');
  assert.equal(mimeType('no-extension'), 'application/octet-stream');
});

test('readBody collects all chunks', async () => {
  const request = Readable.from([Buffer.from('hello '), Buffer.from('world')]);
  const body = await readBody(request, 1024);
  assert.equal(body.buffer.toString('utf8'), 'hello world');
  assert.equal(body.size, 11);
  assert.equal(body.chunks, 2);
});

test('readBody rejects bodies above the limit', async () => {
  const request = Readable.from([Buffer.alloc(600), Buffer.alloc(600)]);
  await assert.rejects(() => readBody(request, 1000), (error) => {
    assert.equal(error.code, 'PAYLOAD_TOO_LARGE');
    assert.equal(error.limit, 1000);
    assert.ok(error.received > 1000);
    return true;
  });
});

test('parseBody handles JSON, form, text and binary bodies', () => {
  assert.deepEqual(parseBody(Buffer.from('{"a":1}'), 'application/json').value, { a: 1 });
  assert.deepEqual(
    parseBody(Buffer.from('name=%D0%98%D0%B2%D0%B0%D0%BD&group=478'), 'application/x-www-form-urlencoded').value,
    { name: 'Иван', group: '478' },
  );
  assert.equal(parseBody(Buffer.from('plain'), 'text/plain').value, 'plain');
  assert.equal(parseBody(Buffer.from([1, 2, 3]), 'application/octet-stream').value.bytes, 3);
});

test('parseBody throws on invalid JSON', () => {
  assert.throws(() => parseBody(Buffer.from('{oops}'), 'application/json'), SyntaxError);
});

test('formatBytes uses Russian units', () => {
  assert.equal(formatBytes(512), '512 Б');
  assert.equal(formatBytes(2048), '2.0 КБ');
  assert.equal(formatBytes(3 * 1024 * 1024), '3.00 МБ');
});

test('timestamp has the required shape', () => {
  assert.match(timestamp(new Date(2026, 0, 5, 7, 8, 9)), /^2026-01-05 07:08:09$/);
});

test('plural chooses the Russian form', () => {
  assert.equal(plural(1, 'запись', 'записи', 'записей'), 'запись');
  assert.equal(plural(2, 'запись', 'записи', 'записей'), 'записи');
  assert.equal(plural(5, 'запись', 'записи', 'записей'), 'записей');
  assert.equal(plural(11, 'запись', 'записи', 'записей'), 'записей');
});
