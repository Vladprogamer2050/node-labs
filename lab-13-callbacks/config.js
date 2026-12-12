'use strict';

const path = require('node:path');

module.exports = {
  lab: 13,
  group: '478',
  variant: 7,
  student: {
    fullName: 'Евдокимов Владислав Евгеньевич',
    shortName: 'Владислав',
    group: '478',
    variant: 7,
  },
  workDir: path.join(__dirname, '.work'),
  callbacksDir: path.join(__dirname, '.work', 'callbacks'),
  promisesDir: path.join(__dirname, '.work', 'promises'),
  hybridDir: path.join(__dirname, '.work', 'hybrid'),
  performanceDir: path.join(__dirname, '.work', 'performance'),
  performance: {
    /** Number of files written and read by every benchmark round. */
    files: 200,
    /** Size of one generated file in bytes. */
    fileSize: 1024,
    /** Rounds per approach; the median is reported. */
    repeat: 3,
  },
};
