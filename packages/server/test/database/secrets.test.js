'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { freshDatabase } from '../../test-support/database.js';
import { openDatabase } from '../../core/database/adapter.js';
import { databaseConfig } from '../../core/database/config.js';
import { migrate } from '../../core/database/migrate.js';
import { assertDatabaseReady } from '../../core/database/readiness.js';

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} generates independent installation keys once and preserves them on repeated migration`, { skip: !source }, async t => {
    const { env } = await freshDatabase(t, source);
    const db = openDatabase(databaseConfig(env));
    const installation = async () => (await db.query('SELECT * FROM installation_secrets WHERE id = 1'))[0];
    try {
      await Promise.all([migrate(db), migrate(db)]);
      const keys = await installation();
      assert.match(keys.build_secret, /^[a-zA-Z0-9_-]{43}$/);
      assert.equal(keys.totp_encryption_key.length, 32);
      assert.ok(!keys.totp_encryption_key.equals(Buffer.from(keys.build_secret, 'base64url')));
      await migrate(db);
      assert.deepEqual(await installation(), keys);
      await db.query('DELETE FROM installation_secrets');
      await assert.rejects(assertDatabaseReady(db), /Database installation is incomplete/);
      await assert.rejects(migrate(db), /Restore the settings and installation_secrets tables/);
      assert.equal(await installation(), undefined);
    } finally {
      await db.close();
    }
  });
}
