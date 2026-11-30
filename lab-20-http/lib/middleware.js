'use strict';

const { parseUrl, logRequest } = require('./http-utils');

/**
 * Runs a middleware stack in order. Each middleware receives (req, res, next);
 * calling next() moves to the next one, next(error) jumps to the error handler.
 * @param {Function[]} stack
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {(error?: Error) => void} [final]
 */
function runStack(stack, req, res, final) {
  let index = 0;
  let stopped = false;

  const finish = (error) => {
    if (stopped) return;
    stopped = true;
    if (final) final(error);
  };

  const next = (error) => {
    if (error) return finish(error);
    const middleware = stack[index];
    index += 1;
    if (!middleware) return finish();

    try {
      middleware(req, res, next);
    } catch (caught) {
      finish(caught);
    }
  };

  next();
}

/**
 * Sets the group header on every response (task 5 requirement).
 * @param {string} group
 * @returns {Function}
 */
function groupHeader(group) {
  return (req, res, next) => {
    res.setHeader('X-Group', group);
    next();
  };
}

/**
 * Measures the request, logs it to the console, appends to the access log and
 * records metrics.
 * @param {{ group: string, stream?: import('node:fs').WriteStream, metrics?: object }} options
 * @returns {Function}
 */
function requestLogger({ group, stream, metrics }) {
  return (req, res, next) => {
    const started = Date.now();
    const { pathname } = parseUrl(req);

    res.on('finish', () => {
      const elapsed = Date.now() - started;
      logRequest({ method: req.method, url: pathname, status: res.statusCode, group, ms: elapsed });
      if (metrics) metrics.record(req.method, res.statusCode);
      if (stream) {
        stream.write(`[${new Date().toISOString()}] [${group}] ${req.method} ${req.url} ${res.statusCode}\n`);
      }
    });

    next();
  };
}

/**
 * Attaches the parsed URL to the request so later middleware do not parse it twice.
 * @returns {Function}
 */
function urlParser() {
  return (req, res, next) => {
    req.parsedUrl = parseUrl(req);
    next();
  };
}

module.exports = { runStack, groupHeader, requestLogger, urlParser };
