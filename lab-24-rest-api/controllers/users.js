'use strict';

const { httpError } = require('../lib/errors');

/**
 * @param {object} ctx
 * @param {object} user
 */
function assertOwnerOrAdmin(ctx, user) {
  if (ctx.user.role === 'admin') return;
  if (String(user._id) !== String(ctx.user.userId)) {
    throw httpError(403, 'FORBIDDEN', 'Forbidden: owner or admin role required');
  }
}

/**
 * @param {object} ctx
 */
async function list(ctx) {
  const query = ctx.validated.query;
  const result = await ctx.services.users.list(query);
  ctx.body = {
    data: result.data,
    pagination: {
      total: result.total,
      page: result.page,
      limit: result.limit,
      pages: result.pages,
    },
  };
}

/**
 * @param {object} ctx
 */
async function get(ctx) {
  ctx.body = { data: await ctx.services.users.get(ctx.params.id) };
}

/**
 * @param {object} ctx
 */
async function create(ctx) {
  const user = await ctx.services.users.create(ctx.validated.body);
  ctx.status = 201;
  ctx.set('Location', `/api/users/${user._id}`);
  ctx.body = { data: user };
}

/**
 * @param {object} ctx
 */
async function update(ctx) {
  const existing = await ctx.services.users.get(ctx.params.id);
  assertOwnerOrAdmin(ctx, existing);
  ctx.body = { data: await ctx.services.users.update(ctx.params.id, ctx.validated.body) };
}

/**
 * @param {object} ctx
 */
async function remove(ctx) {
  const existing = await ctx.services.users.get(ctx.params.id);
  assertOwnerOrAdmin(ctx, existing);
  await ctx.services.users.remove(ctx.params.id);
  ctx.status = 204;
}

/**
 * @param {object} ctx
 */
async function search(ctx) {
  const { q, limit } = ctx.validated.query;
  ctx.body = await ctx.services.users.search(q, { limit });
}

/**
 * @param {object} ctx
 */
async function stats(ctx) {
  ctx.body = { data: await ctx.services.users.stats() };
}

/**
 * @param {object} ctx
 */
async function exportCsv(ctx) {
  const { csv, count } = await ctx.services.users.exportCsv(ctx.validated.query);
  const filename = `users-${new Date().toISOString().slice(0, 10)}.csv`;
  ctx.set('Content-Type', 'text/csv; charset=utf-8');
  ctx.set('Content-Disposition', `attachment; filename="${filename}"`);
  ctx.set('X-Export-Count', String(count));
  ctx.body = csv;
}

module.exports = { list, get, create, update, remove, search, stats, exportCsv, assertOwnerOrAdmin };
