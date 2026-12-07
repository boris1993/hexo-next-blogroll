'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { passkeyName } from '../../core/admin/passkey-name.js';

const zero = '00000000-0000-0000-0000-000000000000';
const firefox = new Headers({ 'user-agent': 'Mozilla/5.0 Firefox/132.0' });

test('recognized authenticators take precedence over the enrolling browser', () => {
  assert.equal(passkeyName('2fc0579f-8113-47ea-b116-bb5a8db9202a', firefox, 'zh-hans'), 'YubiKey 5 Series with NFC');
  assert.equal(passkeyName('0ea242b4-43c4-4a1b-8b17-dd6d0b6baec6', firefox, 'zh-hant'), 'Keeper 密碼管理員');
  assert.equal(passkeyName('bada5566-a7aa-401f-bd96-45619a55120d', firefox), '1Password');
});

test('unknown authenticators fall back to localized browser or generic labels', () => {
  const unrecognized = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const labels = [
    ['en', 'Added via Firefox', 'Passkey'],
    ['zh-hans', '通过 Firefox 添加', '通行密钥'],
    ['zh-hant', '透過 Firefox 新增', '通行密鑰'],
  ];
  for (const [locale, named, generic] of labels) {
    assert.equal(passkeyName(unrecognized, firefox, locale), named);
    assert.equal(passkeyName(zero, new Headers({ 'sec-ch-ua': '"New Browser";v="1"', 'user-agent': 'unknown' }), locale), generic);
  }
  assert.equal(passkeyName(zero, new Headers()), 'Passkey');
  assert.throws(() => passkeyName(zero, firefox, 'constructor'), { code: 'INVALID_FORMAT', field: 'locale' });
});

test('browser hints prefer specific known brands and fall back to the browser signature', () => {
  const edge = '"Not_A Brand";v="1", "Chromium";v="128", "Microsoft Edge";v="128"';
  const cases = [
    [edge, 'Firefox/132.0', 'Edge'],
    ['"Custom Name";v="1"', 'Mozilla/5.0 Chrome/123.0 Safari/537.36 Edg/123.0', 'Edge'],
    ['', 'Mozilla/5.0 Version/18.0 Mobile/15E148 Safari/604.1', 'Safari'],
    ['', 'Mozilla/5.0 FxiOS/120.0 Mobile/15E148 Safari/605.1', 'Firefox'],
    ['"Chromium";v="128"', 'Mozilla/5.0 HeadlessChrome/128.0', 'Chromium'],
    ['"Chromium";v="128", "Google Chrome";v="128"', '', 'Chrome'],
    ['"Chromium";v="128"', 'Chrome/128.0 OPR/99.0', 'Opera'],
    ['"Brave";v="128"', '', 'Brave'],
  ];
  for (const [hints, agent, name] of cases) {
    assert.equal(passkeyName(zero, new Headers({ 'sec-ch-ua': hints, 'user-agent': agent })), 'Added via ' + name);
  }
});
