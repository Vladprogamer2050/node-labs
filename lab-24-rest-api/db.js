'use strict';

const { MongoClient } = require('mongodb');

const config = require('./config');

/**
 * Creates a lazy MongoClient. `connect()` is called once during startup and the
 * same client/db pair is injected into every request.
 * @param {{ uri?: string, options?: object }} [options]
 * @returns {MongoClient}
 */
function createClient(options = {}) {
  return new MongoClient(options.uri || config.mongo.uri, {
    serverSelectionTimeoutMS: config.mongo.serverSelectionTimeoutMS,
    ...options.options,
  });
}

/**
 * @param {{ uri?: string, dbName?: string, options?: object }} [options]
 * @returns {Promise<{ client: MongoClient, db: import('mongodb').Db }>}
 */
async function connectDb(options = {}) {
  const client = createClient(options);
  await client.connect();
  return { client, db: client.db(options.dbName || config.mongo.db) };
}

module.exports = { createClient, connectDb };
