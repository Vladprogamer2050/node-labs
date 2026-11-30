'use strict';

const { timestamp } = require('./format');

/**
 * Registers SIGINT and an optional duration timer that stop every server
 * gracefully: open connections are closed, then the process exits with code 0.
 * @param {import('node:http').Server[]} servers
 * @param {{ duration?: number, onStop?: () => void }} [options]
 * @returns {(reason: string) => void}
 */
function manage(servers, options = {}) {
  let stopping = false;

  const stop = (reason) => {
    if (stopping) return;
    stopping = true;
    console.log(`[${timestamp()}] ${reason}`);

    let remaining = servers.length;
    if (remaining === 0) {
      if (options.onStop) options.onStop();
      process.exit(0);
    }

    for (const server of servers) {
      server.close(() => {
        remaining -= 1;
        if (remaining === 0) {
          if (options.onStop) options.onStop();
          process.exit(0);
        }
      });
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    }

    // Safety net: never hang forever on a stuck socket.
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGINT', () => stop('Получен SIGINT — корректное завершение работы сервера.'));
  process.on('SIGTERM', () => stop('Получен SIGTERM — корректное завершение работы сервера.'));

  if (options.duration && options.duration > 0) {
    setTimeout(
      () => stop(`Время работы истекло (${options.duration} с) — корректное завершение.`),
      options.duration * 1000,
    ).unref();
  }

  return stop;
}

/**
 * Prints a startup line and exits with a clear message when the port is taken.
 * @param {import('node:http').Server} server
 * @param {{ port: number, label: string, extra?: string }} options
 */
function listen(server, { port, label, extra }) {
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`[!] Порт ${port} уже занят: остановите другой сервер и повторите запуск.`);
    } else {
      console.error(`[!] Ошибка сервера: ${error.message}`);
    }
    process.exit(1);
  });

  server.listen(port, () => {
    console.log(`[${timestamp()}] ${label} запущен на порту ${port}`);
    if (extra) console.log(`[${timestamp()}] ${extra}`);
  });
}

module.exports = { manage, listen };
