'use strict';

/**
 * Escapes HTML special characters.
 * @param {*} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const STYLES = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 40px 20px; min-height: 100vh;
    font-family: "Segoe UI", system-ui, sans-serif;
    background: #eef2f7; color: #1d2733;
  }
  main {
    max-width: 720px; margin: 0 auto; background: #fff; border-radius: 14px;
    padding: 32px 36px; box-shadow: 0 10px 30px rgba(20, 40, 70, .12);
    border-top: 5px solid #2f6fed;
  }
  h1 { margin: 0 0 6px; font-size: 26px; }
  .subtitle { margin: 0 0 24px; color: #5b6b7f; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 10px 24px; margin: 0; }
  dt { color: #5b6b7f; }
  dd { margin: 0; font-weight: 600; word-break: break-word; }
  .badge {
    display: inline-block; padding: 2px 10px; border-radius: 999px;
    background: #e7efff; color: #2f6fed; font-size: 13px; font-weight: 600;
  }
  footer { margin-top: 26px; padding-top: 16px; border-top: 1px solid #e3e9f1; color: #8494a8; font-size: 13px; }
  a { color: #2f6fed; }
  code { background: #f1f5fa; padding: 2px 6px; border-radius: 5px; }
  ul.links { margin: 0; padding-left: 20px; line-height: 1.9; }
  .error { border-top-color: #d9534f; }
  .error h1 { color: #b23b37; }
`;

/**
 * Renders a consistent HTML page.
 * @param {{ title: string, heading: string, subtitle?: string, rows?: Array<[string, *]>, list?: Array<[string, string]>, footer?: string, error?: boolean, html?: string }} page
 * @returns {string}
 */
function layout(page) {
  const rows = (page.rows || [])
    .map(([label, value]) => `      <dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`)
    .join('\n');

  const list = page.list
    ? `      <ul class="links">${page.list
        .map(([href, text]) => `<li><a href="${escapeHtml(href)}">${escapeHtml(text)}</a></li>`)
        .join('')}</ul>`
    : '';

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(page.title)}</title>
  <style>${STYLES}</style>
</head>
<body>
  <main${page.error ? ' class="error"' : ''}>
    <h1>${escapeHtml(page.heading)}</h1>
    ${page.subtitle ? `<p class="subtitle">${escapeHtml(page.subtitle)}</p>` : ''}
    ${page.html || ''}
    ${rows ? `<dl>\n${rows}\n    </dl>` : ''}
    ${list}
    ${page.footer ? `<footer>${escapeHtml(page.footer)}</footer>` : ''}
  </main>
</body>
</html>
`;
}

module.exports = { layout, escapeHtml };
