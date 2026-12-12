'use strict';

/**
 * In-memory TTL cache with hit/miss statistics and prefix invalidation.
 */
class TTLCache {
  /**
   * @param {{ ttl?: number, max?: number, now?: () => number }} [options]
   */
  constructor(options = {}) {
    this.ttlMs = Math.max(1, Number(options.ttl) || 60) * 1000;
    this.max = Math.max(1, Number(options.max) || 500);
    this.now = typeof options.now === 'function' ? options.now : Date.now;
    this.entries = new Map();
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  /**
   * @param {string} key
   * @returns {any|undefined}
   */
  get(key) {
    const entry = this.entries.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }

    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      this.misses += 1;
      return undefined;
    }

    // Refresh insertion order so the oldest key is evicted first.
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  /**
   * @param {string} key
   * @param {any} value
   */
  set(key, value) {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });

    while (this.entries.size > this.max) {
      const oldest = this.entries.keys().next().value;
      this.entries.delete(oldest);
      this.evictions += 1;
    }
  }

  /**
   * Removes every key that starts with the prefix.
   * @param {string} prefix
   * @returns {number}
   */
  deletePrefix(prefix) {
    let removed = 0;
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear() {
    const removed = this.entries.size;
    this.entries.clear();
    return removed;
  }

  /**
   * @returns {{ size: number, hits: number, misses: number, hitRate: number, ttl: number, max: number, evictions: number }}
   */
  stats() {
    const total = this.hits + this.misses;
    return {
      size: this.entries.size,
      hits: this.hits,
      misses: this.misses,
      hitRate: total === 0 ? 0 : Number((this.hits / total).toFixed(2)),
      ttl: Math.round(this.ttlMs / 1000),
      max: this.max,
      evictions: this.evictions,
    };
  }
}

module.exports = { TTLCache };
