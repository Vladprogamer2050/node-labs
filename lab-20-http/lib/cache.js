'use strict';

/**
 * In-memory cache with a time to live (task 5). Entries store the serialized
 * body and the response headers of a successful GET request.
 */
class TtlCache {
  /**
   * @param {number} ttl milliseconds
   */
  constructor(ttl) {
    this.ttl = ttl;
    this.entries = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  /**
   * @param {string} key
   * @returns {{ value: { body: Buffer, headers: object }, age: number, expiresIn: number } | null}
   */
  get(key) {
    const entry = this.entries.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }

    const age = Date.now() - entry.createdAt;
    if (age >= this.ttl) {
      this.entries.delete(key);
      this.misses += 1;
      return null;
    }

    this.hits += 1;
    return { value: entry.value, age, expiresIn: this.ttl - age };
  }

  /**
   * @param {string} key
   * @param {{ body: Buffer, headers: object }} value
   */
  set(key, value) {
    this.entries.set(key, { value, createdAt: Date.now() });
  }

  /**
   * Drops every entry (used after data changes).
   * @returns {number} number of removed entries
   */
  invalidate() {
    const size = this.entries.size;
    this.entries.clear();
    return size;
  }

  /**
   * @returns {{ size: number, hits: number, misses: number, ttlMs: number }}
   */
  stats() {
    return { size: this.entries.size, hits: this.hits, misses: this.misses, ttlMs: this.ttl };
  }
}

/**
 * Caches successful GET responses under /api/ for the configured TTL and adds
 * X-Cache: HIT/MISS and Cache-Control: max-age.
 * @param {TtlCache} cache
 * @param {{ urlPrefix?: string, maxAge?: number }} [options]
 * @returns {Function} (req, res, next)
 */
function cacheMiddleware(cache, options = {}) {
  const urlPrefix = options.urlPrefix || '/api/';
  const maxAge = Math.round((options.maxAge || cache.ttl) / 1000);

  return (req, res, next) => {
    const pathname = (req.parsedUrl && req.parsedUrl.pathname) || req.url.split('?')[0];

    if (req.method !== 'GET' || !pathname.startsWith(urlPrefix)) {
      return next();
    }

    const key = `${req.method} ${req.url}`;
    const cached = cache.get(key);

    if (cached) {
      res.writeHead(200, {
        ...cached.value.headers,
        'Content-Length': cached.value.body.length,
        'X-Cache': 'HIT',
        'X-Cache-Age': String(Math.round(cached.age / 1000)),
        'Cache-Control': `max-age=${maxAge}`,
      });
      res.end(cached.value.body);
      return;
    }

    const chunks = [];
    const originalWrite = res.write.bind(res);
    const originalEnd = res.end.bind(res);

    res.setHeader('X-Cache', 'MISS');
    res.setHeader('Cache-Control', `max-age=${maxAge}`);

    res.write = (chunk, encoding) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      return originalWrite(chunk, encoding);
    };

    res.end = (chunk, encoding) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      if (res.statusCode === 200) {
        cache.set(key, { body: Buffer.concat(chunks), headers: res.getHeaders() });
      }
      return originalEnd(chunk, encoding);
    };

    next();
  };
}

module.exports = { TtlCache, cacheMiddleware };
