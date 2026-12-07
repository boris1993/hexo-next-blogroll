'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { startServer } from '../../index.js';
import { freshDatabase } from '../../test-support/database.js';
import { digest } from '../../core/admin/security.js';
import { trashCutoff } from '../../core/maintenance.js';

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} paginates, moderates and expires sites without publishing stale or partial changes`, { skip: !source }, async t => {
    const { env } = await freshDatabase(t, source);
    const now = Date.now();
    const options = { now: () => now };
    const service = await startServer(env, options);
    const db = service.database;
    const base = 'http://127.0.0.1:' + service.server.address().port;
    const token = randomBytes(32).toString('base64url');
    let [{ build_secret: secret }] = await db.query('SELECT build_secret FROM installation_secrets');
    const headers = { origin: base, cookie: 'blogroll_session=' + token };
    const request = (method, path, body) => fetch(base + '/api/admin/v1/' + path, {
      method, headers: body === undefined ? headers : { ...headers, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const sites = async query => (await request('GET', 'sites' + query)).json();
    async function published(other = service) {
      const response = await fetch('http://127.0.0.1:' + other.server.address().port + '/api/v1/sites', { headers: { authorization: 'Bearer ' + secret } });
      assert.equal(response.status, 200);
      return (await response.json()).map(site => site.siteName);
    }
    const rev = async () => BigInt((await db.query('SELECT sites_revision FROM settings'))[0].sites_revision);
    async function operation(method, path, body, expected) {
      const response = await request(method, path, body);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { changedCount: expected[0], approvedListChanged: expected[1] });
    }
    async function error(method, path, body, status, code) {
      const response = await request(method, path, body);
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      assert.equal(result.error.code, code);
    }
    let peer;
    try {
      await db.query("INSERT INTO admins (id, username, password_hash, webauthn_user_handle) VALUES (1, 'owner', 'unused', ?)", [randomBytes(32)]);
      await db.query('INSERT INTO admin_sessions (token_hash, admin_id, expires_at) VALUES (?, 1, ?)', [digest(token), new Date(now + 10000)]);
      const save = (name, description, path, approved, deleted) => db.query(`INSERT INTO sites
        (site_name, site_description, site_url, favicon_url, is_approved, deleted_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [name, description, 'https://example.com/' + path, 'https://example.com/i', approved, deleted]);
      await save('Spring', 'Café 100%_', 'SpRiNg', false, null);
      await save('Summer', 'Music', 'summer', true, null);
      await save('Winter', 'Snow', 'winter', true, new Date(now - 12345));
      assert.equal((await sites('?limit=1')).total, 2);
      assert.deepEqual((await sites('?limit=1')).items.map(s => s.id), [2]);
      assert.deepEqual((await sites('?status=all&limit=1&page=2')).items.map(s => s.id), [1]);
      assert.deepEqual(await sites('?limit=1&page=3'), { total: 2, page: 3, limit: 1, items: [] });
      const [deleted] = (await sites('?status=deleted')).items;
      assert.deepEqual([deleted.id, deleted.status, deleted.isApproved, deleted.deletedAt], [3, 'deleted', true, new Date(now - 12345).toISOString()]);
      for (const q of [' É ', '100%_', '/SPriNg', 'spring']) assert.deepEqual((await sites('?q=' + encodeURIComponent(q))).items.map(s => s.id), [1]);
      assert.deepEqual((await sites('?q=Cafe')).items, []);
      assert.deepEqual((await sites('?q=100xA')).items, []);
      assert.deepEqual((await sites('?status=approved')).items.map(s => s.id), [2]);
      assert.deepEqual((await sites('?status=pending')).items.map(s => s.id), [1]);
      for (const [query, code] of [
        ['?page=0', 'INVALID_FORMAT'], ['?limit=101', 'OUT_OF_RANGE'], ['?limit=0', 'OUT_OF_RANGE'], ['?status=other', 'INVALID_FORMAT'],
      ]) await error('GET', 'sites' + query, undefined, 400, code);
      peer = await startServer(env, options);
      assert.deepEqual(await published(), ['Summer']);
      assert.deepEqual(await published(peer), ['Summer']);
      const previous = secret;
      const reset = await request('POST', 'settings/build-secret/reset', {});
      assert.equal(reset.status, 200);
      ({ secret } = await reset.json());
      assert.notEqual(secret, previous);
      assert.deepEqual(await (await request('GET', 'settings/build-secret')).json(), { secret });
      for (const instance of [service, peer]) {
        const endpoint = 'http://127.0.0.1:' + instance.server.address().port + '/api/v1/sites';
        assert.equal((await fetch(endpoint, { headers: { authorization: 'Bearer ' + previous } })).status, 401);
        assert.deepEqual(await published(instance), ['Summer']);
      }
      await operation('POST', 'site/approve', { ids: [2, 1] }, [1, true]);
      assert.deepEqual(await published(), ['Spring', 'Summer']);
      assert.deepEqual(await published(peer), ['Spring', 'Summer']);
      await operation('PATCH', 'site/approve/1', undefined, [0, false]);
      await operation('POST', 'site/approve', { ids: [1, 2] }, [0, false]);
      assert.equal(await rev(), 1n);
      await error('DELETE', 'site?ids=2&ids=100', undefined, 404, 'NOT_FOUND');
      await error('POST', 'site/approve', { ids: [1, 3] }, 409, 'SITE_DELETED');
      for (const ids of [[], [1, 1], [null], ['1'], [0]]) await error('POST', 'site/approve', { ids }, 400, 'INVALID_FORMAT');
      await error('DELETE', 'site?ids=1&ids=1', undefined, 400, 'INVALID_FORMAT');
      await error('PATCH', 'site/restore/2147483648', undefined, 404, 'NOT_FOUND');
      assert.equal(await rev(), 1n);
      assert.deepEqual(await published(), ['Spring', 'Summer']);

      // A real failure after row updates must roll back the rows and leave warmed caches valid.
      await db.query('UPDATE settings SET sites_revision = 9223372036854775807');
      assert.deepEqual(await published(), ['Spring', 'Summer']);
      await error('DELETE', 'site?ids=1&ids=2', undefined, 500, 'INTERNAL_ERROR');
      assert.equal(await rev(), 9223372036854775807n);
      assert.deepEqual(await published(), ['Spring', 'Summer']);
      await db.query('UPDATE settings SET sites_revision = 1');
      await operation('DELETE', 'site?ids=1&ids=2', undefined, [2, true]);
      assert.deepEqual(await published(), []);
      await operation('DELETE', 'site/2', undefined, [0, false]);
      const trashed = (await sites('?status=deleted')).items;
      assert.equal(trashed.find(s => s.id === 2).deletedAt, new Date(now).toISOString());
      await operation('PATCH', 'site/restore', { ids: [1, 2] }, [2, true]);
      await operation('PATCH', 'site/restore/1', undefined, [0, false]);
      assert.deepEqual(await published(), ['Spring', 'Summer']);
      await save('Pending', 'Later', 'p', false, null);
      await operation('DELETE', 'site/4', undefined, [1, false]);
      await operation('PATCH', 'site/restore/4', undefined, [1, false]);
      assert.deepEqual((await sites('?status=pending')).items.map(s => s.id), [4]);
      assert.equal(await rev(), 3n);
      const cutoff = trashCutoff(now);
      await db.query('UPDATE sites SET deleted_at = ? WHERE id = 3', [cutoff]);
      await save('Just in time', 'Ok', 'timely', false, new Date(cutoff.getTime() + 1));
      assert.deepEqual((await sites('?status=deleted')).items.map(s => s.id), [5]);
      await error('PATCH', 'site/restore', { ids: [3, 5] }, 404, 'NOT_FOUND');
      await operation('PATCH', 'site/restore/5', undefined, [1, false]);
      await db.query('INSERT INTO admin_sessions (token_hash, admin_id, expires_at) VALUES (?, 1, ?)', [randomBytes(32), new Date(now)]);
      await db.query(`INSERT INTO auth_flows (flow_id, admin_id, purpose, browser_hash, challenge, expires_at)
        VALUES (?, 1, 'passkey_login', ?, ?, ?)`, [randomBytes(32), randomBytes(32), randomBytes(32), new Date(now)]);
      await service.maintain();
      assert.deepEqual(await db.query('SELECT id FROM sites WHERE id = 3'), []);
      assert.deepEqual(await db.query('SELECT flow_id FROM auth_flows'), []);
      assert.equal((await db.query('SELECT token_hash FROM admin_sessions')).length, 1);
      assert.equal(await rev(), 3n);
      await save('Reapply', 'New', 'winter', false, cutoff);
      await peer.close();
      peer = null;
      peer = await startServer(env, options);
      assert.deepEqual(await db.query('SELECT id FROM sites WHERE deleted_at IS NOT NULL'), []);
    } finally {
      await peer?.close();
      await service.close();
    }
  });
}
