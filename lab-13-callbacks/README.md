# Lab 13 — Callbacks vs Promises in Node.js: file operations, a hybrid module and a benchmark

**Student:** Evdokimov Vladislav Evgenievich (Евдокимов Владислав Евгеньевич)
**Group:** 478
**Journal number (variant):** 7

Four tasks in `lab-13-callbacks/` compare the callback style, the promise
style, a hybrid module that supports both, and measure how the three
approaches behave on real file I/O. Everything uses the built-in `node:fs`
module — **no third-party dependencies**, so no `npm install` is required.

| Task | Files | What it demonstrates |
|---|---|---|
| 1 | `fileOperations.js`, `test-callbacks.js` | `FileManager` with `callback(err, result)`, six-level nested callbacks, error-first convention |
| 2 | `fileOperationsPromises.js`, `test-promises.js` | `util.promisify`, `async/await`, `Promise.all`, one `try/catch` instead of six |
| 3 | `fileOperationsHybrid.js`, `test-hybrid.js` | one module, two calling styles, `FileOperationError` with `code`/`operation`/`filename`/`cause`, no zalgo |
| 4 | `lib/benchmark.js`, `performance.js` | sync vs callbacks vs promises: 200 files × 1 KB, four operations per file, median of 3 rounds |

## Structure

```
lab-13-callbacks/
├── config.js                    # student data, group 478, .work paths, benchmark defaults
├── lib/
│   ├── args.js                  # "--flag value" / "--flag=value" parser
│   ├── benchmark.js             # sync / callback / promise phases, median, data checks
│   ├── filename.js              # flat-name validation (no separators, no "..")
│   └── format.js                # bytes, durations, thousands, padding
├── test/
│   ├── benchmark.test.js        # 5 checks
│   ├── callbacks.test.js        # 6 checks
│   ├── hybrid.test.js           # 9 checks
│   └── promises.test.js         # 7 checks
├── fileOperations.js            # task 1
├── test-callbacks.js            # task 1 demo
├── fileOperationsPromises.js    # task 2
├── test-promises.js             # task 2 demo
├── fileOperationsHybrid.js      # task 3
├── test-hybrid.js               # task 3 demo
├── performance.js               # task 4
├── package.json
└── README.md
```

All generated files live in `.work/` and are ignored by Git.

## Task 1 — callbacks

```
$ node test-callbacks.js
=== ТЕСТИРОВАНИЕ КОЛБЭКОВ ===
Группа: 478, студент: Евдокимов Владислав Евгеньевич
Рабочая директория: ...\lab-13-callbacks\.work\callbacks

1. Создание файла...
[OK] Файл создан: ...\.work\callbacks\test1.txt

2. Чтение файла...
[OK] Содержимое: "Привет, мир!"

3. Получение статистики...
[OK] Статистика:
     Размер: 21 байт (21 Б)
     Создан: 2026-12-10 15:58:28
     Изменён: 2026-12-10 15:58:28
     Это файл: true
...
[OK] Все операции завершены!
[WARN] Обратите внимание на глубину вложенности колбэков: 6 уровней!
```

`FileManager` implements `createFile`, `readFile`, `getFileStats`, `deleteFile`
and `listFiles`. Every method follows the error-first convention: the callback
receives `(err, result)` and is called exactly once. The demo deliberately nests
all six operations to show the "callback pyramid"; `listFiles` filters out
directories and uses `Promise.all` internally, which hints at task 2.

```
$ node test-callbacks.js --section errors
[FAIL] readFile("missing.txt") -> ENOENT: ENOENT: no such file or directory, open '...'
       содержимое не получено: null
[FAIL] createFile("") -> EINVAL: Имя файла не может быть пустым
[FAIL] createFile("../escape.txt") -> EINVAL: Недопустимое имя файла: "../escape.txt"
[OK] Все ошибки переданы через callback и обработаны
```

File names are validated before `path.join`, so the module cannot escape its
base directory. Errors are passed to the callback asynchronously
(`process.nextTick`) even when validation fails.

## Task 2 — promises

```
$ node test-promises.js
=== ТЕСТИРОВАНИЕ ПРОМИСОВ ===
...
1. Создание файла...
[OK] Файл создан: ...\.work\promises\test1.txt
2. Чтение файла...
[OK] Содержимое: "Привет из промисов!"
3. Получение статистики...
[OK] Статистика:
     Размер: 35 байт (35 Б)
4. Создание нескольких файлов параллельно...
[OK] Создано файлов: 3
5. Список файлов...
[OK] Найдено файлов: 4
6. Чтение нескольких файлов параллельно...
[OK] Содержимое файлов:
     - test1.txt: "Привет из промисов!"
     - test2.txt: "Второй файл"
...
7. Очистка...
[OK] Все операции завершены за 33.45 мс!
[OK] Код стал чище: 0 уровней вложенности и один try/catch
```

`FileManagerPromises` wraps `fs` with `util.promisify` and exposes `async`
methods, plus parallel helpers `createMultipleFiles`, `readMultipleFiles` and
`deleteMultipleFiles`. The whole scenario is covered by a single `try/catch`.

> **Bug fixed:** the original listing named the promisified function `readFile`
> and the class method also `readFile`. The method shadowed the wrapper and
> called itself recursively. Here the promisified bindings are separate
> (`writeFile`, `readFile`, `unlink`, `readdir`, `stat`) and a test reads the
> same file five times to prove there is no recursion.

