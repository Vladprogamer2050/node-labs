'use strict';

const Koa = require('koa');
const bodyParser = require('koa-bodyparser');

const { StudentDAO } = require('../dao/StudentDAO');
const { StudentService } = require('./services/students');
const { GroupService } = require('./services/groups');
const { createRouter } = require('./routes');
const { requestId, accessLog, errorHandler, securityHeaders, context, notFound } = require('./middleware');

/**
 * Builds the Koa application. The client, db, cache, metrics and change feed are
 * injected, which makes the app testable without the real startup sequence.
 * @param {{
 *   client: import('mongodb').MongoClient,
 *   db: import('mongodb').Db,
 *   cache: import('./lib/cache').TTLCache,
 *   metrics: import('./lib/metrics').DbMetrics,
 *   logger: import('./lib/logger').Logger,
 *   changeFeed?: import('./streams/ChangeFeed').ChangeFeed,
 * }} deps
 * @returns {import('koa')}
 */
function createApp(deps) {
  const app = new Koa();
  const dao = new StudentDAO(deps.db);
  const services = {
    students: new StudentService({ ...deps, dao }),
    groups: new GroupService({ ...deps, dao }),
  };

  if (deps.changeFeed) {
    deps.changeFeed.subscribe((event) => {
      if (typeof deps.onChange === 'function') deps.onChange(event);
    });
  }

  app.use(requestId);
  app.use(accessLog(deps.logger));
  app.use(errorHandler);
  app.use(securityHeaders);
  app.use(context({ ...deps, services }));
  app.use(
    bodyParser({
      enableTypes: ['json'],
      jsonLimit: '100kb',
      textLimit: '100kb',
      formLimit: '100kb',
    }),
  );

  const router = createRouter();
  app.use(router.routes());
  app.use(router.allowedMethods({ throw: true }));
  app.use(notFound);

  app.on('error', (error) => deps.logger.error('Koa error', error));
  app.services = services;
  app.dao = dao;
  return app;
}

module.exports = { createApp };
