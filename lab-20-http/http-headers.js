#!/usr/bin/env node
'use strict';

const http = require('node:http');

const config = require('./config');
const { parseArgs } = require('./lib/args');
const { layout } = require('./lib/pages');
const { parseUrl, logRequest, sendJson, sendHtml, sendError } = require('./lib/http-utils');
const { listen, manage } = require('./lib/lifecycle');

/**
 * Task 2: reading incoming headers and setting outgoing ones.
 * @returns {import('node:http').RequestListener}
 */
function createHandler() {
  return (req, res) => {
    const started = Date.now();
    const { pathname, search } = parseUrl(req);
    const url = `${pathname}${search}`;

    res.on('finish', () => {
      logRequest({ method: req.method, url, status: res.statusCode, group: config.group, ms: Date.now() - started });
    });

    if (pathname === '/headers') {
      // request.headers keys are always lower case in Node.js.
      return sendJson(res, 200, {
        headers: req.headers,
        method: req.method,
        url,
        httpVersion: req.httpVersion,
        special: {
          host: req.headers.host || null,
          userAgent: req.headers['user-agent'] || null,
          accept: req.headers.accept || null,
          contentType: req.headers['content-type'] || null,
        },
      });
    }

    if (pathname === '/headers/set') {
      // Setting custom response headers.
      res.setHeader('X-Powered-By', 'Node.js');
      res.setHeader('X-Group', config.group);
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');

      // A temporary header: it is set, checked and removed before sending.
      res.setHeader('X-Temporary', 'delete-me');

      const checks = {
        poweredBy: res.getHeader('X-Powered-By'),
        group: res.getHeader('X-Group'),
        hasContentType: res.hasHeader('Content-Type'),
        hasTemporary: res.hasHeader('X-Temporary'),
        temporaryRemoved: false,
      };

      res.removeHeader('X-Temporary');
      checks.temporaryRemoved = !res.hasHeader('X-Temporary');

      return sendHtml(
        res,
        200,
        layout({
          title: 'Заголовки ответа',
          heading: '=== Установка заголовков ответа ===',
          subtitle: 'setHeader / getHeader / hasHeader / removeHeader',
          rows: [
            ['X-Powered-By', checks.poweredBy],
            ['X-Group', checks.group],
            ['hasHeader("Content-Type")', checks.hasContentType],
            ['hasHeader("X-Temporary") до удаления', checks.hasTemporary],
            ['X-Temporary удалён', checks.temporaryRemoved],
            ['Cache-Control', res.getHeader('Cache-Control')],
          ],
          footer: 'Проверьте заголовки командой: curl -I http://localhost:3000/headers/set',
        }),
      );
    }

    if (pathname === '/headers/check') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('X-Group', config.group);
      return sendJson(res, 200, {
        hasContentType: res.hasHeader('Content-Type'),
        hasXGroup: res.hasHeader('X-Group'),
        hasUnknown: res.hasHeader('X-Unknown'),
        contentType: res.getHeader('Content-Type'),
      });
    }

    if (pathname === '/') {
      return sendJson(res, 200, {
        lab: config.lab,
        group: config.group,
        endpoints: ['/headers', '/headers/set', '/headers/check'],
        hint: 'GET /headers с другим User-Agent: curl -A "Lab20-Agent/1.0" http://localhost:3000/headers',
      });
    }

    return sendError(res, 404, `Путь ${pathname} не найден`);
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
  listen(server, { port, label: 'HTTP-сервер (задание 2, заголовки)', extra: `Группа: ${config.group}` });
  manage([server], { duration });
  console.log(`Адрес: http://localhost:${port}/headers  (Ctrl+C — остановка)`);
}

main();
