'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const validateConfig = require('../../src/config/validate');

test('can pass when config is valid', () => {
  const expected = {
    enable: true,
    serverURL: 'https://www.example.com',
    blogrollPage: 'friends',
    turnstileSiteKey: '1x00000000000000000000AA',
    lang: 'zh-hans',
  };
  const actual = validateConfig(expected);

  assert.deepEqual(actual, expected);
});

test('error when enabled but missing required params', () => {
  assert.throws(() => {
    validateConfig({
      enable: true,
    });
  });
});

test('error when blogroll page is invalid', () => {
  const VALID_CONFIG = {
    enable: true,
    serverURL: 'https://www.example.com',
    blogrollPage: 'friends',
    turnstileSiteKey: '1x00000000000000000000AA',
    lang: 'zh-hans',
  };

  const protocolError = 'serverURL can only be http or https';
  const folderError = 'blogrollPage can only be a folder name, not a path';
  const dotError =
    'blogrollPage cannot be empty or current directory (.) or parent directory (..)';

  const invalidCases = [
    ['serverURL', 'ftp://www.example.com', protocolError],
    ['serverURL', 'javascript:alert(1)', protocolError],

    ['blogrollPage', '/friends', folderError],
    ['blogrollPage', '/source/friends', folderError],
    ['blogrollPage', '../friends', folderError],
    ['blogrollPage', './friends', folderError],
    ['blogrollPage', 'sources/friends', folderError],

    ['blogrollPage', '.', dotError],
    ['blogrollPage', '..', dotError],
  ];

  for (const [field, value, message] of invalidCases) {
    test(`rejects ${field}: ${value}`, () => {
      assert.throws(
        () => validateConfig({
          ...VALID_CONFIG,
          [field]: value,
        }),
        {
          name: 'TypeError',
          message,
        },
      );
    });
  }
});
