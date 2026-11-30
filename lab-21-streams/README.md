# Lab 21 — Streams in Node.js: Readable, Writable, pipe/pipeline, Transform, object mode and backpressure

**Student:** Evdokimov Vladislav Evgenievich (Евдокимов Владислав Евгеньевич)
**Group:** 478
**Journal number (variant):** 7

Five scripts in `lab-21-streams/` cover all five task levels. Everything is built
on the built-in `node:stream`, `node:fs` and `node:events` modules — **no
third-party dependencies**, so no `npm install` is required.

| Task | File | What it demonstrates |
|---|---|---|
| 1 | `stream-readable.js` | custom `Readable`, `_read(size)`, `data`/`end`/`error`, flowing mode, `--fail` |
| 2 | `stream-writable.js` | custom `Writable`, async `_write`, `write()` return value, `highWaterMark`, `drain`, `finish` |
| 3 | `stream-pipe.js` | `pipe()` vs `pipeline()`, error handling, leak with `pipe()`, chain of transforms |
| 4 | `stream-transform.js` | `UpperCaseTransform`, `JsonParserTransform`, `FilterTransform`, object mode, async iterator, chain |
| 5 | `stream-pipeline.js` | 10 000 students through a pipeline: validate, enrich, filter, CSV, progress, backpressure, timeout, `errors.log` |

## Structure

```
lab-21-streams/
├── config.js               # student data, group 478, paths, highWaterMark, student count
├── lib/
│   ├── args.js             # "--flag value" / "--flag=value" parser
│   ├── format.js           # timestamps, bytes, duration, thousands, progress bar
│   ├── students.js         # deterministic generator, StudentSource (object mode)
│   └── transforms.js       # all Transform/Writable classes used by tasks 1-5
├── scripts/
│   └── head.js             # prints the first N lines of a UTF-8 file
├── test/
│   └── streams.test.js     # node:test unit tests (18 checks)
├── stream-readable.js      # task 1
├── stream-writable.js      # task 2
├── stream-pipe.js          # task 3
├── stream-transform.js     # task 4
├── stream-pipeline.js      # task 5
├── package.json
└── README.md
```

Every script accepts `--section <name>` where it makes sense, so a single demo
can be shown without the whole output.

## Task 1 — custom Readable stream

```
$ node stream-readable.js
=== Демонстрация Readable- потока ===
[CHUNK 1] Группа: 478
[CHUNK 2] Студент: Евдокимов Владислав Евгеньевич
[CHUNK 3] Лабораторная работа: №21
[CHUNK 4] Тема: Потоки в Node.js
[END] Поток завершён
Всего получено чанков: 4
Общий размер данных: 168 байт
```

`InfoReadable` extends `stream.Readable`. Each `_read(size)` call pushes exactly
one chunk and finally `null`. The consumer switches the stream to flowing mode
by subscribing to `data`; `end` reports the totals and `error` is demonstrated
with `node stream-readable.js --fail` (the stream is destroyed after two chunks).

## Task 2 — custom Writable stream and backpressure

```
$ node stream-writable.js
=== Демонстрация Writable- потока ===
highWaterMark: 16 Б
[WRITE] Группа: 478
write() вернул: true
  буфер: 11 Б из 16 Б
write() вернул: false ← буфер переполнен!
  буфер: 50 Б из 16 Б
[WRITE] Студент: Евдокимов Владислав Евгеньевич
[DRAIN] Буфер освобождён, продолжаем запись
...
[FINISH] Все данные записаны
Всего записано: 4 чанка
```

`SlowWritable._write` calls `callback()` from a `setTimeout(80)`, so the internal
buffer fills up. When `write()` returns `false`, the producer waits for `drain`
instead of ignoring the signal. `finish` fires only after `end()`.

## Task 3 — `pipe()` and `pipeline()`

