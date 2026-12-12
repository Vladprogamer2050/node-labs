# Lab 23 — MongoDB with the official Node.js driver

This lab explores MongoDB from Node.js: connections, CRUD, cursors, aggregation, indexes, transactions, change streams and a small Koa REST API.

The PDF uses the database name `bbmo_01_23`; this repository is submitted by **group 478**, so the database is `node_labs_478` and every group value is validated as three digits (`478`).

## Requirements

- Node.js 18+ (tested on Node 24)
- MongoDB 4.0+ with a replica set (tested on MongoDB 8.0.14, single-node `rs0`)

The lab was run against the portable server in `.local/mongo` (no Windows service):

```bash
mongod --dbpath D:/My_Node/.local/mongo-data --port 27017 --bind_ip 127.0.0.1 --replSet rs0
```

A single-node replica set is required for transactions and change streams. Initialise it once:

```bash
mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"
```

## Setup

```bash
npm install
copy .env.example .env
npm run seed
```

`.env`:

```ini
MONGO_URI=mongodb://127.0.0.1:27017/?directConnection=true
MONGO_DB=node_labs_478
MONGO_DB_TEST=node_labs_478_test
PORT=3000
WS_PORT=3001
CACHE_TTL=60
```

## Tasks

### Task 1 — connection (`mongodb-connect.js`)

`npm run connect`

- reads the URI from `.env` and masks the password in the output;
- shows that `new MongoClient()` is lazy and `connect()` opens the topology;
- `client.db()` is a lightweight handle, `db.command({ping:1})` checks the connection;
- `buildInfo` and `hello` report the server version, replica set name and primary;
- `admin.listDatabases()` and `listCollections()` show the databases and collections;
- `serverHeartbeatSucceeded` / `serverHeartbeatFailed` demonstrate monitoring;
- an invalid URI is caught and does not crash the process.

### Task 2 — CRUD (`mongodb-crud.js`)

`npm run crud -- --part read` and `npm run crud -- --part write`

- `insertOne` / `insertMany`, `find`, `findOne`, filters, sorting, `limit`/`skip`;
- projections and their effect on the document size;
- update operators: `$set`, `$inc`, `$push`, `$unset`, `updateOne`, `updateMany`;
- `deleteOne` / `deleteMany` with `deletedCount`.

### Task 3 — cursors, aggregation and indexes (`mongodb-advanced.js`)

`npm run advanced -- --part cursors|aggregate|lookup|index|text -- --docs 100000`

- streams 100 000 documents with `for await` and `batchSize`, then compares memory with `toArray()`;
- `cursor.next()` and explicit `cursor.close()`;
- aggregation pipeline: `$group`, `$sort`, `$project`, `$round`;
- `$lookup` joins students with the `groups` collection;
- index demo: `COLLSCAN` vs `IXSCAN` with `executionStats` (`totalDocsExamined`);
- text index and `$text` search with `$meta: 'textScore'`.

The default is 100 000 documents; pass `--docs 1000000` for the full size from the PDF.

### Task 4 — transactions, change streams and read preference (`mongodb-transactions.js`)

`npm run transactions -- --part tx|streams|read`

- replica set status (`replSetGetStatus`);
- successful multi-document transaction: two inserts and an update, `commitTransaction`;
- failed transaction: duplicate `email` inside the session, `abortTransaction`, no partial data;
- change stream with `fullDocument: 'updateLookup'` receives insert, update and delete;
- read preferences: `primary`, `primaryPreferred`, `secondaryPreferred`, `nearest`.

### Task 5 — REST API (`server/`)

`npm start` — Koa server with:

- migrations-free schema bootstrap: unique email, group, compound and text indexes;
- validation via JSON Schema (Ajv) with field-level errors;
- TTL cache for list, item, stats and group queries (`X-Cache: HIT|MISS`);
- in-memory metrics (`/api/metrics`, `/api/cache/stats`);
- batch insert inside one transaction with full rollback on a duplicate;
- change feed: `/api/changes` plus a WebSocket broadcast on `WS_PORT`;
- graceful shutdown of HTTP, WebSocket, change stream and the Mongo client.

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/health` | server version, replica set, collection counts |
| GET | `/api/students` | list with `limit`, `offset`, `sort`, `order`, `group_name`, `course`, `grade_min`, `grade_max`, `search` |
| GET | `/api/students/stats` | totals and averages by group and course |
| GET | `/api/students/search?q=` | `$text` search with relevance score |
| GET/PUT/DELETE | `/api/students/:id` | read, partial update, delete (ObjectId) |
| POST | `/api/students` | create, `201` + `Location` |
| POST | `/api/students/batch` | 1–100 documents in one transaction |
| GET/POST | `/api/groups` | group aggregates and curator metadata |
| GET | `/api/groups/:group/students` | students of a group with pagination |
| GET | `/api/metrics` | operation counters, slowest operations, cache hit rate |
| GET | `/api/cache/stats` | cache size, hits, misses, evictions |
| GET | `/api/changes` | last change stream events |
| WS | `ws://127.0.0.1:3001` | live change events |

Error mapping: validation errors → `400`, missing documents/groups → `404`, duplicate email → `409`, unavailable MongoDB → `503`.

## Demo scripts

```bash
npm run connect
npm run crud -- --part read
npm run crud -- --part write
npm run advanced -- --part cursors
npm run advanced -- --part aggregate
npm run advanced -- --part lookup
npm run advanced -- --part index
npm run advanced -- --part text
npm run transactions -- --part tx
npm run transactions -- --part streams
npm run transactions -- --part read
npm run seed
npm run api:demo -- --section core
npm run api:demo -- --section students
npm run api:demo -- --section batch
npm run api:demo -- --section groups
npm run ws:client
```

`api:demo` starts the API on a free port, sends real HTTP requests and prints status, `X-Cache` and a compact body. It shuts the server down afterwards.

## Tests

```bash
npm test
```

`62/62` tests (`node:test`):

- validation, seed generator, TTL cache, metrics, query parser (unit);
- `StudentDAO` against `node_labs_478_test`: indexes, CRUD, filters, sort whitelist, projections, `$text`, aggregation, duplicate email, transactional batch;
- API: health, pagination, cache HIT/MISS, `400/404/409`, batch commit and rollback, groups, metrics, change stream event.

The test database is dropped and re-created by the suite.

## Structure

```
lab-23-mongo/
  mongodb-connect.js / mongodb-crud.js / mongodb-advanced.js / mongodb-transactions.js
  config.js, db.js
  dao/StudentDAO.js
  lib/ (env, args, format, seed, validation)
  scripts/ (seed, api-demo, ws-client)
  server/
    index.js, app.js
    lib/ (cache, metrics, logger, query, http-error)
    middleware/, routes/, controllers/, services/
    streams/ChangeFeed.js
  test/ (7 files, node:test)
```

## Notes

- All values in filters are passed as BSON values; `sort` and `order` are checked against a whitelist.
- The unique `email` index is `sparse`; documents without an email still get a generated unique address in the DAO.
- `students_big` contains 100 000–1 000 000 generated documents and is used only for the cursor/index demos.
- Screenshots were taken on the local replica set `rs0` with MongoDB 8.0.14.
