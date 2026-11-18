'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const resolveConfig = require('../../src/config/config');

test('resolves enabled configuration with the default language', () => {
  const config = {
    enable: true,
    serverURL: 'https://www.example.com',
    blogrollPage: 'friends',
    turnstileSiteKey: '1x00000000000000000000AA',
  };

  assert.deepEqual(resolveConfig(config), {...config, lang: 'zh-hans'});
});

test('can return default when no config provided', () => {
  const expected = {
    enable: false,
  };

  assert.deepEqual(resolveConfig({}), expected);
  assert.deepEqual(resolveConfig(null), expected);
});

test('error when the config format is invalid', () => {
  assert.throws(() => resolveConfig([]), {
    name: 'TypeError',
    message: 'blogroll config can only be an object',
  });
});
