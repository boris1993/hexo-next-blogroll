'use strict';

import { databaseConfig } from './database/config.js';
import { openDatabase } from './database/adapter.js';
import { assertDatabaseReady } from './database/readiness.js';
import { bindApplication } from './service.js';

export { bindApplication };

export async function createApplication(env, dependencies = {}) {
  const database = openDatabase(databaseConfig(env), { onPool: dependencies.onPool });
  try {
    await assertDatabaseReady(database);
    return bindApplication(database, env, dependencies);
  } catch (error) {
    await database.close();
    throw error;
  }
}
