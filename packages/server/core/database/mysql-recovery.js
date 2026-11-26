'use strict';

import { createHash } from 'node:crypto';

const resumableCreate = /^CREATE TABLE IF NOT EXISTS `([a-z][a-z0-9_]*)` /;
const namedConstraint = /CONSTRAINT `([a-z][a-z0-9_]*)`/g;

function normalizeDefinition(definition) {
  return definition.replace(/ AUTO_INCREMENT=\d+/g, '');
}

// MySQL commits DDL individually. Compare existing tables to what MySQL itself
// would create, excluding only the counter and the verification-only names.
async function verifyMysqlTable(db, statement, name) {
  const reference = `blogroll_drizzle_verify_${name}`;
  const signature = createHash('sha256').update(statement).digest('hex');
  const suffix = ` COMMENT='${signature}'`;
  const renamed = new Map();
  const definition = statement.replace(resumableCreate, `CREATE TABLE IF NOT EXISTS \`${reference}\` `)
    .replace(namedConstraint, (_, constraint) => {
      const alias = `${constraint}_brv`;
      renamed.set(`\`${alias}\``, `\`${constraint}\``);
      return `CONSTRAINT \`${alias}\``;
    })
    .replace(/;$/, suffix);
  await db.query(definition);
  const [metadata] = await db.query(`SELECT table_comment AS signature FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_name = ?`, [reference]);
  if (metadata?.signature !== signature) throw new Error(`Unexpected database table ${reference}`);
  try {
    const [actual] = await db.query(`SHOW CREATE TABLE \`${name}\``);
    const [expected] = await db.query(`SHOW CREATE TABLE \`${reference}\``);
    let canonical = expected['Create Table'].replace(`\`${reference}\``, `\`${name}\``).replace(suffix, '');
    for (const [alias, constraint] of renamed) canonical = canonical.replaceAll(alias, constraint);
    if (normalizeDefinition(actual['Create Table']) !== normalizeDefinition(canonical)) {
      throw new Error(`Unexpected schema for ${name}. Restore the expected table definition before rerunning db:migrate.`);
    }
  } finally {
    await db.query(`DROP TABLE \`${reference}\``);
  }
}

export async function verifyInterruptedMysqlMigration(db, migration, tables) {
  const existing = new Set(tables.map(({ name }) => name));
  for (const statement of migration.sql) {
    const ddl = statement.trim();
    const name = resumableCreate.exec(ddl)?.[1];
    if (name && existing.has(name)) await verifyMysqlTable(db, ddl, name);
  }
}
