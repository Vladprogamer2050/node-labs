'use strict';

/**
 * Error with an HTTP status and a machine-readable code.
 */
class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(status, code, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = status < 500;
  }
}

/**
 * Maps known MySQL and HTTP errors to status codes.
 * @param {any} error
 * @returns {{ status: number, code: string, message: string, details?: object }}
 */
function mapError(error) {
  if (error instanceof HttpError) {
    return { status: error.status, code: error.code, message: error.message, details: error.details };
  }

  const code = error && error.code ? String(error.code) : 'INTERNAL_ERROR';

  if (code === 'VALIDATION_ERROR') {
    return { status: 400, code, message: 'Некорректные данные', details: error.details };
  }
  if (code === 'ER_DUP_ENTRY') {
    return { status: 409, code, message: 'Запись с такими данными уже существует' };
  }
  if (code === 'ER_NO_REFERENCED_ROW' || code === 'ER_NO_REFERENCED_ROW_2') {
    return { status: 400, code, message: 'Нарушена ссылочная целостность' };
  }
  if (code === 'ER_ROW_IS_REFERENCED_2') {
    return { status: 409, code, message: 'Запись используется другими таблицами' };
  }
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'PROTOCOL_CONNECTION_LOST') {
    return { status: 503, code, message: 'База данных временно недоступна' };
  }
  if (code === 'ER_ACCESS_DENIED_ERROR') {
    return { status: 503, code, message: 'Ошибка доступа к базе данных' };
  }

  const status = Number(error && (error.status || error.statusCode));
  if (status === 413) {
    return { status, code: 'PAYLOAD_TOO_LARGE', message: 'Тело запроса слишком большое' };
  }
  if (status === 400) {
    return { status, code: 'BAD_REQUEST', message: error.message || 'Некорректный запрос' };
  }
  if (status === 404) {
    return { status, code: 'NOT_FOUND', message: 'Маршрут не найден' };
  }
  if (status === 405) {
    return { status, code: 'METHOD_NOT_ALLOWED', message: 'Метод не поддерживается' };
  }

  return { status: 500, code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера' };
}

module.exports = { HttpError, mapError };