## Task 3 — hybrid module

```
$ node test-hybrid.js
=== ЗАДАНИЕ 3: ГИБРИДНЫЙ МОДУЛЬ ===
...
--- Стиль 1: ПРОМИСЫ (await) ---
[PROMISE] createFile -> ...\.work\hybrid\promise.txt
[PROMISE] readFile -> "Гибридный модуль: стиль промисов"
[PROMISE] getFileStats -> 60 байт, файл: true
[PROMISE] listFiles -> 1: promise.txt
[PROMISE] deleteFile -> true

--- Стиль 2: КОЛБЭКИ (callback) ---
[CALLBACK] createFile -> ...\.work\hybrid\callback.txt
[CALLBACK] управление вернулось раньше колбэка: true
[CALLBACK] readFile -> "Гибридный модуль: стиль колбэков"
...
[OK] Колбэк вызван асинхронно, эффекта zalgo нет
```

Every method of `FileManagerHybrid` checks whether the last argument is a
function:

* a function → the method starts the operation and returns `undefined`, the
  result arrives in `callback(err, result)`;
* no function → the method returns a `Promise`.

Both paths share one `_execute()` wrapper, so validation, error normalisation
and the actual operation exist once. Callbacks are always delivered in a
microtask after the method returns, which avoids releasing zalgo.

### Error handling

```
$ node test-hybrid.js --section errors
[ERROR] readFile("missing.txt") -> FileOperationError/ENOENT: Файл не найден: missing.txt
        operation=readFile, filename="missing.txt"
[ERROR] createFile("../escape.txt") -> FileOperationError/EINVAL: Недопустимое имя файла: "../escape.txt"
        operation=createFile, filename="../escape.txt"
[ERROR] createFile("") -> FileOperationError/EINVAL: Имя файла не может быть пустым
        operation=createFile, filename=""
[ERROR] readFile("nested") -> FileOperationError/EISDIR: Ожидался файл, а получена директория: nested
        operation=readFile, filename="nested"
[CALLBACK] deleteFile("missing.txt") -> ENOENT: Файл не найден: missing.txt
[OK] Все ошибки содержат code, operation и filename
```

`FileOperationError extends Error` and adds `code` (the original `fs` code or
`EINVAL`), `operation`, `filename`, and `cause` (the original error). The same
object is thrown in promise mode and passed as the first callback argument in
callback mode, so callers can handle both styles uniformly.

## Task 4 — performance

```
$ node performance.js
=== ЗАДАНИЕ 4: СИНХРОННЫЕ ОПЕРАЦИИ, КОЛБЭКИ И ПРОМИСЫ ===
Файлов за раунд: 200
Размер файла: 1.0 КБ
Операций за раунд: 800 (запись + чтение + stat + удаление)
Повторов: 3 (в таблице — медиана)

[раунд 1] sync (fs.*Sync)     483.43 мс
[раунд 1] callbacks           273.03 мс
[раунд 1] promises            220.83 мс
...
=== ИТОГОВАЯ ТАБЛИЦА ===
Подход                 Медиана         Мин        Макс      Оп/с   К sync
-------------------------------------------------------------------------
sync (fs.*Sync)      412.17 мс   411.85 мс   483.43 мс     1 940    1.00x
callbacks            229.31 мс   205.22 мс   273.03 мс     3 488    1.80x
promises             218.21 мс   212.30 мс   220.83 мс     3 666    1.89x

[OK] Объём проверенных данных: 200.0 КБ за раунд
[OK] Проверено операций: 800 за раунд (данные прочитаны полностью)
[OK] Временные файлы удалены
```

Every round performs four real operations per file — `write`, `read`, `stat`,
`unlink` — and verifies that exactly `files × fileSize` bytes were read back.
The sync phase runs sequentially, while the callback and promise phases submit
all files in parallel using the modules from tasks 1 and 2, i.e. each style is
used the way it is normally written. The reported value is the median of three
interleaved rounds, which reduces the influence of the OS file cache and JIT
warm-up.

Flags:

```bash
node performance.js --files 500 --size 2048 --repeat 5
node performance.js --keep        # keep .work/performance for inspection
```

The table is a measurement on this machine, not a universal claim: for cached
small files the synchronous version is often slower in wall-clock time because
it serialises every syscall and blocks the event loop, while the asynchronous
phases overlap I/O. Synchronous code is still simpler to read and is fine for
startup or CLI scripts.

## Tests

```
$ npm test
ℹ tests 27
ℹ pass 27
ℹ fail 0
```

`node:test` covers the callback contract (including asynchronous delivery and
validation), the promise API (parallel helpers, recursion regression), the
hybrid module (both styles, error metadata, batch operations) and the benchmark
(median, byte verification, cleanup, argument validation).

## Run

```bash
cd lab-13-callbacks
node test-callbacks.js
node test-callbacks.js --section errors
node test-promises.js
node test-promises.js --section errors
node test-hybrid.js
node test-hybrid.js --section promise
node test-hybrid.js --section callback
node test-hybrid.js --section errors
node performance.js
npm test
```

`package.json` also exposes `npm run callbacks`, `npm run promises`,
`npm run hybrid` and `npm run performance`.
