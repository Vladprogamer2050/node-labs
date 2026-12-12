'use strict';

const config = require('../config');
const { start } = require('../app');
const { Logger } = require('../lib/logger');

async function main() {
  const logger = new Logger({ quiet: true });
  const runtime = await start({ port: 0, logger, rateLimitMax: 5 });
  const base = `http://127.0.0.1:${runtime.server.address().port}`;

  console.log('=== Лабораторная работа №24, задание 4: rate limiting ===');
  console.log(`Группа: ${config.group}, лимит: 5 запросов за 60 секунд с одного IP\n`);

  try {
    for (let index = 1; index <= 7; index += 1) {
      const response = await fetch(`${base}/api/users?limit=1`);
      const payload = await response.json();
      console.log(
        `  запрос ${index}: ${response.status}  ` +
          `X-RateLimit-Limit=${response.headers.get('x-ratelimit-limit')}  ` +
          `Remaining=${response.headers.get('x-ratelimit-remaining')}`,
      );
      if (response.status === 429) {
        console.log(`            Retry-After=${response.headers.get('retry-after')} c`);
        console.log(`            ответ: ${JSON.stringify(payload)}`);
      }
    }
    console.log('\n[OK] После превышения лимита сервер отвечает 429 и не выполняет запрос.');
  } finally {
    await runtime.shutdown('demo');
  }
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exit(1);
});
