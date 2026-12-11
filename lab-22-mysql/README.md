# Lab 22 — Connecting to MySQL and working with a database

Node.js laboratory work 22. The lab moves from a single TCP connection to a
connection pool, demonstrates CRUD with prepared statements, MySQL error
handling, streaming large result sets and transactions, and finishes with a DAO
layer and a Koa REST API protected by validation, a TTL cache, migrations and
query metrics.

**Author:** Evdokimov Vladislav Evgenievich, group 478, variant 7.

## Tasks

| # | Task | Entry point |
|---|------|-------------|
| 1 | Connection: `createConnection` vs `createPool`, server info | `mysql-connect.js` |
| 2 | CRUD with prepared statements | `mysql-crud.js` |
| 3 | Errors, streaming, transactions | `mysql-errors.js` |
| 4 | DAO (`StudentDAO`), pagination, filters, statistics | `mysql-dao.js` |
| 5 | Koa REST API: migrations, validation, cache, metrics | `server/index.js` |

The group is **478** everywhere (the original PDF uses `ББМО-01-23`; the
database is named `node_labs_478` and `group_name` is validated as exactly
three digits).

## Requirements

- Node.js 18+ (developed on Node 24)
- MySQL 8.x on `127.0.0.1:3306`
- A user `student` / `student123` with rights on `node_labs_478` and
  `node_labs_478_test`

The lab was tested against a portable MySQL 8.4 under `.local/mysql`; no
Windows service is required.

## Setup

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Create the databases once (as root):

```sql
CREATE DATABASE IF NOT EXISTS node_labs_478
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS node_labs_478_test
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'student'@'localhost' IDENTIFIED BY 'student123';
GRANT ALL PRIVILEGES ON node_labs_478.* TO 'student'@'localhost';
GRANT ALL PRIVILEGES ON node_labs_478_test.* TO 'student'@'localhost';
FLUSH PRIVILEGES;
```

Environment variables (`.env`):

| Variable | Default | Purpose |
|----------|---------|---------|
| `DB_HOST` | `127.0.0.1` | MySQL host |
| `DB_PORT` | `3306` | MySQL port |
| `DB_USER` | `student` | non-root user |
| `DB_PASSWORD` | — | password |
| `DB_NAME` | `node_labs_478` | database |
| `DB_POOL_SIZE` | `10` | pool limit |
| `PORT` | `3000` | API port |
| `CACHE_TTL` | `60` | cache TTL in seconds |

## Task 1 — Connection and pool

```bash
npm run connect
```

The script opens one connection, prints `VERSION()`, `DATABASE()`, `USER()` and
the connection id, closes it, then repeats the query through a pool of 10 and
shows that the pool stays open. The difference is explained in the console: a
single connection is a plain TCP channel that must be closed manually, while a
pool reuses connections and returns them automatically.

## Task 2 — CRUD with prepared statements

```bash
npm run crud
```

Demonstrates `INSERT`, `SELECT`, `UPDATE`, `DELETE`, bulk insert and
`affectedRows`. All user values are passed as `?` placeholders; the console
shows the generated `AUTO_INCREMENT` ids and the row counts before/after.

## Task 3 — Errors, streaming and transactions

```bash
npm run errors
```

- typed MySQL errors (`ER_DUP_ENTRY`, `ER_BAD_NULL_ERROR`, `ER_DATA_TOO_LONG`)
  are triggered and explained in Russian;
- a 5 000-row `big_data` table is read with `query()` and with
  `connection.query(...).stream()`, comparing time and peak memory;
- a transaction inserts rows, fails on a duplicate and is rolled back, so the
  final `COUNT(*)` proves the atomicity.

## Task 4 — DAO

```bash
npm run seed -- --count 100     # deterministic demo data set
npm run dao
```

`dao/StudentDAO.js` contains only SQL and maps rows to plain objects. The demo
shows:

