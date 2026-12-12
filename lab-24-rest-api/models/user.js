'use strict';

const { ObjectId } = require('mongodb');

const { SORT_FIELDS } = require('../lib/validation');

const PUBLIC_PROJECTION = { password_hash: 0 };
const HIDDEN = { projection: PUBLIC_PROJECTION };

/**
 * Data-access layer for the users collection. Every MongoDB call lives here;
 * services and controllers never build a query or an aggregation stage.
 */
class User {
  /**
   * @param {import('mongodb').Db} db
   */
  static init(db) {
    User.db = db;
    User.collection = db.collection('users');
  }

  /**
   * @returns {import('mongodb').Collection}
   */
  static get users() {
    if (!User.collection) throw new Error('User model is not initialised: call User.init(db)');
    return User.collection;
  }

  /**
   * @returns {Promise<string[]>}
   */
  static async ensureIndexes() {
    return Promise.all([
      User.users.createIndex({ email: 1 }, { name: 'email_1', unique: true }),
      User.users.createIndex({ group_name: 1 }, { name: 'group_name_1' }),
      User.users.createIndex({ group_name: 1, course: 1 }, { name: 'group_name_1_course_1' }),
      User.users.createIndex({ name: 'text', email: 'text' }, { name: 'users_text' }),
      User.users.createIndex({ created_at: -1 }, { name: 'created_at_-1' }),
    ]);
  }

  /**
   * @param {{
   *   page?: number, limit?: number, sort?: string, group_name?: string,
   *   course?: number, age_min?: number, age_max?: number, search?: string
   * }} [options]
   * @returns {Promise<{ data: object[], total: number, page: number, limit: number, pages: number }>}
   */
  static async findAll(options = {}) {
    const page = Math.max(Number(options.page) || 1, 1);
    const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 100);
    const filter = User.buildFilter(options);
    const sort = User.parseSort(options.sort);

    const [total, data] = await Promise.all([
      User.users.countDocuments(filter),
      User.users
        .find(filter, HIDDEN)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
    ]);

