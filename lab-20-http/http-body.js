#!/usr/bin/env node
'use strict';

const http = require('node:http');

const config = require('./config');
const { parseArgs } = require('./lib/args');
const { formatBytes } = require('./lib/format');
const {
  parseUrl, logRequest, contentTypeOf, readBody, parseBody,
  sendJson, sendText, sendError,
} = require('./lib/http-utils');
const { listen, manage } = require('./lib/lifecycle');

/**
 * Task 3: reading the request body from the data/end events.
 * @returns {import('node:http').RequestListener}
 */
function createHandler() {
  return async (req, res) => {
    const started = Date.now();
    const { pathname, search } = parseUrl(req);
    const url = `${pathname}${search}`;

    res.on('finish', () => {
      logRequest({ method: req.method, url, status: res.statusCode, group: config.group, ms: Date.now() - started });
    });

    if (req.method === 'GET' && pathname === '/') {
      return sendJson(res, 200, {
        lab: config.lab,
        group: config.group,
        limit: formatBytes(config.bodyLimit),
        endpoints: [
          'POST /echo  (application/json, text/plain, application/octet-stream)',
          'POST /form  (application/x-www-form-urlencoded)',
        ],
      });
    }

    if (req.method !== 'POST' || (pathname !== '/echo' && pathname !== '/form')) {
      return sendError(res, 404, `Маршрут ${req.method} ${pathname} не найден`);
    }

    const type = contentTypeOf(req.headers['content-type']) || 'application/octet-stream';
    let body;

    try {
      body = await readBody(req, config.bodyLimit);
    } catch (error) {
      if (error.code === 'PAYLOAD_TOO_LARGE') {
        console.log(
          `[body] ${req.method} ${pathname}: превышен лимит, получено не менее ` +
            `${formatBytes(error.received)} (лимит ${formatBytes(error.limit)})`,
        );
        return sendJson(res, 413, {
          error: 'Payload Too Large',
          message: `Тело запроса превышает лимит ${formatBytes(error.limit)}`,
          limit: error.limit,
          receivedAtLeast: error.received,
        });
      }

      console.log(`[body] ${req.method} ${pathname}: ошибка чтения тела (${error.message})`);
      return sendError(res, 400, 'Не удалось прочитать тело запроса');
    }

    console.log(
      `[body] ${req.method} ${pathname}: ${formatBytes(body.size)} ` +
        `(${type}), чанков: ${body.chunks}`,
    );

    if (pathname === '/form') {
      const parsed = parseBody(body.buffer, 'application/x-www-form-urlencoded');
      return sendJson(res, 200, parsed.value);
    }

    let parsed;
    try {
      parsed = parseBody(body.buffer, type);
    } catch {
      return sendError(res, 400, 'Некорректный JSON в теле запроса');
    }

    if (parsed.kind === 'json') {
      const value = parsed.value;
      const payload =
        value && typeof value === 'object' && !Array.isArray(value)
          ? { ...value, group: config.group }
          : { group: config.group, value };
      return sendJson(res, 200, payload);
    }

    if (parsed.kind === 'text') {
      return sendText(res, 200, parsed.value);
    }

    if (parsed.kind === 'binary') {
      return sendJson(res, 200, {
        contentType: type,
        bytes: parsed.value.bytes,
        base64Head: parsed.value.base64Head,
        group: config.group,
      });
    }

    return sendJson(res, 200, {
      contentType: type,
      bytes: body.size,
      preview: body.buffer.toString('utf8').slice(0, 120),
      group: config.group,
    });
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const port = args.port === undefined ? config.httpPort : Number(args.port);
  const duration = args.duration === undefined ? 0 : Number(args.duration);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('Флаг --port принимает целое число от 1 до 65535.');
    process.exit(1);
  }

  const server = http.createServer(createHandler());
  listen(server, {
    port,
    label: 'HTTP-сервер (задание 3, тело запроса)',
    extra: `Группа: ${config.group}, лимит тела: ${formatBytes(config.bodyLimit)}`,
  });
  manage([server], { duration });
  console.log(`Адрес: http://localhost:${port}/  (Ctrl+C — остановка)`);
}

main();
