'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseArgs } = require('../lib/args');

test('collects positional arguments', () => {
  assert.deepEqual(parseArgs(['one', 'two'])._, ['one', 'two']);
});

test('parses --flag value', () => {
  const args = parseArgs(['--count', '25', '--reset']);
  assert.equal(args.count, '25');
  assert.equal(args.reset, true);
});

test('parses --flag=value', () => {
  const args = parseArgs(['--count=42', '--seed=7']);
  assert.equal(args.count, '42');
  assert.equal(args.seed, '7');
});

test('a flag followed by another flag has a boolean value', () => {
  const args = parseArgs(['--reset', '--count', '5']);
  assert.equal(args.reset, true);
  assert.equal(args.count, '5');
});
