'use strict';

import { openDatabase } from '../core/database/adapter.js';
import { databaseConfig } from '../core/database/config.js';
import { migrate } from '../core/database/migrate.js';

export async function migrateDatabase(env, { requireDirectUrl = false } = {}) {
  const url = env.BLOGROLL_MIGRATION_DATABASE_URL;
  if (requireDirectUrl && !url) {
    throw new Error('Set BLOGROLL_MIGRATION_DATABASE_URL in the production build environment to a direct database connection.');
  }
  const database = openDatabase(databaseConfig(url ? { DATABASE_URL: url } : env));
  try {
    await migrate(database);
  } finally {
    await database.close();
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && !['--deploy', '--vercel'].includes(args[0]))) {
    throw new Error('Usage: node scripts/db-migrate.js [--deploy | --vercel]');
  }
  const mode = args[0];
  if (mode === '--vercel' && !['development', 'preview', 'production'].includes(process.env.VERCEL_ENV)) {
    throw new Error('Enable Automatically expose System Environment Variables in the Vercel project settings.');
  }
  const target = process.env.VERCEL_TARGET_ENV ?? process.env.VERCEL_ENV;
  if (mode !== '--vercel' || (process.env.VERCEL_ENV === 'production' && target === 'production')) {
    await migrateDatabase(process.env, { requireDirectUrl: Boolean(mode) });
    console.log('Blogroll database is ready.');
  }
}
