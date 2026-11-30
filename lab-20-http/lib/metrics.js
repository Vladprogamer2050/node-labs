'use strict';

/**
 * Request counters for task 5: total, per method, per status and uptime.
 */
class Metrics {
  /**
   * @param {string} group
   */
  constructor(group) {
    this.group = group;
    this.total = 0;
    this.byMethod = {};
    this.byStatus = {};
    this.startedAt = Date.now();
  }

  /**
   * @param {string} method
   * @param {number} status
   */
  record(method, status) {
    this.total += 1;
    this.byMethod[method] = (this.byMethod[method] || 0) + 1;
    const key = String(status);
    this.byStatus[key] = (this.byStatus[key] || 0) + 1;
  }

  /**
   * @returns {{ group: string, total: number, byMethod: object, byStatus: object, uptimeSeconds: number, startedAt: string }}
   */
  snapshot() {
    return {
      group: this.group,
      total: this.total,
      byMethod: { ...this.byMethod },
      byStatus: { ...this.byStatus },
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      startedAt: new Date(this.startedAt).toISOString(),
    };
  }
}

module.exports = { Metrics };
