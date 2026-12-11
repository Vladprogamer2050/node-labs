'use strict';

const { HttpError } = require('../lib/http-error');
const { parseListQuery, parseId } = require('../lib/query');

async function list(ctx) {
  const { value, hit } = await ctx.services.groups.list();
  ctx.set('X-Cache', hit ? 'HIT' : 'MISS');
  ctx.body = { data: value };
}

async function create(ctx) {
  const group = await ctx.services.groups.create(ctx.request.body || {});
  ctx.status = 201;
  ctx.set('Location', `/api/groups/${group.id}`);
  ctx.body = { data: group };
}

async function students(ctx) {
  const id = parseId(ctx.params.id);
  const query = parseListQuery(ctx.query);
  const result = await ctx.services.groups.students(id, query);
  if (!result) throw new HttpError(404, 'GROUP_NOT_FOUND', `Группа id=${id} не найдена`);

  ctx.set('X-Cache', result.hit ? 'HIT' : 'MISS');
  ctx.body = {
    group: result.group,
    data: result.value.data,
    pagination: {
      total: result.value.total,
      limit: result.value.limit,
      offset: result.value.offset,
      pages: result.value.pages,
    },
  };
}

module.exports = { list, create, students };
