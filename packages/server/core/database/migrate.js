'use strict';

import { createHash } from 'node:crypto';
import { initialTables } from './schema.js';

async function createMysqlTable(query, name, definition) {
  const signature = createHash('sha256').update(definition).digest('hex');
  async function create(table) {
    return query(`CREATE TABLE IF NOT EXISTS ${table} ${definition} COMMENT='${signature}'`);
  }
  async function checkOwner(table) {
    const [metadata] = await query(`SELECT table_comment AS signature FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = ?`, [table]);
    if (metadata?.signature !== signature) throw new Error(`Unexpected schema for ${table}`);
  }
  const result = await create(name);
  if (result.warningStatus === 0) return;

  // Recover an interrupted migration. Let MySQL canonicalize the expected DDL
  // so columns, defaults, keys and constraints are compared as the engine stores them.
  await checkOwner(name);
  const reference = `blogroll_m1_verify_${name}`;
  const created = await create(reference);
  if (created.warningStatus) await checkOwner(reference);
  try {
    const [actual] = await query(`SHOW CREATE TABLE ${name}`);
    const [expected] = await query(`SHOW CREATE TABLE ${reference}`);
    const normalize = ddl => ddl.replace(/ AUTO_INCREMENT=\d+/g, '');
    if (normalize(actual['Create Table']) !== normalize(expected['Create Table'].replaceAll(reference, name))) {
      throw new Error(`Unexpected schema for ${name}`);
    }
  } finally {
    await query(`DROP TABLE ${reference}`);
  }
}

async function createInitialSchema({ dialect, query }) {
  for (const { name, columns, indexes = [] } of initialTables(dialect)) {
    if (dialect === 'mysql') {
      const keys = indexes.map(index => `, INDEX ${index.name} (${index.columns})`).join('');
      const definition = `(${columns}${keys}) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4`;
      await createMysqlTable(query, name, definition);
    } else {
      await query(`CREATE TABLE ${name} (${columns})`);
      for (const index of indexes) await query(`CREATE INDEX ${index.name} ON ${name} (${index.columns})`);
    }
  }
  await query('INSERT INTO settings (id) SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM settings WHERE id = 1)');
}

const migrations = [createInitialSchema];

async function applyMigrations(db) {
  const { dialect, query } = db;
  const mysql = dialect === 'mysql';
  const time = mysql ? 'DATETIME(6)' : 'timestamptz';
  await query(`CREATE TABLE IF NOT EXISTS blogroll_schema_migrations (
    version integer PRIMARY KEY, applied_at ${time} NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
  )${mysql ? ' ENGINE=InnoDB' : ''}`);
  const history = await query('SELECT version, applied_at FROM blogroll_schema_migrations ORDER BY version');
  if (history.some((row, index) => row.version !== index + 1 || row.version > migrations.length)) {
    throw new Error('Unexpected database migration history');
  }
  for (let index = history.length; index < migrations.length; index++) {
    await migrations[index](db);
    const now = mysql ? 'UTC_TIMESTAMP(6)' : 'CURRENT_TIMESTAMP';
    await query(`INSERT INTO blogroll_schema_migrations (version, applied_at) VALUES (?, ${now})`, [index + 1]);
  }
  if (history.length) {
    for (const { name } of initialTables(dialect)) await query(`SELECT 1 FROM ${name} WHERE 1 = 0`);
  }
}

async function migrateMysql(database) {
  const deadline = Date.now() + 30_000;
  for (;;) {
    let acquired = false;
    try {
      await database.transaction(async ({ query }) => {
        const [lock] = await query('SELECT id FROM blogroll_migration_lock WHERE id = 1 FOR UPDATE NOWAIT');
        if (!lock) throw new Error('Missing database migration lock row');
        acquired = true;
        // MySQL DDL implicitly commits. Keep the lock on this transaction
        // while executing resumable DDL over a separate connection.
        await database.withConnection(applyMigrations);
      });
      return;
    } catch (error) {
      if (acquired) throw error;
      if (error.code === 'ER_NO_SUCH_TABLE') {
        await database.query(`CREATE TABLE IF NOT EXISTS blogroll_migration_lock (id integer PRIMARY KEY)
          ENGINE=InnoDB AS SELECT 1 AS id`);
      } else if (error.code !== 'ER_LOCK_NOWAIT') {
        throw error;
      }
      if (Date.now() >= deadline) throw new Error('Database migration lock unavailable', { cause: error });
      // The failed transaction has released its connection. Leave capacity in
      // the origin pool for the lock owner's DDL before another attempt.
      await new Promise(resolve => setTimeout(resolve, 100 + Math.random() * 150));
    }
  }
}

export async function migrate(database) {
  if (database.dialect === 'mysql') {
    await migrateMysql(database);
  } else {
    await database.transaction(async db => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('blogroll-migrations'))");
      const [encoding] = await db.query('SHOW server_encoding');
      if (encoding.server_encoding !== 'UTF8') throw new Error('PostgreSQL must use UTF-8');
      await applyMigrations(db);
    });
  }
}
