'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { URI } from 'otpauth';
import { bindApplication } from '../../core/application.js';
import { testAuthenticator } from '../../test-support/authenticator.js';
import { freshD1 } from '../../test-support/d1.js';

const origin = 'https://blogroll.example';
const admin = '/api/admin/v1';
const credentials = { username: 'Owner', password: 'initial password' };
const cookieOf = response => response.headers.getSetCookie()[0]?.split(';')[0];

test('D1 commits admin actions atomically and consumes each sign-in factor once across application instances', {
  skip: !process.env.TEST_WRANGLER && 'set TEST_WRANGLER to the Wrangler executable',
}, async t => {
  const { database } = await freshD1(t);
  let now = Date.now();
  const deliveries = [];
  const options = { now: () => now, fetch: async url => {
    deliveries.push(url);
    return new Response(null, { status: 202 });
  } };
  const applications = [bindApplication(database, {}, options), bindApplication(database, {}, options)];
  let sequence = 0;
  const request = (method, path, body, cookie) => applications[sequence++ % 2].fetch(new Request(origin + path, {
    method, headers: { origin, 'content-type': 'application/json', cookie: cookie ?? '' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  async function json(response, expected = 200) {
    const received = await response;
    const value = await received.json();
    assert.equal(received.status, expected, JSON.stringify(value));
    return value;
  }
  async function race(send, expected) {
    const pair = await Promise.all([send(), send()]);
    assert.deepEqual(pair.map(r => r.status).toSorted(), expected);
    return pair.find(response => response.ok);
  }
  await race(() => request('POST', '/api/v1/register', credentials), [201, 404]);
  const login = factor => request('POST', '/api/v1/login', { ...credentials, method: 'password', ...factor });
  const first = cookieOf(await login());
  const second = cookieOf(await login());
  assert.ok(first && second && first !== second);
  const action = (method, endpoint, body) => request(method, admin + endpoint, body, first);
  assert.equal((await action('PATCH', '/settings/password', {
    currentPassword: credentials.password, newPassword: 'replacement password',
  })).status, 204);
  assert.equal((await request('GET', admin + '/session', undefined, second)).status, 401);
  const changed = { password: 'replacement password' };
  const setup = await json(action('POST', '/totp/setup', {}));
  const otp = URI.parse(setup.otpauthUri);
  const code = () => otp.generate({ timestamp: now });
  const confirmed = await race(() => action('POST', '/totp/confirm', { flowId: setup.flowId, totpCode: code() }), [200, 409]);
  const { recoveryCode } = await confirmed.json();
  const recovered = await race(() => login({ ...changed, recoveryCode }), [200, 401]);
  assert.equal((await recovered.json()).recoveryCodeRotated, true);
  assert.notEqual((await json(action('GET', '/totp/recovery-code'))).recoveryCode, recoveryCode);
  now += 30000;
  await race(() => login({ ...changed, totpCode: code() }), [200, 401]);
  assert.equal((await action('POST', '/totp/disable', { totpCode: code() })).status, 400);
  now += 30000;
  assert.equal((await action('POST', '/totp/disable', { totpCode: code() })).status, 204);

  const key = testAuthenticator(origin);
  const optionsToEnroll = await json(action('POST', '/passkeys/options', {}));
  const registered = await race(() => action('POST', '/passkeys', {
    name: 'Laptop', flowId: optionsToEnroll.flowId, credential: key.enroll(optionsToEnroll.publicKey),
  }), [201, 400]);
  assert.deepEqual(await registered.json(), { id: 1, name: 'Laptop' });
  const challenge = await request('POST', '/api/v1/login/passkey/options', {});
  const { flowId, publicKey } = await json(challenge);
  const assertion = { method: 'passkey', flowId, credential: key.authenticate(publicKey, optionsToEnroll.publicKey.user.id) };
  await race(() => request('POST', '/api/v1/login', assertion, cookieOf(challenge)), [200, 401]);
  assert.deepEqual(await database.query('SELECT sign_count FROM passkeys'), [{ sign_count: 1 }]);
  assert.deepEqual(await database.query('SELECT flow_id FROM auth_flows'), []);
  assert.deepEqual(await json(action('PATCH', '/passkeys/1', { name: 'Personal laptop' })), { id: 1, name: 'Personal laptop' });
  assert.deepEqual(await json(action('GET', '/passkeys')), [{ id: 1, name: 'Personal laptop' }]);
  assert.equal((await action('DELETE', '/passkeys/1')).status, 204);
  assert.deepEqual(await json(action('GET', '/passkeys')), []);

  const ids = Array.from({ length: 125 }, (_, index) => index + 1);
  await database.query(`INSERT INTO sites (site_name, site_description, site_url, favicon_url)
    SELECT 'Site', 'Description', 'https://example.com/' || value, 'https://example.com/icon' FROM json_each(?)`, [JSON.stringify(ids)]);
  const list = await json(action('GET', '/sites?limit=10&page=2'));
  assert.equal(list.total, ids.length);
  assert.deepEqual(list.items.map(row => row.id), ids.toReversed().slice(10, 20));
  assert.deepEqual((await json(action('GET', '/sites?q=example.com/125'))).items.map(row => row.id), [125]);
  assert.equal((await action('POST', '/site/approve', { ids: [...ids, 999] })).status, 404);
  await database.query(`CREATE TRIGGER fail_revision BEFORE UPDATE OF sites_revision ON settings
    BEGIN SELECT RAISE(ABORT, 'test rollback'); END`);
  assert.equal((await action('POST', '/site/approve', { ids })).status, 500);
  assert.deepEqual(await database.query('SELECT count(*) AS n FROM sites WHERE is_approved'), [{ n: 0 }]);
  await database.query('DROP TRIGGER fail_revision');
  const approved = await Promise.all([1, 2].map(() => json(action('POST', '/site/approve', { ids }))));
  assert.deepEqual(approved.map(row => row.changedCount).toSorted((a, b) => a - b), [0, ids.length]);
  assert.deepEqual(await database.query('SELECT sites_revision FROM settings'), [{ sites_revision: 1 }]);
  assert.deepEqual(await json(action('DELETE', '/site/1')), { changedCount: 1, approvedListChanged: true });
  assert.deepEqual(await json(action('PATCH', '/site/restore/1')), { changedCount: 1, approvedListChanged: true });
  assert.deepEqual(await json(action('POST', '/webhooks', { name: 'Deploy', url: 'https://hooks.example/build' }), 201), {
    id: 1, name: 'Deploy', hostname: 'hooks.example',
  });
  await json(action('PATCH', '/webhooks/status', { webhooksEnabled: true }));
  assert.deepEqual(await json(action('POST', '/webhooks/deploy', {})), { results: [{ id: 1, name: 'Deploy', ok: true, httpStatus: 202 }] });
  assert.deepEqual(deliveries, ['https://hooks.example/build']);
  assert.deepEqual(await json(action('PATCH', '/webhooks/1', { name: 'Build', url: 'https://deploy.example/new' })), {
    id: 1, name: 'Build', hostname: 'deploy.example',
  });
  await json(action('POST', '/webhooks/deploy', {}));
  assert.equal(deliveries.at(-1), 'https://deploy.example/new');
  assert.equal((await action('DELETE', '/webhooks/1')).status, 204);
  assert.deepEqual(await json(action('GET', '/webhooks')), []);
  assert.equal((await json(action('POST', '/webhooks/deploy', {}), 409)).error.code, 'NO_WEBHOOKS');
  assert.deepEqual(await database.query('SELECT ok FROM d1_assert'), []);
  await database.query('DELETE FROM admins');
  assert.equal((await action('GET', '/session')).status, 401);
  assert.deepEqual(await database.query('SELECT admin_id FROM admin_sessions'), []);
});
