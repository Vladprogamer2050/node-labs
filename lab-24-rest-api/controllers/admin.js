'use strict';

/**
 * Admin-only listing: includes role and email notification flags.
 * @param {object} ctx
 */
async function list(ctx) {
  const result = await ctx.services.users.list(ctx.validated.query);
  ctx.body = {
    data: result.data,
    pagination: {
      total: result.total,
      page: result.page,
      limit: result.limit,
      pages: result.pages,
    },
    scope: 'admin',
  };
}

module.exports = { list };
