'use strict';

/**
 * Returns the leading SQL verb so metrics can group queries by type.
 * @param {string} sql
 * @returns {'select'|'insert'|'update'|'delete'|'other'}
 */
function sqlType(sql) {
  const match = String(sql).trim().match(/^([a-z]+)/i);
  const verb = match ? match[1].toLowerCase() : 'other';
  return ['select', 'insert', 'update', 'delete'].includes(verb) ? verb : 'other';
}

/**
 * In-memory database metrics for GET /api/metrics.
 */
class DbMetrics {
  constructor() {
    this.startedAt = Date.now();
    this.reset();
  }

  reset() {
    this.queries = 0;
    this.errors = 0;
    this.totalTime = 0;
    this.maxTime = 0;
    this.byType = { select: 0, insert: 0, update: 0, delete: 0, other: 0 };
    this.slowest = [];
    this.startedAt = Date.now();
  }

  /**
   * @param {string} sql
   * @param {number} ms
   * @param {unknown} [error]
   */
  record(sql, ms, error) {
    const duration = Number.isFinite(ms) ? ms : 0;
    this.queries += 1;
    this.totalTime += duration;
    if (duration > this.maxTime) this.maxTime = duration;
    this.byType[sqlType(sql)] += 1;
    if (error) this.errors += 1;

    this.slowest.push({ sql: String(sql).replace(/\s+/g, ' ').trim().slice(0, 120), ms: Number(duration.toFixed(2)) });
    this.slowest.sort((a, b) => b.ms - a.ms);
    if (this.slowest.length > 5) this.slowest.length = 5;
  }

  /**
   * @param {object} [cacheStats]
   * @returns {object}
   */
  snapshot(cacheStats) {
    const uptime = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));
    return {
      queries: this.queries,
      errors: this.errors,
      avgTime: this.queries === 0 ? 0 : Number((this.totalTime / this.queries).toFixed(2)),
      maxTime: Number(this.maxTime.toFixed(2)),
      uptime,
      queriesPerSecond: Number((this.queries / uptime).toFixed(2)),
      byType: { ...this.byType },
      slowest: this.slowest.map((item) => ({ ...item })),
      cacheHitRate: cacheStats ? cacheStats.hitRate : 0,
    };
  }
}

module.exports = { DbMetrics, sqlType };
