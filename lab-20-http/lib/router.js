'use strict';

/**
 * Route table for "/users/:id" style patterns. A pattern is compiled into a
 * regular expression with named capture groups, so no framework is required.
 */
class Router {
  constructor() {
    this.routes = [];
  }

  /**
   * @param {string} method
   * @param {string} pattern
   * @param {Function} handler (req, res, ctx)
   * @returns {this}
   */
  add(method, pattern, handler) {
    this.routes.push({
      method: method.toUpperCase(),
      pattern,
      handler,
      regex: compilePattern(pattern),
    });
    return this;
  }

  get(pattern, handler) { return this.add('GET', pattern, handler); }
  post(pattern, handler) { return this.add('POST', pattern, handler); }
  put(pattern, handler) { return this.add('PUT', pattern, handler); }
  delete(pattern, handler) { return this.add('DELETE', pattern, handler); }

  /**
   * Finds a route. Returns null when the path is unknown, a methodNotAllowed
   * object when the path exists for other methods, or the matched route.
   * @param {string} method
   * @param {string} pathname
   * @returns {{ route: object, params: Record<string, string> } | { methodNotAllowed: true, allowed: string[] } | null}
   */
  find(method, pathname) {
    const normalized = method.toUpperCase();
    const allowed = new Set();

    for (const route of this.routes) {
      const match = route.regex.exec(pathname);
      if (!match) continue;

      if (route.method === normalized || (normalized === 'HEAD' && route.method === 'GET')) {
        const params = {};
        for (const [name, value] of Object.entries(match.groups || {})) {
          params[name] = decodeURIComponent(value);
        }
        return { route, params };
      }

      allowed.add(route.method);
    }

    if (allowed.size > 0) {
      return { methodNotAllowed: true, allowed: [...allowed] };
    }

    return null;
  }

  /**
   * @returns {string[]}
   */
  describe() {
    return this.routes.map((route) => `${route.method} ${route.pattern}`);
  }
}

/**
 * Compiles "/users/:id/posts/:postId" into a RegExp with named groups.
 * @param {string} pattern
 * @returns {RegExp}
 */
function compilePattern(pattern) {
  const segments = pattern.split('/').filter((segment) => segment.length > 0);
  let source = '^';

  for (const segment of segments) {
    if (segment.startsWith(':')) {
      const name = segment.slice(1);
      source += `/(?<${name}>[^/]+)`;
    } else {
      source += `/${escapeRegExp(segment)}`;
    }
  }

  if (source === '^') source = '^/';
  return new RegExp(`${source}/?$`);
}

/**
 * @param {string} text
 * @returns {string}
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { Router, compilePattern, escapeRegExp };
