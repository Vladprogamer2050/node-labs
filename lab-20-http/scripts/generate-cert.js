#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CANDIDATES = [
  'openssl',
  'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
  'C:\\Program Files (x86)\\Git\\usr\\bin\\openssl.exe',
  'C:\\Program Files\\OpenSSL-Win64\\bin\\openssl.exe',
];

/**
 * Finds a working openssl binary. Node.js has no built-in X.509 signing API,
 * so the self-signed certificate is created by the system openssl tool.
 * @returns {string|null}
 */
function findOpenSsl() {
  for (const candidate of CANDIDATES) {
    const probe = spawnSync(candidate, ['version'], { encoding: 'utf8' });
    if (probe.status === 0) return candidate;
  }
  return null;
}

/**
 * Creates certs/cert.pem and certs/key.pem when they are missing.
 * @param {{ dir?: string }} [options]
 * @returns {{ cert: string, key: string, created: boolean, openssl: string }}
 */
function ensureCertificate(options = {}) {
  const dir = options.dir || path.join(__dirname, '..', 'certs');
  const cert = path.join(dir, 'cert.pem');
  const key = path.join(dir, 'key.pem');

  if (fs.existsSync(cert) && fs.existsSync(key)) {
    return { cert, key, created: false, openssl: 'cached' };
  }

  const openssl = findOpenSsl();
  if (!openssl) {
    const error = new Error('openssl не найден: HTTPS-сервер не сможет запуститься');
    error.code = 'NO_OPENSSL';
    throw error;
  }

  fs.mkdirSync(dir, { recursive: true });

  const result = spawnSync(
    openssl,
    [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', key,
      '-out', cert,
      '-days', '365',
      '-subj', '/CN=localhost',
      '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
    ],
    { encoding: 'utf8' },
  );

  if (result.status !== 0 || !fs.existsSync(cert) || !fs.existsSync(key)) {
    throw new Error(`Не удалось создать сертификат: ${(result.stderr || '').trim()}`);
  }

  return { cert, key, created: true, openssl };
}

if (require.main === module) {
  try {
    const result = ensureCertificate();
    console.log(`Сертификат: ${result.cert}`);
    console.log(`Ключ:       ${result.key}`);
    console.log(result.created ? 'Сертификат создан (openssl).' : 'Сертификат уже существует.');
  } catch (error) {
    console.error(`[!] ${error.message}`);
    process.exit(1);
  }
}

module.exports = { ensureCertificate, findOpenSsl };
