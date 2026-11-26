'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { attachDatabasePool } from '@vercel/functions';
import { openDatabase } from '../../core/database/adapter.js';
import { vercelHandler } from '../../vercel/handler.js';

const call = (path, method = 'GET', token = '') => new Request('https://example.test' + path, {
  method, headers: { authorization: token },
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
  await assert.rejects(handle(call('/admin/login')), /Database unavailable/);
  assert.equal((await handle(call('/admin/login'))).status, 200);
});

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
