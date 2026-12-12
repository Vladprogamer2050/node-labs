'use strict';

const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');

const config = require('../config');
const { httpError } = require('../lib/errors');
const { ttlToSeconds, signAccess, signRefresh, verifyAccess, verifyRefresh } = require('../lib/tokens');
const { User } = require('../models/user');

/**
 * Registration, login, refresh and logout. Refresh sessions are stored in
 * MongoDB so a logout (or token rotation) really invalidates the token.
 */
class AuthService {
  /**
   * @param {{ db: import('mongodb').Db, logger: import('../lib/logger').Logger }} options
   */
  constructor(options) {
    this.logger = options.logger;
    this.collection = options.db.collection('refresh_tokens');
    this.revokedAccess = new Set();
  }

  /**
   * @returns {Promise<string>}
   */
  async ensureIndexes() {
    return this.collection.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0, name: 'expires_at_ttl' });
  }

  /**
   * @param {object} data validated registration payload
   * @param {{ ip?: string }} [meta]
   * @returns {Promise<object>}
   */
  async register(data, meta = {}) {
    this.logger.tagged('AUTH', `Регистрация: ${data.email} (ip=${meta.ip || 'n/a'})`);
    const existing = await User.findByEmail(data.email);
    if (existing) {
      this.logger.tagged('AUTH', `Регистрация отклонена, email занят: ${data.email}`);
      throw httpError(409, 'EMAIL_EXISTS', 'Email already exists');
    }

    const passwordHash = await bcrypt.hash(data.password, config.auth.bcryptRounds);
    const user = await User.create({
      ...data,
      password_hash: passwordHash,
      role: 'user',
    });

    this.logger.tagged('AUTH', `Пользователь создан: ${user.email}, роль=${user.role}`);
    const tokens = await this.issueTokens(user);
    return { user, ...tokens };
  }

  /**
   * @param {string} email
   * @param {string} password
   * @param {{ ip?: string }} [meta]
   * @returns {Promise<object>}
   */
  async login(email, password, meta = {}) {
    this.logger.tagged('AUTH', `Попытка входа: ${email} (ip=${meta.ip || 'n/a'})`);

    const user = await User.findByEmail(email, { withPassword: true });
    const valid = Boolean(user && user.password_hash)
      ? await bcrypt.compare(password, user.password_hash)
      : false;

    if (!valid) {
      this.logger.tagged('AUTH', `Вход отклонён: ${email} — неверный email или пароль`);
      throw httpError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
    }

    this.logger.tagged('AUTH', `Вход выполнен: ${user.email}, роль=${user.role}`);
    const tokens = await this.issueTokens(user);
    const { password_hash: _hidden, ...publicUser } = user;
    return { user: publicUser, ...tokens };
  }

  /**
   * @param {string} token
   * @returns {Promise<object>}
   */
  async refresh(token) {
    let payload;
    try {
      payload = verifyRefresh(token);
    } catch (error) {
      this.logger.tagged('AUTH', `Обновление токена отклонено: ${error.name}`);
      throw httpError(401, 'INVALID_TOKEN', 'Invalid token');
    }
    if (payload.type !== 'refresh') {
      throw httpError(401, 'INVALID_TOKEN', 'Invalid token');
    }

    const session = await this.collection.findOne({ jti: payload.jti });
    if (!session) {
      this.logger.tagged('AUTH', `Refresh-сессия не найдена или уже использована: ${payload.jti}`);
      throw httpError(401, 'INVALID_TOKEN', 'Invalid token');
    }

    await this.collection.deleteOne({ jti: payload.jti });
    const user = await User.findById(payload.userId);
    if (!user) throw httpError(401, 'INVALID_TOKEN', 'Invalid token');

    this.logger.tagged('AUTH', `Токены обновлены (rotation): ${user.email}`);
    const tokens = await this.issueTokens(user);
    return { user, ...tokens };
  }

  /**
   * @param {string} token refresh token
   * @param {string} [accessJti]
   * @returns {Promise<{ loggedOut: boolean }>}
   */
  async logout(token, accessJti) {
    let payload = null;
    try {
      payload = verifyRefresh(token);
    } catch {
      // An expired refresh token is already useless; still revoke the access token.
    }

    if (payload && payload.jti) {
      await this.collection.deleteOne({ jti: payload.jti });
    }
    if (accessJti) {
      this.revokedAccess.add(accessJti);
    }

    this.logger.tagged('AUTH', `Выход выполнен, refresh-сессия удалена${accessJti ? ', access-токен отозван' : ''}`);
    return { loggedOut: true };
  }

  /**
   * @param {string} token
   * @returns {object} decoded payload
   */
  verifyAccess(token) {
    return verifyAccess(token);
  }

  /**
   * @param {string} jti
   * @returns {boolean}
   */
  isAccessRevoked(jti) {
    return Boolean(jti) && this.revokedAccess.has(jti);
  }

  /**
   * @param {object} user
   * @returns {Promise<{ accessToken: string, refreshToken: string, expiresIn: number, tokenType: string }>}
   */
  async issueTokens(user) {
    const payload = {
      userId: String(user._id),
      email: user.email,
      role: user.role || 'user',
    };
    const accessJti = randomUUID();
    const refreshJti = randomUUID();

    const accessToken = signAccess(payload, { jwtid: accessJti });
    const refreshToken = signRefresh(payload, { jwtid: refreshJti });
    const expiresIn = ttlToSeconds(config.auth.accessTtl);

    await this.collection.insertOne({
      jti: refreshJti,
      user_id: String(user._id),
      created_at: new Date(),
      expires_at: new Date(Date.now() + ttlToSeconds(config.auth.refreshTtl) * 1000),
    });

    return { accessToken, refreshToken, expiresIn, tokenType: 'Bearer', accessJti };
  }

  /**
   * Removes every session of a user (used by admin delete).
   * @param {string} userId
   */
  async revokeUser(userId) {
    const result = await this.collection.deleteMany({ user_id: String(userId) });
    return result.deletedCount;
  }
}

module.exports = { AuthService };
