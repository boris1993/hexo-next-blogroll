'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { passkeyOptions } from '../../core/admin/passkeys.js';
import { bindApplication } from '../../core/application.js';
import { nodeRequestURL } from '../../index.js';

test('WebAuthn requires a hostname and admin mutations require the actual secure origin', async () => {
  for (const origin of ['http://127.0.0.1:3000', 'https://192.0.2.1', 'http://[::1]:3000']) {
    await assert.rejects(passkeyOptions({ origin }, true), { status: 503, code: 'PASSKEY_UNAVAILABLE' });
  }
  for (const [origin, header] of [
    ['http://owner.example', 'http://owner.example'], ['http://localhost', 'http://localhost'],
    ['https://owner.example', 'https://spoof.example'], ['https://owner.example', 'null'],
  ]) {
    const request = new Request(origin + '/api/v1/login', { method: 'POST', headers: {
      origin: header, 'x-forwarded-host': 'spoof.example', 'x-forwarded-proto': 'https',
    } });
    const app = bindApplication({}, { NODE_ENV: 'production' });
    assert.equal((await app.fetch(request)).status, 403);
    if (origin.startsWith('http:')) {
      for (const path of ['/', '/admin', '/api/v1/sites']) assert.equal((await app.fetch(new Request(origin + path))).status, 403);
    }
  }
});

test('Node takes forwarded protocol only from its configured immediate peer', () => {
  const parse = nodeRequestURL({ TRUSTED_PROXY_IPS: '192.0.2.2, ::1' });
  function request(peer, changes = {}) {
    return { headers: { host: 'site.example:444', 'x-forwarded-host': 'spoof.example', 'x-forwarded-proto': 'https' },
      headersDistinct: { host: ['site.example:444'] }, socket: { remoteAddress: peer }, url: '/admin', ...changes };
  }
  for (const peer of ['192.0.2.2', '::ffff:192.0.2.2', '::1']) {
    assert.equal(parse(request(peer)).href, 'https://site.example:444/admin');
  }
  assert.throws(() => parse(request('192.0.2.3')), { status: 403 });
  assert.throws(() => parse(request('192.0.2.3', { headers: { host: 'localhost', 'x-forwarded-proto': 'https' } })), { status: 403 });
  assert.equal(parse(request('::ffff:127.0.0.1', { headers: { host: 'localhost' } })).href, 'http://localhost/admin');
  assert.equal(parse(request('192.0.2.3', { socket: { remoteAddress: '192.0.2.3', encrypted: true } })).protocol, 'https:');
  for (const host of ['owner.example@spoof.example', 'owner.example#fake', 'owner.example:99999', 'example.com,other']) {
    assert.equal(parse(request('192.0.2.2', { headers: { host } })), null);
  }
  assert.equal(parse(request('192.0.2.2', { headersDistinct: { host: ['one', 'two'] } })), null);
  assert.equal(parse(request('192.0.2.2', { headers: { host: 'site.example', 'x-forwarded-proto': 'https,http' } })), null);
  assert.throws(() => nodeRequestURL({ TRUSTED_PROXY_IPS: '*' }), /TRUSTED_PROXY_IPS/);
});
