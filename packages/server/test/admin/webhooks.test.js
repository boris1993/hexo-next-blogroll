'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { startServer } from '../../index.js';
import { freshDatabase } from '../../test-support/database.js';
import { digest } from '../../core/admin/security.js';
import { dispatch } from '../../core/admin/webhooks.js';

test('webhook delivery uses a 10-second timeout and reports an aborted request', async t => {
  const signal = AbortSignal.abort(new DOMException('Timed out', 'TimeoutError'));
  const timeout = t.mock.method(AbortSignal, 'timeout', () => signal);
  const fetch = t.mock.fn(async (_url, { signal }) => signal.throwIfAborted());
  const target = { id: 1, name: 'Build', url: 'https://hooks.example/build' };
  const response = await dispatch([target], fetch);

  assert.deepEqual(timeout.mock.calls.map(call => call.arguments), [[10_000]]);
  assert.equal(fetch.mock.calls[0].arguments[1].signal, signal);
  assert.deepEqual(await response.json(), {
    results: [{ id: 1, name: 'Build', ok: false, httpStatus: null, code: 'TIMEOUT' }],
  });
});

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} configures private webhook URLs and dispatches a fresh snapshot outside the admin transaction`, { skip: !source }, async t => {
    const { env } = await freshDatabase(t, source);
    const calls = [];
    let deliver;
    const service = await startServer(env, { fetch: async (url, init) => {
      calls.push({ url, init });
      return deliver(url, init);
    } });
    const db = service.database;
    const base = 'http://127.0.0.1:' + service.server.address().port + '/api/admin/v1';
    const token = randomBytes(32).toString('base64url');
    const headers = { origin: new URL(base).origin, 'content-type': 'application/json', cookie: 'blogroll_session=' + token };
    const request = (method, path, body, custom = headers) => fetch(base + path, {
      method, headers: custom, body: body === undefined ? undefined : JSON.stringify(body),
    });
    async function json(promise, status = 200) {
      const response = await promise;
      const data = await response.json();
      assert.equal(response.status, status, JSON.stringify(data));
      assert.doesNotMatch(JSON.stringify(data), /token=|private-path/);
      return data;
    }
    async function error(promise, status, code) {
      const { error } = await json(promise, status);
      assert.equal(error.code, code);
    }
    const deploy = () => request('POST', '/webhooks/deploy', {});
    const enable = on => request('PATCH', '/webhooks/status', { webhooksEnabled: on });
    const create = (name, url) => request('POST', '/webhooks', { name, url });
    const pending = Promise.withResolvers();
    try {
      await db.query("INSERT INTO admins (id, username, password_hash, webauthn_user_handle) VALUES (1,'owner','unused',?)", [randomBytes(32)]);
      await db.query('INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (1,?,?)', [digest(token), new Date(Date.now() + 60000)]);
      await error(request('POST', '/webhooks/deploy', {}, { ...headers, cookie: '' }), 401, 'UNAUTHENTICATED');
      await error(request('POST', '/webhooks/deploy', {}, { ...headers, origin: 'https://other.example' }), 403, 'ORIGIN_DENIED');
      assert.deepEqual(await json(request('GET', '/webhooks/status')), { webhooksEnabled: false });
      await error(deploy(), 409, 'WEBHOOKS_DISABLED');
      await error(enable('yes'), 400, 'INVALID_TYPE');
      assert.deepEqual(await json(enable(true)), { webhooksEnabled: true });
      assert.deepEqual(await json(request('GET', '/webhooks/status')), { webhooksEnabled: true });
      await error(deploy(), 409, 'NO_WEBHOOKS');
      await error(request('POST', '/webhooks/deploy', { id: 1 }), 400, 'INVALID_FORMAT');
      for (const url of ['http://hooks.example', 'https://me:p@hooks.example', 'https://@hooks.example',
        'https://hooks.example/path#', 'https://hooks.example/path#fragment', '/deploy']) {
        await error(create('Build', url), 400, 'INVALID_WEBHOOK_URL');
      }
      assert.equal(calls.length, 0);
      const aURL = 'https://one.example/private-path/A?token=Xa%2B';
      const bURL = 'https://two.example/private-path/B?token=Y';
      const a = await json(create('First', aURL), 201);
      const b = await json(create('Second', bURL), 201);
      assert.deepEqual(a, { id: 1, name: 'First', hostname: 'one.example' });
      assert.deepEqual(await json(request('GET', '/webhooks')), [a, b]);
      await error(request('PATCH', '/webhooks/1', {}), 400, 'REQUIRED');
      await error(request('DELETE', '/webhooks/100'), 404, 'NOT_FOUND');
      await db.query("INSERT INTO sites (site_name,site_description,site_url,favicon_url) VALUES ('A','A','https://a.example','https://a.example/i')");
      await json(request('PATCH', '/site/approve/1'));
      assert.equal(calls.length, 0);
      const started = Promise.withResolvers();
      deliver = async url => {
        if (calls.length === 2) started.resolve();
        await pending.promise;
        return url === aURL ? new Response(null, { status: 202 }) : new Response(null, { status: 307, headers: { location: aURL } });
      };
      const inFlight = deploy();
      await started.promise;
      // A settings write must finish while the original deliveries are outstanding.
      const nextURL = 'https://replacement.example/next?token=Z';
      const edit = await json(request('PATCH', '/webhooks/2', { name: 'Renamed', url: nextURL }));
      assert.deepEqual(edit, { id: 2, name: 'Renamed', hostname: 'replacement.example' });
      pending.resolve();
      const initial = await json(inFlight);
      assert.deepEqual(initial.results, [
        { id: 1, name: 'First', ok: true, httpStatus: 202 },
        { id: 2, name: 'Second', ok: false, httpStatus: 307, code: 'HTTP_ERROR' },
      ]);
      assert.deepEqual(calls.map(c => c.url), [aURL, bURL]);
      for (const { init } of calls) {
        assert.equal(init.method, 'POST');
        assert.equal(init.credentials, 'omit');
        assert.equal(init.redirect, 'manual');
        assert.ok(init.signal instanceof AbortSignal);
        assert.equal(init.headers, undefined);
        assert.equal(init.body, undefined);
      }
      await json(request('PATCH', '/webhooks/1', { name: 'Renamed first' }));
      deliver = () => new Response(null, { status: 204 });
      assert.ok((await json(deploy())).results.every(r => r.ok));
      assert.deepEqual(calls.slice(2).map(c => c.url), [aURL, nextURL]);
      deliver = url => { throw url === aURL ? new DOMException('timed out', 'TimeoutError') : new Error('provider private-path'); };
      const failed = (await json(deploy())).results;
      assert.deepEqual(failed.map(({ code, httpStatus }) => [code, httpStatus]), [['TIMEOUT', null], ['NETWORK_ERROR', null]]);
      assert.equal(Number((await db.query('SELECT is_approved FROM sites'))[0].is_approved), 1);
      assert.equal(Number((await db.query('SELECT sites_revision FROM settings'))[0].sites_revision), 1);
      await json(enable(false));
      assert.equal((await json(request('GET', '/webhooks'))).length, 2);
      assert.deepEqual(await json(request('GET', '/webhooks/status')), { webhooksEnabled: false });
      await error(deploy(), 409, 'WEBHOOKS_DISABLED');
      await json(enable(true));
      for (const id of [a.id, b.id]) assert.equal((await request('DELETE', '/webhooks/' + id)).status, 204);
      await error(deploy(), 409, 'NO_WEBHOOKS');
      assert.equal(calls.length, 6);
    } finally {
      pending.resolve();
      await service.close();
    }
  });
}
