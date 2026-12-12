'use strict';

const { httpError } = require('../lib/errors');
const { validate } = require('../lib/validation');

/**
 * Validates the JSON body with Joi and stores the converted value in
 * `ctx.validated.body`. On failure the central error middleware renders 400.
 * @param {object} schema
 */
function validateBody(schema) {
  return async function bodyValidation(ctx, next) {
    const result = validate(schema, ctx.request.body || {});
    if (!result.valid) {
      throw httpError(400, 'VALIDATION_ERROR', 'Validation failed', result.details);
    }
    ctx.validated = { ...(ctx.validated || {}), body: result.value };
    await next();
  };
}

/**
 * Validates query parameters (strings are converted per the Joi schema).
 * @param {object} schema
 */
function validateQuery(schema) {
  return async function queryValidation(ctx, next) {
    const result = validate(schema, ctx.query || {});
    if (!result.valid) {
      throw httpError(400, 'VALIDATION_ERROR', 'Validation failed', result.details);
    }
    ctx.validated = { ...(ctx.validated || {}), query: result.value };
    await next();
  };
}

module.exports = { validateBody, validateQuery };
