'use strict';

const { ObjectId } = require('mongodb');

const { HttpError } = require('./http-error');
const { GROUP_PATTERN } = require('../../lib/validation');
const { SORT_FIELDS, SORT_ORDERS } = require('../../dao/StudentDAO');

/**
 * @param {Record<string, string>} details
 * @returns {HttpError}
 */
function badRequest(details) {
  return new HttpError(400, 'VALIDATION_ERROR', 'Некорректные параметры запроса', details);
}

/**
 * @param {unknown} value
 * @param {{ min?: number, max?: number, fallback: number, name: string }} options
 * @returns {number}
 */
function integer(value, options) {
  if (value === undefined || value === '') return options.fallback;
  const parsed = Number(String(value));
  if (!Number.isInteger(parsed) || parsed < options.min || parsed > options.max) {
    throw badRequest({ [options.name]: `целое число от ${options.min} до ${options.max}` });
  }
  return parsed;
}

/**
 * Validates and normalizes GET /api/students query parameters.
 * @param {Record<string, unknown>} query
 */
function parseListQuery(query = {}) {
  const details = {};
  const result = {
    limit: integer(query.limit, { min: 1, max: 200, fallback: 10, name: 'limit' }),
    offset: integer(query.offset, { min: 0, max: 1000000, fallback: 0, name: 'offset' }),
    sort: 'created_at',
    order: 'asc',
  };

  if (query.sort !== undefined) {
    if (!SORT_FIELDS.has(String(query.sort))) {
      details.sort = `допустимо: ${[...SORT_FIELDS].join(', ')}`;
    } else {
      result.sort = String(query.sort);
    }
  }

  if (query.order !== undefined) {
    const order = String(query.order).toLowerCase();
    if (!SORT_ORDERS.has(order)) details.order = 'asc или desc';
    else result.order = order;
  }

  if (query.group_name !== undefined) {
    const group = String(query.group_name).trim();
    if (!GROUP_PATTERN.test(group)) details.group_name = 'три цифры, например 478';
    else result.group_name = group;
  }

  if (query.course !== undefined) {
    const course = Number(String(query.course));
    if (!Number.isInteger(course) || course < 1 || course > 4) details.course = 'целое число от 1 до 4';
    else result.course = course;
  }

  for (const key of ['grade_min', 'grade_max']) {
    if (query[key] === undefined) continue;
    const grade = Number(String(query[key]));
    if (!Number.isFinite(grade) || grade < 0 || grade > 5) details[key] = 'число от 0 до 5';
    else result[key] = grade;
  }

  if (result.grade_min !== undefined && result.grade_max !== undefined && result.grade_min > result.grade_max) {
    details.grade_min = 'не должно быть больше grade_max';
  }

  if (query.search !== undefined) {
    const search = String(query.search).trim();
    if (search.length > 100) details.search = 'не более 100 символов';
    else if (search.length > 0) result.search = search;
  }

  if (Object.keys(details).length > 0) throw badRequest(details);
  return result;
}

/**
 * Validates a Mongo ObjectId from the URL.
 * @param {unknown} value
 * @returns {string}
 */
function parseObjectId(value) {
  const id = String(value);
  if (!ObjectId.isValid(id)) {
    throw badRequest({ id: 'ObjectId из 24 hex-символов' });
  }
  return id;
}

/**
 * Builds a stable cache key suffix for a normalized query.
 * @param {object} query
 * @returns {string}
 */
function queryKey(query) {
  return Object.keys(query)
    .sort()
    .map((key) => `${key}=${query[key]}`)
    .join('&');
}

module.exports = { parseListQuery, parseObjectId, queryKey, badRequest };
