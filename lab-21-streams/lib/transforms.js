'use strict';

const fs = require('node:fs');
const { Transform, Writable, Readable } = require('node:stream');

const { timestamp, progressBar } = require('./format');

/**
 * Task 1: a Readable stream that pushes a fixed list of chunks, one chunk per
 * _read() call, and then ends with null.
 */
class InfoReadable extends Readable {
  /**
   * @param {string[]} chunks
   * @param {{ failAfter?: number }} [options]
   */
  constructor(chunks, options = {}) {
    super({ encoding: 'utf8' });
    this.chunks = chunks;
    this.index = 0;
    this.failAfter = options.failAfter;
  }

  _read() {
    if (this.failAfter !== undefined && this.index === this.failAfter) {
      this.destroy(new Error('Демонстрационная ошибка Readable-потока'));
      return;
    }

    if (this.index >= this.chunks.length) {
      this.push(null);
      return;
    }

    this.push(this.chunks[this.index]);
    this.index += 1;
  }
}

/**
 * Task 4: transforms text to upper case and adds a prefix.
 */
class UpperCaseTransform extends Transform {
  /**
   * @param {{ prefix?: string }} [options]
   */
  constructor(options = {}) {
    super({ decodeStrings: false });
    this.prefix = options.prefix || '';
    this.setEncoding('utf8');
  }

  _transform(chunk, encoding, callback) {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    callback(null, `${this.prefix}${text.toUpperCase()}`);
  }
}

/**
 * Task 3: reverses the characters of each chunk (used in the pipe chain).
 */
class ReverseTransform extends Transform {
  constructor() {
    super({ decodeStrings: false });
    this.setEncoding('utf8');
  }

  _transform(chunk, encoding, callback) {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    callback(null, Array.from(text).reverse().join(''));
  }
}

/**
 * Task 4: parses newline-delimited JSON, keeps partial lines between chunks
 * and emits objects (readableObjectMode).
 */
class JsonParserTransform extends Transform {
  constructor() {
    super({ readableObjectMode: true, decodeStrings: false });
    this.buffer = '';
    this.lineNumber = 0;
  }

  _transform(chunk, encoding, callback) {
    this.buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop();

    try {
      for (const line of lines) {
        if (!line.trim()) continue;
        this.lineNumber += 1;
        this.push(JSON.parse(line));
      }
      callback();
    } catch (error) {
      callback(error);
    }
  }

  _flush(callback) {
    if (!this.buffer.trim()) return callback();
    try {
      this.lineNumber += 1;
      this.push(JSON.parse(this.buffer));
      callback();
    } catch (error) {
      callback(error);
    }
  }
}

/**
 * Task 4: keeps only the objects for which predicate(object) is true.
 */
class FilterTransform extends Transform {
  /**
   * @param {(value: any) => boolean} predicate
   * @param {import('node:stream').TransformOptions} [options]
   */
  constructor(predicate, options = {}) {
    super({ ...options, objectMode: true });
    this.predicate = predicate;
    this.received = 0;
    this.kept = 0;
  }

  _transform(value, encoding, callback) {
    this.received += 1;
    try {
      if (this.predicate(value)) {
        this.kept += 1;
        this.push(value);
      }
      callback();
    } catch (error) {
      callback(error);
    }
  }
}

/**
 * Validates one student. Returns a human readable problem or null.
 * @param {object} student
 * @returns {string|null}
 */
function validateStudent(student) {
  if (!student || typeof student !== 'object') return 'запись не является объектом';
  if (!Number.isInteger(student.id) || student.id < 1) return 'некорректный id';
  if (typeof student.name !== 'string' || student.name.trim().length < 2) {
    return `id=${student.id}, отсутствует name`;
  }
  if (!/^\d{3}$/.test(String(student.group))) {
    return `id=${student.id}, некорректная группа "${student.group}"`;
  }
  if (!Number.isInteger(student.course) || student.course < 1 || student.course > 4) {
    return `id=${student.id}, некорректный course`;
  }
  if (typeof student.grade !== 'number' || student.grade < 0 || student.grade > 5) {
    return `id=${student.id}, некорректный grade`;
  }
  return null;
}

/**
 * Task 5: validates records, writes problems to errors.log and drops them.
 */
class ValidateTransform extends Transform {
  /**
   * @param {{ stats: object, logStream: import('node:fs').WriteStream, group: string }} options
   */
  constructor({ stats, logStream, group }) {
    super({ objectMode: true });
    this.stats = stats;
    this.logStream = logStream;
    this.group = group;
  }

