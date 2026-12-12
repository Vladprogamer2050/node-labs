'use strict';

/**
 * Error with an HTTP status and a machine-readable code. Controllers and
 * services throw it; the central error middleware renders it.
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
  }
}

/**
 * @param {number} status
 * @param {string} code
 * @param {string} message
 * @param {object} [details]
 * @returns {HttpError}
 */
function httpError(status, code, message, details) {
  return new HttpError(status, code, message, details);
}

/**
 * Maps Mongo driver and HTTP errors to a status, code and safe message.
 * @param {any} error
 * @returns {{ status: number, code: string, message: string, details?: object }}
 */
function mapError(error) {
  if (error instanceof HttpError) {
    return { status: error.status, code: error.code, message: error.message, details: error.details };
  }

  const code = error && error.code ? String(error.code) : 'INTERNAL_ERROR';
  if (error && error.name === 'TokenExpiredError') {
    return { status: 401, code: 'TOKEN_EXPIRED', message: 'Token expired, refresh it' };
  }
  if (error && (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError')) {
    return { status: 401, code: 'INVALID_TOKEN', message: 'Invalid token' };
  }
  if (code === '11000' || code === 'DUPLICATE_KEY') {
    return { status: 409, code: 'EMAIL_EXISTS', message: 'Email already exists' };
  }
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'MongoServerSelectionError') {
    return { status: 503, code: 'DB_UNAVAILABLE', message: 'Database unavailable' };
  }
  if (code === 'MODEL_VALIDATION') {
    return { status: 400, code: 'VALIDATION_ERROR', message: error.message };
  }

  const status = Number(error && (error.status || error.statusCode));
  if (status === 413) return { status, code: 'PAYLOAD_TOO_LARGE', message: 'Payload too large' };
  if (status === 400) {
    return { status, code: 'BAD_REQUEST', message: error.message || 'Bad request' };
  }
  if (status === 404) return { status, code: 'NOT_FOUND', message: 'Not found' };
  if (status === 405) return { status, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' };

  return { status: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' };
}

module.exports = { HttpError, httpError, mapError };
