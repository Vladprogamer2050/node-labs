'use strict';

const { HttpError } = require('../lib/http-error');
const { queryKey } = require('../lib/query');
const { GROUP_PATTERN } = require('../../lib/validation');

/**
 * Groups list, creation and members-by-group queries.
 */
class GroupService {
  /**
   * @param {{
   *   pool: import('mysql2/promise').Pool,
   *   dao: import('../../dao/StudentDAO').StudentDAO,
   *   cache: import('../lib/cache').TTLCache,
   * }} deps
   */
  constructor(deps) {
    this.pool = deps.pool;
    this.dao = deps.dao;
    this.cache = deps.cache;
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

  async list() {
    return this.cached('groups:list', async () => {
      const [rows] = await this.pool.query(
        `SELECT g.id, g.name, g.description, g.created_at,
                COUNT(s.id) AS students
         FROM groups_list g
         LEFT JOIN students s ON s.group_name = g.name
         GROUP BY g.id, g.name, g.description, g.created_at
         ORDER BY g.name`,
      );
      return rows.map((row) => ({ ...row, students: Number(row.students) }));
    });
  }

  /**
   * @param {number} id
   */
  async findById(id) {
    const [rows] = await this.pool.execute(
      'SELECT id, name, description, created_at FROM groups_list WHERE id = ?',
      [id],
    );
    return rows[0] || null;
  }

  /**
   * @param {{ name: string, description?: string|null }} data
   */
  async create(data) {
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    const description = data.description === undefined || data.description === null
      ? null
      : String(data.description).trim();

    const details = {};
    if (!GROUP_PATTERN.test(name)) details.name = 'три цифры, например 478';
    if (description !== null && description.length > 255) details.description = 'не длиннее 255 символов';
    if (Object.keys(details).length > 0) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Некорректные данные группы', details);
    }

    const [result] = await this.pool.execute(
      'INSERT INTO groups_list (name, description) VALUES (?, ?)',
      [name, description || null],
    );
    this.cache.deletePrefix('groups:');
    return this.findById(result.insertId);
  }

  /**
   * @param {number} id
   * @param {object} query
   */
  async students(id, query) {
    const group = await this.findById(id);
    if (!group) return null;

    const key = `groups:students:${id}:${queryKey(query)}`;
    const cached = await this.cached(key, () =>
      this.dao.findAll({ ...query, group_name: group.name }));
    return { ...cached, group };
  }
}

module.exports = { GroupService };
