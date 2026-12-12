'use strict';

const { HttpError } = require('../lib/http-error');
const { parseListQuery, parseObjectId } = require('../lib/query');

async function list(ctx) {
  const query = parseListQuery(ctx.query);
  const { value, hit } = await ctx.services.students.list(query);
  ctx.set('X-Cache', hit ? 'HIT' : 'MISS');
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

async function get(ctx) {
  const id = parseObjectId(ctx.params.id);
  const { value, hit } = await ctx.services.students.get(id);
  if (!value) throw new HttpError(404, 'STUDENT_NOT_FOUND', `Студент id=${id} не найден`);
  ctx.set('X-Cache', hit ? 'HIT' : 'MISS');
  ctx.body = { data: value };
}

async function create(ctx) {
  const student = await ctx.services.students.create(ctx.request.body || {});
  ctx.status = 201;
  ctx.set('Location', `/api/students/${student._id}`);
  ctx.body = { data: student };
}

async function update(ctx) {
  const id = parseObjectId(ctx.params.id);
  const student = await ctx.services.students.update(id, ctx.request.body || {});
  if (!student) throw new HttpError(404, 'STUDENT_NOT_FOUND', `Студент id=${id} не найден`);
  ctx.body = { data: student };
}

async function remove(ctx) {
  const id = parseObjectId(ctx.params.id);
  const deleted = await ctx.services.students.delete(id);
  if (!deleted) throw new HttpError(404, 'STUDENT_NOT_FOUND', `Студент id=${id} не найден`);
  ctx.status = 204;
  ctx.body = null;
}

async function stats(ctx) {
  const { value, hit } = await ctx.services.students.stats();
  ctx.set('X-Cache', hit ? 'HIT' : 'MISS');
  ctx.body = { data: value };
}

async function batch(ctx) {
  const body = ctx.request.body;
  const items = Array.isArray(body) ? body : body && body.students;
  const ids = await ctx.services.students.batch(items);
  ctx.status = 201;
  ctx.body = { created: ids.length, transaction: 'committed', ids };
}

async function search(ctx) {
  const query = String(ctx.query.q || '').trim();
  if (query.length < 2 || query.length > 100) {
    const error = new HttpError(400, 'VALIDATION_ERROR', 'Некорректные параметры запроса', {
      q: 'от 2 до 100 символов',
    });
    throw error;
  }
  const limit = Math.min(Math.max(Number(ctx.query.limit) || 10, 1), 100);
  const { found, data } = await ctx.services.students.search(query, { limit });
  ctx.body = { found, data };
}

module.exports = { list, get, create, update, remove, stats, batch, search };
