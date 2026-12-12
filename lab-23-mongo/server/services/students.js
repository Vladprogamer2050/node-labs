'use strict';

const { queryKey } = require('../lib/query');

/**
 * Application layer for students: caching, cache invalidation, metrics and
 * transaction orchestration around the MongoDB DAO.
 */
class StudentService {
  /**
   * @param {{
   *   client: import('mongodb').MongoClient,
   *   db: import('mongodb').Db,
   *   dao: import('../../dao/StudentDAO').StudentDAO,
   *   cache: import('../lib/cache').TTLCache,
   *   metrics: import('../lib/metrics').DbMetrics,
   *   logger: import('../lib/logger').Logger,
   * }} deps
   */
  constructor(deps) {
    this.client = deps.client;
    this.db = deps.db;
    this.dao = deps.dao;
    this.cache = deps.cache;
    this.metrics = deps.metrics;
    this.logger = deps.logger;
  }

  /**
   * @param {object} query
   * @returns {Promise<{ value: object, hit: boolean }>}
   */
  async list(query) {
    const key = `students:list:${queryKey(query)}`;
    const cached = this.cache.get(key);
    if (cached) return { value: cached, hit: true };

    const value = await this.metrics.measure('find', () => this.dao.findAll(query));
    this.cache.set(key, value);
    return { value, hit: false };
  }

  /**
   * @param {string} id
   * @returns {Promise<{ value: object|null, hit: boolean }>}
   */
  async get(id) {
    const key = `students:item:${id}`;
    const cached = this.cache.get(key);
    if (cached) return { value: cached, hit: true };

    const value = await this.metrics.measure('find', () => this.dao.findById(id));
    if (value) this.cache.set(key, value);
    return { value, hit: false };
  }

  /**
   * @param {object} data
   * @returns {Promise<object>}
   */
  async create(data) {
    const student = await this.metrics.measure('insert', () => this.dao.create(data));
    this.invalidate();
    return student;
  }

  /**
   * @param {string} id
   * @param {object} data
   * @returns {Promise<object|null>}
   */
  async update(id, data) {
    const student = await this.metrics.measure('update', () => this.dao.update(id, data));
    if (student) this.invalidate();
    return student;
  }

  /**
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async delete(id) {
    const deleted = await this.metrics.measure('delete', () => this.dao.delete(id));
    if (deleted) this.invalidate();
    return deleted;
  }

  /**
   * @returns {Promise<{ value: object, hit: boolean }>}
   */
  async stats() {
    const key = 'students:stats';
    const cached = this.cache.get(key);
    if (cached) return { value: cached, hit: true };

    const value = await this.metrics.measure('aggregate', () => this.dao.getStats());
    this.cache.set(key, value);
    return { value, hit: false };
  }

  /**
   * Inserts a batch inside a single transaction. When any document fails the
   * whole transaction is aborted and the error is decorated with the state.
   * @param {object[]} items
   * @returns {Promise<import('mongodb').ObjectId[]>}
   */
  async batch(items) {
    if (!Array.isArray(items) || items.length === 0) {
      const error = new Error('Некорректные данные');
      error.code = 'VALIDATION_ERROR';
      error.details = { students: 'передайте массив из 1–100 документов' };
      throw error;
    }

    const session = this.client.startSession();
    const started = process.hrtime.bigint();
    try {
      let ids = [];
      session.startTransaction({
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
      });
      try {
        const result = await this.dao.batchCreate(items, { session });
        ids = result.ids;
        await session.commitTransaction();
      } catch (error) {
        await session.abortTransaction();
        error.transaction = 'rolled-back';
        throw error;
      }
      this.metrics.record('insert', Number(process.hrtime.bigint() - started) / 1e6);
      this.invalidate();
      return ids;
    } finally {
      await session.endSession();
    }
  }

  /**
   * @param {string} text
   * @param {{ limit?: number }} [options]
   */
  async search(text, options = {}) {
    return this.metrics.measure('find', () => this.dao.search(text, options));
  }

  /**
   * Drops every cached student list, item and stats entry.
   */
  invalidate() {
    this.cache.deletePrefix('students:');
  }
}

module.exports = { StudentService };
