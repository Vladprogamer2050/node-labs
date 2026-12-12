'use strict';

const { MongoClient } = require('mongodb');

const config = require('./config');

/**
 * Creates a MongoClient without connecting. `connect()` is explicit so the lab
 * can show the difference between a lazy client and an open connection.
 * @param {string} [uri]
 * @param {object} [options]
 * @returns {MongoClient}
 */
function createClient(uri = config.mongo.uri, options = {}) {
  return new MongoClient(uri, {
    serverSelectionTimeoutMS: config.mongo.serverSelectionTimeoutMS,
    ...options,
  });
}

/**
 * Opens a client and returns the requested database. The caller owns the client
 * and must close it.
 * @param {{
 *   uri?: string,
 *   dbName?: string,
 *   options?: object,
 * }} [options]
 * @returns {Promise<{ client: MongoClient, db: import('mongodb').Db }>}
 */
async function connectDb(options = {}) {
  const client = createClient(options.uri, options.options);
  await client.connect();
  return { client, db: client.db(options.dbName || config.mongo.db) };
}

/**
 * Builds a short server description from `hello` and `buildInfo`.
 * @param {MongoClient} client
 * @returns {Promise<{ version: string, setName: string|null, primary: string|null, hosts: string[] }>}
 */
async function describeServer(client) {
  const admin = client.db('admin');
  const [build, hello] = await Promise.all([
    admin.command({ buildInfo: 1 }),
    admin.command({ hello: 1 }),
  ]);
  return {
    version: build.version,
    setName: hello.setName || null,
    primary: hello.primary || null,
    hosts: Array.isArray(hello.hosts) ? hello.hosts : [],
  };
}

module.exports = { createClient, connectDb, describeServer };
