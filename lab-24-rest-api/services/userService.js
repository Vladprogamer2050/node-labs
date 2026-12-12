'use strict';

const bcrypt = require('bcryptjs');

const config = require('../config');
const { toCsv } = require('../lib/csv');
const { httpError } = require('../lib/errors');
const { User } = require('../models/user');

/**
 * Business logic for users. Controllers never touch Mongo; the model never
 * decides whether an operation is allowed.
 */
class UserService {
  /**
   * @param {{ logger: import('../lib/logger').Logger, model?: typeof User, bcryptRounds?: number }} options
   */
  constructor(options) {
    this.logger = options.logger;
    this.model = options.model || User;
    this.bcryptRounds = options.bcryptRounds || config.auth.bcryptRounds;
    this.notifications = [];
  }

  /**
   * @param {object} options
   * @returns {Promise<object>}
   */
  async list(options) {
    this.logger.tagged('SERVICE', `Список пользователей: page=${options.page || 1}, limit=${options.limit || 10}`);
    return this.model.findAll(options);
  }

  /**
   * @param {string} id
   * @returns {Promise<object>}
   */
  async get(id) {
    const user = await this.model.findById(id);
    if (!user) throw httpError(404, 'USER_NOT_FOUND', 'User not found');
    this.logger.tagged('SERVICE', `Пользователь найден: ${user.email}`);
    return user;
  }

  /**
   * @param {string} email
   * @returns {Promise<object>}
   */
  async getByEmail(email) {
    const user = await this.model.findByEmail(email);
    if (!user) throw httpError(404, 'USER_NOT_FOUND', 'User not found');
    return user;
  }

  /**
   * @param {object} data validated payload
   * @returns {Promise<object>}
   */
  async create(data) {
    this.logger.tagged('SERVICE', `Создание пользователя: ${data.email}`);
    await this.ensureEmailFree(data.email);

    const payload = { ...data };
    if (payload.password) {
      payload.password_hash = await bcrypt.hash(payload.password, this.bcryptRounds);
      delete payload.password;
    }

    const user = await this.model.create(payload);
    await this.sendWelcomeEmail(user);
    return user;
  }

  /**
   * @param {string} id
   * @param {object} data validated partial payload
   * @returns {Promise<object>}
   */
  async update(id, data) {
    const existing = await this.get(id);
    this.logger.tagged('SERVICE', `Обновление пользователя: ${existing.email}`);

    if (data.email && data.email !== existing.email) {
      this.logger.tagged('SERVICE', `Проверка уникальности email: ${data.email}`);
      await this.ensureEmailFree(data.email, id);
    }

    const updated = await this.model.update(id, data);
    if (!updated) throw httpError(404, 'USER_NOT_FOUND', 'User not found');

    if (data.email && data.email !== existing.email) {
      await this.sendEmail(data.email, 'Профиль обновлён: изменён email');
    }
    return updated;
  }

  /**
   * @param {string} id
   * @returns {Promise<{ deleted: boolean, user: object }>}
   */
  async remove(id) {
    const existing = await this.get(id);
    await this.model.delete(id);
    this.logger.tagged('SERVICE', `Пользователь удалён: ${existing.email}`);
    return { deleted: true, user: existing };
  }

  /**
   * @param {string} query
   * @param {{ limit?: number }} [options]
   */
  async search(query, options = {}) {
    this.logger.tagged('SERVICE', `Поиск: "${query}"`);
    return this.model.search(query, options);
  }

  async stats() {
    this.logger.tagged('SERVICE', 'Статистика пользователей (агрегация)');
    return this.model.stats();
  }

  /**
   * @param {object} [options]
   * @returns {Promise<{ csv: string, count: number }>}
   */
  async exportCsv(options = {}) {
    const users = await this.model.forExport(options);
    const csv = toCsv(users);
    this.logger.tagged('SERVICE', `Экспорт CSV: ${users.length} записей, ${Buffer.byteLength(csv)} Б`);
    return { csv, count: users.length };
  }

  /**
   * @param {string} email
   * @param {string} [excludeId]
   * @returns {Promise<void>}
   */
  async ensureEmailFree(email, excludeId) {
    if (!email) return;
    const existing = await this.model.findByEmail(email);
    if (existing && String(existing._id) !== String(excludeId || '')) {
      this.logger.tagged('SERVICE', `Email уже существует: ${email}`);
      throw httpError(409, 'EMAIL_EXISTS', 'Email already exists');
    }
  }

  /**
   * Simulates an email notification and records it for the demo.
   * @param {object} user
   */
  async sendWelcomeEmail(user) {
    if (!user.email) return;
    await this.sendEmail(user.email, `Добро пожаловать, ${user.name}!`);
  }

  /**
   * @param {string} email
   * @param {string} subject
   */
  async sendEmail(email, subject) {
    const notification = { email, subject, at: new Date().toISOString() };
    this.notifications.push(notification);
    this.logger.tagged('SERVICE', `Email отправлен: ${email} (${subject})`);
  }
}

module.exports = { UserService };
