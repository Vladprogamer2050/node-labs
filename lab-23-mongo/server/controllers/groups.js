'use strict';

const { HttpError } = require('../lib/http-error');
const { parseListQuery } = require('../lib/query');

async function list(ctx) {
  const { value, hit } = await ctx.services.groups.list();
  ctx.set('X-Cache', hit ? 'HIT' : 'MISS');
  ctx.body = { data: value };
}

async function create(ctx) {
  const group = await ctx.services.groups.upsert(ctx.request.body || {});
  ctx.status = 201;
  ctx.set('Location', `/api/groups/${group.name}/students`);
  ctx.body = { data: group };
}

async function students(ctx) {
  const group = String(ctx.params.group);
  if (!/^\d{3}$/.test(group)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Некорректные параметры запроса', {
      group: 'три цифры, например 478',
    });
  }

  const query = parseListQuery({ ...ctx.query, group_name: undefined });
  const value = await ctx.services.groups.students(group, query);
  ctx.body = {
    data: value.data,
    pagination: {
      total: value.total,
      limit: value.limit,
      offset: value.offset,
      pages: value.pages,
    },
  };
}

module.exports = { list, create, students };
