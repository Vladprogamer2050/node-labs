'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { parseUrl, send, sendError, mimeType } = require('./http-utils');

/**
 * Validates the "/static/..." path and maps it to a file inside root.
 * This is the path traversal protection: "..", absolute Windows paths and
 * NUL bytes are rejected before the file system is touched.
 * @param {string} root absolute directory with static files
 * @param {string} pathname decoded request path
 * @param {string} [urlPrefix]
 * @returns {{ skip: true } | { status: number, reason: string } | { file: string, relative: string }}
 */
function resolveStaticPath(root, pathname, urlPrefix = '/static') {
  if (pathname !== urlPrefix && !pathname.startsWith(`${urlPrefix}/`)) {
    return { skip: true };
  }

  const relative = pathname.slice(urlPrefix.length) || '/';

  if (relative.includes('\0')) {
    return { status: 400, reason: 'Недопустимый символ в пути' };
  }

  const segments = relative.split(/[\\/]+/).filter((segment) => segment.length > 0);
  if (segments.some((segment) => segment === '..' || /^[a-zA-Z]:$/.test(segment))) {
    return { status: 403, reason: 'Forbidden: выход за пределы каталога public' };
  }

  const base = path.resolve(root);
  const file = path.resolve(base, `.${relative}`);
  const prefix = base.endsWith(path.sep) ? base : `${base}${path.sep}`;

  if (file !== base && !file.startsWith(prefix)) {
    return { status: 403, reason: 'Forbidden: выход за пределы каталога public' };
  }

  return { file, relative };
}

/**
 * Builds an ETag from the file size and modification time.
 * @param {import('node:fs').Stats} stat
 * @returns {string}
 */
function etagOf(stat) {
  return `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
}

/**
 * Static file middleware with MIME types, ETag, If-Modified-Since, 304 and
 * Cache-Control.
 * @param {{ root: string, maxAge?: number, urlPrefix?: string }} options
 * @returns {Function} (req, res, next)
 */
function serveStatic({ root, maxAge = 60, urlPrefix = '/static' }) {
  return (req, res, next) => {
    const { pathname } = req.parsedUrl || parseUrl(req);
    const resolved = resolveStaticPath(root, pathname, urlPrefix);

    if (resolved.skip) return next();
    if (resolved.status) return sendError(res, resolved.status, resolved.reason);

    let file = resolved.file;
    let stat;

    try {
      stat = fs.statSync(file);
      if (stat.isDirectory()) {
        file = path.join(file, 'index.html');
        stat = fs.statSync(file);
      }
    } catch {
      return next();
    }

    const etag = etagOf(stat);
    const lastModified = new Date(stat.mtimeMs).toUTCString();
    const headers = {
      'Content-Type': mimeType(file),
      ETag: etag,
      'Last-Modified': lastModified,
      'Cache-Control': `max-age=${maxAge}`,
      'X-Cache-TTL': String(maxAge),
    };

    const ifNoneMatch = req.headers['if-none-match'];
    const ifModifiedSince = req.headers['if-modified-since'];

    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === '*')) {
      return send(res, 304, '', headers);
    }

    if (!ifNoneMatch && ifModifiedSince) {
      const since = Date.parse(ifModifiedSince);
      if (!Number.isNaN(since) && Math.floor(stat.mtimeMs / 1000) * 1000 <= since) {
        return send(res, 304, '', headers);
      }
    }

    headers['Content-Length'] = stat.size;
    res.writeHead(200, headers);

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  };
}

module.exports = { resolveStaticPath, etagOf, serveStatic };
