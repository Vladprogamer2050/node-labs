'use strict';

const jwt = require('jsonwebtoken');

const config = require('../config');

/**
 * Converts a TTL string such as "15m" or "7d" to seconds.
 * @param {string} value
 * @returns {number}
 */
function ttlToSeconds(value) {
  const match = /^(\d+)([smhd])$/.exec(String(value).trim());
  if (!match) return Number(value) || 0;

  const amount = Number(match[1]);
  const unit = match[2];
  const factor = { s: 1, m: 60, h: 3600, d: 86400 }[unit];
  return amount * factor;
}

/**
 * Signs a short-lived access token. The payload carries the fields required by
 * the lab: userId, email and role; `jti` lets logout revoke a single token.
 * @param {{ userId: string, email: string, role: string }} payload
 * @param {{ secret?: string, ttl?: string, jwtid?: string }} [options]
 * @returns {string}
 */
function signAccess(payload, options = {}) {
  return jwt.sign(
    { userId: payload.userId, email: payload.email, role: payload.role },
    options.secret || config.auth.accessSecret,
    {
      algorithm: 'HS256',
      expiresIn: options.ttl || config.auth.accessTtl,
      jwtid: options.jwtid,
    },
  );
}

/**
 * Signs a refresh token. Only the id is used later to find the stored session.
 * @param {{ userId: string, email: string, role: string }} payload
 * @param {{ secret?: string, ttl?: string, jwtid: string }} options
 * @returns {string}
 */
function signRefresh(payload, options) {
  return jwt.sign(
    { userId: payload.userId, email: payload.email, role: payload.role, type: 'refresh' },
    options.secret || config.auth.refreshSecret,
    {
      algorithm: 'HS256',
      expiresIn: options.ttl || config.auth.refreshTtl,
      jwtid: options.jwtid,
    },
  );
}

/**
 * @param {string} token
 * @returns {object}
 */
function verifyAccess(token) {
  return jwt.verify(token, config.auth.accessSecret, { algorithms: ['HS256'] });
}

/**
 * @param {string} token
 * @returns {object}
 */
function verifyRefresh(token) {
  return jwt.verify(token, config.auth.refreshSecret, { algorithms: ['HS256'] });
}

module.exports = { ttlToSeconds, signAccess, signRefresh, verifyAccess, verifyRefresh };
