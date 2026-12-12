'use strict';

/**
 * In-memory operation metrics for GET /api/metrics. MongoDB has no SQL verbs,
 * so requests are grouped by the collection operation that produced them.
 */
class DbMetrics {
  constructor() {
    this.startedAt = Date.now();
    this.reset();
  }

  reset() {
    this.operations = 0;
    this.errors = 0;
    this.totalTime = 0;
    this.maxTime = 0;
    this.byType = { find: 0, insert: 0, update: 0, delete: 0, aggregate: 0, other: 0 };
    this.slowest = [];
    this.startedAt = Date.now();
  }

  /**
   * @param {string} type
   * @param {number} ms
   * @param {unknown} [error]
   */
  record(type, ms, error) {
    const duration = Number.isFinite(ms) ? ms : 0;
    const key = Object.prototype.hasOwnProperty.call(this.byType, type) ? type : 'other';
    this.operations += 1;
    this.totalTime += duration;
    if (duration > this.maxTime) this.maxTime = duration;
    this.byType[key] += 1;
    if (error) this.errors += 1;

    this.slowest.push({ type: key, ms: Number(duration.toFixed(2)) });
    this.slowest.sort((a, b) => b.ms - a.ms);
    if (this.slowest.length > 5) this.slowest.length = 5;
  }

  /**
   * Runs an async operation and records its duration and status.
   * @template T
   * @param {string} type
   * @param {() => Promise<T>} operation
   * @returns {Promise<T>}
   */
  async measure(type, operation) {
    const started = process.hrtime.bigint();
    try {
      const result = await operation();
      this.record(type, Number(process.hrtime.bigint() - started) / 1e6);
      return result;
    } catch (error) {
      this.record(type, Number(process.hrtime.bigint() - started) / 1e6, error);
      throw error;
    }
  }

  /**
   * @param {object} [cacheStats]
   * @returns {object}
   */
  snapshot(cacheStats) {
    const uptime = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));
    return {
      operations: this.operations,
      errors: this.errors,
      avgTime: this.operations === 0 ? 0 : Number((this.totalTime / this.operations).toFixed(2)),
      maxTime: Number(this.maxTime.toFixed(2)),
      uptime,
      operationsPerSecond: Number((this.operations / uptime).toFixed(2)),
      byType: { ...this.byType },
      slowest: this.slowest.map((item) => ({ ...item })),
      cacheHitRate: cacheStats ? cacheStats.hitRate : 0,
    };
  }
}

module.exports = { DbMetrics };
