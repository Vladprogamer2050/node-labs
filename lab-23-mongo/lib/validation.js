'use strict';

const Ajv = require('ajv');

const GROUP_PATTERN = /^\d{3}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * JSON Schema for a student document. `created_at` and `email` are optional:
 * the DAO fills the date and derives a unique demo email when it is missing.
 */
const studentSchema = {
  $id: 'student',
  type: 'object',
  additionalProperties: false,
  required: ['name', 'group_name', 'course'],
  properties: {
    name: { type: 'string', minLength: 2, maxLength: 100 },
    group_name: { type: 'string', pattern: '^\\d{3}$' },
    course: { type: 'integer', minimum: 1, maximum: 4 },
    grade: { type: ['number', 'null'], minimum: 0, maximum: 5 },
    email: { type: 'string', pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$', maxLength: 120 },
    created_at: { type: 'string' },
  },
};

const ajv = new Ajv({ allErrors: true, coerceTypes: false });
const validate = ajv.compile(studentSchema);

/**
 * Converts Ajv errors into the `{ field: message }` shape used by the API.
 * @param {import('ajv').ErrorObject[]|null|undefined} errors
 * @returns {Record<string, string>}
 */
function collectErrors(errors) {
  const details = {};
  for (const error of errors || []) {
    const field = error.instancePath ? error.instancePath.slice(1) : error.params.missingProperty || '_';
    if (!details[field]) details[field] = error.message || 'некорректное значение';
  }
  return details;
}

/**
 * @param {object} data
 * @param {{ partial?: boolean }} [options]
 * @returns {{ valid: boolean, errors: Record<string, string>, value: object }}
 */
function validateStudent(data, options = {}) {
  const source = data && typeof data === 'object' ? data : {};
  const value = {};

  for (const key of ['name', 'group_name', 'course', 'grade', 'email', 'created_at']) {
    if (source[key] !== undefined) value[key] = source[key];
  }
  if (typeof value.name === 'string') value.name = value.name.trim();
  if (typeof value.group_name === 'string') value.group_name = value.group_name.trim();
  if (typeof value.email === 'string') value.email = value.email.trim().toLowerCase();

  if (options.partial) {
    const partial = {};
    for (const key of Object.keys(value)) partial[key] = value[key];
    return runPartial(partial);
  }

  const valid = validate(value);
  return { valid: Boolean(valid), errors: collectErrors(validate.errors), value };
}

/**
 * Validates a subset by rebuilding a full document from the provided fields.
 * Required fields are only enforced by the caller (create), so update requests
 * check types and ranges without demanding `name`/`group_name`/`course`.
 * @param {object} partial
 */
function runPartial(partial) {
  const errors = {};
  const isString = (value) => typeof value === 'string';

  if (partial.name !== undefined && (!isString(partial.name) || partial.name.length < 2 || partial.name.length > 100)) {
    errors.name = 'должно быть строкой от 2 до 100 символов';
  }
  if (partial.group_name !== undefined && (!isString(partial.group_name) || !GROUP_PATTERN.test(partial.group_name))) {
    errors.group_name = 'три цифры, например 478';
  }
  if (partial.course !== undefined && (!Number.isInteger(partial.course) || partial.course < 1 || partial.course > 4)) {
    errors.course = 'целое число от 1 до 4';
  }
  if (partial.grade !== undefined && partial.grade !== null) {
    if (typeof partial.grade !== 'number' || !Number.isFinite(partial.grade) || partial.grade < 0 || partial.grade > 5) {
      errors.grade = 'число от 0 до 5 или null';
    }
  }
  if (partial.email !== undefined && (!isString(partial.email) || !EMAIL_PATTERN.test(partial.email) || partial.email.length > 120)) {
    errors.email = 'некорректный email';
  }
  if (partial.created_at !== undefined && !isString(partial.created_at)) {
    errors.created_at = 'строка с датой';
  }

  return { valid: Object.keys(errors).length === 0, errors, value: partial };
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

module.exports = {
  GROUP_PATTERN,
  EMAIL_PATTERN,
  studentSchema,
  validateStudent,
  isPositiveInteger,
};
