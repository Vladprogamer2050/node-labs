#!/usr/bin/env node
'use strict';

const http = require('node:http');

const config = require('./config');
const { parseArgs } = require('./lib/args');
const { layout } = require('./lib/pages');
const { parseUrl, logRequest, sendHtml, sendText } = require('./lib/http-utils');
const { listen, manage } = require('./lib/lifecycle');

/**
 * Builds the request handler for task 1: two HTML pages and a 404 page.
 * @returns {import('node:http').RequestListener}
 */
function createHandler() {
  return (req, res) => {
    const started = Date.now();
    const { pathname, search } = parseUrl(req);
    const url = `${pathname}${search}`;

    res.on('finish', () => {
      logRequest({ method: req.method, url, status: res.statusCode, ms: Date.now() - started });
    });

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return sendText(res, 405, `Метод ${req.method} не поддерживается. Разрешены GET и HEAD.\n`);
    }

    if (pathname === '/') {
      return sendHtml(
        res,
        200,
        layout({
          title: 'Лабораторная работа №20',
          heading: '=== Лабораторная работа №20 ===',
          subtitle: 'Чистый модуль http: маршруты, заголовки, тело запроса и REST API',
          rows: [
            ['Группа', config.group],
            ['Метод', req.method],
            ['URL', url],
            ['HTTP-версия', req.httpVersion],
            ['Хост', req.headers.host || '—'],
          ],
          list: [
            ['/about', 'GET /about — информация о студенте'],
            ['/unknown', 'GET /unknown — пример страницы 404'],
          ],
          footer: `Евдокимов Владислав Евгеньевич, группа ${config.group}, вариант ${config.variant}`,
        }),
      );
    }

    if (pathname === '/about') {
      return sendHtml(
        res,
        200,
        layout({
          title: 'О студенте',
          heading: '=== О студенте ===',
          rows: [
            ['Группа', config.student.group],
            ['Студент', config.student.fullName],
            ['Вариант', config.student.variant],
            ['Дисциплина', 'Node.js, лабораторная работа № 20'],
          ],
          footer: 'Страница отдана чистым модулем http, без Express и Koa.',
        }),
      );
    }

    return sendHtml(
      res,
      404,
      layout({
        title: '404 Not Found',
        heading: '=== 404 Not Found ===',
        subtitle: `Путь ${pathname} не найден`,
        error: true,
        list: [
          ['/', 'Вернуться на главную страницу'],
          ['/about', 'Информация о студенте'],
        ],
      }),
    );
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
  listen(server, { port, label: 'HTTP-сервер (задание 1)', extra: `Группа: ${config.group}` });
  manage([server], { duration });
  console.log(`Адрес: http://localhost:${port}/  (Ctrl+C — остановка)`);
}

main();
