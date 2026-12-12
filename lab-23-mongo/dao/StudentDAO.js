'use strict';

const { ObjectId } = require('mongodb');
const crypto = require('node:crypto');

const { validateStudent } = require('../lib/validation');

const SORT_FIELDS = new Set(['name', 'group_name', 'course', 'grade', 'created_at']);
const SORT_ORDERS = new Set(['asc', 'desc']);

/**
 * MongoDB data access object for the students collection. All values are passed
 * as BSON values; only whitelisted fields ever reach sort/projection stages.
 */
class StudentDAO {
  /**
   * @param {import('mongodb').Db} db
   * @param {string} [collectionName]
   */
  constructor(db, collectionName = 'students') {
    this.db = db;
    this.collection = db.collection(collectionName);
  }

  /**
   * Creates indexes used by the lab: group lookup, compound group+grade,
   * unique email and full-text search by name.
   * @returns {Promise<string[]>}
   */
  async ensureIndexes() {
    const results = await Promise.all([
      this.collection.createIndex({ group_name: 1 }, { name: 'group_name_1' }),
      this.collection.createIndex({ group_name: 1, grade: -1 }, { name: 'group_name_1_grade_-1' }),
      this.collection.createIndex({ email: 1 }, { name: 'email_1', unique: true, sparse: true }),
      this.collection.createIndex({ name: 'text' }, { name: 'name_text' }),
    ]);
    return results;
  }

