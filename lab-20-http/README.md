# Lab 20 — Routing with the HTTP Request object

**Student:** Evdokimov Vladislav Evgenievich
**Group:** 478
**Variant:** 7

All five servers are built on the built-in `http`, `https`, `fs`, `path` and
`crypto` modules only: no Express, no Koa and no third-party dependencies.
Node.js 18 or newer is enough.

## Project structure

```
lab-20-http/
├── config.js               # student data, ports, body limit, cache TTL
├── lib/
│   ├── args.js             # "--flag value" and "--flag=value" parser
│   ├── cache.js            # task 5: TTL cache and cache middleware
│   ├── format.js           # timestamps, byte and duration formatting
│   ├── http-utils.js       # URL parsing, body reading, response helpers
│   ├── lifecycle.js        # SIGINT/SIGTERM/--duration shutdown, EADDRINUSE
│   ├── metrics.js          # task 5: request counters
│   ├── middleware.js       # task 5: middleware stack, logger, X-Group
│   ├── pages.js            # shared HTML layout
│   ├── router.js           # task 4: "/users/:id" route table
│   └── static.js           # task 5: static files, ETag, traversal guard
├── public/                 # static assets served by task 5
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   └── data.json
├── scripts/generate-cert.js# self-signed certificate for HTTPS
├── test/                   # node:test unit tests (37 checks)
├── http-server.js          # task 1 (basic)
├── http-headers.js         # task 2 (medium)
├── http-body.js            # task 3 (advanced)
├── http-router.js          # task 4 (hard)
├── http-advanced.js        # task 5 (expert)
├── secret.txt              # harmless bait for the traversal demo
├── package.json
└── README.md
```

Every server accepts `--port <number>` and `--duration <seconds>` (the latter
stops the server cleanly, exactly like `Ctrl+C`). The advanced server also
accepts `--https-port <number>`.

## Task 1 (basic level) — a plain `http` server

```bash
node http-server.js
node http-server.js --port 3001
```

| Route | Response |
|---|---|
| `GET /` | HTML page with the lab title, group `478`, method and URL |
| `GET /about` | HTML page with the student data |
| any other path | `404` with an HTML page |
| other methods | `405` with `Allow: GET, HEAD` |

Every request is logged as `[YYYY-MM-DD HH:mm:ss] METHOD URL STATUS (duration)`
from the `res.on('finish')` event, so the status and the elapsed time are real.

## Task 2 (medium level) — request and response headers

```bash
node http-headers.js
```

| Route | What it shows |
|---|---|
| `GET /headers` | all request headers as JSON (`req.headers` keys are lower case) plus host, user agent, accept and content type |
| `GET /headers/set` | `setHeader`, `getHeader`, `hasHeader`, `removeHeader` and the resulting response headers |
| `GET /headers/check` | checks for `Content-Type`, `X-Group` and an absent header |

```bash
curl -A "Lab20-Agent/1.0" http://localhost:3000/headers
curl -I http://localhost:3000/headers/set
```

`/headers/set` sets `X-Powered-By`, `X-Group`, `Cache-Control` and a temporary
`X-Temporary` header, verifies its presence and removes it before the response
is sent.

## Task 3 (advanced level) — reading the request body

```bash
node http-body.js
```

| Route | Content-Type | Result |
|---|---|---|
| `POST /echo` | `application/json` | the object with `group` added |
| `POST /echo` | `text/plain` | the same text back |
| `POST /echo` | `application/octet-stream` | size and the first 32 bytes as base64 |
| `POST /echo` | anything else | size and the first 120 characters |
| `POST /form` | `application/x-www-form-urlencoded` | the fields as JSON |

The body is collected from the `data` and `end` events in `readBody()`. The
limit is 1 MB: as soon as it is exceeded the stream is drained, the client
receives `413 Payload Too Large`, and the console shows how much was received.
Malformed JSON returns `400` with a clear message instead of a stack trace.

