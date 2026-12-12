'use strict';

const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const cors = require('@koa/cors');
const helmet = require('koa-helmet');

const config = require('./config');
const { connectDb } = require('./db');
const { Logger } = require('./lib/logger');
const { apiRoutes } = require('./routes');
const { User } = require('./models/user');
const { UserService } = require('./services/userService');
const { AuthService } = require('./services/authService');
const { errorMiddleware } = require('./middleware/error');
const { loggerMiddleware } = require('./middleware/logger');
const { dbMiddleware } = require('./middleware/db');
const { rateLimit } = require('./middleware/rate-limit');

/**
 * Builds the Koa application. The Mongo client is connected once in `start()`
 * (or by the test harness); this function only wires it into `ctx.db`.
 * @param {{
 *   db: import('mongodb').Db,
 *   logger: import('./lib/logger').Logger,
 *   appConfig?: typeof config,
 *   rateLimitMax?: number,
 * }} options
 * @returns {{ app: Koa, services: { users: UserService, auth: AuthService } }}
 */
function createApp(options) {
  const cfg = options.appConfig || config;
  const logger = options.logger || new Logger();
  const services = {
    users: new UserService({ logger }),
    auth: new AuthService({ db: options.db, logger }),
  };

  User.init(options.db);

  const app = new Koa();
  app.silent = true;
  app.proxy = false;

  app.use(errorMiddleware({ logger }));
  app.use(helmet());
  app.use(
    cors({
      origin: (ctx) => {
        const origin = ctx.get('Origin');
        return cfg.security.corsOrigins.includes(origin) ? origin : '';
      },
      credentials: true,
      allowHeaders: ['Content-Type', 'Authorization', 'X-Group'],
      exposeHeaders: ['X-Group', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-Response-Time'],
      maxAge: 600,
    }),
  );
  app.use(loggerMiddleware({ logger }));
  app.use(async (ctx, next) => {
    ctx.set('X-Group', cfg.group);
    await next();
  });
  app.use(
    rateLimit({
      windowMs: cfg.security.rateWindowMs,
      max: options.rateLimitMax === undefined ? cfg.security.rateMax : options.rateLimitMax,
      logger,
    }),
  );
  app.use(dbMiddleware(options.db));
  app.use(bodyParser({ enableTypes: ['json'], jsonLimit: '100kb' }));
  app.use(async (ctx, next) => {
    ctx.services = services;
    await next();
  });

  for (const middleware of apiRoutes({ authService: services.auth })) {
    app.use(middleware);
  }

  app.on('error', (error) => {
    logger.error(`Необработанная ошибка: ${error.message}`);
  });

  return { app, services };
}

/**
 * Connects to MongoDB, builds indexes and starts listening.
 * @param {{ port?: number, logger?: import('./lib/logger').Logger, rateLimitMax?: number }} [options]
 * @returns {Promise<{ app: Koa, server: import('http').Server, client: import('mongodb').MongoClient, db: object, services: object }>}
 */
async function start(options = {}) {
  const logger = options.logger || new Logger();
  const { client, db } = await connectDb();
  logger.info(`MongoDB подключена: ${config.mongo.db}`);

  const { app, services } = createApp({ db, logger, rateLimitMax: options.rateLimitMax });
  await User.ensureIndexes();
  await services.auth.ensureIndexes();
  logger.tagged('MODEL', 'Индексы users готовы (email, group, text, created_at)');

  const port = options.port === undefined ? config.server.port : options.port;
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(port, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });

  logger.info(`Koa-сервер на порту ${server.address().port}`);
  logger.info(`Группа: ${config.group}`);

  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    logger.info(`Остановка по сигналу ${signal}`);
    await new Promise((resolve) => server.close(resolve));
    await client.close();
    logger.info('Соединения закрыты');
  };

  if (require.main === module) {
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.on(signal, () => {
        shutdown(signal)
          .then(() => process.exit(0))
          .catch(() => process.exit(1));
      });
    }
  }

  return { app, server, client, db, services, shutdown };
}

if (require.main === module) {
  start().catch((error) => {
    console.error(`[ERROR] Не удалось запустить сервер: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { createApp, start };
