'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable, PassThrough } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const {
  InfoReadable,
  UpperCaseTransform,
  ReverseTransform,
  JsonParserTransform,
  FilterTransform,
  ValidateTransform,
  EnrichTransform,
  FormatTransform,
  CsvWritable,
  validateStudent,
  csvEscape,
  csvLine,
} = require('../lib/transforms');
const { makeStudent, generateStudents, StudentSource } = require('../lib/students');
const { progressBar, formatBytes } = require('../lib/format');

async function collect(readable) {
  const values = [];
  for await (const value of readable) values.push(value);
  return values;
}

test('InfoReadable emits four separate chunks and ends', async () => {
  const chunks = ['a', 'bb', 'ccc', 'dddd'];
  const received = await collect(new InfoReadable(chunks));
  assert.deepEqual(received, chunks);
});

test('UpperCaseTransform upper-cases text and adds a prefix', async () => {
  const transform = new UpperCaseTransform({ prefix: '[478] ' });
  transform.end('группа 478');
  assert.deepEqual(await collect(transform), ['[478] ГРУППА 478']);
});

test('ReverseTransform reverses characters', async () => {
  const transform = new ReverseTransform();
  transform.end('абв');
  assert.deepEqual(await collect(transform), ['вба']);
});

test('JsonParserTransform buffers partial lines', async () => {
  const parser = new JsonParserTransform();
  parser.write('{"id":1,"name":"Иван"}\n{"id":2,');
  parser.write('"name":"Мария"}\n');
  parser.end();
  const objects = await collect(parser);
  assert.deepEqual(objects, [
    { id: 1, name: 'Иван' },
    { id: 2, name: 'Мария' },
  ]);
});

test('JsonParserTransform reports invalid JSON as an error', async () => {
  const parser = new JsonParserTransform();
  parser.end('{not json}\n');
  await assert.rejects(collect(parser), /Unexpected token|Expected property name/);
});

test('FilterTransform keeps only matching objects', async () => {
  const filter = new FilterTransform((value) => value.group === '478');
  Readable.from([
    { id: 1, group: '478' },
    { id: 2, group: '477' },
    { id: 3, group: '478' },
  ]).pipe(filter);
  const kept = await collect(filter);
  assert.equal(kept.length, 2);
  assert.equal(filter.received, 3);
  assert.equal(filter.kept, 2);
});

test('validateStudent accepts a good record and rejects broken ones', () => {
  assert.equal(validateStudent({ id: 1, name: 'Иван', group: '478', course: 2, grade: 4.5 }), null);
  assert.match(validateStudent({ id: 1, name: '', group: '478', course: 2, grade: 4.5 }), /name/);
  assert.match(validateStudent({ id: 1, name: 'Иван', group: '478', course: 2, grade: 7.5 }), /grade/);
  assert.match(validateStudent({ id: 1, name: 'Иван', group: 'ББМО', course: 2, grade: 4 }), /группа/);
});

test('ValidateTransform drops invalid records and counts errors', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab21-validate-'));
  const logStream = fs.createWriteStream(path.join(dir, 'errors.log'));
  const stats = { validated: 0, errors: 0 };
  const validate = new ValidateTransform({ stats, logStream, group: '478' });

  const input = Readable.from([
    { id: 1, name: 'Иван', group: '478', course: 2, grade: 4.5 },
    { id: 2, name: '', group: '478', course: 2, grade: 4.5 },
  ]);
  input.pipe(validate);
  const kept = await collect(validate);
  await new Promise((resolve) => logStream.end(resolve));

  assert.equal(kept.length, 1);
  assert.equal(stats.validated, 1);
  assert.equal(stats.errors, 1);
  assert.match(fs.readFileSync(path.join(dir, 'errors.log'), 'utf8'), /отсутствует name/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('EnrichTransform adds averageGrade and counts records', async () => {
  const stats = { enriched: 0 };
  const enrich = new EnrichTransform({ stats });
  enrich.end({ id: 1, name: 'Иван', group: '478', course: 2, grade: 4.5 });
  const [student] = await collect(enrich);
  assert.equal(student.averageGrade, 4.35);
  assert.equal(stats.enriched, 1);
});

test('csvEscape quotes commas and quotes', () => {
  assert.equal(csvEscape('Иван'), 'Иван');
  assert.equal(csvEscape('Иванов, Иван'), '"Иванов, Иван"');
  assert.equal(csvEscape('Он сказал "да"'), '"Он сказал ""да"""');
});

test('FormatTransform converts an object into a CSV line', async () => {
  const format = new FormatTransform();
  format.end({ id: 1, name: 'Иван', group: '478', course: 2, grade: 4.5, averageGrade: 4.35 });
  const [line] = await collect(format);
  assert.equal(line, '1,Иван,478,2,4.50,4.35\n');
});

test('makeStudent is deterministic and every 770th record is broken', () => {
  assert.deepEqual(makeStudent(0), makeStudent(0));
  assert.notDeepEqual(makeStudent(0), makeStudent(1));
  assert.equal(validateStudent(makeStudent(770)) === null, false);
  assert.equal(generateStudents(10000).filter((student) => validateStudent(student) !== null).length, 12);
});

test('StudentSource produces the requested number of records in order', async () => {
  const students = await collect(new StudentSource({ count: 250, batchSize: 50, quiet: true }));
  assert.equal(students.length, 250);
  assert.equal(students[0].id, 1);
  assert.equal(students[249].id, 250);
});

test('CsvWritable writes a header and every line', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab21-csv-'));
  const file = path.join(dir, 'students.csv');
  const stats = { written: 0 };
  const csv = new CsvWritable({ file, total: 2, stats, header: 'id,name', quiet: true });
  await pipeline(Readable.from(['1,Иван\n', '2,Мария\n']), csv);
  assert.equal(fs.readFileSync(file, 'utf8'), 'id,name\n1,Иван\n2,Мария\n');
  assert.equal(stats.written, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('progressBar fills the requested share', () => {
  assert.match(progressBar(50, 20), /^\[#{10}\.{10}\] 50%$/);
  assert.match(progressBar(0, 10), /^\[\.{10}\] 0%$/);
  assert.match(progressBar(100, 10), /^\[#{10}\] 100%$/);
});

test('formatBytes uses Russian units', () => {
  assert.equal(formatBytes(512), '512 Б');
  assert.equal(formatBytes(2048), '2.0 КБ');
  assert.equal(formatBytes(2 * 1024 * 1024), '2.00 МБ');
});

test('CsvWritable survives an aborted pipeline', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab21-abort-'));
  const file = path.join(dir, 'abort.csv');
  const stats = { written: 0 };
  const csv = new CsvWritable({ file, total: 1000, stats, header: 'id,name', quiet: true });
  const source = new Readable({ objectMode: true, read() {} });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30);

  await assert.rejects(pipeline(source, csv, { signal: controller.signal }));
  clearTimeout(timer);
  assert.equal(csv.destroyed, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('PassThrough keeps byte mode when piping a file-like stream', async () => {
  const pass = new PassThrough();
  pass.end(Buffer.from('data'));
  const [chunk] = await collect(pass);
  assert.equal(chunk.toString(), 'data');
});
