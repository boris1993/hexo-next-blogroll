'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const validateConfig = require('../../src/config/validate');

test('can pass when config is valid', () => {
  const expected = {
    enable: true,
    serverURL: 'https://www.example.com',
    blogrollPage: 'friends',
    turnstileSiteKey: '1x00000000000000000000AA'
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
  assert.throws(() => {
    validateConfig({
      enable: true,
      serverURL: 'ftp://www.example.com',
      blogrollPage: 'friends',
    });
  });

  assert.throws(() => {
    validateConfig({
      enable: true,
      serverURL: 'javascript:alert(1)',
      blogrollPage: 'friends',
    });
  });

  assert.throws(() => {
    validateConfig({
      enable: true,
      serverURL: 'https://www.example.com',
      blogrollPage: '/friends',
    });
  });

  assert.throws(() => {
    validateConfig({
      enable: true,
      serverURL: 'https://www.example.com',
      blogrollPage: '/source/friends',
    });
  });

  assert.throws(() => {
    validateConfig({
      enable: true,
      serverURL: 'https://www.example.com',
      blogrollPage: '..',
    });
  });

  assert.throws(() => {
    validateConfig({
      enable: true,
      serverURL: 'https://www.example.com',
      blogrollPage: '../friends',
    });
  });


  assert.throws(() => {
    validateConfig({
      enable: true,
      serverURL: 'https://www.example.com',
      blogrollPage: '.',
    });
  });

  assert.throws(() => {
    validateConfig({
      enable: true,
      serverURL: 'https://www.example.com',
      blogrollPage: './friends',
    });
  });

  assert.throws(() => {
    validateConfig({
      enable: true,
      serverURL: 'https://www.example.com',
      blogrollPage: 'sources/friends',
    });
  });
});
