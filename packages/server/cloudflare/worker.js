'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { bindApplication } from '../core/application.js';
import { databaseConfig } from '../core/database/config.js';
import { openDatabase } from '../core/database/adapter.js';
import { assertDatabaseReady } from '../core/database/readiness.js';
import { databaseUnavailableResponse } from '../core/http.js';

const events = new AsyncLocalStorage();
const applications = new WeakMap();
const database = {
  query: (...args) => events.getStore().query(...args),
  withConnection: work => events.getStore().withConnection(work),
  transaction: work => events.getStore().transaction(work),
};

async function run(env, work) {
  const endpoint = new URL(env.HYPERDRIVE.connectionString);
  // Hyperdrive manages TLS to the origin. Its generated URL also carries
  // proxy-specific driver hints outside our public DATABASE_URL syntax.
  endpoint.search = '';
  const config = databaseConfig({ ...env, DATABASE_URL: endpoint.href });
  const connection = openDatabase(config, { hyperdrive: true });
  try {
    let app = applications.get(env);
    if (!app) {
      if (connection.dialect === 'mysql') {
        const [mode] = await connection.query('SELECT @@GLOBAL.sql_mode AS sql_mode');
        if (!mode.sql_mode.split(',').some(flag => ['STRICT_ALL_TABLES', 'STRICT_TRANS_TABLES'].includes(flag))) {
          throw new Error('Hyperdrive requires a strict SQL mode on the MySQL origin');
        }
      }
      await assertDatabaseReady(connection);
      // Cold requests use independent connections. Share only ready applications.
      app = applications.get(env);
      if (!app) {
        app = bindApplication(database, env, {
          async readAsset(path) {
            const response = await env.ASSETS.fetch(new Request('https://assets.internal/' + path));
            return response.ok ? new Response(response.body, response) : null;
          },
        });
        applications.set(env, app);
      }
    }
    return await events.run(connection, () => work(app));
  } finally {
    await connection.close();
  }
}

export default {
  async fetch(request, env) {
    try {
      return await run(env, app => app.fetch(request));
    } catch {
      console.error('Cloudflare database is unavailable. Check the deployment migration status and Hyperdrive binding.');
      return databaseUnavailableResponse(request);
    }
  },
  scheduled(event, env) {
    return run(env, app => app.maintain());
  },
};
