'use strict';

const GROUP_PATTERN = /^\d{3}$/;

/**
 * Validates student data for create/update.
 * @param {object} data
 * @param {{ partial?: boolean }} [options]
 * @returns {{ valid: boolean, errors: Record<string, string> }}
 */
function validateStudent(data, options = {}) {
  const errors = {};
  const partial = Boolean(options.partial);
  const has = (key) => Object.prototype.hasOwnProperty.call(data, key);

  if (!partial || has('name')) {
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    if (name.length < 2) errors.name = 'name слишком короткое (мин. 2 символа)';
    else if (name.length > 100) errors.name = 'name слишком длинное (макс. 100 символов)';
  }

  if (!partial || has('group_name')) {
    const group = typeof data.group_name === 'string' ? data.group_name.trim() : '';
    if (!GROUP_PATTERN.test(group)) {
      errors.group_name = `group_name не соответствует формату 478 (три цифры): "${group}"`;
    }
  }

  if (!partial || has('course')) {
    if (!Number.isInteger(data.course) || data.course < 1 || data.course > 4) {
      errors.course = 'course должен быть целым числом от 1 до 4';
    }
  }

  if (!partial || has('grade')) {
    if (data.grade !== null && data.grade !== undefined) {
      if (typeof data.grade !== 'number' || data.grade < 0 || data.grade > 5) {
        errors.grade = 'grade должен быть числом от 0 до 5 или NULL';
      }
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Validates a positive integer id.
 * @param {unknown} value
 * @returns {boolean}
 */
function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

module.exports = { GROUP_PATTERN, validateStudent, isPositiveInteger };
