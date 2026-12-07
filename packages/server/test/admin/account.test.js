'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { URI } from 'otpauth';
import { testAuthenticator } from '../../test-support/authenticator.js';
import { freshDatabase } from '../../test-support/database.js';
import { startServer } from '../../index.js';

const password = ' 😀😀😀😀 ';
const replacement = '😀'.repeat(126) + '  ';
const firstCookie = response => response.headers.getSetCookie()[0]?.split(';')[0];
const username = 'Owner';
const valid = { method: 'password', username, password };
const admin = '/api/admin/v1';
const settings = admin + '/settings';

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} protects the portal, renews sessions and rotates account credentials atomically`, { skip: !source }, async t => {
    const { env } = await freshDatabase(t, source);
    env.TRUSTED_PROXY_IPS = '127.0.0.1';
    let now = Date.now();
    const service = await startServer(env, {
      now: () => now,
      readAsset: async path => new Response(path, { headers: { 'content-type': 'text/html' } }),
    });
    const base = 'http://localhost:' + service.server.address().port;
    const origin = base.replace('http:', 'https:');
    const db = service.database;
    const request = (method, path, body, session, from = origin, headers = {}) => fetch(base + path, {
      method, redirect: 'manual', headers: { origin: from, 'x-forwarded-proto': 'https', 'content-type': 'application/json', cookie: session ?? '', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const post = (path, body, session) => request('POST', path, body, session);
    const get = (path, session) => request('GET', path, undefined, session);
    async function error(promise, status, code) {
      const response = await promise;
      const value = await response.json();
      assert.equal(response.status, status, JSON.stringify(value));
      assert.equal(value.error.code, code);
    }
    async function json(promise, status = 200) {
      const response = await promise;
      const value = await response.json();
      assert.equal(response.status, status, JSON.stringify(value));
      return value;
    }
    const login = (body = valid) => post('/api/v1/login', body);
    try {
      const badAddress = await request('GET', '/', undefined, undefined, origin, { 'x-forwarded-proto': 'invalid' });
      assert.equal(badAddress.status, 400);
      assert.equal(badAddress.headers.get('cache-control'), 'no-store');
      assert.deepEqual((await badAddress.json()).error, { code: 'INVALID_REQUEST', message: 'Invalid request address.' });
      assert.equal((await get('/')).headers.get('location'), '/admin');
      assert.equal((await get('/admin/login')).headers.get('location'), '/admin/register');
      assert.equal(await (await get('/admin/register')).text(), 'index.html');
      assert.equal(await (await get('/admin/assets/app.js')).text(), 'assets/app.js');
      for (const path of ['/totp', '/passkeys', '/webhooks/status']) {
        await error(get(admin + path), 401, 'UNAUTHENTICATED');
      }
      await error(get(settings + '/build-secret'), 401, 'UNAUTHENTICATED');
      await error(post(settings + '/build-secret/reset', {}), 401, 'UNAUTHENTICATED');
      await error(request('POST', '/api/v1/register', {}, null, 'https://other.example'), 403, 'ORIGIN_DENIED');
      await error(post('/api/v1/register', { username, password: '😀'.repeat(5) }), 400, 'TOO_SHORT');
      await error(post('/api/v1/register', { username, password: '😀'.repeat(129) }), 400, 'TOO_LONG');
      await error(post('/api/v1/register', { username, password: 'one\ntwo' }), 400, 'LINE_BREAK');
      const pair = await Promise.all([1, 2].map(() => post('/api/v1/register', { username: ' Owner ', password })));
      assert.deepEqual(pair.map(r => r.status).sort(), [201, 404]);
      await error(post('/api/v1/register', {}), 404, 'NOT_FOUND');
      const [row] = await db.query('SELECT password_hash, webauthn_user_handle FROM admins');
      assert.match(row.password_hash, /^\$argon2id\$v=19\$/);
      assert.equal(row.webauthn_user_handle.length, 32);
      assert.equal((await get('/admin/register')).headers.get('location'), '/admin/login');
      assert.equal((await get('/admin')).headers.get('location'), '/admin/login');
      assert.equal(await (await get('/admin/login')).text(), 'index.html');
      await error(login({ ...valid, username: 'owner' }), 401, 'INVALID_CREDENTIALS');
      await error(login({ ...valid, password: password.trim() }), 401, 'INVALID_CREDENTIALS');
      const signed = await login();
      const cookie = signed.headers.get('set-cookie');
      for (const attribute of ['HttpOnly', 'Secure', 'Path=/', 'SameSite=Strict']) assert.ok(cookie.includes(attribute));
      assert.deepEqual(await signed.json(), { username, recoveryCodeRotated: false });
      const a = firstCookie(signed);
      const b = firstCookie(await login());
      assert.notEqual(a, b);
      assert.equal((await get('/admin/login', a)).headers.get('location'), '/admin');
      assert.equal(await (await get('/admin', a)).text(), 'index.html');
      assert.equal(await (await get('/admin/settings', a)).text(), 'index.html');
      const session = who => get(admin + '/session', who);
      now += 29 * 60000;
      assert.deepEqual(await json(session(a)), { username });
      now += 60000;
      await error(session(b), 401, 'UNAUTHENTICATED');
      assert.deepEqual(await json(session(a)), { username });
      const other = firstCookie(await login());
      await error(request('PATCH', settings + '/password', { currentPassword: 'wrong', newPassword: replacement }, a), 401, 'INVALID_CREDENTIALS');
      await error(request('PATCH', settings + '/password', { currentPassword: password, newPassword: '😀'.repeat(5) }, a), 400, 'TOO_SHORT');
      assert.equal((await request('PATCH', settings + '/password', { currentPassword: password, newPassword: replacement }, a)).status, 204);
      await error(session(other), 401, 'UNAUTHENTICATED');
      assert.deepEqual(await json(session(a)), { username });
      await error(login(), 401, 'INVALID_CREDENTIALS');
      const changed = { ...valid, password: replacement };
      const c = firstCookie(await login(changed));
      for (const [method, path] of [
        ['GET', '/settings'], ['POST', '/settings/totp/setup'], ['POST', '/settings/totp/confirm'],
        ['POST', '/settings/totp/disable'], ['GET', '/settings/totp/recovery-code'], ['POST', '/settings/totp/recovery-code'],
        ['GET', '/settings/passkeys'], ['POST', '/settings/passkeys/options'], ['POST', '/settings/passkeys'],
        ['DELETE', '/settings/passkeys/1'], ['PATCH', '/settings/webhooks'], ['POST', '/deploy'],
      ]) {
        const body = ['POST', 'PATCH'].includes(method) ? {} : undefined;
        await error(request(method, admin + path, body, a), 404, 'NOT_FOUND');
      }
      for (const [method, path] of [['POST', '/totp/setup'], ['DELETE', '/passkeys/1'], ['PATCH', '/passkeys/1'], ['PATCH', '/webhooks/status']]) {
        const body = method === 'DELETE' ? undefined : {};
        await error(request(method, admin + path, body), 401, 'UNAUTHENTICATED');
        await error(request(method, admin + path, body, a, 'https://other.example'), 403, 'ORIGIN_DENIED');
      }
      const totpStatus = () => json(get(admin + '/totp', a));
      assert.deepEqual(await totpStatus(), { totpEnabled: false });
      await error(get(admin + '/totp/recovery-code', a), 409, 'TOTP_DISABLED');
      const setup = () => json(post(admin + '/totp/setup', {}, a));
      const confirm = (flowId, totpCode, cookie = a) => post(admin + '/totp/confirm', { flowId, totpCode }, cookie);
      const expired = await setup();
      now += 300000;
      await error(confirm(expired.flowId, '000000'), 400, 'INVALID_FLOW');
      const enrolled = await setup();
      const otp = URI.parse(enrolled.otpauthUri);
      const code = () => otp.generate({ timestamp: now });
      await error(confirm(enrolled.flowId, code(), c), 400, 'INVALID_FLOW');
      await error(confirm(enrolled.flowId, 'bad'), 400, 'INVALID_TOTP');
      const { recoveryCode } = await json(confirm(enrolled.flowId, code()));
      assert.deepEqual(await totpStatus(), { totpEnabled: true });
      assert.ok(!(await db.query('SELECT secret_encrypted FROM admin_totp'))[0].secret_encrypted.includes(Buffer.from(otp.secret.base32)));
      await error(post(admin + '/totp/setup', {}, a), 409, 'TOTP_ALREADY_ENABLED');
      await error(login(changed), 401, 'SECOND_FACTOR_REQUIRED');
      await error(login({ ...changed, totpCode: code() }), 401, 'INVALID_CREDENTIALS');
      now += 30000;
      assert.equal((await login({ ...changed, totpCode: code() })).status, 200);
      await error(login({ ...changed, totpCode: code() }), 401, 'INVALID_CREDENTIALS');
      const attempts = await Promise.all([1, 2].map(() => login({ ...changed, recoveryCode })));
      assert.deepEqual(attempts.map(r => r.status).sort(), [200, 401]);
      assert.equal((await attempts.find(r => r.ok).json()).recoveryCodeRotated, true);
      const recoveryPath = admin + '/totp/recovery-code';
      const rotated = await json(get(recoveryPath, a));
      assert.notEqual(rotated.recoveryCode, recoveryCode);
      const renewed = await json(post(recoveryPath, {}, a));
      assert.notEqual(renewed.recoveryCode, rotated.recoveryCode);
      const disable = body => post(admin + '/totp/disable', body, a);
      await error(disable({}), 400, 'REQUIRED');
      await error(disable({ totpCode: 'invalid' }), 400, 'INVALID_TOTP');
      assert.equal((await json(get(recoveryPath, a))).recoveryCode, renewed.recoveryCode);
      now += 30000;
      assert.equal((await disable({ totpCode: code() })).status, 204);
      assert.deepEqual(await totpStatus(), { totpEnabled: false });
      assert.equal((await login(changed)).status, 200);
      const options = await json(post(admin + '/passkeys/options', {}, a));
      assert.equal(options.publicKey.user.id, row.webauthn_user_handle.toString('base64url'));
      assert.equal(options.publicKey.authenticatorSelection.userVerification, 'required');
      await error(post(admin + '/passkeys', { flowId: options.flowId, credential: {}, name: 'Laptop' }, c), 400, 'INVALID_FLOW');
      await error(post(admin + '/passkeys', { flowId: options.flowId, credential: {}, name: 'Laptop' }, a), 400, 'INVALID_FLOW');
      const authenticator = testAuthenticator(origin, 'bada5566-a7aa-401f-bd96-45619a55120d');
      const register = (flow, extra = {}) => post(admin + '/passkeys', { flowId: flow.flowId, credential: authenticator.enroll(flow.publicKey), ...extra }, a);
      await error(register(options, { locale: 'unsupported' }), 400, 'INVALID_FORMAT');
      await error(register(options, { name: '   ' }), 400, 'REQUIRED');
      const key = await json(register(options), 201);
      assert.equal(key.name, '1Password');
      assert.deepEqual(await json(get(admin + '/passkeys', a)), [key]);
      const duplicate = await json(post(admin + '/passkeys/options', {}, a));
      await error(register(duplicate), 409, 'PASSKEY_EXISTS');
      const keyPath = admin + '/passkeys/' + key.id;
      await error(request('PATCH', keyPath, { name: '  ' }, a), 400, 'REQUIRED');
      await error(request('PATCH', admin + '/passkeys/2147483648', { name: 'Name' }, a), 404, 'NOT_FOUND');
      await error(request('PATCH', admin + '/passkeys/98765', { name: 'Missing' }, a), 404, 'NOT_FOUND');
      const renamed = { id: key.id, name: '我的电脑' };
      for (let attempt = 0; attempt < 2; attempt++) {
        assert.deepEqual(await json(request('PATCH', keyPath, { name: '  我的电脑 ' }, a)), renamed);
      }
      assert.deepEqual(await json(get(admin + '/passkeys', a)), [renamed]);
      const browserOptions = await post('/api/v1/login/passkey/options', {});
      assert.equal((await browserOptions.clone().json()).publicKey.userVerification, 'required');
      const challenge = await browserOptions.json();
      const bind = firstCookie(browserOptions);
      const assertion = { method: 'passkey', flowId: challenge.flowId,
        credential: authenticator.authenticate(challenge.publicKey, options.publicKey.user.id) };
      await error(login(assertion), 401, 'INVALID_CREDENTIALS');
      const passkeyLogin = await post('/api/v1/login', assertion, bind);
      assert.equal(passkeyLogin.headers.getSetCookie().length, 2);
      assert.deepEqual(await passkeyLogin.json(), { username, recoveryCodeRotated: false });
      await error(post('/api/v1/login', assertion, bind), 401, 'INVALID_CREDENTIALS');
      assert.equal(Number((await db.query('SELECT sign_count FROM passkeys'))[0].sign_count), 1);
      assert.equal((await request('DELETE', admin + '/passkeys/' + key.id, undefined, a)).status, 204);
      assert.deepEqual(await json(get(admin + '/passkeys', a)), []);
      await error(request('DELETE', admin + '/passkeys/123', undefined, a), 404, 'NOT_FOUND');
      const manual = await json(post(admin + '/passkeys/options', {}, a));
      assert.equal((await json(register(manual, { name: ' Laptop ' }), 201)).name, 'Laptop');
      const anonymous = testAuthenticator(origin);
      const unnamed = await json(post(admin + '/passkeys/options', {}, a));
      const browserKey = await json(request('POST', admin + '/passkeys', {
        flowId: unnamed.flowId, credential: anonymous.enroll(unnamed.publicKey), locale: 'zh-hant',
      }, a, origin, { 'sec-ch-ua': '"Microsoft Edge";v="130"', 'user-agent': 'Mozilla/5.0 Firefox/132.0' }), 201);
      assert.equal(browserKey.name, '透過 Edge 新增');
      assert.deepEqual((await json(get(admin + '/passkeys', a))).map(passkey => passkey.name), ['Laptop', '透過 Edge 新增']);
      const out = await post('/api/v1/logout', undefined, c);
      assert.equal(out.status, 204);
      assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
      assert.equal((await post('/api/v1/logout', undefined, c)).status, 204);
      await error(session(c), 401, 'UNAUTHENTICATED');
      await db.query("INSERT INTO sites (site_name, site_description, site_url, favicon_url) VALUES ('Site','About','https://example.com','https://example.com/i')");
      await db.query('DELETE FROM admins');
      await error(session(a), 401, 'UNAUTHENTICATED');
      assert.deepEqual(await db.query('SELECT admin_id FROM auth_flows'), []);
      assert.deepEqual(await db.query('SELECT admin_id FROM admin_sessions'), []);
      assert.equal((await db.query('SELECT id FROM sites')).length, 1);
      assert.equal((await get('/admin/login')).headers.get('location'), '/admin/register');
      assert.equal((await post('/api/v1/register', { username, password })).status, 201);
      assert.ok(!(await db.query('SELECT webauthn_user_handle FROM admins'))[0].webauthn_user_handle.equals(row.webauthn_user_handle));
    } finally {
      await service.close();
    }
  });
}