  _transform(student, encoding, callback) {
    const problem = validateStudent(student);
    if (problem) {
      this.stats.errors += 1;
      this.logStream.write(`[${timestamp()}] [${this.group}] Ошибка валидации: ${problem}\n`);
      callback();
      return;
    }

    this.stats.validated += 1;
    this.push(student);
    callback();
  }
}

/**
 * Task 5: adds the computed averageGrade field.
 */
class EnrichTransform extends Transform {
  /**
   * @param {{ stats?: object }} [options]
   */
  constructor(options = {}) {
    super({ objectMode: true });
    this.stats = options.stats || null;
  }

  _transform(student, encoding, callback) {
    const averageGrade = Number((student.grade * 0.9 + (5 - student.course) * 0.1).toFixed(2));
    if (this.stats) this.stats.enriched += 1;
    this.push({ ...student, averageGrade });
    callback();
  }
}

/**
 * Escapes a value for a CSV field.
 * @param {unknown} value
 * @returns {string}
 */
function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Builds one CSV line for an enriched student.
 * @param {object} student
 * @returns {string}
 */
function csvLine(student) {
  return [
    student.id,
    student.name,
    student.group,
    student.course,
    student.grade.toFixed(2),
    student.averageGrade.toFixed(2),
  ].map(csvEscape).join(',') + '\n';
}

/**
 * Task 5: formats an object into a CSV line (object in, string out).
 */
class FormatTransform extends Transform {
  constructor() {
    super({ writableObjectMode: true });
    this.setEncoding('utf8');
  }

  _transform(student, encoding, callback) {
    callback(null, csvLine(student));
  }
}

/**
 * Task 5: writes CSV lines to a file, prints progress and reports backpressure.
 */
class CsvWritable extends Writable {
  /**
   * @param {{ file: string, total: number, stats: object, header?: string, quiet?: boolean }} options
   */
  constructor({ file, total, stats, header, quiet = false }) {
    super({ highWaterMark: 1024 });
    this.file = fs.createWriteStream(file, { flags: 'w' });
    // When the pipeline is aborted the inner WriteStream may still have a
    // pending fs write; destroying it makes that write fail with
    // ERR_STREAM_DESTROYED. Forward the error to this Writable instead of
    // letting it crash the process, and ignore it once we are already closed.
    this.file.on('error', (error) => {
      if (!this.destroyed) this.destroy(error);
    });
    this.total = total;
    this.stats = stats;
    this.records = 0;
    this.startedAt = Date.now();
    this.backpressureReports = 0;
    this.quiet = quiet;
    if (header) this.file.write(`${header}\n`);
  }

  _write(chunk, encoding, callback) {
    if (this.file.destroyed) {
      callback();
      return;
    }
    this.records += 1;
    this.stats.written += 1;

    if (this.records % 1000 === 0 || this.records === this.total) {
      const elapsed = Math.max(1, Date.now() - this.startedAt);
      const percent = (this.records / this.total) * 100;
      const rate = Math.round((this.records / elapsed) * 1000);
      if (!this.quiet) {
        console.log(
          `[PROGRESS] ${progressBar(percent)} | ${this.records}/${this.total} | ${rate} записей/сек`,
        );
      }
    }

    const accepted = this.file.write(chunk);
    if (!accepted) {
      this.backpressureReports += 1;
      if (!this.quiet && (this.backpressureReports <= 3 || this.backpressureReports % 200 === 0)) {
        console.log(`[BACKPRESSURE] Writable переполнен на ${this.records}-й записи (сбросов буфера: ${this.backpressureReports})`);
      }
      this.file.once('drain', callback);
      return;
    }

    callback();
  }

  _final(callback) {
    if (this.file.destroyed) {
      callback();
      return;
    }
    this.file.end(callback);
  }

  _destroy(error, callback) {
    if (!this.file.destroyed) this.file.destroy();
    callback(error);
  }
}

/**
 * A Writable that accepts objects and calls onObject for each one.
 */
class ObjectCollector extends Writable {
  /**
   * @param {(value: any) => void} onObject
   * @param {import('node:stream').WritableOptions} [options]
   */
  constructor(onObject, options = {}) {
    super({ ...options, objectMode: true });
    this.onObject = onObject;
  }

  _write(value, encoding, callback) {
    this.onObject(value);
    callback();
  }
}

module.exports = {
  InfoReadable,
  UpperCaseTransform,
  ReverseTransform,
  JsonParserTransform,
  FilterTransform,
  ValidateTransform,
  EnrichTransform,
  FormatTransform,
  CsvWritable,
  ObjectCollector,
  validateStudent,
  csvEscape,
  csvLine,
};
