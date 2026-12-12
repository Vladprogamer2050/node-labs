'use strict';

const { httpError } = require('../lib/errors');

/**
 * @param {string} header
 * @returns {string|null}
 */
function bearer(header) {
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

/**
 * Requires a valid access token and exposes `ctx.user`.
 * @param {{ authService: import('../services/authService').AuthService }} options
 */
function authenticate(options) {
  return async function authMiddleware(ctx, next) {
    const token = bearer(ctx.get('authorization'));
    if (!token) {
      throw httpError(401, 'UNAUTHORIZED', 'Unauthorized');
    }

    const payload = options.authService.verifyAccess(token);
    if (options.authService.isAccessRevoked(payload.jti)) {
      throw httpError(401, 'TOKEN_REVOKED', 'Token revoked');
    }

    ctx.user = {
      userId: payload.userId,
      email: payload.email,
      role: payload.role,
      tokenId: payload.jti,
    };
    await next();
  };
}

/**
 * Role guard, used after `authenticate`.
 * @param {...string} roles
 */
function requireRole(...roles) {
  return async function roleMiddleware(ctx, next) {
    if (!ctx.user) throw httpError(401, 'UNAUTHORIZED', 'Unauthorized');
    if (!roles.includes(ctx.user.role)) {
      throw httpError(403, 'FORBIDDEN', `Forbidden: ${roles.join(' or ')} role required`);
    }
    await next();
  };
}

/**
 * Allows admins and the owner of the record to change it.
 * @param {(ctx: object) => string} getOwnerId
 */
function ownerOrAdmin(getOwnerId) {
  return async function ownershipMiddleware(ctx, next) {
    if (!ctx.user) throw httpError(401, 'UNAUTHORIZED', 'Unauthorized');
    if (ctx.user.role !== 'admin' && String(getOwnerId(ctx)) !== String(ctx.user.userId)) {
      throw httpError(403, 'FORBIDDEN', 'Forbidden: owner or admin role required');
    }
    await next();
  };
}

module.exports = { authenticate, requireRole, ownerOrAdmin, bearer };
