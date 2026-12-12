'use strict';

/**
 * @param {object} result
 * @returns {object}
 */
function authResponse(result) {
  return {
    data: result.user,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    tokenType: result.tokenType,
    expiresIn: result.expiresIn,
  };
}

/**
 * @param {object} ctx
 */
async function register(ctx) {
  const result = await ctx.services.auth.register(ctx.validated.body, { ip: ctx.ip });
  ctx.status = 201;
  ctx.body = authResponse(result);
}

/**
 * @param {object} ctx
 */
async function login(ctx) {
  const { email, password } = ctx.validated.body;
  const result = await ctx.services.auth.login(email, password, { ip: ctx.ip });
  ctx.body = authResponse(result);
}

/**
 * @param {object} ctx
 */
async function refresh(ctx) {
  const result = await ctx.services.auth.refresh(ctx.validated.body.refreshToken);
  ctx.body = authResponse(result);
}

/**
 * @param {object} ctx
 */
async function logout(ctx) {
  const { refreshToken } = ctx.validated.body;
  const result = await ctx.services.auth.logout(refreshToken, ctx.user.tokenId);
  ctx.body = { data: result };
}

module.exports = { register, login, refresh, logout };