- `create` with validation (name length, group `478`, course 1–4, grade 0–5);
- pagination (`limit`, `offset`, `pages`);
- filters by group, course and grade range;
- whitelisted sorting (`id`, `name`, `group_name`, `course`, `grade`,
  `created_at`) — an unknown column never reaches SQL;
- `search`, `update`, `delete` and aggregate `getStats()`.

## Task 5 — REST API (Koa)

```bash
npm run migrate     # apply server/migrations/*.sql
npm start           # http://127.0.0.1:3000
npm run api:demo    # self-contained demo against a random port
```

Migrations are tracked in the `migrations` table; `npm run migrate:rollback`
rolls back the last one. On startup the server applies pending migrations
unless `AUTO_MIGRATE=0`.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/health` | liveness + database check |
| `GET` | `/api/students` | list with pagination, filters, sorting |
| `GET` | `/api/students/stats` | totals and counts by group/course |
| `GET` | `/api/students/:id` | one student |
| `POST` | `/api/students` | create (201 + `Location`) |
| `PUT` | `/api/students/:id` | partial update |
| `DELETE` | `/api/students/:id` | delete (204) |
| `POST` | `/api/students/batch` | 1–100 students in one transaction |
| `GET` | `/api/groups` | groups with student counts |
| `POST` | `/api/groups` | create a group |
| `GET` | `/api/groups/:id/students` | group members with pagination |
| `GET` | `/api/metrics` | query counters, slowest queries, cache hit rate |
| `GET` | `/api/cache/stats` | TTL cache size, hits, misses, evictions |

Query parameters for lists: `limit` (1–100), `offset`, `sort`, `order`,
`group_name`, `course`, `grade_min`, `grade_max`, `search`.

### Examples

```bash
curl "http://127.0.0.1:3000/api/students?group_name=478&course=2&limit=5"
curl -X POST http://127.0.0.1:3000/api/students \
  -H "Content-Type: application/json" \
  -d '{"name":"Иванов Иван","group_name":"478","course":2,"grade":4.5}'
curl -X POST http://127.0.0.1:3000/api/students/batch \
  -H "Content-Type: application/json" \
  -d '{"students":[{"name":"Петров Пётр","group_name":"478","course":1,"grade":4.1}]}'
```

Error body:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Некорректные данные",
    "details": { "group_name": "group_name не соответствует формату 478 (три цифры): \"12\"" }
  },
  "requestId": "..."
}
```

### Behaviour worth noting

- every response has `X-Request-Id`; lists also have `X-Cache: HIT|MISS`;
- the API validates input on the server and returns `400` with per-field
  details; MySQL `ER_DUP_ENTRY` becomes `409`, connection failures `503`;
- `POST /api/students/batch` runs in one transaction. A duplicate anywhere in
  the batch rolls everything back and returns
  `{"transaction":"rolled-back"}`;
- identical list/stats requests are served from a TTL cache; create, update,
  delete and batch invalidate the `students:` keys;
- `npm run api:demo` prints real status codes, cache headers, JSON bodies and
  metrics without needing a second terminal.

## Tests

```bash
npm test
```

54 tests (`node:test`, one file at a time). Unit tests cover validation, the
`.env`/CLI parser, the deterministic seed generator, cache, metrics, query
parsing and the migration splitter. Integration tests use
`node_labs_478_test` and cover the DAO, the transaction rollback and every API
group, including 400/404/409 responses and cache hits.

## Project structure

```
lab-22-mysql/
  config.js, db.js            connection settings and mysql2 helpers
  lib/                        env, args, validation, schema, seed, errors, format
  dao/StudentDAO.js           SQL-only data access object
  mysql-connect.js            task 1
  mysql-crud.js               task 2
  mysql-errors.js             task 3
  mysql-dao.js                task 4
  scripts/seed.js             demo data
  scripts/api-demo.js         task 5 demonstration
  server/
    index.js                  startup, migrations, graceful shutdown
    app.js                    Koa wiring
    migrations/*.sql          up/down migrations
    routes/ controllers/ services/ middleware/
    lib/                      cache, metrics, logger, migrate, query, errors
  test/                       node:test suites
```
