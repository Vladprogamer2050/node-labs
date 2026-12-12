'use strict';

const Joi = require('joi');

const GROUP_PATTERN = /^\d{3}$/;

const SORT_FIELDS = ['name', 'email', 'age', 'course', 'group_name', 'created_at'];
const ROLES = ['user', 'admin', 'moderator'];

/**
 * Converts a Joi error into the `[{ field, message }]` shape required by the
 * report format.
 * @param {import('joi').ValidationError} error
 * @returns {{ field: string, message: string }[]}
 */
function details(error) {
  return (error.details || []).map((item) => ({
    field: item.path.join('.') || '_',
    message: item.message,
  }));
}

const emailField = Joi.string().email().max(120).lowercase().trim();
const nameField = Joi.string().min(2).max(100).trim();
const groupField = Joi.string().pattern(GROUP_PATTERN);
const ageField = Joi.number().integer().min(16).max(100);
const courseField = Joi.number().integer().min(1).max(4);

const email = emailField.required();
const name = nameField.required();
const group = groupField.required();

const createUser = Joi.object({
  name,
  email,
  group_name: group,
  age: ageField,
  course: courseField,
}).unknown(false);

const updateUser = Joi.object({
  name: nameField,
  email: emailField,
  group_name: groupField,
  age: ageField,
  course: courseField,
})
  .min(1)
  .unknown(false);

const register = Joi.object({
  name,
  email,
  password: Joi.string().min(8).max(72).required(),
  group_name: group,
  age: ageField,
  course: courseField,
}).unknown(false);

const login = Joi.object({
  email,
  password: Joi.string().min(1).max(72).required(),
}).unknown(false);

const refresh = Joi.object({
  refreshToken: Joi.string().min(10).required(),
}).unknown(false);

const sort = Joi.string().custom((value, helpers) => {
  const field = value.startsWith('-') ? value.slice(1) : value;
  if (!SORT_FIELDS.includes(field)) {
    return helpers.error('any.invalid');
  }
  return value;
}, 'sort whitelist');

const listQuery = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  sort: sort.default('created_at'),
  group_name: Joi.string().pattern(GROUP_PATTERN),
  course: Joi.number().integer().min(1).max(4),
  age_min: Joi.number().integer().min(16).max(100),
  age_max: Joi.number().integer().min(16).max(100),
  search: Joi.string().trim().max(100),
}).unknown(false);

const searchQuery = Joi.object({
  q: Joi.string().trim().min(1).max(100).required(),
  limit: Joi.number().integer().min(1).max(100).default(10),
}).unknown(false);

const exportQuery = Joi.object({
  group_name: Joi.string().pattern(GROUP_PATTERN),
  course: Joi.number().integer().min(1).max(4),
  age_min: Joi.number().integer().min(16).max(100),
  age_max: Joi.number().integer().min(16).max(100),
  sort: sort,
}).unknown(false);

const MESSAGES = {
  'any.required': 'обязательное поле',
  'any.invalid': 'недопустимое значение',
  'string.base': 'должно быть строкой',
  'string.empty': 'не может быть пустым',
  'string.min': 'минимум {#limit} символа',
  'string.max': 'максимум {#limit} символов',
  'string.email': 'неверный формат email',
  'string.pattern.base': 'неверный формат',
  'number.base': 'должно быть числом',
  'number.integer': 'должно быть целым числом',
  'number.min': 'должно быть не меньше {#limit}',
  'number.max': 'должно быть не больше {#limit}',
  'object.unknown': 'неизвестное поле',
  'object.min': 'нужно хотя бы одно поле',
};

/**
 * @param {object} schema
 * @param {object} value
 * @param {{ convert?: boolean }} [options]
 */
function validate(schema, value, options = {}) {
  const result = schema.validate(value, {
    abortEarly: false,
    convert: options.convert !== false,
    stripUnknown: false,
    messages: MESSAGES,
  });

  return {
    valid: !result.error,
    value: result.value,
    details: result.error ? details(result.error) : [],
  };
}

module.exports = {
  GROUP_PATTERN,
  SORT_FIELDS,
  ROLES,
  schemas: { createUser, updateUser, register, login, refresh, listQuery, searchQuery, exportQuery },
  validate,
};