```
$ node stream-pipe.js
Входной файл: input.txt (1079 байт)
=== Демонстрация pipe() ===
[OK] Копирование завершено
Размер: 1079 байт (1.1 КБ)
=== Демонстрация pipe() с ошибкой ===
[FAIL] Ошибка: ENOENT: no such file or directory, open '...\missing.txt'
[WARN] Внимание: pipe() не закрыл целевой поток!
  destination.writableEnded = false
  destination.destroyed = false
[WARN] Возможна утечка памяти.
=== Демонстрация pipeline() с ошибкой ===
[FAIL] Ошибка: ENOENT: no such file or directory, open '...\missing.txt'
[OK] Все потоки автоматически закрыты
  source.destroyed = true
  destination.destroyed = true
[OK] Утечек нет
=== Цепочка потоков ===
input.txt → uppercase → reverse → output-chain.txt
[OK] Обработка завершена
```

The error demo is real: `missing.txt` does not exist. `pipe()` leaves the
destination open (the classic leak), while `pipeline()` destroys every stream and
rejects the promise. The chain uses `UpperCaseTransform` and `ReverseTransform`.

## Task 4 — Transform streams and object mode

```
$ node stream-transform.js --section upper
=== Демонстрация UpperCaseTransform ===
Вход: "группа 478"
Выход: "[478] ГРУППА 478"
Вход: "студент владислав"
Выход: "[478] СТУДЕНТ ВЛАДИСЛАВ"

$ node stream-transform.js --section json
[JSON] {"id":1,"name":"Иван","group":"478","grade":4.5}
[JSON] {"id":2,"name":"Мария","group":"477","grade":3.8}
[JSON] {"id":3,"name":"Пётр","group":"478","grade":4.2}
```

* `UpperCaseTransform` upper-cases text and adds the `[478]` prefix.
* `JsonParserTransform` accepts newline-delimited JSON, keeps a partial line
  between chunks and emits objects (`readableObjectMode`).
* `FilterTransform` keeps only the students of group 478.
* The async iterator section consumes a stream with `for await`.
* The final chain is `Readable.from(lines) → UpperCase → Filter → collect`.

## Task 5 — data processing pipeline

```
$ node stream-pipeline.js
=== Конвейер обработки данных (группа 478) ===
Источник: 10 000 студентов
Фильтр: оценка > 3
[BACKPRESSURE] Источник приостановлен на 64-й записи (пауз: 1)
...
[PROGRESS] [################....] 100% | 6488/6488 | 40049 записей/сек
=== Результаты ===
Всего сгенерировано: 10 000
Прошло валидацию: 9 988
Обогащено: 9 988
Отфильтровано: 3 500
Записано в CSV: 6 488
Ошибок: 12
Время выполнения: 171 мс
Средняя скорость: 37 942 записей/сек
Файл: output\students.csv (304.0 КБ)
Журнал ошибок: output\errors.log
```

* `StudentSource` (object mode `Readable`) generates 10 000 deterministic
  students in batches of 100 and reports real backpressure pauses.
* `ValidateTransform` checks `id`, `name`, `group`, `course`, `grade` and writes
  problems to `output/errors.log`.
* `EnrichTransform` adds `averageGrade`, `FilterTransform` keeps `grade > 3`,
  `FormatTransform` produces CSV and `CsvWritable` writes the file while
  reporting buffer overflows.
* `node stream-pipeline.js --section timeout --timeout 300` aborts the pipeline
  with an `AbortController` and proves that all streams are destroyed.
* `node stream-pipeline.js --section async` does the same work through
  `for await` for comparison.

## Tests

```
$ npm test
ℹ tests 18
ℹ pass 18
ℹ fail 0
```

`node:test` covers the custom Readable, every Transform, validation, CSV escaping,
the deterministic generator, `StudentSource`, `CsvWritable`, aborting a pipeline,
the progress bar and byte formatting.

## Run

```bash
cd lab-21-streams
node stream-readable.js
node stream-readable.js --fail
node stream-writable.js
node stream-pipe.js
node stream-transform.js
node stream-pipeline.js
node stream-pipeline.js --section timeout --timeout 300
node stream-pipeline.js --section async
npm test
```

`output/` and `.work/` are generated at runtime and ignored by Git.
