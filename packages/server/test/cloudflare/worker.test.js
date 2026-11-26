'use strict';

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { openDatabase } from '../../core/database/adapter.js';
import { databaseConfig } from '../../core/database/config.js';
import { freshDatabase } from '../../test-support/database.js';
import { migrateDatabase } from '../../scripts/db-migrate.js';

async function startWorker(t, url) {
  const ready = Promise.withResolvers();
  const child = spawn(process.env.TEST_WRANGLER, [
    'dev', '--config', fileURLToPath(new URL('../../cloudflare/wrangler.jsonc', import.meta.url)),
    '--local', '--ip', '127.0.0.1', '--port', '0', '--inspector-port', '0', '--test-scheduled',
    '--var', 'BLOGROLL_SITES_LIMIT_PER_MINUTE:3',
  ], {
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: url },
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

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} Worker requires a pre-migrated database, serves the portal, refreshes cached sites and schedules cleanup`, {
    skip: !(source && process.env.TEST_WRANGLER) && 'set TEST_WRANGLER and TEST_MYSQL_URL or TEST_PG_URL, and build the admin UI',
  }, async t => {
    const { env } = await freshDatabase(t, source);
    const db = openDatabase(databaseConfig(env));
    try {
      const base = await startWorker(t, env.DATABASE_URL);
      const request = (path, options) => fetch(base + path, options);
      const unready = await request('/', { redirect: 'manual' });
      assert.equal(unready.status, 503, await unready.text());
      const submission = await request('/api/v1/submit', { method: 'POST' });
      assert.equal(submission.status, 503);
      assert.equal(submission.headers.get('access-control-allow-origin'), '*');
      const [{ installed }] = await db.query(`SELECT COUNT(*) AS installed FROM information_schema.tables
        WHERE table_schema = ${type === 'PG' ? 'current_schema()' : 'DATABASE()'} AND table_name = 'sites'`);
      assert.equal(Number(installed), 0);
      await migrateDatabase(env);
      assert.equal((await request('/', { redirect: 'manual' })).headers.get('location'), '/admin');
      const first = await request('/admin', { redirect: 'manual', headers: { accept: 'application/json' } });
      assert.equal(first.status, 302, (await first.text()).slice(0, 1200));
      assert.equal(first.headers.get('location'), '/admin/register');
      const page = await request('/admin/register');
      const asset = (await page.text()).match(/src="(\/admin\/assets\/[^"]+\.js)"/)[1];
      assert.equal((await request(asset)).status, 200);
      assert.equal((await request('/index.html')).status, 404);
      const post = (path, body) => request(path, {
        method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      const credentials = { username: "Owner'\\中", password: 'worker-test password' };
      assert.equal((await post('/api/v1/register', credentials)).status, 201);
      const login = await post('/api/v1/login', { method: 'password', ...credentials });
      assert.equal(login.status, 200);
      const cookie = login.headers.get('set-cookie').split(';')[0];
      const { secret } = await (await request('/api/admin/v1/settings/build-secret', { headers: { cookie } })).json();
      const list = () => request('/api/v1/sites', { headers: { authorization: 'Bearer ' + secret } });
      assert.deepEqual(await (await list()).json(), []);
      await db.query(`INSERT INTO sites (site_name, site_description, site_url, favicon_url, is_approved)
        VALUES ('Site', 'About', 'https://example.com/', 'https://example.com/icon', TRUE)`);
      await db.query('UPDATE settings SET sites_revision = sites_revision + 1');
      assert.deepEqual((await (await list()).json()).map(site => site.siteName), ['Site']);
      const removal = await request('/api/admin/v1/site/1', { method: 'DELETE', headers: { cookie, origin: base } });
      assert.equal(removal.status, 200);
      assert.deepEqual(await (await list()).json(), []);
      assert.equal((await list()).status, 429);
      await db.query('UPDATE sites SET deleted_at = ?', [new Date(Date.now() - 31 * 86400000)]);
      const cleanup = await request('/__scheduled?cron=0+*+*+*+*');
      assert.equal(cleanup.status, 200, await cleanup.text());
      assert.deepEqual(await db.query('SELECT id FROM sites'), []);
    } finally {
      await db.close();
    }
  });
}
