'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { databaseConfig } from '../../core/database/config.js';

test('prefixed connection settings and equivalent URL fields can be combined', () => {
  assert.deepEqual(databaseConfig({
    DATABASE_URL: 'postgresql://owner:p%40ss@[::1]:5433/blogroll?sslmode=verify-full',
    PG_DB_HOST: '::1', PG_PORT: '5433', PG_PASSWORD: 'p@ss', PG_DB_SCHEMA: 'blogroll',
  }), {
    dialect: 'postgres',
    options: { host: '::1', database: 'blogroll', port: 5433, user: 'owner', password: 'p@ss', ssl: { rejectUnauthorized: true } },
  });
  for (const mode of ['require', 'verify-full']) {
    assert.deepEqual(databaseConfig({ DATABASE_URL: `mysql://owner@db/blogroll?sslmode=${mode}` }).options.ssl,
      { rejectUnauthorized: true, verifyIdentity: true });
  }
  assert.deepEqual(databaseConfig({ MYSQL_HOST: 'db', MYSQL_DB_USER: 'user', MYSQL_DATABASE: 'schema' }), {
    dialect: 'mysql', options: { host: 'db', database: 'schema', user: 'user' },
  });
});

test('rejects unsupported, ambiguous and incomplete database configuration before startup', () => {
  for (const env of [
    {}, { DATABASE_URL: 'invalid' }, { DATABASE_URL: 'file:///db' }, { PG_DB_PORT: '2.5' }, { MYSQL_HOST: 'db', PG_DB_USER: 'u' },
    { DATABASE_URL: 'mysql://u@db/app', MYSQL_DATABASE: 'other' },
    { DATABASE_URL: 'postgres://u@db/app?sslmode=disable' }, { DATABASE_URL: 'mysql://u@db/app#fragment' },
  ]) assert.throws(() => databaseConfig(env));
});
