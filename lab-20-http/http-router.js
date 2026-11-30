#!/usr/bin/env node
'use strict';

const http = require('node:http');

const config = require('./config');
const { parseArgs } = require('./lib/args');
const { Router } = require('./lib/router');
const { formatBytes } = require('./lib/format');
const {
  parseUrl, logRequest, readBody, parseBody, sendJson, sendError, sendHtml,
} = require('./lib/http-utils');
const { layout } = require('./lib/pages');
const { listen, manage } = require('./lib/lifecycle');

/**
 * In-memory student storage for the REST API.
 */
const students = [
  { id: 1, name: 'Иван', group: config.group },
  { id: 2, name: 'Мария', group: config.group },
  { id: 3, name: 'Пётр', group: config.group },
  { id: 4, name: 'Анна', group: '477' },
];
let nextId = 5;

/**
 * Builds the route table described in task 4.
 * @returns {Router}
 */
function createRouter() {
  const router = new Router();

  router.get('/', (req, res) => {
    sendHtml(
      res,
      200,
      layout({
        title: 'Маршрутизация — лабораторная 20',
        heading: '=== Маршрутизация на request.url и request.method ===',
        subtitle: `Группа ${config.group}: параметры пути, query и REST API`,
        rows: [
          ['Параметры пути', '/users/:id, /users/:userId/posts/:postId'],
          ['Query', '/search?q=node&limit=5'],
          ['REST API', '/api/students, /api/students/:id'],
        ],
        list: [
          ['/api/students', 'GET /api/students — список студентов'],
          ['/search?q=node&limit=3', 'GET /search — поиск с параметрами'],
          ['/users/7/posts/42', 'GET /users/:userId/posts/:postId'],
        ],
      }),
    );
  });

  router.get('/users/:id', (req, res, ctx) => {
    sendJson(res, 200, { route: '/users/:id', id: Number(ctx.params.id), name: `Пользователь #${ctx.params.id}` });
  });

  router.get('/users/:userId/posts/:postId', (req, res, ctx) => {
    sendJson(res, 200, {
      route: '/users/:userId/posts/:postId',
      userId: Number(ctx.params.userId),
      postId: Number(ctx.params.postId),
      title: `Пост #${ctx.params.postId} пользователя #${ctx.params.userId}`,
    });
  });

  router.get('/search', (req, res, ctx) => {
    const q = ctx.query.q === undefined ? '' : ctx.query.q;
    const limit = ctx.query.limit === undefined ? 10 : Number(ctx.query.limit);

    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      return sendError(res, 400, 'Параметр limit должен быть целым числом от 1 до 50');
    }

    const items = ['node.js', 'http-модуль', 'маршрутизация', 'query-параметры', 'REST API', 'middleware'];
    const matches = items.filter((item) => item.toLowerCase().includes(String(q).toLowerCase()));
    const found = matches.slice(0, limit).map((title, index) => ({ id: index + 1, title }));

    sendJson(res, 200, { q, limit, total: matches.length, items: found });
  });

  router.get('/api/students', (req, res, ctx) => {
    const filter = ctx.query.group;
    const list = filter === undefined ? students : students.filter((student) => student.group === filter);
    sendJson(res, 200, list, { 'X-Total-Count': String(list.length) });
  });

  router.get('/api/students/:id', (req, res, ctx) => {
    const student = students.find((item) => item.id === Number(ctx.params.id));
    if (!student) return sendError(res, 404, `Студент с id=${ctx.params.id} не найден`);
    sendJson(res, 200, student);
  });

  router.post('/api/students', async (req, res) => {
    let body;
    try {
      body = await readBody(req, config.bodyLimit);
    } catch (error) {
      if (error.code === 'PAYLOAD_TOO_LARGE') {
        return sendJson(res, 413, { error: 'Payload Too Large', limit: error.limit });
      }
      return sendError(res, 400, 'Не удалось прочитать тело запроса');
    }

    let data;
    try {
      data = parseBody(body.buffer, 'application/json').value;
    } catch {
      return sendError(res, 400, 'Некорректный JSON');
    }

    if (!data || typeof data.name !== 'string' || data.name.trim() === '') {
      return sendError(res, 400, 'Поле name обязательно и должно быть непустой строкой');
    }

    const student = { id: nextId, name: data.name.trim(), group: data.group || config.group };
    nextId += 1;
    students.push(student);

    console.log(`[store] Создан студент id=${student.id} (${formatBytes(body.size)} тела)`);
    sendJson(res, 201, student, { Location: `/api/students/${student.id}` });
  });

  router.put('/api/students/:id', async (req, res, ctx) => {
    const student = students.find((item) => item.id === Number(ctx.params.id));
    if (!student) return sendError(res, 404, `Студент с id=${ctx.params.id} не найден`);

    let data;
    try {
      const body = await readBody(req, config.bodyLimit);
      data = parseBody(body.buffer, 'application/json').value;
    } catch (error) {
      if (error.code === 'PAYLOAD_TOO_LARGE') {
        return sendJson(res, 413, { error: 'Payload Too Large', limit: error.limit });
      }
      return sendError(res, 400, 'Некорректный JSON');
    }

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return sendError(res, 400, 'Ожидается JSON-объект');
    }

    if (data.name !== undefined) {
      if (typeof data.name !== 'string' || data.name.trim() === '') {
        return sendError(res, 400, 'Поле name должно быть непустой строкой');
      }
      student.name = data.name.trim();
    }
    if (data.group !== undefined) student.group = String(data.group);

    console.log(`[store] Обновлён студент id=${student.id}`);
    sendJson(res, 200, student);
  });

  router.delete('/api/students/:id', (req, res, ctx) => {
    const index = students.findIndex((item) => item.id === Number(ctx.params.id));
    if (index === -1) return sendError(res, 404, `Студент с id=${ctx.params.id} не найден`);

    const [removed] = students.splice(index, 1);
    console.log(`[store] Удалён студент id=${removed.id}`);
    sendJson(res, 200, { deleted: true, id: removed.id });
  });

  return router;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const port = args.port === undefined ? config.httpPort : Number(args.port);
  const duration = args.duration === undefined ? 0 : Number(args.duration);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('Флаг --port принимает целое число от 1 до 65535.');
    process.exit(1);
  }

  const router = createRouter();

  const server = http.createServer((req, res) => {
    const started = Date.now();
    const parsed = parseUrl(req);
    const url = `${parsed.pathname}${parsed.search}`;

    res.on('finish', () => {
      logRequest({ method: req.method, url, status: res.statusCode, group: config.group, ms: Date.now() - started });
    });

    const found = router.find(req.method, parsed.pathname);

    if (!found) {
      return sendError(res, 404, `Маршрут ${req.method} ${parsed.pathname} не найден`);
    }

    if (found.methodNotAllowed) {
      res.setHeader('Allow', found.allowed.join(', '));
      return sendError(res, 405, `Метод ${req.method} не поддерживается для ${parsed.pathname}`);
    }

    const ctx = { params: found.params, query: parsed.query };
    Promise.resolve()
      .then(() => found.route.handler(req, res, ctx))
      .catch((error) => {
        console.error(`[!] Ошибка обработчика: ${error.message}`);
        if (!res.headersSent) sendError(res, 500, 'Внутренняя ошибка сервера');
      });
  });

  listen(server, { port, label: 'HTTP-сервер (задание 4, маршрутизация)', extra: `Группа: ${config.group}` });
  manage([server], { duration });
  console.log(`Маршруты: ${router.describe().length}, адрес: http://localhost:${port}/  (Ctrl+C — остановка)`);
}

main();