```bash
curl -X POST http://localhost:3000/echo -H "Content-Type: application/json" -d "{\"message\":\"Hello\"}"
curl -X POST http://localhost:3000/form -d "name=Ivan&group=478"
```

## Task 4 (hard level) — routing on `req.url` and `req.method`

```bash
node http-router.js
```

| Route | Description |
|---|---|
| `GET /users/:id` | one path parameter |
| `GET /users/:userId/posts/:postId` | two path parameters |
| `GET /search?q=...&limit=...` | query parameters, `total` is the number of matches before `limit` |
| `GET /api/students` | list, optional `?group=478` filter, `X-Total-Count` header |
| `GET /api/students/:id` | one student or `404` |
| `POST /api/students` | `201` with `Location`; `name` is required |
| `PUT /api/students/:id` | partial update |
| `DELETE /api/students/:id` | `{ "deleted": true, "id": N }` |

`lib/router.js` compiles `/users/:id` patterns into regular expressions with
named groups, so there is no framework involved. An unknown path returns `404`,
a known path with a wrong method returns `405` and the `Allow` header.

## Task 5 (expert level) — middleware, static, cache, HTTPS, streaming

```bash
node http-advanced.js
node http-advanced.js --duration 20
```

```
GET  /                   HTML page, HTTPS variant says "HTTPS работает!"
GET  /middleware-demo    the middleware trace for this request
GET  /api/items          JSON list (cached for 60 seconds)
POST /api/items          creates an item and invalidates the cache
GET  /api/time           cached JSON time (second call is X-Cache: HIT)
GET  /cache-stats        cache size, hits and misses
GET  /metrics            request counters and cache statistics
GET  /tls-info           protocol, encrypted flag and TLS cipher
GET  /stream             5 MB file streamed with progress in the console
GET  /static/...         files from public/ with ETag and Cache-Control
```

The middleware stack runs in this order: request id → `X-Group` → URL parser →
logger (console, `access.log`, metrics) → cache → static → router. Every
response carries `X-Request-Id` and `X-Group: 478`.

* **Static files** get a MIME type from the extension, an `ETag`, a
  `Last-Modified` and `Cache-Control: max-age=60`. A matching `If-None-Match`
  or `If-Modified-Since` returns `304` without a body.
* **Path traversal** is blocked: `..`, absolute Windows paths and NUL bytes are
  rejected with `403`/`400` before the file system is touched. The URL is
  decoded without normalisation, so `/static/../secret.txt` really reaches the
  guard instead of being collapsed to `/secret.txt`.
* **Cache** stores successful `GET /api/...` responses for 60 seconds and
  reports `X-Cache: HIT`/`MISS`; `POST /api/items` drops the entries.
* **HTTPS** uses a self-signed certificate on port 3443. If
  `certs/cert.pem` and `certs/key.pem` are missing, they are generated with the
  system `openssl` (Node.js has no built-in X.509 signing API):

```bash
node scripts/generate-cert.js
curl -k https://localhost:3443/tls-info
```

* **Streaming** reads `.work/big-file.bin` (5 MB, created on the first start)
  with `fs.createReadStream().pipe(res)` and logs progress at 25/50/75/100 %.

`--duration <seconds>` stops all servers through the same `shutdown()` path as
`SIGINT`: open connections are closed, `access.log` is flushed and the process
exits with code 0. The synthetic `Ctrl+C` cannot be delivered in an automated
console, so the demo frames use `--duration`; the `SIGINT` handler itself is
registered in `lib/lifecycle.js`.

## Tests

```bash
npm test
```

`node:test` covers the route compiler and router (`405`, decoding, `HEAD`),
URL parsing (query arrays, decoding, preserved `..`, malformed percent
encoding), MIME types, body reading and the 1 MB limit, body parsers, static
path resolution and traversal protection, ETag changes, the TTL cache and
metrics — 37 checks, all passing.
