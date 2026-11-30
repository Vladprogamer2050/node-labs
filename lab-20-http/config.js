'use strict';

const path = require('node:path');

module.exports = {
  lab: 20,
  group: '478',
  variant: 7,
  student: {
    fullName: 'Евдокимов Владислав Евгеньевич',
    shortName: 'Владислав',
    group: '478',
    variant: 7,
  },
  httpPort: 3000,
  httpsPort: 3443,
  /** Maximum accepted request body, bytes (task 3). */
  bodyLimit: 1024 * 1024,
  /** In-memory GET cache lifetime, ms (task 5). */
  cacheTtl: 60 * 1000,
  publicDir: path.join(__dirname, 'public'),
  workDir: path.join(__dirname, '.work'),
  accessLog: path.join(__dirname, 'access.log'),
};
