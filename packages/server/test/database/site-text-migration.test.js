'use strict';

import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { migrate as mysqlMigrate } from 'drizzle-orm/mysql2/migrator';
import { migrate as postgresMigrate } from 'drizzle-orm/node-postgres/migrator';
import { openDatabase } from '../../core/database/adapter.js';
import { databaseConfig } from '../../core/database/config.js';
import { migrate } from '../../core/database/migrate.js';
import { assertDatabaseReady, migrationHistory } from '../../core/database/readiness.js';
import { freshDatabase } from '../../test-support/database.js';

async function applyBaseline(t, db, migrations) {
  const folder = await mkdtemp(join(tmpdir(), 'blogroll-baseline-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const journal = JSON.parse(await readFile(new URL('meta/_journal.json', migrations), 'utf8'));
  journal.entries = journal.entries.slice(0, 1);
  await mkdir(join(folder, 'meta'));
  await writeFile(join(folder, 'meta/_journal.json'), JSON.stringify(journal));
  await copyFile(new URL('0000_baseline.sql', migrations), join(folder, '0000_baseline.sql'));
  const run = db.dialect === 'mysql' ? mysqlMigrate : postgresMigrate;
  await db.withConnection(({ orm }) => run(orm, { migrationsFolder: folder }));
}

for (const type of ['MYSQL', 'PG']) {
  const source = process.env[`TEST_${type}_URL`];
  test(`${type} upgrades existing site text and retains data and constraints`, { skip: !source }, async t => {
    const { env } = await freshDatabase(t, source);
    const db = openDatabase(databaseConfig(env));
    try {
      const migrations = new URL(`../../drizzle/${db.dialect}/`, import.meta.url);
      await applyBaseline(t, db, migrations);
      const insert = (name, description, url) => db.query(
        'INSERT INTO sites (site_name, site_description, site_url, favicon_url) VALUES (?, ?, ?, ?)',
        [name, description, url, ''],
      );
      await insert('Existing', 'Description', 'https://existing.test/');
      await db.query('UPDATE sites SET is_approved = TRUE, deleted_at = CURRENT_TIMESTAMP');
      const old = await db.query('SELECT * FROM sites');
      await assert.rejects(insert('Before upgrade', '', 'https://empty.test/'));
      if (db.dialect === 'mysql') {
        // Simulate a lost connection after MySQL committed the DDL and before Drizzle recorded it.
        await db.query(await readFile(new URL('0001_import_site_text.sql', migrations), 'utf8'));
        assert.equal((await migrationHistory(db)).length, 1);
      }
      await migrate(db);
      await assertDatabaseReady(db);
      assert.deepEqual(await db.query('SELECT * FROM sites'), old);
      const long = '猫'.repeat(80);
      await insert(long, '', 'https://empty.test/');
      await insert('Site', long, 'https://long.test/');
      await assert.rejects(insert('', '', 'https://blank.test/'));
      await assert.rejects(insert('Site', 'two\nlines', 'https://multiline.test/'));
      await assert.rejects(insert('Copy', '', 'https://existing.test/'));
      assert.deepEqual((await db.query('SELECT site_name, site_description FROM sites ORDER BY id')).slice(1), [
        { site_name: long, site_description: '' },
        { site_name: 'Site', site_description: long },
      ]);
    } finally {
      await db.close();
    }
  });
}
