'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const validateConfig = require('../../src/config/validate');

const VALID_CONFIG = {
  enable: true,
  serverURL: 'https://www.example.com',
  blogrollPage: 'friends',
  turnstileSiteKey: '1x00000000000000000000AA',
  lang: 'zh-hans',
};

test('accepts a complete enabled configuration', () => {
  assert.deepEqual(validateConfig(VALID_CONFIG), VALID_CONFIG);
});

for (const origin of ['https://www.example.com:8443', 'http://localhost:4000', 'http://127.0.0.1:4000', 'http://[::1]:4000']) {
  test('normalizes the server origin ' + origin, () => {
    assert.equal(validateConfig({...VALID_CONFIG, serverURL: origin + '/'}).serverURL, origin);
  });
}

for (const [field, message] of [
  ['serverURL', 'serverURL must be provided when blogroll plugin is enabled'],
  ['blogrollPage', 'blogrollPage must be a string'],
  ['turnstileSiteKey', 'turnstileSiteKey must be provided when blogroll plugin is enabled'],
  ['lang', 'accepted languages are zh-hans, zh-hant, en'],
]) {
  test('rejects enabled configuration without ' + field, () => {
    const config = {...VALID_CONFIG};
    delete config[field];

    assert.throws(() => validateConfig(config), {name: 'TypeError', message});
  });
}

const protocolError = 'serverURL can only be http or https';
const folderError = 'blogrollPage can only be a folder name, not a path';
const dotError =
  'blogrollPage cannot be empty or current directory (.) or parent directory (..)';

for (const [field, value, message] of [
  ['serverURL', 'ftp://www.example.com', protocolError],
  ['serverURL', 'javascript:alert(1)', protocolError],
  ['serverURL', 'https://user:password@www.example.com', 'serverURL cannot contain username or password'],
  ['serverURL', 'http://127.example.com', 'serverURL must use HTTPS unless it points to a local development server'],
  ['serverURL', 'https://www.example.com/api', 'serverURL cannot contain a path, query or fragment'],
  ['serverURL', 'https://www.example.com/?', 'serverURL cannot contain a path, query or fragment'],
  ['serverURL', 'https://www.example.com/#', 'serverURL cannot contain a path, query or fragment'],
  ['blogrollPage', '/friends', folderError],
  ['blogrollPage', '/source/friends', folderError],
  ['blogrollPage', '../friends', folderError],
  ['blogrollPage', './friends', folderError],
  ['blogrollPage', 'sources/friends', folderError],
  ['blogrollPage', '.', dotError],
  ['blogrollPage', '..', dotError],
]) {
  test(`rejects ${field}: ${value}`, () => {
    assert.throws(
      () => validateConfig({...VALID_CONFIG, [field]: value}),
      {name: 'TypeError', message},
    );
  });
}
