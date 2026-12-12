# Lab 24 — REST API for users with Koa.js and MongoDB

A layered REST API for the `users` collection: Koa.js, the official MongoDB driver, Joi validation, JWT authentication, bcrypt password hashing, role-based access, pagination, filtering, sorting, text search, CSV export and rate limiting.

The PDF uses the database `bbmo_01_23` and the group format `ББМО-XX-XX`. This repository is submitted by **group 478**, so the database is `node_labs_478` and every group value is validated as exactly three digits (`478`). The `X-Group` response header is `478`.

## Requirements

- Node.js 18+ (tested on Node 24)
- MongoDB 4.0+ (tested on MongoDB 8.0.14, portable server in `.local/mongo`)

```bash
mongod --dbpath D:/My_Node/.local/mongo-data --port 27017 --bind_ip 127.0.0.1
```

## Setup

```bash
npm install
copy .env.example .env
npm run seed
npm start
```

`.env`:

```ini
MONGO_URI=mongodb://127.0.0.1:27017/?directConnection=true
MONGO_DB=node_labs_478
MONGO_DB_TEST=node_labs_478_test
PORT=3000
GROUP=478
ACCESS_SECRET=lab24-access-secret-change-me
REFRESH_SECRET=lab24-refresh-secret-change-me
ACCESS_TTL=15m
REFRESH_TTL=7d
BCRYPT_ROUNDS=10
RATE_LIMIT_WINDOW=60000
RATE_LIMIT_MAX=100
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

Demo accounts created by `npm run seed`:

| Email | Password | Role |
|-------|----------|------|
| `admin@example.com` | `admin12345` | admin |
| `moderator@example.com` | `moderator123` | moderator |
| `ivanov@example.com` | `password123` | user |

The remaining 97 users use `password123`.

## Tasks

### Task 1 — basic REST API

`app.js` creates the Koa application, `db.js` opens one `MongoClient` at startup and `middleware/db.js` exposes it as `ctx.db`. CRUD routes:

| Method | Path | Access |
|--------|------|--------|
| GET | `/api/users` | public |
| GET | `/api/users/:id` | public |
| POST | `/api/users` | authenticated |
| PUT | `/api/users/:id` | owner or admin |
| DELETE | `/api/users/:id` | owner or admin |

Every response carries `X-Group: 478`. Success bodies are `{ "data": ... }` (lists also have `pagination`), errors are `{ "error": "...", "status": 404, "code": "..." }`.

### Task 2 — MVC layers

- `models/user.js` — the only place that builds Mongo filters, projections, indexes and aggregation stages. `create()` has a model-level required-fields guard.
- `services/userService.js` — uniqueness check, password hashing, notification simulation, operation logging.
- `services/authService.js` — registration, login, refresh rotation, logout, role data.
- `controllers/users.js`, `controllers/auth.js`, `controllers/admin.js` — HTTP status, `ctx.body`, ownership checks.
- `middleware/` — `dbMiddleware`, `errorMiddleware`, `loggerMiddleware`, `validationMiddleware`, `authMiddleware`, `requireRole`, `rateLimit`.

### Task 3 — pagination, filtering, sorting, search

`GET /api/users` accepts:

| Parameter | Meaning |
|-----------|---------|
| `page`, `limit` | page number (default 1) and page size (default 10, max 100) |
| `group_name` | three-digit group |
| `course` | 1–4 |
| `age_min`, `age_max` | inclusive age range |
| `sort` | `name`, `-name`, `age`, `-age`, `course`, `-created_at`, ... (whitelist) |
| `search` | case-insensitive name/email search |

Extra endpoints:

- `GET /api/users/search?q=Иван` — `$text` search with `$meta: 'textScore'` relevance;
- `GET /api/users/stats` — `$group` aggregation: total, average age, counts by group and course;
- `GET /api/users/export` — CSV with `Content-Disposition` and `X-Export-Count`.

### Task 4 — authentication and security

- `POST /api/auth/register`, `/login`, `/refresh`, `/logout`.
- Access token: HS256, 15 minutes, payload `{ userId, email, role }`.
- Refresh token: 7 days, stored as a session in `refresh_tokens` (TTL index), rotated on every refresh; logout removes the session and revokes the access token.
- Passwords: bcrypt, 10 rounds, never returned by the API.
- Roles: `user`, `admin`, `moderator`; `GET /api/admin/users` requires `admin`, `PUT`/`DELETE /api/users/:id` require the owner or an admin.
- Helmet, CORS whitelist, 100 requests/minute/IP rate limit, Joi validation of every body/query, escaped search regex, no raw objects passed to Mongo filters, login attempts logged.

Error mapping: validation → `400`, no token/invalid/expired token → `401`, insufficient role → `403`, missing user → `404`, duplicate email → `409`, rate limit → `429`, MongoDB unavailable → `503`.

## API examples

```bash
curl http://localhost:3000/api/users?page=2&limit=5&sort=-age
curl http://localhost:3000/api/users?group_name=478&course=2
curl "http://localhost:3000/api/users/search?q=Иван"
curl http://localhost:3000/api/users/stats
curl -OJ http://localhost:3000/api/users/export?group_name=478

curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"admin12345"}'

curl -X POST http://localhost:3000/api/users \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <accessToken>" \
  -d '{"name":"Пётр","email":"petr@example.com","group_name":"478","age":20,"course":2}'
```

## Demo scripts

```bash
npm run structure
npm run layers:demo
npm run api:demo -- --section crud
npm run api:demo -- --section query
npm run api:demo -- --section search
npm run api:demo -- --section export
npm run api:demo -- --section errors
npm run auth:demo -- --section auth
npm run auth:demo -- --section guard
npm run auth:demo -- --section tokens
npm run rate:demo
```

Each demo starts the real server on a free port, sends HTTP requests and shuts everything down afterwards. `rate:demo` lowers the limit to 5 requests to show `429` quickly.

## Tests

```bash
npm test
```

`72/72` tests (`node:test`) against `node_labs_478_test`:

- Joi schemas, Russian messages, query conversion and whitelists, CSV escaping, TTL parsing;
- model CRUD, pagination, filters, projection, unique index, text search, stats, export, model-level validation;
- service uniqueness, hashing, notifications, updates and CSV;
- auth registration, bcrypt hash, login, refresh rotation, logout revocation, TTL session document;
- API: `X-Group`, pagination, filters, sort, search, stats, CSV, `400/401/403/404/409`, admin guard, owner delete, cache of tokens, rate limit `429`.

The test database is dropped and re-created by the suite.

## Structure

```
lab-24-rest-api/
  app.js                  entry point, Koa app, graceful shutdown
  db.js                   MongoClient factory and connect helper
  config.js, .env
  models/user.js          data access, indexes, projection, aggregation
  services/               userService.js, authService.js
  controllers/            users.js, auth.js, admin.js
  routes/                 users.js, auth.js, admin.js, index.js
  middleware/             db, error, logger, validation, auth, rate-limit
  lib/                    env, args, errors, validation, tokens, csv, seed, logger
  scripts/                seed, api-demo, auth-demo, layers-demo, rate-demo, structure
  test/                   4 test files + helpers
```

## Security notes

- `sort` is resolved through a whitelist, never interpolated into a query.
- Search input is escaped before building a `RegExp`.
- Joi rejects unknown fields and non-string values, which blocks operator injection such as `{ "$ne": null }`.
- Access and refresh secrets live in `.env`; `.env` is git-ignored.
- Rate limiting is in-memory, so it is per-process — for multiple instances a shared store would be required.
- HTTPS is expected to be terminated by a reverse proxy in production; this lab runs locally over HTTP.
