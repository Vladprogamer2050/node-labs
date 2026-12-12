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
 * Maps known MongoDB driver and HTTP errors to status codes.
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
  if (code === 'DUPLICATE_KEY' || code === '11000') {
    return {
      status: 409,
      code: 'DUPLICATE_KEY',
      message: (error && error.message) || 'Нарушено ограничение уникальности',
      details: error.details,
    };
  }
  if (code === 'MONGO_NOT_FOUND') {
    return { status: 404, code, message: error.message };
  }
  if (
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'MongoNetworkError' ||
    code === 'MongoServerSelectionError'
  ) {
    return { status: 503, code, message: 'Сервер MongoDB недоступен' };
  }
  if (code === 'MongoServerError') {
    return { status: 400, code, message: error.message };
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
