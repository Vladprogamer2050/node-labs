'use strict';

/**
 * Watches a MongoDB collection with a change stream, keeps a short in-memory
 * history for the REST API, and forwards every event to connected WebSocket
 * clients.
 */
class ChangeFeed {
  /**
   * @param {import('mongodb').Collection} collection
   * @param {{ limit?: number }} [options]
   */
  constructor(collection, options = {}) {
    this.collection = collection;
    this.limit = Math.max(1, Number(options.limit) || 50);
    this.events = [];
    this.subscribers = new Set();
    this.stream = null;
  }

  /**
   * Opens the change stream. The first read makes the driver create the server
   * cursor, so events written after this promise resolves are never missed.
   * @returns {Promise<void>}
   */
  async start() {
    if (this.stream) return;
    this.stream = this.collection.watch([], { fullDocument: 'updateLookup' });
    this.stream.on('error', (error) => this.push({ type: 'error', message: error.message }));
    // `tryNext` opens the server cursor without blocking for a document, then
    // the async iterator keeps the feed flowing into the history and sockets.
    await this.stream.tryNext();
    this.reader = (async () => {
      try {
        for await (const change of this.stream) this.push(change);
      } catch (error) {
        if (this.stream) this.push({ type: 'error', message: error.message });
      }
    })();
  }

  /**
   * @param {(event: object) => void} listener
   * @returns {() => void} unsubscribe
   */
  subscribe(listener) {
    this.subscribers.add(listener);
    return () => this.subscribers.delete(listener);
  }

  /**
   * Stores a change (normalized for the API/WebSocket clients) and forwards it
   * to subscribers. Non-change events such as errors are stored as-is.
   * @param {object} change
   */
  push(change) {
    const event = change && change.operationType ? normalizeChange(change) : change;
    this.events.push(event);
    if (this.events.length > this.limit) this.events.shift();
    for (const listener of this.subscribers) {
      try {
        listener(event);
      } catch {
        // A broken subscriber must not stop the feed.
      }
    }
  }

  /**
   * @returns {object[]}
   */
  recent() {
    return this.events.slice().reverse();
  }

  async stop() {
    if (!this.stream) return;
    await this.stream.close().catch(() => {});
    this.stream = null;
  }
}

/**
 * @param {import('mongodb').ChangeStreamDocument} change
 * @returns {object}
 */
function normalizeChange(change) {
  const document = change.fullDocument || {};
  return {
    operation: change.operationType,
    id: change.documentKey && change.documentKey._id ? String(change.documentKey._id) : null,
    name: document.name || null,
    group_name: document.group_name || null,
    at: new Date().toISOString(),
  };
}

module.exports = { ChangeFeed, normalizeChange };
