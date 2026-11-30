'use strict';

/**
 * Small demo script for the static page: it requests /api/items and reports
 * the result, showing that static files and the JSON API live on one server.
 */
async function checkApi() {
  const status = document.getElementById('status');
  if (!status) return;

  try {
    const response = await fetch('/api/items', { headers: { accept: 'application/json' } });
    const data = await response.json();
    status.classList.add('ok');
    status.textContent =
      `API отвечает: элементов ${data.total}, группа ${data.group}, ` +
      `кэш: ${response.headers.get('x-cache') || 'n/a'}`;
  } catch (error) {
    status.classList.add('fail');
    status.textContent = `Ошибка запроса к API: ${error.message}`;
  }
}

checkApi();
