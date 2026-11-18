'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const resolveConfig = require('../../src/config/config');

test('can resolve config', () => {
  const expected = {
    enable: true,
    serverURL: 'https://www.example.com',
    blogrollPage: 'friends',
    turnstileSiteKey: '1x00000000000000000000AA',
    lang: 'zh-hans',
  };
  const actual = resolveConfig(expected);

  assert.deepEqual(actual, expected);
});

test('can return default when no config provided', () => {
  const expected = {
    enable: false,
  };

  assert.deepEqual(resolveConfig({}), expected);
  assert.deepEqual(resolveConfig(null), expected);
});

test('error when the config format is invalid', () => {
  assert.throws(() => {
    resolveConfig([]);
  });
});
