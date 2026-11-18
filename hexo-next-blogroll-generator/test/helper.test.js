'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {encodeAttribute} = require('../src/helpers');

test('encodes HTML metacharacters and template braces, including repeated occurrences', () => {
  const input = `&<>"'{} &<>"'{}`;
  const encoded = '&#38;&#60;&#62;&#34;&#39;&#123;&#125;';

  assert.equal(encodeAttribute(input), encoded + ' ' + encoded);
});

test('preserves empty strings, ordinary Unicode text, and whitespace', () => {
  for (const value of [
    '',
    '中文與 English 😀 | 100% $1 $$ `code` \\path',
    ' \tFirst line\r\nSecond line\n ',
  ]) {
    assert.equal(encodeAttribute(value), value, JSON.stringify(value));
  }
});

test('preserves entity-like input as literal text', () => {
  assert.equal(
    encodeAttribute('&#38; &amp; &quot;'),
    '&#38;#38; &#38;amp; &#38;quot;',
  );
});
