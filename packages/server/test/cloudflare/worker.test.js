'use strict';

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';
import { bindApplication } from '../../core/application.js';
import { assertD1Ready, openD1Database } from '../../core/database/d1-adapter.js';
import { freshD1, wranglerConfig, wranglerEnv } from '../../test-support/d1.js';

async function startWorker(t, state) {
  const ready = Promise.withResolvers();
  const child = spawn(process.env.TEST_WRANGLER, [
    'dev', '--config', wranglerConfig,
    '--local', '--ip', '127.0.0.1', '--port', '0', '--inspector-port', '0', '--test-scheduled',
    '--persist-to', state,
  ], {
    env: wranglerEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  let output = '';
  const append = chunk => {
    output += chunk;
    const match = /Ready on (http:\/\/127\.0\.0\.1:\d+)/.exec(output);
    if (match) ready.resolve(match[1]);
  };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  child.on('error', ready.reject);
  child.on('exit', () => ready.reject(new Error(output)));
  const timer = setTimeout(() => ready.reject(new Error('Worker startup timed out. ' + output)), 30000);
  t.after(async () => {
    if (!t.passed) t.diagnostic(output.slice(-2400));
    child.kill();
    await closed;
  });
  try {
    return await ready.promise;
  } finally {
    clearTimeout(timer);
  }
}

const skip = !process.env.TEST_WRANGLER && 'set TEST_WRANGLER and build the admin UI';

test('Worker with local D1 waits for migration, serves portal assets, imports links and runs scheduled cleanup', { skip }, async t => {
  const { state, migrate } = await freshD1(t, { migrated: false, proxy: false });
  const base = await startWorker(t, state);
  const request = (path, options) => fetch(base + path, options);
  const unready = await request('/', { redirect: 'manual' });
  assert.equal(unready.status, 503, await unready.text());
  const submission = await request('/api/v1/submit', { method: 'POST' });
  assert.equal(submission.status, 503);
  assert.equal(submission.headers.get('access-control-allow-origin'), '*');

  await migrate();
  assert.match((await migrate()).stdout, /No migrations to apply/);
  const ready = await Promise.all(Array.from({ length: 4 }, () => request('/', { redirect: 'manual' })));
  assert.deepEqual(ready.map(response => response.headers.get('location')), Array(4).fill('/admin'));
  const first = await request('/admin', { redirect: 'manual' });
  assert.equal(first.status, 302, await first.text());
  assert.equal(first.headers.get('location'), '/admin/register');
  const page = await request('/admin/register');
  const html = await page.text();
  const asset = html.match(/src="(\/admin\/assets\/[^"]+\.js)"/)[1];
  assert.equal((await request(asset)).status, 200);
  const iconPath = html.match(/rel="icon" type="image\/svg\+xml" href="(\/admin\/assets\/[^"]+\.svg)"/)[1];
  const icon = await request(iconPath);
  assert.equal(icon.status, 200);
  assert.match(icon.headers.get('content-type'), /^image\/svg\+xml(?:;|$)/);
  assert.match(await icon.text(), /<svg\b/);
  assert.equal((await request('/index.html')).status, 404);

  const credentials = { username: 'Owner', password: 'Worker password' };
  const post = (path, body, headers = {}) => request(path, {
    method: 'POST', headers: { origin: base, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const registration = await post('/api/v1/register', credentials);
  assert.equal(registration.status, 201, await registration.text());
  const login = await post('/api/v1/login', { method: 'password', ...credentials });
  assert.equal(login.status, 200, await login.text());
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const imported = await post('/api/admin/v1/sites/import', {
    source: '{% lg "/avatar.png" "::" "#" %}\n# note\nBlog :: https://example.test/Path :: About\n{% endlg %}',
  }, { cookie });
  assert.equal(imported.status, 201, await imported.clone().text());
  assert.deepEqual(await imported.json(), { changedCount: 1, approvedListChanged: true, skipped: [] });
  const cleanup = await request('/__scheduled?cron=0+*+*+*+*');
  assert.equal(cleanup.status, 200, await cleanup.text());
});

test('D1 submission preserves URL case and a warmed instance rejects a reset build key', { skip }, async t => {
  const { database, binding } = await freshD1(t);
  await Promise.all([database, openD1Database(binding)].map(assertD1Ready));
  const env = { TURNSTILE_SECRET_KEY: 'test' };
  const siteverify = async () => Response.json({ success: true, action: 'blogroll_submit' });
  const app = bindApplication(database, env, { fetch: siteverify });
  const second = bindApplication(openD1Database(binding), env);
  const origin = 'https://blogroll.example';
  const request = (method, path, body, headers = {}, instance = app) => instance.fetch(new Request(origin + path, {
    method,
    headers: { origin, 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const credentials = { username: 'Owner', password: 'test password' };
  assert.equal((await request('POST', '/api/v1/register', credentials)).status, 201);
  const login = await request('POST', '/api/v1/login', { method: 'password', ...credentials });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /Secure/);
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  const admin = '/api/admin/v1';
  const build = admin + '/settings/build-secret';
  const { secret } = await (await request('GET', build, undefined, headers)).json();
  const list = token => request('GET', '/api/v1/sites', undefined, { authorization: 'Bearer ' + token }, second);
  assert.deepEqual(await (await list(secret)).json(), []);
  const description = '🌍'.repeat(100);
  const submit = (siteUrl, siteDescription = description) => request('POST', '/api/v1/submit', {
    siteName: 'Example', siteDescription, siteUrl, faviconUrl: 'https://example.com/icon', turnstileToken: 'test',
  });
  const tooLong = await submit('https://example.com/Path', description + '🌍');
  assert.equal(tooLong.status, 400);
  assert.equal((await tooLong.json()).error.field, 'siteDescription');
  const first = await submit('https://example.com/Path');
  assert.equal(first.status, 201, await first.text());
  assert.equal((await submit('https://example.com/Path')).status, 409);
  assert.equal((await submit('https://example.com/path')).status, 201);
  const [{ id }] = await database.query("SELECT id FROM sites WHERE site_url = 'https://example.com/Path'");
  const approve = await request('PATCH', admin + '/site/approve/' + id, undefined, headers);
  assert.equal(approve.status, 200, await approve.text());
  assert.deepEqual((await (await list(secret)).json()).map(row => row.siteUrl), ['https://example.com/Path']);
  const reset = await request('POST', build + '/reset', {}, headers);
  assert.equal(reset.status, 200);
  const { secret: replacement } = await reset.json();
  assert.notEqual(replacement, secret);
  assert.equal((await list(secret)).status, 401);
  assert.equal((await list(replacement)).status, 200);

  await database.query('UPDATE sites SET deleted_at = ? WHERE id = ?', [Date.now() - 31 * 86400000, id]);
  await app.maintain();
  assert.deepEqual(await database.query('SELECT id FROM sites WHERE id = ?', [id]), []);
});
