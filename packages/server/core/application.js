'use strict';

import { databaseConfig } from './database/config.js';
import { openDatabase } from './database/adapter.js';
import { migrate } from './database/migrate.js';

export async function createApplication(env) {
  const database = openDatabase(databaseConfig(env));
  try {
    await migrate(database);
  } catch (error) {
    await database.close();
    throw error;
  }
  return {
    database,
    fetch() {
      return Response.json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, { status: 404, headers: { 'cache-control': 'no-store' } });
    },
    close: database.close,
  };
}