  /**
   * @param {object} data
   * @returns {Promise<object>}
   */
  async create(data) {
    const { valid, errors, value } = validateStudent(data);
    if (!valid) throw this.validationError(errors);

    const document = {
      ...value,
      grade: value.grade === undefined ? null : value.grade,
      email: value.email || this.emailFor(value.name, value.group_name),
      created_at: value.created_at || new Date().toISOString(),
    };

    try {
      const result = await this.collection.insertOne(document);
      return { _id: result.insertedId, ...document };
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  /**
   * @param {string} id
   * @returns {Promise<object|null>}
   */
  async findById(id) {
    if (!ObjectId.isValid(id)) return null;
    return this.collection.findOne({ _id: new ObjectId(id) });
  }

  /**
   * @param {{
   *   limit?: number, offset?: number, sort?: string, order?: string,
   *   group_name?: string, course?: number, grade_min?: number,
   *   grade_max?: number, search?: string, projection?: object
   * }} [options]
   */
  async findAll(options = {}) {
    const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 200);
    const offset = Math.max(Number(options.offset) || 0, 0);
    const sortField = SORT_FIELDS.has(options.sort) ? options.sort : 'created_at';
    const sortOrder = SORT_ORDERS.has(String(options.order).toLowerCase())
      ? String(options.order).toLowerCase()
      : 'asc';

    const filter = this.buildFilter(options);
    const projection = options.projection || {};

    const [total, data] = await Promise.all([
      this.collection.countDocuments(filter),
      this.collection
        .find(filter, { projection })
        .sort({ [sortField]: sortOrder === 'desc' ? -1 : 1, _id: 1 })
        .skip(offset)
        .limit(limit)
        .toArray(),
    ]);

    return {
      data,
      total,
      limit,
      offset,
      pages: total === 0 ? 0 : Math.ceil(total / limit),
    };
  }

  /**
   * @param {number|string} id
   * @param {object} data
   * @returns {Promise<object|null>}
   */
  async update(id, data) {
    if (!ObjectId.isValid(id)) return null;
    const { valid, errors, value } = validateStudent(data, { partial: true });
    if (!valid) throw this.validationError(errors);

    const fields = { ...value };
    delete fields.created_at;
    if (Object.keys(fields).length === 0) {
      throw this.validationError({ _: 'передайте хотя бы одно поле' });
    }

    const result = await this.collection.findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: fields },
      { returnDocument: 'after' },
    );
    return result || null;
  }

  /**
   * @param {number|string} id
   * @returns {Promise<boolean>}
   */
  async delete(id) {
    if (!ObjectId.isValid(id)) return false;
    const result = await this.collection.deleteOne({ _id: new ObjectId(id) });
    return result.deletedCount > 0;
  }

  /**
   * Full-text search with relevance score. Requires the `name_text` index.
   * @param {string} query
   * @param {{ limit?: number }} [options]
   */
  async search(query, options = {}) {
    const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 100);
    const cursor = this.collection
      .find(
        { $text: { $search: query } },
        { projection: { name: 1, group_name: 1, grade: 1, score: { $meta: 'textScore' } } },
      )
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit);

    const data = await cursor.toArray();
    return { found: data.length, data };
  }

  /**
   * Aggregation: totals, average/min/max grade and counts by group/course.
   */
  async getStats() {
    const [summary] = await this.collection
      .aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            averageGrade: { $avg: '$grade' },
            minGrade: { $min: '$grade' },
            maxGrade: { $max: '$grade' },
          },
        },
        {
          $project: {
            _id: 0,
            total: 1,
            averageGrade: { $round: ['$averageGrade', 2] },
            minGrade: 1,
            maxGrade: 1,
          },
        },
      ])
      .toArray();

    const byGroup = await this.collection
      .aggregate([
        { $group: { _id: '$group_name', count: { $sum: 1 }, averageGrade: { $avg: '$grade' } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, group_name: '$_id', count: 1, averageGrade: { $round: ['$averageGrade', 2] } } },
      ])
      .toArray();

    const byCourse = await this.collection
      .aggregate([
        { $group: { _id: '$course', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, course: '$_id', count: 1 } },
      ])
      .toArray();

    return {
      ...(summary || { total: 0, averageGrade: null, minGrade: null, maxGrade: null }),
      byGroup,
      byCourse,
    };
  }

  /**
   * Mass insert used by `POST /api/students/batch`. The caller passes a session
   * so the whole batch can commit or abort atomically.
   * @param {object[]} items
   * @param {{ session?: import('mongodb').ClientSession }} [options]
   * @returns {Promise<{ inserted: number, ids: import('mongodb').ObjectId[] }>}
   */
  async batchCreate(items, options = {}) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
      throw this.validationError({ _: 'в пакете должно быть от 1 до 100 документов' });
    }

    const details = {};
    const documents = items.map((item, index) => {
      const { valid, errors, value } = validateStudent(item);
      if (!valid) {
        for (const [field, message] of Object.entries(errors)) details[`[${index}].${field}`] = message;
        return null;
      }
      return {
        ...value,
        grade: value.grade === undefined ? null : value.grade,
        email: value.email || this.emailFor(value.name, value.group_name, index),
        created_at: value.created_at || new Date().toISOString(),
      };
    });
    if (Object.keys(details).length > 0) throw this.validationError(details);

    try {
      const result = await this.collection.insertMany(documents, {
        ordered: true,
        session: options.session,
      });
      return { inserted: result.insertedCount, ids: Object.values(result.insertedIds) };
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  /**
   * Builds the Mongo filter used by `findAll`.
   * @param {object} options
   */
  buildFilter(options) {
    const filter = {};
    if (options.group_name) filter.group_name = options.group_name;
    if (options.course !== undefined) filter.course = Number(options.course);

    if (options.grade_min !== undefined || options.grade_max !== undefined) {
      filter.grade = {};
      if (options.grade_min !== undefined) filter.grade.$gte = Number(options.grade_min);
      if (options.grade_max !== undefined) filter.grade.$lte = Number(options.grade_max);
    }

    if (options.search) {
      filter.name = { $regex: escapeRegex(String(options.search)), $options: 'i' };
    }

    return filter;
  }

  /**
   * Derives a unique demo email. The unique index on `email` means two documents
   * with the same name/group must still get different addresses, so a random
   * token is appended.
   * @param {string} name
   * @param {string} group
   * @returns {string}
   */
  emailFor(name, group) {
    const latin = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
    const local = latin || 'student';
    const token = crypto.randomBytes(4).toString('hex');
    return `${local}.${group}.${token}@example.com`.replace(/\.+/g, '.');
  }

  /**
   * @param {Record<string, string>} details
   */
  validationError(details) {
    const error = new Error('Некорректные данные студента');
    error.code = 'VALIDATION_ERROR';
    error.details = details;
    return error;
  }

  /**
   * @param {Error & { code?: number }} error
   */
  mapWriteError(error) {
    if (error && error.code === 11000) {
      const mapped = new Error('Студент с таким email уже существует');
      mapped.code = 'DUPLICATE_KEY';
      const details = { ...(error.keyValue || {}), ...(error.keyPattern ? { pattern: error.keyPattern } : {}) };
      if (Object.keys(details).length > 0) mapped.details = details;
      return mapped;
    }
    return error;
  }
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { StudentDAO, SORT_FIELDS, SORT_ORDERS };
