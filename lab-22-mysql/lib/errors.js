'use strict';

/**
 * Human readable Russian explanation for the MySQL error codes used in the lab.
 * @type {Record<string, string>}
 */
const MESSAGES = {
  ECONNREFUSED: 'Сервер MySQL недоступен: соединение отклонено',
  ETIMEDOUT: 'Истекло время ожидания подключения к MySQL',
  PROTOCOL_CONNECTION_LOST: 'Соединение с MySQL потеряно',
  ER_ACCESS_DENIED_ERROR: 'Доступ запрещён: неверный пользователь или пароль',
  ER_PARSE_ERROR: 'Синтаксическая ошибка в SQL-запросе',
  ER_DUP_ENTRY: 'Нарушено ограничение уникальности (дубликат)',
  ER_NO_REFERENCED_ROW: 'Нарушена внешняя связь: родительская запись не найдена',
  ER_NO_REFERENCED_ROW_2: 'Нарушена внешняя связь: родительская запись не найдена',
  ER_BAD_NULL_ERROR: 'Попытка записать NULL в NOT NULL-поле',
  ER_ROW_IS_REFERENCED_2: 'Запись используется дочерними таблицами',
  ER_DATA_TOO_LONG: 'Значение длиннее, чем позволяет поле',
};

/**
 * @param {{ code?: string, errno?: number, sqlMessage?: string, message?: string }} error
 * @returns {string}
 */
function describeError(error) {
  if (!error) return 'Неизвестная ошибка';
  const known = error.code && MESSAGES[error.code];
  const detail = error.sqlMessage || error.message || '';
  return known ? `${known}: ${detail}` : detail || String(error.code || error);
}

/**
 * Prints a MySQL error in a single, stable format.
 * @param {string} stage
 * @param {any} error
 */
function printError(stage, error) {
  console.log(`[${error.code || 'ERROR'}] ${stage}: ${describeError(error)}`);
}

module.exports = { MESSAGES, describeError, printError };
