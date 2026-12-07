'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { freshDatabase } from '../../test-support/database.js';
import { startServer } from '../../index.js';

const site = {
  siteName: '春'.repeat(20) + ' ', siteDescription: '  ' + '🌍'.repeat(100) + '  ',
  siteUrl: ' HTTPS://Example.COM/zh ', faviconUrl: 'HTTPS://example.COM/icon.ico',
  turnstileToken: 'widget-token',
};

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} verifies submissions and serves current approved sites to authenticated builds`, {
    skip: !source && `set TEST_${type}_URL`,
  }, async t => {
    const { env } = await freshDatabase(t, source);
    Object.assign(env, { BLOGROLL_SITES_LIMIT_PER_MINUTE: '5', TURNSTILE_SECRET_KEY: 'server-key' });
    const verified = () => Response.json({ success: true, action: 'blogroll_submit' });
    let verifier = verified;
    let calls = 0;
    const service = await startServer(env, {
      async fetch(url, options) {
        calls++;
        assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
        assert.equal(options.method, 'POST');
        assert.deepEqual(Object.fromEntries(options.body), { secret: 'server-key', response: 'widget-token' });
        return verifier();
      },
    });
    const db = service.database;
    const base = `http://127.0.0.1:${service.server.address().port}/api/v1/`;
    const post = (fields, headers = { 'content-type': 'application/json' }) => fetch(base + 'submit', {
      method: 'POST', headers, body: typeof fields === 'string' ? fields : JSON.stringify(fields),
    });
    const [{ build_secret: secret }] = await service.database.query('SELECT build_secret FROM installation_secrets');
    const list = (token = secret) => fetch(base + 'sites', {
      headers: token ? { authorization: 'Bearer ' + token } : {},
    });
    async function expectError(response, status, code, field, params) {
      assert.equal(response.status, status);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const value = await response.json();
      assert.equal(value.error.code, code);
      assert.equal(value.error.field, field);
      assert.ok(value.error.message);
      assert.deepEqual(value.error.params, params);
    }
    try {
      const preflight = await fetch(base + 'submit', { method: 'OPTIONS' });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
      assert.equal(preflight.headers.get('access-control-allow-methods'), 'POST');
      assert.equal(preflight.headers.get('access-control-allow-headers'), 'Content-Type');
      await expectError(await post('{'), 400, 'INVALID_JSON');
      await expectError(await post([]), 400, 'INVALID_TYPE', 'body');
      await expectError(await post(site, { 'content-type': 'text/plain' }), 415, 'UNSUPPORTED_MEDIA_TYPE');
      const large = await fetch(base + 'submit', {
        method: 'POST', headers: { 'content-type': 'application/json' }, duplex: 'half',
        body: (async function* () { yield 'a'.repeat(20_000); yield 'a'.repeat(20_000); })(),
      });
      assert.equal(large.headers.get('access-control-allow-origin'), '*');
      await expectError(large, 413, 'PAYLOAD_TOO_LARGE', undefined, { max: 32768 });
      await expectError(await post(' '.repeat(32_769)), 413, 'PAYLOAD_TOO_LARGE', undefined, { max: 32768 });
      for (const [field, value, code, params] of [
        ['siteName', 'a\0b', 'INVALID_UNICODE'], ['siteDescription', '\udc00', 'INVALID_UNICODE'],
        ['turnstileToken', 'a'.repeat(2049), 'TOO_LONG', { max: 2048 }], ['siteName', null, 'REQUIRED'],
        ['siteName', 2, 'INVALID_TYPE'], ['siteName', '🌍'.repeat(21), 'TOO_LONG', { max: 20 }],
        ['siteDescription', '🌍'.repeat(101), 'TOO_LONG', { max: 100 }],
        ['siteUrl', 'https://me:p@example.com', 'INVALID_HTTPS_URL'], ['faviconUrl', 'http://example.com', 'INVALID_HTTPS_URL'],
        ['siteUrl', 'https:example.com', 'INVALID_HTTPS_URL'], ['siteUrl', 'https://', 'INVALID_HTTPS_URL'],
        ['faviconUrl', 'https://example.com/' + '你'.repeat(226), 'TOO_MANY_BYTES', { max: 2048 }], ['turnstileToken', ' ', 'REQUIRED'],
        ['siteName', 'name\r', 'LINE_BREAK'], ['siteDescription', '\nhello', 'LINE_BREAK'],
        ['siteUrl', '\u2028https://example.com', 'LINE_BREAK'], ['faviconUrl', 'https://example.com/\u2029', 'LINE_BREAK'],
      ]) {
        const response = await post({ ...site, [field]: value });
        assert.equal(response.headers.get('access-control-allow-origin'), '*');
        await expectError(response, 400, code, field, params);
      }
      assert.equal(calls, 0);
      for (const [verify, status, code] of [
        [() => Response.json({ success: false, 'error-codes': ['invalid-input-response'] }), 400, 'INVALID_TURNSTILE'],
        [() => Response.json({ success: true, action: 'another' }), 400, 'INVALID_TURNSTILE'],
        [() => Response.json({ success: false, 'error-codes': ['invalid-input-secret'] }), 503, 'TURNSTILE_UNAVAILABLE'],
        [() => Response.json({}), 503, 'TURNSTILE_UNAVAILABLE'],
        [() => new Response('bad'), 503, 'TURNSTILE_UNAVAILABLE'],
        [() => new Response(null, { status: 500 }), 503, 'TURNSTILE_UNAVAILABLE'],
        [() => { throw new Error('Network error'); }, 503, 'TURNSTILE_UNAVAILABLE'],
      ]) {
        verifier = verify;
        await expectError(await post(site), status, code);
      }
      verifier = verified;
      delete env.TURNSTILE_SECRET_KEY;
      await expectError(await post(site), 503, 'TURNSTILE_UNAVAILABLE');
      env.TURNSTILE_SECRET_KEY = 'server-key';
      assert.deepEqual(await db.query('SELECT id FROM sites'), []);
      const created = await post(site);
      assert.equal(created.status, 201);
      assert.deepEqual(await created.json(), { status: 'pending' });
      const [stored] = await db.query('SELECT * FROM sites');
      assert.equal(stored.site_url.toString(), 'https://example.com/zh');
      assert.equal(stored.favicon_url.toString(), 'https://example.com/icon.ico');
      assert.equal(stored.site_name, '春'.repeat(20));
      assert.equal(stored.site_description, '🌍'.repeat(100));
      assert.equal(Number(stored.is_approved), 0);
      assert.equal(stored.deleted_at, null);
      if (type === 'MYSQL') await db.query("SET SESSION lc_messages = 'de_DE'");
      await expectError(await post({ ...site, siteUrl: 'https://example.com/zh' }), 409, 'SITE_URL_EXISTS');
      assert.deepEqual(await (await list()).json(), []);
      await db.query('UPDATE sites SET deleted_at = CURRENT_TIMESTAMP, is_approved = TRUE');
      await expectError(await post(site), 409, 'SITE_URL_EXISTS');
      for (const [name, path] of [['B', 'B'], ['C', 'C'], ['Pending', 'P']]) {
        assert.equal((await post({ ...site, siteName: name, siteUrl: 'https://example.com/' + path })).status, 201);
      }
      await db.withConnection(async ({ query }) => {
        await query('BEGIN');
        await query("UPDATE sites SET is_approved = TRUE WHERE site_name IN ('B', 'C')");
        await query('UPDATE settings SET sites_revision = sites_revision + 1');
        await query('COMMIT');
      });
      const expected = ['B', 'C'].map(name => ({
        siteName: name, siteDescription: '🌍'.repeat(100), siteUrl: 'https://example.com/' + name, faviconUrl: 'https://example.com/icon.ico',
      }));
      assert.deepEqual(await (await list()).json(), expected);
      for (const token of ['', 'wrong-token']) {
        const response = await list(token);
        assert.equal(response.headers.get('www-authenticate'), 'Bearer');
        assert.equal(response.headers.get('access-control-allow-origin'), null);
        await expectError(response, 401, 'UNAUTHENTICATED');
      }
      for (let count = 0; count < 3; count++) assert.deepEqual(await (await list()).json(), expected);
      await expectError(await list(), 429, 'RATE_LIMITED');
      await expectError(await list('wrong-token'), 401, 'UNAUTHENTICATED');
    } finally {
      await service.close();
    }
  });
}
