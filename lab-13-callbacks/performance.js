'use strict';

const fsp = require('node:fs/promises');

const config = require('./config');
const { runBenchmark } = require('./lib/benchmark');
const { parseArgs, intOption } = require('./lib/args');
const {
  formatBytes,
  formatDuration,
  formatNumber,
  padEnd,
  padStart,
} = require('./lib/format');

const args = parseArgs(process.argv.slice(2));

const files = intOption(args.files, config.performance.files, { min: 1, max: 5000 });
const fileSize = intOption(args.size, config.performance.fileSize, { min: 1, max: 1024 * 1024 });
const repeat = intOption(args.repeat, config.performance.repeat, { min: 1, max: 20 });

const LABELS = {
  sync: 'sync (fs.*Sync)',
  callbacks: 'callbacks',
  promises: 'promises',
};

async function main() {
  console.log('=== ЗАДАНИЕ 4: СИНХРОННЫЕ ОПЕРАЦИИ, КОЛБЭКИ И ПРОМИСЫ ===');
  console.log(`Группа: ${config.group}, студент: ${config.student.fullName}`);
  console.log(`Файлов за раунд: ${formatNumber(files)}`);
  console.log(`Размер файла: ${formatBytes(fileSize)}`);
  console.log(`Операций за раунд: ${formatNumber(files * 4)} (запись + чтение + stat + удаление)`);
  console.log(`Повторов: ${repeat} (в таблице — медиана)`);
  console.log(`Каталог: ${config.performanceDir}\n`);

  const { config: runConfig, summaries } = await runBenchmark({
    baseDir: config.performanceDir,
    files,
    fileSize,
    repeat,
    onRound: ({ round, style, ms }) => {
      console.log(`[раунд ${round}] ${padEnd(LABELS[style], 18)} ${padStart(formatDuration(ms), 10)}`);
    },
  });

  console.log('\n=== ИТОГОВАЯ ТАБЛИЦА ===');
  console.log(
    `${padEnd('Подход', 18)}${padStart('Медиана', 12)}${padStart('Мин', 12)}` +
      `${padStart('Макс', 12)}${padStart('Оп/с', 10)}${padStart('К sync', 9)}`,
  );
  console.log('-'.repeat(73));

  const baseline = summaries.find((item) => item.style === 'sync');
  const baselineMs = baseline ? baseline.medianMs : summaries[0].medianMs;

  for (const summary of summaries) {
    const ratio = baselineMs / summary.medianMs;
    console.log(
      `${padEnd(LABELS[summary.style], 18)}` +
        `${padStart(formatDuration(summary.medianMs), 12)}` +
        `${padStart(formatDuration(summary.minMs), 12)}` +
        `${padStart(formatDuration(summary.maxMs), 12)}` +
        `${padStart(formatNumber(summary.opsPerSecond), 10)}` +
        `${padStart(`${ratio.toFixed(2)}x`, 9)}`,
    );
  }

  console.log(
    `\n[OK] Объём проверенных данных: ${formatBytes(runConfig.expectedBytes)} за раунд`,
  );
  console.log(
    `[OK] Проверено операций: ${formatNumber(runConfig.ops)} за раунд (данные прочитаны полностью)`,
  );

  if (args.keep) {
    console.log(`[OK] Файлы оставлены для проверки: ${config.performanceDir}`);
  } else {
    await fsp.rm(config.performanceDir, { recursive: true, force: true });
    console.log('[OK] Временные файлы удалены');
  }

  console.log('[WARN] Синхронный подход блокирует event loop: его скорость не бесплатна');
  console.log('[HINT] Колбэки и промисы выполняют операции параллельно, не блокируя процесс');
}

main().catch((error) => {
  console.error(`[FAIL] ${error.stack || error.message}`);
  process.exitCode = 1;
});
