'use strict';

import { getTableName } from 'drizzle-orm';
import mysqlJournal from '../../drizzle/mysql/meta/_journal.json' with { type: 'json' };
import postgresJournal from '../../drizzle/postgres/meta/_journal.json' with { type: 'json' };
import * as mysqlSchema from './mysql-schema.js';
import * as postgresSchema from './postgres-schema.js';

export const postgresLedgerSchema = 'drizzle';
export const migrationLedger = '__drizzle_migrations';

const journals = { mysql: mysqlJournal, postgres: postgresJournal };
const schemas = { mysql: mysqlSchema, postgres: postgresSchema };
const retryInstruction = 'Run db:migrate against this database before starting the service.';

export function projectTables(dialect) {
  return Object.values(schemas[dialect]).map(getTableName);
}

export function ledgerName(dialect) {
  return dialect === 'mysql' ? migrationLedger : `${postgresLedgerSchema}.${migrationLedger}`;
}

export async function listTables(db) {
  const mysql = db.dialect === 'mysql';
  return db.query(`SELECT table_name AS name, table_schema AS namespace FROM information_schema.tables
    WHERE table_type = 'BASE TABLE' AND table_schema ${mysql ? '= DATABASE()' : "IN (current_schema(), 'drizzle')"}`);
}

export function hasMigrationLedger(dialect, tables) {
  return tables.some(({ name, namespace }) =>
    name === migrationLedger && (dialect === 'mysql' || namespace === postgresLedgerSchema));
}

export function migrationHistory(db) {
  return db.query(`SELECT hash, created_at FROM ${ledgerName(db.dialect)} ORDER BY created_at`);
}

export async function installationState(db) {
  const [row] = await db.query(`SELECT (SELECT id FROM settings WHERE id = 1) AS settings_id,
    (SELECT id FROM installation_secrets WHERE id = 1) AS installation_id`);
  return { settings: row.settings_id === 1, secrets: row.installation_id === 1 };
}

export async function assertDatabaseReady(database) {
  const { dialect } = database;
  const tables = await listTables(database);
  if (!hasMigrationLedger(dialect, tables)) throw new Error(`Database migrations are missing. ${retryInstruction}`);

  const history = await migrationHistory(database);
  if (!journals[dialect].entries.every(({ when }, index) => Number(history[index]?.created_at) === when)) {
    throw new Error(`Database migrations are incomplete. ${retryInstruction}`);
  }
  for (const table of projectTables(dialect)) {
    if (!tables.some(({ name, namespace }) => name === table && (dialect === 'mysql' || namespace !== postgresLedgerSchema))) {
      throw new Error(`Required database table ${table} is missing. ${retryInstruction}`);
    }
  }
  const installation = await installationState(database);
  if (!installation.settings || !installation.secrets) {
    throw new Error(`Database installation is incomplete. ${retryInstruction}`);
  }
}
