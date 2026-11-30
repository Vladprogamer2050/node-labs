#!/usr/bin/env node
'use strict';

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const config = require('./config');
const { parseArgs } = require('./lib/args');
const { formatBytes, formatDuration, timestamp } = require('./lib/format');
const { Router } = require('./lib/router');
const { TtlCache, cacheMiddleware } = require('./lib/cache');
const { Metrics } = require('./lib/metrics');
const { serveStatic } = require('./lib/static');
const { runStack, groupHeader, requestLogger, urlParser } = require('./lib/middleware');
const { layout } = require('./lib/pages');
const {
  parseUrl, readBody, parseBody, sendJson, sendHtml, sendError,
  contentTypeOf,
} = require('./lib/http-utils');
const { listen, manage } = require('./lib/lifecycle');
const { ensureCertificate } = require('./scripts/generate-cert');

const STREAM_FILE = path.join(config.workDir, 'big-file.bin');
const STREAM_SIZE = 5 * 1024 * 1024;
const ITEMS = [
  { id: 1, name: 'Первый элемент', group: config.group },
  { id: 2, name: 'Второй элемент', group: config.group },
];
let nextItemId = 3;

/**
 * Creates the streaming demo file once (deterministic content).
 * @returns {number} file size in bytes
 */
function ensureStreamFile() {
  fs.mkdirSync(config.workDir, { recursive: true });
  if (!fs.existsSync(STREAM_FILE) || fs.statSync(STREAM_FILE).size !== STREAM_SIZE) {
    fs.writeFileSync(STREAM_FILE, Buffer.alloc(STREAM_SIZE, 0x4c));
  }
  return STREAM_SIZE;
}

/**
 * Middleware 1: assigns a request id and starts the trace list.
 * @returns {Function}
 */
function traceMiddleware() {
  return (req, res, next) => {
    req.id = crypto.randomUUID();
    req.trace = [];
    res.setHeader('X-Request-Id', req.id);
    next();
  };
}

/**
 * Middleware 2: tags the trace list so the chain is observable.
 * @param {string} name
 * @returns {Function}
 */
function tracer(name) {
  return (req, res, next) => {
    if (Array.isArray(req.trace)) req.trace.push(name);
    next();
  };
}

/**
 * Builds all routes for the advanced server.
 * @param {{ cache: TtlCache, metrics: Metrics }} deps
 * @returns {Router}
 */
function createRouter({ cache, metrics }) {
  const router = new Router();

  router.get('/', (req, res) => {
    const secure = Boolean(req.socket.encrypted);
    sendHtml(
      res,
      200,
      layout({
        title: secure ? 'HTTPS работает' : 'HTTP-сервер лабораторной 20',
        heading: secure ? '=== HTTPS работает! ===' : '=== HTTP-сервер (задание 5) ===',
        subtitle: `Группа ${config.group}: middleware, статика, кэш, HTTPS и стриминг`,
        rows: [
          ['Протокол', secure ? 'HTTPS (самоподписанный сертификат)' : 'HTTP'],
          ['Порт', secure ? config.httpsPort : config.httpPort],
          ['Метод', req.method],
          ['URL', req.url],
          ['Middleware', req.trace ? req.trace.join(' → ') : '—'],
        ],
        list: [
          ['/static/index.html', 'Статический файл из public/'],
          ['/api/items', 'JSON API с кэшированием на 60 секунд'],
          ['/stream', 'Стриминг большого файла (5 МБ)'],
          ['/metrics', 'Метрики сервера'],
          ['/middleware-demo', 'Цепочка middleware и её трассировка'],
        ],
        footer: `Все ответы содержат заголовок X-Group: ${config.group}`,
      }),
    );
  });

  router.get('/middleware-demo', (req, res) => {
    sendJson(res, 200, {
      group: config.group,
      trace: req.trace,
      headers: {
        'x-request-id': req.headers['x-request-id'] || res.getHeader('X-Request-Id'),
        'x-group': res.getHeader('X-Group'),
        'content-type': res.getHeader('Content-Type'),
      },
      explanation: 'Каждый middleware вызывает next() и добавляет своё имя в trace.',
    });
  });

  router.get('/api/items', (req, res) => {
    sendJson(res, 200, { group: config.group, total: ITEMS.length, items: ITEMS });
  });

  router.post('/api/items', async (req, res) => {
    let data;
    try {
      const body = await readBody(req, config.bodyLimit);
      data = parseBody(body.buffer, contentTypeOf(req.headers['content-type']) || 'application/json').value;
    } catch (error) {
      if (error.code === 'PAYLOAD_TOO_LARGE') return sendJson(res, 413, { error: 'Payload Too Large' });
      return sendError(res, 400, 'Некорректное тело запроса');
    }

    if (!data || typeof data.name !== 'string' || data.name.trim() === '') {
      return sendError(res, 400, 'Поле name обязательно');
    }

    const item = { id: nextItemId, name: data.name.trim(), group: config.group };
    nextItemId += 1;
    ITEMS.push(item);

    const dropped = cache.invalidate();
    console.log(`[cache] инвалидация после POST /api/items: удалено записей ${dropped}`);
    sendJson(res, 201, item);
  });

  router.get('/api/time', (req, res) => {
    sendJson(res, 200, {
      group: config.group,
      now: new Date().toISOString(),
      note: 'Ответ кэшируется на 60 секунд: повторный запрос вернёт X-Cache: HIT',
    });
  });

  router.get('/cache-stats', (req, res) => {
    sendJson(res, 200, { group: config.group, cache: cache.stats() });
  });

  router.get('/metrics', (req, res) => {
    sendJson(res, 200, { ...metrics.snapshot(), cache: cache.stats() });
  });

  router.get('/tls-info', (req, res) => {
    const secure = Boolean(req.socket.encrypted);
    sendJson(res, 200, {
      protocol: secure ? 'https' : 'http',
      encrypted: secure,
      cipher: secure ? req.socket.getCipher() : null,
      httpVersion: req.httpVersion,
      group: config.group,
    });
  });

  router.get('/stream', (req, res) => {
    let stat;
    try {
      stat = fs.statSync(STREAM_FILE);
    } catch {
      return sendError(res, 500, 'Файл для стриминга не найден');
    }

    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': stat.size,
      'Content-Disposition': 'attachment; filename="big-file.bin"',
      'X-Group': config.group,
    });

    const started = Date.now();
    let sent = 0;
    let nextMark = 25;
    const stream = fs.createReadStream(STREAM_FILE);

    stream.on('data', (chunk) => {
      sent += chunk.length;
      const percent = (sent / stat.size) * 100;
      if (percent >= nextMark) {
        console.log(`[stream] прогресс ${nextMark}% (${formatBytes(sent)})`);
        nextMark += 25;
      }
    });

    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    res.on('finish', () => {
      console.log(
        `[stream] отправлено ${formatBytes(sent)} за ${formatDuration(Date.now() - started)}`,
      );
    });

    stream.pipe(res);
  });

  return router;
}

