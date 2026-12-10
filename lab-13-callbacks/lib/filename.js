'use strict';

/**
 * Checks a file name before it is joined with the base directory.
 * Only flat names are allowed: no separators, no "." / "..", no NUL bytes.
 * @param {unknown} filename
 * @returns {Error|null}
 */
function validateFilename(filename) {
  if (typeof filename !== 'string' || filename.trim() === '') {
    const error = new Error('Имя файла не может быть пустым');
    error.code = 'EINVAL';
    return error;
  }

  if (filename === '.' || filename === '..' || /[\\/]/.test(filename) || filename.includes('\0')) {
    const error = new Error(`Недопустимое имя файла: "${filename}"`);
    error.code = 'EINVAL';
    return error;
  }

  return null;
}

module.exports = { validateFilename };
