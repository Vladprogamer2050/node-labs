'use strict';

const { validateStudent, isPositiveInteger } = require('../lib/validation');

const SORT_FIELDS = new Set(['id', 'name', 'group_name', 'course', 'grade', 'created_at']);
const SORT_ORDERS = new Set(['asc', 'desc']);

/**
 * Data Access Object for the students table. All user values go through
 * prepared statements; identifiers and ORDER BY parts come from whitelists.
 */
class StudentDAO {
  /**
   * @param {import('mysql2/promise').Pool} pool
   */
  constructor(pool) {
    this.pool = pool;
  }

  /**
   * @param {{ name: string, group_name: string, course: number, grade?: number|null }} data
   * @returns {Promise<object>}
   */
  async create(data) {
    const insertId = await this.createOn(this.pool, data);
    return this.findById(insertId);
  }

  /**
   * Inserts one student through an explicit connection (used by transactions).
   * @param {import('mysql2/promise').Connection|import('mysql2/promise').Pool} db
   * @param {{ name: string, group_name: string, course: number, grade?: number|null }} data
   * @returns {Promise<number>} insertId
   */
  async createOn(db, data) {
    const { valid, errors } = validateStudent(data);
    if (!valid) {
      const error = new Error('Некорректные данные студента');
      error.code = 'VALIDATION_ERROR';
      error.details = errors;
      throw error;
    }

    const [result] = await db.execute(
      'INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)',
      [data.name.trim(), data.group_name.trim(), data.course, data.grade ?? null],
    );

    return result.insertId;
  }

  /**
   * @param {number} id
   * @returns {Promise<object|null>}
   */
  async findById(id) {
    if (!isPositiveInteger(id)) return null;
    const [rows] = await this.pool.execute(
      'SELECT id, name, group_name, course, grade, created_at FROM students WHERE id = ?',
      [id],
    );
    return rows[0] || null;
  }

  /**
   * @param {{
   *   limit?: number, offset?: number, group_name?: string, course?: number,
   *   grade_min?: number, grade_max?: number, search?: string,
   *   sort?: string, order?: 'asc'|'desc'
   * }} [options]
   */
  async findAll(options = {}) {
    const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 100);
    const offset = Math.max(Number(options.offset) || 0, 0);
    const sort = SORT_FIELDS.has(options.sort) ? options.sort : 'id';
    const order = SORT_ORDERS.has(String(options.order).toLowerCase())
      ? String(options.order).toLowerCase()
      : 'asc';

    const where = [];
    const params = [];

    if (options.group_name) {
      where.push('group_name = ?');
      params.push(options.group_name);
    }
    if (options.course !== undefined) {
      where.push('course = ?');
      params.push(options.course);
    }
    if (options.grade_min !== undefined) {
      where.push('grade >= ?');
      params.push(options.grade_min);
    }
    if (options.grade_max !== undefined) {
      where.push('grade <= ?');
      params.push(options.grade_max);
    }
    if (options.search) {
      where.push('name LIKE ?');
      params.push(`%${options.search}%`);
    }

    const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';

    const [[{ total }]] = await this.pool.execute(
      `SELECT COUNT(*) AS total FROM students${whereSql}`,
      params,
    );

    const [rows] = await this.pool.execute(
      `SELECT id, name, group_name, course, grade, created_at
       FROM students${whereSql}
       ORDER BY ${sort} ${order}
       LIMIT ${limit} OFFSET ${offset}`,
      params,
    );

    return {
      data: rows,
      total,
      limit,
      offset,
      pages: total === 0 ? 0 : Math.ceil(total / limit),
    };
  }

  /**
   * @param {number} id
   * @param {object} data
   * @returns {Promise<object|null>}
   */
  async update(id, data) {
    if (!isPositiveInteger(id)) return null;
    const { valid, errors } = validateStudent(data, { partial: true });
    if (!valid) {
      const error = new Error('Некорректные данные студента');
      error.code = 'VALIDATION_ERROR';
      error.details = errors;
      throw error;
    }

    const fields = [];
    const params = [];
    for (const key of ['name', 'group_name', 'course', 'grade']) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        fields.push(`${key} = ?`);
        params.push(key === 'name' || key === 'group_name' ? data[key].trim() : data[key]);
      }
    }

    if (fields.length === 0) {
      const error = new Error('Нет полей для обновления');
      error.code = 'VALIDATION_ERROR';
      error.details = { _: 'передайте хотя бы одно поле' };
      throw error;
    }

    params.push(id);
    const [result] = await this.pool.execute(
      `UPDATE students SET ${fields.join(', ')} WHERE id = ?`,
      params,
    );
    if (result.affectedRows === 0) return null;
    return this.findById(id);
  }

  /**
   * @param {number} id
   * @returns {Promise<boolean>}
   */
  async delete(id) {
    if (!isPositiveInteger(id)) return false;
    const [result] = await this.pool.execute('DELETE FROM students WHERE id = ?', [id]);
    return result.affectedRows > 0;
  }

  /**
   * @param {string} query
   * @param {number} [limit]
   */
  async search(query, limit = 10) {
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 100);
    const [rows] = await this.pool.execute(
      `SELECT id, name, group_name, course, grade
       FROM students
       WHERE name LIKE ?
       ORDER BY name
       LIMIT ${safeLimit}`,
      [`%${query}%`],
    );
    return rows;
  }

  /**
   * Aggregate statistics: totals, average/min/max grade and counts by group
   * and course.
   */
  async getStats() {
    const [[summary]] = await this.pool.query(
      `SELECT COUNT(*) AS total,
              AVG(grade) AS avgGrade,
              MIN(grade) AS minGrade,
              MAX(grade) AS maxGrade
       FROM students`,
    );
    const [byGroup] = await this.pool.query(
      `SELECT group_name, COUNT(*) AS count
       FROM students GROUP BY group_name ORDER BY group_name`,
    );
    const [byCourse] = await this.pool.query(
      `SELECT course, COUNT(*) AS count
       FROM students GROUP BY course ORDER BY course`,
    );

    return {
      total: Number(summary.total),
      avgGrade: summary.avgGrade === null ? null : Number(Number(summary.avgGrade).toFixed(2)),
      minGrade: summary.minGrade === null ? null : Number(summary.minGrade),
      maxGrade: summary.maxGrade === null ? null : Number(summary.maxGrade),
      byGroup: byGroup.map((row) => ({ group_name: row.group_name, count: Number(row.count) })),
      byCourse: byCourse.map((row) => ({ course: Number(row.course), count: Number(row.count) })),
    };
  }
}

module.exports = { StudentDAO, SORT_FIELDS, SORT_ORDERS };
