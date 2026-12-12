'use strict';

const { WebSocket, WebSocketServer } = require('ws');

const config = require('../config');
const { connectDb, describeServer } = require('../db');
const { StudentDAO } = require('../dao/StudentDAO');
const { TTLCache } = require('./lib/cache');
const { DbMetrics } = require('./lib/metrics');
const { Logger } = require('./lib/logger');
const { ChangeFeed } = require('./streams/ChangeFeed');
const { createApp } = require('./app');

/**
 * Starts the REST API and the WebSocket feed. Returns handles so tests and the
 * demo script can shut everything down without leaving open sockets.
 * @param {{ port?: number, wsPort?: number, quiet?: boolean }} [options]
 */
async function startServer(options = {}) {
  const logger = new Logger({ quiet: options.quiet });
  const { client, db } = await connectDb();
  const server = await describeServer(client);
  logger.info(`MongoDB ${server.version}, replica set ${server.setName || 'standalone'}`);

  const dao = new StudentDAO(db);
  await dao.ensureIndexes();
  logger.info('Индексы коллекции students готовы');

  const metrics = new DbMetrics();
  const cache = new TTLCache({ ttl: config.server.cacheTtl });
  const changeFeed = new ChangeFeed(db.collection('students'));

  const clients = new Set();
  const wsPort = options.wsPort === 0 ? 0 : options.wsPort || config.server.wsPort;
  const wss = new WebSocketServer({ port: wsPort });
  await new Promise((resolve, reject) => {
    wss.once('listening', resolve);
    wss.once('error', reject);
  });
  wss.on('connection', (socket) => {
    clients.add(socket);
    socket.send(JSON.stringify({ type: 'hello', group: config.group, at: new Date().toISOString() }));
    socket.on('close', () => clients.delete(socket));
    socket.on('error', () => clients.delete(socket));
  });
  wss.on('error', (error) => logger.error('WebSocket', error));
  logger.info(`WebSocket слушает ws://127.0.0.1:${wss.address().port}`);

  const app = createApp({
    client,
    db,
    cache,
    metrics,
    logger,
    changeFeed,
    onChange: (event) => {
      const payload = JSON.stringify({ type: 'change', ...event });
      for (const socket of clients) {
        if (socket.readyState === WebSocket.OPEN) socket.send(payload);
      }
    },
  });

  await changeFeed.start();
  logger.info('Change stream на коллекции students открыт');

  const port = options.port || config.server.port;
  const httpServer = app.listen(port);
  await new Promise((resolve, reject) => {
    httpServer.once('listening', resolve);
    httpServer.once('error', reject);
  });
  const address = httpServer.address();
  logger.info(`API слушает http://127.0.0.1:${address.port}`);

  /**
   * Stops HTTP, WebSocket, change stream and the Mongo client.
   */
  async function stop() {
    await new Promise((resolve) => wss.close(resolve));
    await changeFeed.stop();
    await new Promise((resolve) => httpServer.close(resolve));
    await client.close();
  }

  return { app, httpServer, wss, client, db, changeFeed, logger, port: address.port, wsPort: wss.address().port, stop };
}

if (require.main === module) {
  startServer()
    .then((instance) => {
      const shutdown = async (signal) => {
        instance.logger.info(`Получен ${signal}, останавливаю сервер`);
        await instance.stop();
        process.exit(0);
      };
      process.on('SIGINT', () => shutdown('SIGINT'));
      process.on('SIGTERM', () => shutdown('SIGTERM'));
    })
    .catch((error) => {
      console.error(`[FAIL] ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = { startServer };
