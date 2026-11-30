'use strict';

const { timestamp, formatBytes, formatDuration } = require('./format');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.bin': 'application/octet-stream',
};

/**
 * Returns the MIME type for a file extension.
 * @param {string} file
 * @returns {string}
 */
function mimeType(file) {
  const dot = file.lastIndexOf('.');
  const extension = dot === -1 ? '' : file.slice(dot).toLowerCase();
  return MIME_TYPES[extension] || 'application/octet-stream';
}

/**
 * Splits the request URL into a pathname and decoded query parameters.
 * @param {import('node:http').IncomingMessage} req
 * @returns {{ pathname: string, search: string, query: Record<string, string|string[]> }}
 */
function parseUrl(req) {
  const raw = req.url || '/';
  const questionMark = raw.indexOf('?');
  const rawPath = questionMark === -1 ? raw : raw.slice(0, questionMark);
  const search = questionMark === -1 ? '' : raw.slice(questionMark);

  // The path is decoded manually instead of using new URL(), because the URL
  // constructor collapses "/static/../secret.txt" to "/secret.txt" and hides
  // the traversal attempt from the ".." checks in lib/static.js.
  let pathname = rawPath;
  try {
    pathname = decodeURIComponent(rawPath);
  } catch {
    // Malformed percent-encoding: keep the raw path, the router will 404 it.
  }

  const query = Object.create(null);
  for (const [key, value] of new URLSearchParams(search)) {
    if (key in query) {
      query[key] = Array.isArray(query[key]) ? [...query[key], value] : [query[key], value];
    } else {
      query[key] = value;
    }
  }

  return { pathname, search, query };
}

/**
 * Prints one request line in the required format.
 * @param {{ method: string, url: string, status: number, group?: string, ms?: number }} info
 */
function logRequest(info) {
  const group = info.group ? ` [${info.group}]` : '';
  const duration = info.ms === undefined ? '' : ` (${formatDuration(info.ms)})`;
  console.log(`[${timestamp()}]${group} ${info.method} ${info.url} ${info.status}${duration}`);
}

/**
 * Sends a response with an explicit Content-Length (also correct for HEAD).
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {Buffer|string} body
 * @param {Record<string, string|number>} headers
 */
function send(res, status, body, headers = {}) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  res.writeHead(status, {
    'Content-Length': payload.length,
    ...headers,
  });
  res.end(payload);
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {*} data
 * @param {Record<string, string|number>} headers
 */
function sendJson(res, status, data, headers = {}) {
  send(res, status, `${JSON.stringify(data, null, 2)}\n`, {
    'Content-Type': 'application/json; charset=utf-8',
    ...headers,
  });
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string} html
 * @param {Record<string, string|number>} headers
 */
function sendHtml(res, status, html, headers = {}) {
  send(res, status, html, {
    'Content-Type': 'text/html; charset=utf-8',
    ...headers,
  });
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string} text
 * @param {Record<string, string|number>} headers
 */
function sendText(res, status, text, headers = {}) {
  send(res, status, text, {
    'Content-Type': 'text/plain; charset=utf-8',
    ...headers,
  });
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string} message
 * @param {Record<string, string|number>} headers
 */
function sendError(res, status, message, headers = {}) {
  sendJson(res, status, { error: message, status }, headers);
}

/**
 * Strips parameters from a Content-Type header: "application/json; charset=utf-8"
 * becomes "application/json".
 * @param {string|undefined} header
 * @returns {string}
 */
function contentTypeOf(header) {
  return String(header || '').split(';')[0].trim().toLowerCase();
}

/**
 * Reads the whole request body into memory, respecting the size limit.
 * The stream is drained after an overflow so the client still receives 413.
 * @param {import('node:http').IncomingMessage} req
 * @param {number} limit bytes
 * @returns {Promise<{ buffer: Buffer, size: number, chunks: number, tooLarge: boolean }>}
 */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let finished = false;

    req.on('data', (chunk) => {
      if (finished) return;
      size += chunk.length;

      if (size > limit) {
        finished = true;
        const error = new Error(`Тело запроса превышает лимит ${formatBytes(limit)}`);
        error.code = 'PAYLOAD_TOO_LARGE';
        error.received = size;
        error.limit = limit;
        req.resume();
        reject(error);
        return;
      }

      chunks.push(chunk);
    });

    req.on('end', () => {
      if (finished) return;
      finished = true;
      resolve({ buffer: Buffer.concat(chunks), size, chunks: chunks.length, tooLarge: false });
    });

    req.on('error', (error) => {
      if (finished) return;
      finished = true;
      reject(error);
    });
  });
}

/**
 * Parses a body according to its Content-Type.
 * @param {Buffer} buffer
 * @param {string} type normalized content type
 * @returns {{ kind: string, value: * }}
 */
function parseBody(buffer, type) {
  if (type === 'application/json') {
    const text = buffer.toString('utf8');
    return { kind: 'json', value: text.length === 0 ? null : JSON.parse(text) };
  }

  if (type === 'application/x-www-form-urlencoded') {
    const params = new URLSearchParams(buffer.toString('utf8'));
    return { kind: 'form', value: Object.fromEntries(params) };
  }

  if (type === 'text/plain') {
    return { kind: 'text', value: buffer.toString('utf8') };
  }

  if (type === 'application/octet-stream') {
    return { kind: 'binary', value: { bytes: buffer.length, base64Head: buffer.subarray(0, 32).toString('base64') } };
  }

  return { kind: 'raw', value: buffer.toString('utf8') };
}

module.exports = {
  MIME_TYPES,
  mimeType,
  parseUrl,
  logRequest,
  send,
  sendJson,
  sendHtml,
  sendText,
  sendError,
  contentTypeOf,
  readBody,
  parseBody,
};
