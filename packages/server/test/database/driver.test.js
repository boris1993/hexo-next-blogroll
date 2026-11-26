'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { sql } from 'drizzle-orm';
import { openDatabase } from '../../core/database/adapter.js';
import { databaseConfig } from '../../core/database/config.js';

test('MySQL text-protocol ORM round-trips names and opaque bytes with NO_BACKSLASH_ESCAPES', {
  skip: !process.env.TEST_MYSQL_URL && 'set TEST_MYSQL_URL',
}, async () => {
  const database = openDatabase(databaseConfig({ DATABASE_URL: process.env.TEST_MYSQL_URL }), { hyperdrive: true });
  const name = "Owner's \\ 友達?";
  const bytes = Buffer.from([0, 39, 63, 92, 128, 255]);
  try {
    await database.withConnection(async ({ connection, orm }) => {
      await connection.query("SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_BACKSLASH_ESCAPES'");
      const preparedCount = async () => (await connection.query("SHOW SESSION STATUS LIKE 'Com_stmt_prepare'"))[0][0].Value;
      const before = await preparedCount();
      await orm.transaction(async tx => {
        const [[row]] = await tx.execute(sql`SELECT ${name} AS name, ${bytes} AS bytes`);
        assert.equal(row.name, name);
        assert.deepEqual(row.bytes, bytes);
      });
      assert.equal(await preparedCount(), before);
    });
  } finally {
    await database.close();
  }
});
