'use strict';

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { testAuthenticator } from '../../test-support/authenticator.js';
import { bindApplication } from '../../core/application.js';
import { freshDatabase } from '../../test-support/database.js';
import { openDatabase } from '../../core/database/adapter.js';
import { databaseConfig } from '../../core/database/config.js';
import { migrate } from '../../core/database/migrate.js';
import { encryptSecret, newAuthenticator, hashPassword, digest, opaque } from '../../core/admin/security.js';
import { startServer } from '../../index.js';

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} initializes once, upgrades existing credentials and preserves the authenticator on upgrade errors`, { skip: !source }, async t => {
    const { env } = await freshDatabase(t, source);
    const db = openDatabase(databaseConfig(env));
    const legacy = { ...env, BLOGROLL_BUILD_SECRET: 'existing+build/token==', TOTP_ENCRYPTION_KEY: randomBytes(32).toString('base64') };
    const installation = async () => (await db.query('SELECT * FROM installation_secrets WHERE id = 1'))[0];
    try {
      if (type === 'MYSQL') {
        // Interrupt fresh installation after all v1 DDL but before v2 can finish.
        await db.query('CREATE TABLE installation_secrets (unrelated integer)');
        await assert.rejects(migrate(db, legacy), /Unexpected schema/);
        assert.deepEqual(await db.query('SELECT version FROM blogroll_schema_migrations'), []);
        await db.query('DROP TABLE installation_secrets');
      }
      await Promise.all([migrate(db, legacy), migrate(db, legacy)]);
      const fresh = await installation();
      assert.match(fresh.build_secret, /^[a-zA-Z0-9_-]{43}$/);
      assert.notEqual(fresh.build_secret, legacy.BLOGROLL_BUILD_SECRET);
      assert.notEqual(fresh.totp_encryption_key.toString('base64'), legacy.TOTP_ENCRYPTION_KEY);
      assert.ok(!fresh.totp_encryption_key.equals(Buffer.from(fresh.build_secret, 'base64url')));
      await migrate(db);
      assert.deepEqual(await installation(), fresh);

      // Recreate the installed v1 state, including an active authenticator.
      await db.query('DROP TABLE installation_secrets');
      await db.query('DELETE FROM blogroll_schema_migrations WHERE version = 2');
      await db.query('INSERT INTO admins (id, username, password_hash, webauthn_user_handle) VALUES (1, ?, ?, ?)',
        ['owner', await hashPassword('secret'), randomBytes(32)]);
      const otp = newAuthenticator('owner');
      const encrypted = encryptSecret(otp.secret.base32, Buffer.from(legacy.TOTP_ENCRYPTION_KEY, 'base64'));
      await db.query('INSERT INTO admin_totp (admin_id, secret_encrypted, last_used_step, recovery_code) VALUES (1, ?, 0, ?)',
        [encrypted, 'existing-recovery']);
      const sessionToken = opaque();
      const session = digest(sessionToken);
      await db.query('INSERT INTO admin_sessions (token_hash, admin_id, expires_at) VALUES (?, 1, ?)', [session, new Date(Date.now() + 60000)]);
      await db.query(`INSERT INTO auth_flows (flow_id, admin_id, purpose, session_hash, pending_secret_encrypted, expires_at)
        VALUES (?, 1, 'totp_setup', ?, ?, ?)`, [randomBytes(32), session, encrypted, new Date(Date.now() + 60000)]);
      const origin = 'https://portal.example';
      const authenticator = testAuthenticator(origin);
      const post = (app, path, body, cookie = '') => app.fetch(new Request(origin + path, {
        method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body),
      }));
      const oldApp = bindApplication(db, env);
      const ownerCookie = 'blogroll_session=' + sessionToken;
      const passkeys = '/api/admin/v1/settings/passkeys';
      const registration = await (await post(oldApp, passkeys + '/options', {}, ownerCookie)).json();
      const registered = await post(oldApp, passkeys, { flowId: registration.flowId,
        credential: authenticator.enroll(registration.publicKey), name: 'Owner passkey' }, ownerCookie);
      assert.equal(registered.status, 201);
      const bindings = await db.query('SELECT * FROM admin_totp');
      for (const key of [undefined, randomBytes(32).toString('base64')]) {
        await assert.rejects(startServer({ ...legacy, TOTP_ENCRYPTION_KEY: key }), /Restore the original TOTP_ENCRYPTION_KEY/);
        assert.deepEqual(await db.query('SELECT version FROM blogroll_schema_migrations'), [{ version: 1 }]);
        assert.deepEqual(await db.query('SELECT * FROM admin_totp'), bindings);
        assert.equal((await db.query('SELECT * FROM auth_flows')).length, 1);
      }

      await Promise.all([migrate(db, legacy), migrate(db, legacy)]);
      const imported = await installation();
      assert.equal(imported.build_secret, legacy.BLOGROLL_BUILD_SECRET);
      assert.equal(imported.totp_encryption_key.toString('base64'), legacy.TOTP_ENCRYPTION_KEY);
      assert.deepEqual(await db.query('SELECT * FROM admin_totp'), bindings);
      assert.deepEqual(await db.query('SELECT * FROM auth_flows'), []);
      const currentApp = bindApplication(db, env);
      const challenge = await post(currentApp, '/api/v1/login/passkey/options', {});
      const { flowId, publicKey } = await challenge.json();
      const assertion = authenticator.authenticate(publicKey, registration.publicKey.user.id);
      const signed = await post(currentApp, '/api/v1/login', { method: 'passkey', flowId, credential: assertion },
        challenge.headers.getSetCookie()[0].split(';')[0]);
      assert.equal(signed.status, 200);
      const service = await startServer(env);
      try {
        const base = 'http://127.0.0.1:' + service.server.address().port;
        const login = await fetch(base + '/api/v1/login', { method: 'POST', headers: { origin: base, 'content-type': 'application/json' },
          body: JSON.stringify({ username: 'owner', password: 'secret', method: 'password', totpCode: otp.generate() }) });
        assert.equal(login.status, 200);
        assert.doesNotMatch(login.headers.get('set-cookie'), /Secure/);
        const published = await fetch(base + '/api/v1/sites', { headers: { authorization: 'Bearer ' + legacy.BLOGROLL_BUILD_SECRET } });
        assert.deepEqual(await published.json(), []);
        assert.deepEqual(await installation(), imported);
      } finally {
        await service.close();
      }
    } finally {
      await db.close();
    }
  });
}
