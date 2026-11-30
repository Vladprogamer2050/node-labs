'use strict';

const { Readable } = require('node:stream');

const FIRST_NAMES = [
  'Иван', 'Мария', 'Пётр', 'Анна', 'Ольга', 'Сергей', 'Дарья', 'Алексей',
  'Елена', 'Никита', 'Софья', 'Артём', 'Виктория', 'Максим', 'Полина',
];
const LAST_NAMES = [
  'Иванов', 'Петрова', 'Сидоров', 'Смирнова', 'Кузнецов', 'Волкова',
  'Морозов', 'Соколова', 'Лебедев', 'Новикова', 'Егоров', 'Павлова',
];
const GROUPS = ['478', '477', '479'];

/**
 * Deterministic pseudo random generator (LCG), so every run produces the same
 * 10 000 students.
 * @param {number} seed
 * @returns {() => number}
 */
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * Builds one deterministic student. Every 770th record is intentionally broken:
 * it either has an empty name or an impossible grade, so the validation stage
 * has real errors to report.
 * @param {number} index 0-based
 * @returns {{ id: number, name: string, group: string, course: number, grade: number }}
 */
function makeStudent(index) {
  const random = createRandom(478 * 1000003 + index);
  const first = FIRST_NAMES[Math.floor(random() * FIRST_NAMES.length)];
  const last = LAST_NAMES[Math.floor(random() * LAST_NAMES.length)];
  const group = index % 5 < 3 ? GROUPS[0] : GROUPS[index % 5 === 3 ? 1 : 2];
  const course = 1 + Math.floor(random() * 4);
  const grade = Number((2 + random() * 3).toFixed(1));

  const student = {
    id: index + 1,
    name: `${first} ${last}`,
    group,
    course,
    grade,
  };

  if (index > 0 && index % 770 === 0) {
    if (index % 1540 === 0) student.name = '';
    else student.grade = 7.5;
  }

  return student;
}

/**
 * Generates count students.
 * @param {number} count
 * @returns {object[]}
 */
function generateStudents(count) {
  return Array.from({ length: count }, (_, index) => makeStudent(index));
}

/**
 * Task 5: a Readable in object mode that produces students in batches of 100.
 * When push() returns false the source logs a real backpressure event and waits
 * for the next _read() call.
 */
class StudentSource extends Readable {
  /**
   * @param {{ count: number, batchSize?: number, delayMs?: number, quiet?: boolean }} options
   */
  constructor({ count, batchSize = 100, delayMs = 0, quiet = false }) {
    super({ objectMode: true, highWaterMark: 64 });
    this.count = count;
    this.batchSize = batchSize;
    this.delayMs = delayMs;
    this.quiet = quiet;
    this.sent = 0;
    this.pauses = 0;
    this.timer = null;
  }

  _read() {
    if (this.timer) return;

    const pump = () => {
      this.timer = null;
      if (this.destroyed) return;

      for (let i = 0; i < this.batchSize; i += 1) {
        if (this.sent >= this.count) {
          this.push(null);
          return;
        }

        const student = makeStudent(this.sent);
        this.sent += 1;

        if (!this.push(student)) {
          this.pauses += 1;
          if (!this.quiet && (this.pauses <= 3 || this.pauses % 1000 === 0)) {
            console.log(`[BACKPRESSURE] Источник приостановлен на ${this.sent}-й записи (пауз: ${this.pauses})`);
          }
          return;
        }
      }
    };

    if (this.delayMs > 0) {
      this.timer = setTimeout(pump, this.delayMs);
    } else {
      pump();
    }
  }

  _destroy(error, callback) {
    if (this.timer) clearTimeout(this.timer);
    callback(error);
  }
}

module.exports = {
  FIRST_NAMES,
  LAST_NAMES,
  GROUPS,
  createRandom,
  makeStudent,
  generateStudents,
  StudentSource,
};
