'use strict';

const { HttpError } = require('../lib/http-error');

/**
 * Groups are derived from the students collection with an aggregation, plus
 * optional curator metadata stored in the `groups` collection.
 */
class GroupService {
  /**
   * @param {{
   *   db: import('mongodb').Db,
   *   dao: import('../../dao/StudentDAO').StudentDAO,
   *   cache: import('../lib/cache').TTLCache,
   *   metrics: import('../lib/metrics').DbMetrics,
   * }} deps
   */
  constructor(deps) {
    this.db = deps.db;
    this.dao = deps.dao;
    this.cache = deps.cache;
    this.metrics = deps.metrics;
    this.collection = deps.db.collection('students');
  }

  /**
   * @returns {Promise<{ value: object[], hit: boolean }>}
   */
  async list() {
    const key = 'groups:list';
    const cached = this.cache.get(key);
    if (cached) return { value: cached, hit: true };

    const value = await this.metrics.measure('aggregate', () =>
      this.collection
        .aggregate([
          {
            $group: {
              _id: '$group_name',
              students: { $sum: 1 },
              avgGrade: { $avg: '$grade' },
              minGrade: { $min: '$grade' },
              maxGrade: { $max: '$grade' },
            },
          },
          { $sort: { _id: 1 } },
          {
            $lookup: {
              from: 'groups',
              localField: '_id',
              foreignField: 'name',
              as: 'meta',
            },
          },
          { $unwind: { path: '$meta', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 0,
              group_name: '$_id',
              students: 1,
              avgGrade: { $round: ['$avgGrade', 2] },
              minGrade: 1,
              maxGrade: 1,
              curator: '$meta.curator',
            },
          },
        ])
        .toArray(),
    );

    this.cache.set(key, value);
    return { value, hit: false };
  }

  /**
   * Returns paginated students of one group.
   * @param {string} group
   * @param {{ limit: number, offset: number }} options
   */
  async students(group, options) {
    const daoResult = await this.metrics.measure('find', () =>
      this.dao.findAll({ group_name: group, limit: options.limit, offset: options.offset, sort: 'name' }),
    );

    if (daoResult.total === 0) {
      const groups = await this.metrics.measure('find', () =>
        this.collection.distinct('group_name'),
      );
      if (!groups.includes(group)) {
        throw new HttpError(404, 'GROUP_NOT_FOUND', `Группа ${group} не найдена`);
      }
    }

    return daoResult;
  }

  /**
   * Stores curator metadata for a group. Students themselves are created via
   * the students endpoints.
   * @param {{ name: string, curator?: string, faculty?: string }} data
   */
  async upsert(data) {
    const name = String(data && data.name ? data.name : '').trim();
    if (!/^\d{3}$/.test(name)) {
      const error = new Error('Некорректные данные');
      error.code = 'VALIDATION_ERROR';
      error.details = { name: 'три цифры, например 478' };
      throw error;
    }

    const curator = data.curator ? String(data.curator).trim() : undefined;
    const faculty = data.faculty ? String(data.faculty).trim() : undefined;
    const update = {};
    if (curator !== undefined) update.curator = curator;
    if (faculty !== undefined) update.faculty = faculty;

    await this.metrics.measure('update', () =>
      this.db.collection('groups').updateOne(
        { name },
        {
          $set: update,
          $setOnInsert: { name, created_at: new Date().toISOString() },
        },
        { upsert: true },
      ),
    );

    this.cache.deletePrefix('groups:');
    return { name, ...update };
  }
}

module.exports = { GroupService };
