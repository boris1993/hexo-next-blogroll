'use strict';

import { getTableName } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import journal from '../../drizzle/d1/meta/_journal.json' with { type: 'json' };
import * as schema from './d1-schema.js';

const retry = 'Apply the D1 migrations with Wrangler before starting the Worker.';

export function openD1Database(binding) {
  // D1 directs calls made on the original binding to the primary, including
  // when read replication is enabled. Revoked sessions and keys need fresh reads.
  const orm = drizzle(binding);
  async function query(statement, params = []) {
    const { results } = await binding.prepare(statement).bind(...params).all();
    return results;
  }
  const db = { dialect: 'd1', binding, orm, schema, query };
  return {
    dialect: db.dialect,
    binding,
    withConnection: work => work(db),
    query,
    close: async () => {},
  };
}

export async function assertD1Ready(database) {
  const tables = await database.query("SELECT name FROM sqlite_schema WHERE type = 'table'");
  const names = new Set(tables.map(({ name }) => name));
  if (!names.has('d1_migrations')) throw new Error(`D1 migration ledger is missing. ${retry}`);
  const history = await database.query('SELECT name FROM d1_migrations ORDER BY id');
  if (!journal.entries.every(({ tag }, index) => history[index]?.name === `${tag}.sql`)) {
    throw new Error(`D1 migration history is incomplete. ${retry}`);
  }
  for (const table of Object.values(schema).map(getTableName)) {
    if (!names.has(table)) throw new Error(`Required D1 table ${table} is missing. ${retry}`);
  }
  const [row] = await database.query(`SELECT EXISTS(SELECT 1 FROM settings WHERE id = 1)
    AND EXISTS(SELECT 1 FROM installation_secrets WHERE id = 1) AS ready`);
  if (!row.ready) throw new Error('D1 installation is incomplete. Restore settings and installation_secrets from the same backup.');
}
