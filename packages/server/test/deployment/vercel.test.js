'use strict';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { attachDatabasePool } from '@vercel/functions';
import { createApplication } from '../../core/application.js';
import { openDatabase } from '../../core/database/adapter.js';
import { databaseConfig } from '../../core/database/config.js';
import { freshDatabase } from '../../test-support/database.js';
import { vercelHandler } from '../../vercel/handler.js';
import entrypoint from '../../vercel/index.mjs';

const migrationScript = fileURLToPath(new URL('../../scripts/db-migrate.js', import.meta.url));
const call = (path, method = 'GET', token = '') => new Request('https://example.test' + path, {
  method, headers: { authorization: token },
});

test('the Vercel project entry point exposes the maintenance route', async () => {
  const response = await entrypoint.fetch(call('/api/maintenance'));
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('www-authenticate'), 'Bearer');
});

test('Vercel cron requires its own bearer credential before opening the database', async () => {
  let calls = 0;
  let cleanups = 0;
  const start = async () => {
    calls++;
    return { maintain: async () => { cleanups++; }, fetch: req => new Response(new URL(req.url).pathname) };
  };
  const cron = '/api/maintenance';
  const handle = vercelHandler({ CRON_SECRET: 'cron' }, start);
  assert.equal((await vercelHandler({}, start)(call(cron, 'GET', 'Bearer '))).status, 401);
  assert.equal((await handle(call(cron, 'GET', 'Bearer build'))).status, 401);
  assert.equal((await handle(call(cron, 'POST', 'Bearer cron'))).status, 405);
  assert.equal(calls, 0);
  const [cleanup, page, api] = await Promise.all([
    handle(call(cron, 'GET', 'Bearer cron')), handle(call('/admin/login')), handle(call('/api/v1/sites')),
  ]);
  assert.equal(cleanup.status, 204);
  assert.equal(cleanup.headers.get('cache-control'), 'no-store');
  assert.equal(cleanups, 1);
  assert.equal(calls, 1);
  assert.equal(await page.text(), '/admin/login');
  assert.equal(await api.text(), '/api/v1/sites');
});

test('Vercel can retry application startup after a temporary database failure', async () => {
  let attempts = 0;
  const handle = vercelHandler({}, async () => {
    if (++attempts === 1) throw new Error('Database unavailable');
    return { fetch: () => new Response(null, { status: 200 }) };
  });
  const unavailable = await handle(call('/api/v1/submit', 'POST'));
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');
  assert.equal(unavailable.headers.get('access-control-allow-origin'), '*');
  assert.equal((await unavailable.json()).error.code, 'DATABASE_UNAVAILABLE');
  assert.equal((await handle(call('/admin/login'))).status, 200);
});

test('Vercel rejects a migration credential in the Function environment before opening the database', async () => {
  const env = { BLOGROLL_MIGRATION_DATABASE_URL: 'build-only', CRON_SECRET: 'cron' };
  const handle = vercelHandler(env, () => assert.fail('opened the runtime database'));
  assert.equal((await handle(call('/admin/login'))).status, 503);
  assert.equal((await handle(call('/api/maintenance', 'GET', 'Bearer cron'))).status, 503);
});

test('cloud migration commands fail closed and Vercel preview skips migration', () => {
  const env = { ...process.env, DATABASE_URL: 'unused-runtime-credential' };
  delete env.BLOGROLL_MIGRATION_DATABASE_URL;
  delete env.VERCEL_ENV;
  delete env.VERCEL_TARGET_ENV;
  const run = (mode, extra = {}) => spawnSync(process.execPath, [migrationScript, mode], { env: { ...env, ...extra }, encoding: 'utf8' });
  const missingTarget = run('--vercel');
  assert.equal(missingTarget.status, 1);
  assert.match(missingTarget.stderr, /Automatically expose System Environment Variables/);
  const production = run('--vercel', { VERCEL_ENV: 'production' });
  assert.equal(production.status, 1);
  assert.match(production.stderr, /Set BLOGROLL_MIGRATION_DATABASE_URL/);
  const workers = run('--deploy');
  assert.equal(workers.status, 1);
  assert.match(workers.stderr, /Set BLOGROLL_MIGRATION_DATABASE_URL/);
  const preview = run('--vercel', { VERCEL_ENV: 'preview', BLOGROLL_MIGRATION_DATABASE_URL: 'unused-build-credential' });
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(preview.stdout, '');
});

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} Vercel Function waits for production build migration`, {
    skip: !source && `set TEST_${type}_URL`,
  }, async t => {
    const { env } = await freshDatabase(t, source);
    const database = openDatabase(databaseConfig(env));
    let app;
    try {
      const handle = vercelHandler(env, async () => {
        app = await createApplication(env, { onPool: attachDatabasePool });
        return app;
      });
      assert.equal((await handle(call('/admin'))).status, 503);
      const [{ installed }] = await database.query(`SELECT COUNT(*) AS installed FROM information_schema.tables
        WHERE table_schema = ${type === 'PG' ? 'current_schema()' : 'DATABASE()'} AND table_name = 'sites'`);
      assert.equal(Number(installed), 0);

      const build = spawnSync(process.execPath, [migrationScript, '--vercel'], {
        encoding: 'utf8',
        env: {
          ...process.env, VERCEL_ENV: 'production', VERCEL_TARGET_ENV: 'production',
          DATABASE_URL: 'unused-runtime-credential', BLOGROLL_MIGRATION_DATABASE_URL: env.DATABASE_URL,
        },
      });
      assert.equal(build.status, 0, build.stderr);
      const first = await handle(call('/admin'));
      assert.equal(first.status, 302);
      assert.equal(first.headers.get('location'), '/admin/register');
    } finally {
      await app?.close();
      await database.close();
    }
  });
}

test('Vercel attaches idle release tracking to each supported native database pool', async () => {
  for (const dialect of ['mysql', 'postgres']) {
    let attached;
    const database = openDatabase({ dialect, options: {} }, {
      onPool(pool) {
        attachDatabasePool(pool);
        attached = pool;
      },
    });
    try {
      assert.ok(attached.listenerCount('release') > 0);
      if (dialect === 'mysql') {
        assert.ok(attached.config.maxIdle < attached.config.connectionLimit);
        assert.equal(attached.config.idleTimeout, 1000);
      } else {
        assert.equal(attached.options.idleTimeoutMillis, 1000);
      }
    } finally {
      await database.close();
    }
  }
});
