'use strict';

import assert from 'node:assert/strict';
import { freshDatabase } from '../../test-support/database.js';
import test from 'node:test';
import { startServer } from '../../index.js';
import { databaseConfig } from '../../core/database/config.js';
import { openDatabase } from '../../core/database/adapter.js';
import { migrate } from '../../core/database/migrate.js';

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} migrates before listening, resumes after failure and preserves data on restart`, {
    skip: !source && `set TEST_${type}_URL to a server with CREATE DATABASE permission`,
  }, async t => {
    const { root, env } = await freshDatabase(t, source);
    const db = openDatabase(databaseConfig(env));
    try {
      await db.query('CREATE TABLE schema_migrations (version integer PRIMARY KEY)');
      await db.query('INSERT INTO schema_migrations VALUES (1)');
      // A pre-existing object interrupts version 1 after its first CREATE statements.
      await db.query('CREATE TABLE admins (unrelated integer)');
      await assert.rejects(startServer(env), /admins/);
      if (type === 'MYSQL') {
        assert.deepEqual(await db.query('SELECT version FROM blogroll_schema_migrations ORDER BY version'), []);
        assert.deepEqual(await db.query('SELECT id FROM sites'), []);
      } else {
        await assert.rejects(db.query('SELECT version FROM blogroll_schema_migrations ORDER BY version'), /does not exist/);
      }
      await db.query('DROP TABLE admins');
      if (type === 'MYSQL') {
        await db.query('ALTER TABLE sites DROP INDEX sites_status_idx');
        await assert.rejects(startServer(env), /Unexpected schema for sites/);
        assert.deepEqual(await db.query('SELECT version FROM blogroll_schema_migrations ORDER BY version'), []);
        await db.query('CREATE INDEX sites_status_idx ON sites (deleted_at, is_approved, id)');
      }
      const peers = await Promise.allSettled([startServer(env), startServer(env)]);
      const services = peers.filter(peer => peer.status === 'fulfilled').map(peer => peer.value);
      let history;
      try {
        const failed = peers.find(peer => peer.status === 'rejected');
        if (failed) throw failed.reason;
        const [first] = services;
        const response = await fetch(`http://127.0.0.1:${first.server.address().port}/missing`);
        assert.equal(response.status, 404);
        assert.equal((await response.json()).error.code, 'NOT_FOUND');
        history = await db.query('SELECT * FROM blogroll_schema_migrations');
        assert.equal(history.length, 2);
        assert.equal(history[0].version, 1);

        const save = (site, favicon = site) => db.query(
          'INSERT INTO sites (site_name, site_description, site_url, favicon_url) VALUES (?, ?, ?, ?)',
          ['Site', 'About', new URL(site).href, favicon],
        );
        await save('https://EXAMPLE.com');
        await db.query('UPDATE sites SET deleted_at = CURRENT_TIMESTAMP');
        await assert.rejects(save('https://example.com/'));
        await save('https://example.com/zh');
        await save('https://example.com/ZH');
        const limit = 'https://example.com/'.padEnd(2048, 'a');
        await save(limit);
        await assert.rejects(save(limit + 'a'));
        await assert.rejects(save('https://example.com/long-icon', limit + 'a'));

        await db.query('INSERT INTO admins (id, username, password_hash, webauthn_user_handle) VALUES (1, ?, ?, ?)',
          ['Owner', 'encoded', Buffer.alloc(32)]);
        await assert.rejects(db.query('UPDATE admins SET id = 2'));
        await db.query('INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (1, ?, CURRENT_TIMESTAMP)', [Buffer.alloc(32)]);
        await assert.rejects(db.query(`INSERT INTO auth_flows (flow_id, admin_id, purpose, expires_at)
          VALUES (?, 1, 'passkey_login', CURRENT_TIMESTAMP)`, [Buffer.alloc(32)]));
        await db.query('DELETE FROM admins');
        assert.deepEqual(await db.query('SELECT admin_id FROM admin_sessions'), []);
        await db.query('UPDATE settings SET webhooks_enabled = TRUE');
      } finally {
        await Promise.all(services.map(service => service.close()));
      }
      if (type === 'PG') {
        const [{ pid }] = await db.query('SELECT pg_backend_pid() AS pid');
        const lost = Promise.withResolvers();
        const log = t.mock.method(console, 'error', lost.resolve);
        await root.query('SELECT pg_terminate_backend(?)', [pid]);
        try {
          assert.equal(await Promise.race([lost.promise, new Promise((_, reject) => {
            setTimeout(() => reject(new Error('Idle client error was not handled')), 3000).unref();
          })]), 'PostgreSQL discarded an idle database connection');
        } finally {
          log.mock.restore();
        }
      }
      const restarted = await startServer(env);
      try {
        assert.deepEqual(await db.query('SELECT * FROM blogroll_schema_migrations'), history);
        assert.equal((await db.query('SELECT id FROM sites')).length, 4);
        assert.equal(Number((await db.query('SELECT webhooks_enabled FROM settings'))[0].webhooks_enabled), 1);
      } finally {
        await restarted.close();
      }
      await db.query('DROP TABLE webhooks');
      await assert.rejects(startServer(env), /webhooks/);
    } finally {
      await db.close();
    }
  });
}

test('concurrent MySQL migrations leave pooled connections available for DDL', {
  skip: !process.env.TEST_MYSQL_URL && 'set TEST_MYSQL_URL to a server with CREATE DATABASE permission',
}, async t => {
  const { env } = await freshDatabase(t, process.env.TEST_MYSQL_URL);
  const db = openDatabase(databaseConfig(env));
  try {
    // Eight cold starts share a pool of five connections.
    await Promise.all(Array.from({ length: 8 }, () => migrate(db)));
    assert.deepEqual(await db.query('SELECT version FROM blogroll_schema_migrations ORDER BY version'), [{ version: 1 }, { version: 2 }]);
  } finally {
    await db.close();
  }
});
