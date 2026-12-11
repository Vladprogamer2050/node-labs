'use strict';

const { HttpError } = require('../lib/http-error');
const { withTransaction } = require('../lib/db');
const { queryKey } = require('../lib/query');
const { validateStudent } = require('../../lib/validation');

/**
 * Business logic for students: caching, invalidation and transactional batch
 * creation. SQL stays inside StudentDAO.
 */
class StudentService {
  /**
   * @param {{
   *   pool: import('mysql2/promise').Pool,
   *   dao: import('../../dao/StudentDAO').StudentDAO,
   *   cache: import('../lib/cache').TTLCache,
   *   metrics: import('../lib/metrics').DbMetrics,
   *   logger: import('../lib/logger').Logger,
   * }} deps
   */
  constructor(deps) {
    this.pool = deps.pool;
    this.dao = deps.dao;
    this.cache = deps.cache;
    this.metrics = deps.metrics;
    this.logger = deps.logger;
  }

  /**
   * @param {string} key
   * @param {() => Promise<any>} loader
   * @returns {Promise<{ value: any, hit: boolean }>}
   */
  async cached(key, loader) {
    const cached = this.cache.get(key);
    if (cached !== undefined) return { value: cached, hit: true };
    const value = await loader();
    this.cache.set(key, value);
    return { value, hit: false };
  }

  invalidate() {
    this.cache.deletePrefix('students:');
    this.cache.deletePrefix('groups:students:');
  }

  /**
   * @param {object} query
   */
  async list(query) {
    return this.cached(`students:list:${queryKey(query)}`, () => this.dao.findAll(query));
  }

  /**
   * @param {number} id
   */
  async get(id) {
    return this.cached(`students:item:${id}`, () => this.dao.findById(id));
  }

  async stats() {
    return this.cached('students:stats', () => this.dao.getStats());
  }

  /**
   * @param {object} data
   */
  async create(data) {
    const student = await this.dao.create(data);
    this.invalidate();
    return student;
  }

  /**
   * @param {number} id
   * @param {object} data
   */
  async update(id, data) {
    const student = await this.dao.update(id, data);
    if (student) this.invalidate();
    return student;
  }

  /**
   * @param {number} id
   */
  async delete(id) {
    const deleted = await this.dao.delete(id);
    if (deleted) this.invalidate();
    return deleted;
  }

  /**
   * Creates a batch of students in one transaction. If any insert fails, every
   * insert is rolled back and the connection is returned to the pool.
   * @param {object[]} items
   * @returns {Promise<number[]>}
   */
  async batch(items) {
    if (!Array.isArray(items)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Ожидался массив студентов');
    }
    if (items.length === 0 || items.length > 100) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'В пакете должно быть от 1 до 100 студентов');
    }

    const errorDetails = {};
    items.forEach((item, index) => {
      const { valid, errors } = validateStudent(item || {});
      if (!valid) {
        for (const [field, message] of Object.entries(errors)) {
          errorDetails[`[${index}].${field}`] = message;
        }
      }
    });
    if (Object.keys(errorDetails).length > 0) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Некорректные данные в пакете', errorDetails);
    }

    try {
      const ids = await withTransaction(
        this.pool,
        async (connection) => {
          const result = [];
          for (const item of items) {
            result.push(await this.dao.createOn(connection, item));
          }
          return result;
        },
        { metrics: this.metrics, logger: this.logger },
      );
      this.invalidate();
      return ids;
    } catch (error) {
      error.transaction = 'rolled-back';
      throw error;
    }
  }
}

module.exports = { StudentService };