    return { data, total, page, limit, pages: total === 0 ? 0 : Math.ceil(total / limit) };
  }

  /**
   * @param {string} id
   * @returns {Promise<object|null>}
   */
  static async findById(id) {
    if (!ObjectId.isValid(String(id))) return null;
    return User.users.findOne({ _id: new ObjectId(String(id)) }, HIDDEN);
  }

  /**
   * @param {string} email
   * @param {{ withPassword?: boolean }} [options]
   * @returns {Promise<object|null>}
   */
  static async findByEmail(email, options = {}) {
    if (typeof email !== 'string') return null;
    return User.users.findOne(
      { email: email.trim().toLowerCase() },
      options.withPassword ? {} : HIDDEN,
    );
  }

  /**
   * @param {string} id
   * @returns {Promise<object|null>}
   */
  static async findByIdWithPassword(id) {
    if (!ObjectId.isValid(String(id))) return null;
    return User.users.findOne({ _id: new ObjectId(String(id)) });
  }

  /**
   * Model-level guard: the controller validates with Joi, but the model still
   * refuses to write a document without the required business fields.
   * @param {object} data
   */
  static assertRequired(data) {
    const missing = ['name', 'email', 'group_name'].filter((field) => !data || !data[field]);
    if (missing.length > 0) {
      const error = new Error(`Model validation failed: ${missing.join(', ')} required`);
      error.code = 'MODEL_VALIDATION';
      throw error;
    }
  }

  /**
   * @param {object} data already validated and (optionally) hashed by the service
   * @returns {Promise<object>}
   */
  static async create(data) {
    User.assertRequired(data);
    const now = new Date().toISOString();
    const document = {
      name: data.name,
      email: data.email,
      group_name: data.group_name,
      age: data.age === undefined ? 18 : data.age,
      course: data.course === undefined ? 1 : data.course,
      role: data.role || 'user',
      email_notifications: true,
      created_at: data.created_at || now,
      updated_at: now,
    };
    if (data.password_hash) document.password_hash = data.password_hash;

    const result = await User.users.insertOne(document);
    return { _id: result.insertedId, ...document, password_hash: undefined };
  }

  /**
   * @param {string} id
   * @param {object} data
   * @returns {Promise<object|null>}
   */
  static async update(id, data) {
    if (!ObjectId.isValid(String(id))) return null;

    const fields = { ...data, updated_at: new Date().toISOString() };
    delete fields._id;
    delete fields.password_hash;

    const result = await User.users.findOneAndUpdate(
      { _id: new ObjectId(String(id)) },
      { $set: fields },
      { returnDocument: 'after', projection: PUBLIC_PROJECTION },
    );
    return result || null;
  }

  /**
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  static async delete(id) {
    if (!ObjectId.isValid(String(id))) return false;
    const result = await User.users.deleteOne({ _id: new ObjectId(String(id)) });
    return result.deletedCount > 0;
  }

  /**
   * Full-text search by name and email with relevance score.
   * @param {string} query
   * @param {{ limit?: number }} [options]
   */
  static async search(query, options = {}) {
    if (typeof query !== 'string') return { found: 0, data: [] };
    const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 100);

    const data = await User.users
      .find(
        { $text: { $search: query } },
        {
          projection: {
            name: 1,
            email: 1,
            group_name: 1,
            age: 1,
            course: 1,
            score: { $meta: 'textScore' },
          },
        },
      )
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .toArray();

    return { found: data.length, data };
  }

  /**
   * @returns {Promise<{ total: number, averageAge: number|null, byGroup: object, byCourse: object }>}
   */
  static async stats() {
    const [summary] = await User.users
      .aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            averageAge: { $avg: '$age' },
          },
        },
        { $project: { _id: 0, total: 1, averageAge: { $round: ['$averageAge', 1] } } },
      ])
      .toArray();

    const groups = await User.users
      .aggregate([
        { $group: { _id: '$group_name', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray();

    const courses = await User.users
      .aggregate([
        { $group: { _id: '$course', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray();

    const byGroup = {};
    for (const item of groups) byGroup[item._id] = item.count;
    const byCourse = {};
    for (const item of courses) byCourse[String(item._id)] = item.count;

    return {
      total: summary ? summary.total : 0,
      averageAge: summary ? summary.averageAge : null,
      byGroup,
      byCourse,
    };
  }

  /**
   * @param {object} [options]
   * @returns {Promise<object[]>}
   */
  static async forExport(options = {}) {
    const filter = User.buildFilter(options);
    return User.users.find(filter, HIDDEN).sort(User.parseSort(options.sort || 'name')).toArray();
  }

  /**
   * Builds a Mongo filter from validated query values. Search input is escaped
   * so user text cannot inject a regex; only strings and numbers are accepted.
   * @param {object} options
   * @returns {object}
   */
  static buildFilter(options) {
    const filter = {};

    if (typeof options.group_name === 'string' && options.group_name) {
      filter.group_name = options.group_name;
    }
    if (options.course !== undefined) filter.course = Number(options.course);

    if (options.age_min !== undefined || options.age_max !== undefined) {
      filter.age = {};
      if (options.age_min !== undefined) filter.age.$gte = Number(options.age_min);
      if (options.age_max !== undefined) filter.age.$lte = Number(options.age_max);
    }

    if (typeof options.search === 'string' && options.search.trim()) {
      const pattern = new RegExp(escapeRegex(options.search.trim()), 'i');
      filter.$or = [{ name: pattern }, { email: pattern }];
    }

    return filter;
  }

  /**
   * @param {string} [value]
   * @returns {Record<string, 1|-1>}
   */
  static parseSort(value) {
    const raw = typeof value === 'string' && value ? value : 'created_at';
    const descending = raw.startsWith('-');
    const field = descending ? raw.slice(1) : raw;
    if (!SORT_FIELDS.includes(field)) return { created_at: -1 };
    return { [field]: descending ? -1 : 1, _id: 1 };
  }
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { User, PUBLIC_PROJECTION };
