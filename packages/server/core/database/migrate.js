'use strict';

import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle as mysql } from 'drizzle-orm/mysql2';
import { migrate as migrateMysql } from 'drizzle-orm/mysql2/migrator';
import { drizzle as postgres } from 'drizzle-orm/node-postgres';
import { migrate as migratePostgres } from 'drizzle-orm/node-postgres/migrator';
import { opaque } from '../admin/security.js';
import * as mysqlSchema from './mysql-schema.js';
import * as postgresSchema from './postgres-schema.js';
import { verifyInterruptedMysqlMigration } from './mysql-recovery.js';
import {
  assertDatabaseReady, hasMigrationLedger, installationState, listTables, migrationHistory, migrationLedger,
  postgresLedgerSchema, projectTables,
} from './readiness.js';

const legacyTables = new Set(['blogroll_schema_migrations', 'blogroll_migration_lock']);
const mysqlLock = "CONCAT('blogroll:', LEFT(SHA2(DATABASE(), 256), 54))";
const postgresLock = "hashtext('blogroll-drizzle-migrations')";

async function lockDatabase(db) {
  if (db.dialect === 'mysql') {
    const [lock] = await db.query(`SELECT GET_LOCK(${mysqlLock}, 120) AS locked`);
    if (Number(lock?.locked) !== 1) throw new Error('Cannot acquire the database migration lock. Retry after the current migration finishes.');
  } else {
    await db.query(`SELECT pg_advisory_lock(${postgresLock})`);
  }
}

async function unlockDatabase(db) {
  if (db.dialect === 'mysql') {
    await db.query(`SELECT RELEASE_LOCK(${mysqlLock})`);
  } else {
    await db.query(`SELECT pg_advisory_unlock(${postgresLock})`);
  }
}

async function initializeInstallation(db, orm, schema) {
  const { settings, installationSecrets } = schema;
  const installation = await installationState(db);
  if (installation.settings && installation.secrets) return;
  if (installation.settings || installation.secrets) {
    throw new Error('Installation data is missing. Restore the settings and installation_secrets tables from the same backup.');
  }
  try {
    await orm.transaction(async tx => {
      await tx.insert(settings).values({ id: 1 });
      await tx.insert(installationSecrets).values({ id: 1, buildSecret: opaque(), totpEncryptionKey: randomBytes(32) });
    });
  } catch {
    // Drizzle query errors include bound values, including installation secrets.
    throw new Error('Could not initialize installation settings. Check the database connection and migration account permissions, then rerun db:migrate.');
  }
}

export async function migrate(database) {
  await database.withConnection(async db => {
    const isMysql = db.dialect === 'mysql';
    const schema = isMysql ? mysqlSchema : postgresSchema;
    const migrationsFolder = fileURLToPath(new URL(`../../drizzle/${db.dialect}/`, import.meta.url));
    const options = { migrationsFolder, migrationsTable: migrationLedger, migrationsSchema: postgresLedgerSchema };
    await lockDatabase(db);
    let migrationError;
    try {
      const tables = await listTables(db);
      const ledgerExists = hasMigrationLedger(db.dialect, tables);
      const knownTables = new Set(projectTables(db.dialect));
      if (tables.some(({ name }) => legacyTables.has(name) || (!ledgerExists && knownTables.has(name)))) {
        throw new Error('This database contains project tables from a pre-Drizzle installation. Use an empty database to initialize this release.');
      }
      if (!isMysql) {
        const [encoding] = await db.query('SHOW server_encoding');
        if (encoding.server_encoding !== 'UTF8') throw new Error('PostgreSQL must use UTF-8');
      }
      const history = ledgerExists ? await migrationHistory(db) : [];
      const migrations = readMigrationFiles(options);
      if (history.some((row, index) =>
        row.hash !== migrations[index]?.hash || Number(row.created_at) !== migrations[index]?.folderMillis)) {
        throw new Error('Database migration history does not match this release. Check that you are deploying the current migration files.');
      }
      const pending = migrations[history.length];
      if (isMysql && ledgerExists && pending) await verifyInterruptedMysqlMigration(db, pending, tables);
      const orm = isMysql ? mysql(db.connection) : postgres(db.connection);
      if (isMysql) await migrateMysql(orm, options);
      else await migratePostgres(orm, options);
      await initializeInstallation(db, orm, schema);
      await assertDatabaseReady(db);
    } catch (error) {
      migrationError = error;
      throw error;
    } finally {
      try {
        await unlockDatabase(db);
      } catch (error) {
        if (!migrationError) throw error;
      }
    }
  });
}
