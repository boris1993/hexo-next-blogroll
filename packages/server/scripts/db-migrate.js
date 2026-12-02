'use strict';

import { openDatabase } from '../core/database/adapter.js';
import { databaseConfig } from '../core/database/config.js';
import { migrate } from '../core/database/migrate.js';

export async function migrateDatabase(env) {
  const database = openDatabase(databaseConfig(env));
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
    if (mode && !process.env.DATABASE_URL) {
      throw new Error('Set DATABASE_URL in the production build environment to a direct database connection.');
    }
    await migrateDatabase(process.env);
    console.log('Blogroll database is ready.');
  }
}