/**
 * Creates the full middleware stack shared by HTTP and HTTPS.
 * @param {{ router: Router, cache: TtlCache, metrics: Metrics, accessStream: import('node:fs').WriteStream }} deps
 * @returns {Function[]}
 */
function createStack({ router, cache, metrics, accessStream }) {
  const routerMiddleware = (req, res, next) => {
    const parsed = req.parsedUrl || parseUrl(req);
    const found = router.find(req.method, parsed.pathname);

    if (!found) return next();
    if (found.methodNotAllowed) {
      res.setHeader('Allow', found.allowed.join(', '));
      metrics.record(req.method, 405);
      return sendError(res, 405, `Метод ${req.method} не поддерживается для ${parsed.pathname}`);
    }

    const ctx = { params: found.params, query: parsed.query };
    Promise.resolve()
      .then(() => found.route.handler(req, res, ctx))
      .catch((error) => {
        console.error(`[!] Ошибка обработчика: ${error.message}`);
        if (!res.headersSent) sendError(res, 500, 'Внутренняя ошибка сервера');
      });
  };

  return [
    traceMiddleware(),
    tracer('requestId'),
    groupHeader(config.group),
    tracer('groupHeader'),
    urlParser(),
    requestLogger({ group: config.group, stream: accessStream, metrics }),
    tracer('requestLogger'),
    cacheMiddleware(cache, { urlPrefix: '/api/', maxAge: config.cacheTtl }),
    tracer('cache'),
    serveStatic({ root: config.publicDir, maxAge: 60 }),
    tracer('static'),
    tracer('router'),
    routerMiddleware,
  ];
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const httpPort = args.port === undefined ? config.httpPort : Number(args.port);
  const httpsPort = args['https-port'] === undefined ? config.httpsPort : Number(args['https-port']);
  const duration = args.duration === undefined ? 0 : Number(args.duration);

  if (!Number.isInteger(httpPort) || httpPort < 1 || httpPort > 65535) {
    console.error('Флаг --port принимает целое число от 1 до 65535.');
    process.exit(1);
  }

  ensureStreamFile();
  const accessStream = fs.createWriteStream(config.accessLog, { flags: 'a' });

  const cache = new TtlCache(config.cacheTtl);
  const metrics = new Metrics(config.group);
  const router = createRouter({ cache, metrics });
  const stack = createStack({ router, cache, metrics, accessStream });

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   */
  const handler = (req, res) => {
    runStack(stack, req, res, (error) => {
      if (error) {
        console.error(`[!] Ошибка middleware: ${error.message}`);
        if (!res.headersSent) sendError(res, 500, 'Внутренняя ошибка сервера');
        return;
      }
      if (!res.headersSent) {
        sendJson(res, 404, { error: 'Not found', status: 404, path: req.url.split('?')[0] });
      }
    });
  };

  const httpServer = http.createServer(handler);
  httpServer.on('clientError', (error, socket) => {
    console.log(`[clientError] некорректный запрос: ${error.code || error.message}`);
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
  });

  listen(httpServer, {
    port: httpPort,
    label: 'HTTP-сервер (задание 5)',
    extra: `Группа: ${config.group}, статика: public/, кэш: ${config.cacheTtl / 1000} с`,
  });

  const servers = [httpServer];

  try {
    const { cert, key, created } = ensureCertificate();
    if (created) console.log(`[${timestamp()}] Создан самоподписанный сертификат: ${cert}`);
    const httpsServer = https.createServer(
      { cert: fs.readFileSync(cert), key: fs.readFileSync(key) },
      handler,
    );
    httpsServer.on('clientError', (error, socket) => {
      console.log(`[clientError] HTTPS: ${error.code || error.message}`);
      if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    });
    listen(httpsServer, {
      port: httpsPort,
      label: 'HTTPS-сервер (самоподписанный сертификат)',
      extra: `Адрес: https://localhost:${httpsPort}/`,
    });
    servers.push(httpsServer);
  } catch (error) {
    console.error(`[!] HTTPS недоступен: ${error.message}`);
    console.error('[!] HTTP-сервер продолжает работу; выполните node scripts/generate-cert.js');
  }

  manage(servers, {
    duration,
    onStop: () => {
      accessStream.end();
      console.log(`[${timestamp()}] Серверы остановлены, access.log закрыт.`);
    },
  });

  console.log(`Адрес: http://localhost:${httpPort}/  (Ctrl+C — остановка)`);
}

main();
